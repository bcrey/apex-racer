// The V3 car's engine and gearbox, as far as the driver can tell: revs, gears,
// limiter and overrun. It only listens to the physics and never feeds back into
// it, so lap times cannot change. Stepped once per 60 Hz physics step; the sound
// and the rev counter both read it, so what you hear is what the needle shows.
//
// Pure and deterministic: the same inputs always give the same revs and pops.

export const IDLE_RPM = 1100;
export const REDLINE_RPM = 9000;
export const TOP_GEAR = 5;

export type DrivetrainInput = {
  /** Ground speed over V2_TOP_SPEED: about 1.02 flat out. */
  speedRatio: number;
  throttle: boolean;
  brake: boolean;
  /** On the grid during the countdown: in neutral, free to rev. */
  held: boolean;
  /** In the air (Stunt Park): the driven wheels have nothing to push on. */
  airborne: boolean;
  /** 0 to 1: how sideways the car is on tarmac. Sliding wheels spin up. */
  slide: number;
};

export type DrivetrainState = {
  rpm: number;
  /** 0 is neutral, then 1 to TOP_GEAR. */
  gear: number;
  /** 0 to 1: how hard the engine is pulling. Zero on the overrun, in a shift and on the limiter. */
  load: number;
  /** The pedal, 0 to 1. A key is on or off; a foot takes a moment. */
  throttle: number;
  /** The engine is on the starter motor and has not fired yet. */
  cranking: boolean;
  /** Between gears, drive cut. */
  shifting: boolean;
  /** Ignition cut at the redline. */
  limiter: boolean;
  /** 0 to 1: how much faster the rear wheels turn than the road. */
  wheelspin: number;

  // True only for the step in which it happened
  shiftUp: boolean;
  shiftDown: boolean;
  /** Unburnt fuel lit in the exhaust. */
  overrunPop: boolean;
  /** 0 to 1: how loud the latest pop was. */
  popStrength: number;

  // The same events counted, for anything that runs per frame and could miss a step
  shiftUps: number;
  shiftDowns: number;
  pops: number;

  // Working values
  tick: number;
  rpmVelocity: number;
  sinceShift: number;
  shiftTimer: number;
  shiftFrom: number;
  limiterTimer: number;
  /** Pops still to come from the last lift, and steps until the next one. */
  popsLeft: number;
  popTimer: number;
  /** How hot the pipes were at the lift, 0 to 1: sets how loud they can be. */
  popHeat: number;
  /** Speed a few steps ago, to tell slowing from pulling. */
  trend: number;
  seed: number;
};

/**
 * Road speed (warped, see roadSpeed) at which each gear reaches the redline.
 * Close ratios up top. Index 0 is unused.
 */
const GEAR_REDLINE_AT = [0, 0.79, 1.43, 2.0, 2.4, 2.84];

const UPSHIFT_RPM = 8720;
/** A downshift must land at or below this, so the next upshift is never immediate. */
const DOWNSHIFT_LANDS_AT = 7300;
/** Steps the drive is cut for: a dog box, so quick. */
const UPSHIFT_STEPS = 5;
const DOWNSHIFT_STEPS = 6;
/** Steps between shifts. The car gathers speed in a second and a half; the box must not chatter. */
const MIN_STEPS_UP = 27;
const MIN_STEPS_DOWN = 20;
/** Hard on the brakes the car stops in a third of a second, so the box goes down as fast as a hand can. */
const MIN_STEPS_DOWN_BRAKING = 11;
const CRANK_STEPS = 26;
const CRANK_RPM = 240;

export function createDrivetrain(seed = 1): DrivetrainState {
  return {
    rpm: 0,
    gear: 0,
    load: 0,
    throttle: 0,
    cranking: true,
    shifting: false,
    limiter: false,
    wheelspin: 0,
    shiftUp: false,
    shiftDown: false,
    overrunPop: false,
    popStrength: 0,
    shiftUps: 0,
    shiftDowns: 0,
    pops: 0,
    tick: 0,
    rpmVelocity: 0,
    sinceShift: 1000,
    shiftTimer: 0,
    shiftFrom: 0,
    limiterTimer: 0,
    popsLeft: 0,
    popTimer: 0,
    popHeat: 0,
    trend: 0,
    seed: seed | 0 || 1,
  };
}

/**
 * The physics closes on top speed exponentially, so a lap is spent between 75%
 * and 100% of it, where true revs would barely move. Undoing part of that curve
 * spreads the top end out: the engine keeps pulling down a straight, and the
 * few percent a corner costs become a drop you can hear. Rises with speed
 * everywhere, so faster is always higher.
 */
export function roadSpeed(speedRatio: number) {
  const v = Math.min(1.04, Math.max(0, speedRatio));
  return -Math.log(1 - 0.9 * v);
}

/** Revs in `gear` with the wheels turning at road speed. */
export function rpmInGear(speedRatio: number, gear: number) {
  return (roadSpeed(speedRatio) / GEAR_REDLINE_AT[gear]) * REDLINE_RPM;
}

function random(s: DrivetrainState) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) | 0;
  return (s.seed >>> 0) / 4294967296;
}

function pop(s: DrivetrainState, strength: number) {
  s.overrunPop = true;
  s.popStrength = Math.min(1, strength);
  s.pops++;
}

function startShift(s: DrivetrainState, to: number) {
  s.shiftFrom = s.gear;
  s.shifting = true;
  s.sinceShift = 0;
  if (to > s.gear) {
    s.shiftTimer = UPSHIFT_STEPS;
    s.shiftUp = true;
    s.shiftUps++;
  } else {
    s.shiftTimer = DOWNSHIFT_STEPS;
    s.shiftDown = true;
    s.shiftDowns++;
  }
  s.gear = to;
}

/** Advances the engine and gearbox by one physics step, in place. */
export function stepDrivetrain(s: DrivetrainState, input: DrivetrainInput) {
  s.tick++;
  s.sinceShift++;
  s.shiftUp = false;
  s.shiftDown = false;
  s.overrunPop = false;

  const pedal = input.throttle ? 1 : 0;
  const before = s.throttle;
  s.throttle += (pedal - s.throttle) * (pedal > s.throttle ? 0.34 : 0.42);
  const throttle = s.throttle;
  // Written so that a NaN counts as zero: one bad number must not kill the engine for good
  const speed = input.speedRatio > 0 ? input.speedRatio : 0;
  const slide = input.slide > 0 ? Math.min(1, input.slide) : 0;
  const slowing = speed < s.trend - 0.004;
  s.trend += (speed - s.trend) * 0.25;

  if (s.cranking) {
    // Starter motor, then it catches. Stand on the throttle while it cranks and it fires sooner.
    s.rpm = CRANK_RPM + 45 * Math.sin(s.tick * 1.1);
    s.load = 0;
    if (s.tick >= CRANK_STEPS || (!input.held && input.throttle)) {
      s.cranking = false;
      s.rpm = 900;
      s.rpmVelocity = 210;
    }
    return s;
  }

  const inNeutral = input.held;
  if (inNeutral) {
    s.gear = 0;
    s.shifting = false;
    s.shiftTimer = 0;
  } else if (s.gear === 0) {
    // Lights out: first gear, unless the car is already rolling
    s.gear = 1;
    while (s.gear < TOP_GEAR && rpmInGear(speed, s.gear) > UPSHIFT_RPM) s.gear++;
    s.sinceShift = 0;
  }

  // Off the line the tyres cannot hold the torque, so the wheels run ahead of
  // the road; in a slide they do the same, less.
  const launching = s.gear === 1 && !input.airborne ? Math.max(0, 1 - speed / 0.5) : 0;
  const spinTarget = inNeutral ? 0 : throttle * Math.max(launching, slide * 0.55);
  s.wheelspin += (spinTarget - s.wheelspin) * (spinTarget > s.wheelspin ? 0.4 : 0.16);

  if (s.shiftTimer > 0) {
    s.shiftTimer--;
    s.shifting = s.shiftTimer > 0;
  }

  if (!inNeutral && !input.airborne && !s.shifting) {
    const now = rpmInGear(speed, s.gear);
    if (s.gear < TOP_GEAR && now > UPSHIFT_RPM && throttle > 0.4 && s.sinceShift > MIN_STEPS_UP) {
      startShift(s, s.gear + 1);
      if (s.rpm > 7600 && random(s) < 0.6) pop(s, 0.3 + random(s) * 0.35);
    } else if (
      s.gear > 1 && s.sinceShift > (input.brake && !input.throttle ? MIN_STEPS_DOWN_BRAKING : MIN_STEPS_DOWN)
      && rpmInGear(speed, s.gear - 1) < DOWNSHIFT_LANDS_AT
      && (slowing || input.brake || throttle < 0.2 || now < 5200)
    ) {
      startShift(s, s.gear - 1);
    }
  }

  // Limiter: cut the spark, let the revs drop, let it back in, repeat
  if (s.limiterTimer > 0) s.limiterTimer--;
  else if (s.rpm >= REDLINE_RPM && throttle > 0.3 && !s.shifting) s.limiterTimer = 3;
  s.limiter = s.limiterTimer > 0;

  if (inNeutral || (input.airborne && !s.shifting)) {
    // Nothing connected: a light flywheel, so it snaps up and falls back
    const friction = 28 + s.rpm * 0.02;
    const torque = s.limiter ? 0 : throttle * 420;
    s.rpmVelocity += (torque - friction - s.rpmVelocity) * 0.55;
    // A lumpy race idle: it hunts, it does not hold still
    const idle = IDLE_RPM + 70 * Math.sin(s.tick * 0.19) + (random(s) - 0.5) * 160;
    if (throttle < 0.3 && s.rpm + s.rpmVelocity < idle) s.rpmVelocity = (idle - s.rpm) * 0.3;
    s.rpm += s.rpmVelocity;
  } else {
    const inGear = rpmInGear(speed, s.gear) * (1 + s.wheelspin * (s.gear === 1 ? 0.12 : 0.2));
    // The clutch slips (and the tyres spin) until the road speed catches up
    const slipping = s.gear === 1 ? IDLE_RPM + throttle * (2600 + s.wheelspin * 5600) : IDLE_RPM;
    let target = Math.max(inGear, slipping);
    // A driver blips the throttle on the way down to meet the lower gear
    if (s.shifting && s.gear < s.shiftFrom) target *= 1.05;
    target = Math.min(target, REDLINE_RPM + 160);

    // Springy, not glued: gears bite with a little overshoot, like a real driveline
    s.rpmVelocity += (target - s.rpm) * (s.shifting ? 0.24 : 0.36);
    s.rpmVelocity = Math.max(-460, s.rpmVelocity * 0.5);
    s.rpm += s.rpmVelocity;
    if (s.limiter) s.rpm = Math.min(s.rpm, REDLINE_RPM) - 75;
    if (s.rpm < IDLE_RPM * 1.15) s.rpm += (random(s) - 0.5) * 70;
  }
  s.rpm = Math.min(REDLINE_RPM + 120, Math.max(IDLE_RPM * 0.75, s.rpm));

  const rolling = inNeutral || input.airborne ? 0.42 : 1;
  const blip = s.shifting && s.gear < s.shiftFrom ? 0.45 : 0;
  s.load = s.limiter ? 0 : s.shifting ? blip : throttle * rolling;

  // Lift at high revs and fuel is still going down the pipes: a handful of
  // uneven pops and crackles, loudest first, all gone within about a second
  const revs = Math.min(1, Math.max(0, (s.rpm - 3600) / 5000));
  if (pedal === 0 && before > 0.6 && s.popsLeft === 0 && revs > 0.05) {
    s.popHeat = revs;
    s.popsLeft = 1 + Math.floor(random(s) * (1.5 + revs * 5));
    s.popTimer = 3 + Math.floor(random(s) * 4);
  }
  if (pedal === 1 && throttle > 0.6) s.popsLeft = 0;
  if (s.popsLeft > 0 && --s.popTimer <= 0) {
    const luck = random(s);
    pop(s, (0.22 + 0.78 * luck * luck) * (0.35 + 0.65 * s.popHeat));
    s.popHeat *= 0.86;
    s.popsLeft--;
    // Mostly close together, now and then a late straggler
    s.popTimer = 2 + Math.floor(random(s) * random(s) * 20);
  }
  if (s.limiter && !s.overrunPop && random(s) < 0.07) pop(s, 0.15 + random(s) * 0.3);

  return s;
}
