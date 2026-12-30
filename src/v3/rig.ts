// Gives a car weight. The physics moves a point; the rig works out what the
// body and wheels would be doing on top of it. It only ever watches: nothing
// here feeds back into how the car drives.
import { lerp, type DriveInput } from '../physics';
import { archHeights, AXLE_FRONT, AXLE_REAR, TRACK_FRONT, TRACK_REAR, WHEEL_RADIUS, type CarPose } from './car';

/** What the rig needs to know about a car after each physics step. */
export type Motion = {
  /** In reverse gear: the gas backs the car up, too gently to spin a wheel. */
  reverse?: boolean;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  /** Height off the ground, from the physics. */
  z: number;
  /** Known for the local car, guessed for everyone else. */
  input?: DriveInput;
  onRoad: boolean;
  /** Height of the ground at a point: kerbs and ramps. */
  ground?: (x: number, y: number) => number;
};

/** One 60 Hz step of a damped spring. `rate` in radians per step, `damping` 1 for no overshoot. */
class Spring {
  value = 0;
  speed = 0;

  pull(target: number, rate: number, damping: number, limit = Infinity) {
    this.speed += (target - this.value) * rate * rate - this.speed * 2 * damping * rate;
    this.value += this.speed;
    if (Math.abs(this.value) > limit) {
      this.value = Math.sign(this.value) * limit;
      this.speed *= 0.3;
    }
  }

  rest() { this.value = this.speed = 0; }
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

type Snapshot = Pick<CarPose, 'z' | 'lie' | 'roll' | 'pitch' | 'heave' | 'steer' | 'spinFront' | 'spinRear' | 'blur' | 'brake' | 'flame' | 'ride'>;
type Ride = [number, number, number, number];

const still = (): Snapshot => ({
  z: 0, lie: { pitch: 0, roll: 0 }, roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0.3, spinRear: 0.9, blur: 0, brake: 0, flame: 0, ride: [0, 0, 0, 0],
});

const WHEEL_AT = [[AXLE_FRONT, -TRACK_FRONT], [AXLE_FRONT, TRACK_FRONT], [AXLE_REAR, -TRACK_REAR], [AXLE_REAR, TRACK_REAR]] as const;
const WHEELBASE = AXLE_FRONT - AXLE_REAR;
const GRAVITY = 0.45;
/** Ground this high is a jump, not a kerb: wheels leave it with the climb they had. */
const JUMP = 3;
/** The most a wheel is thrown up by whatever it hits, per step. */
const HARDEST_KICK = 26;
/** The most one end is thrown up on its own (it has the rest of the car to lift), or the whole car while the physics still drives it. */
const HOP = 2.2;
/** Pull on whatever is up there without the physics: it should not be for long. */
const HEAVY = 1;
/** How quickly the drawn car settles onto the arc the physics flies, in radians per step. */
const JOIN = 0.2;
/** The physics starts its bounce a hair above the ground: that counts as down. */
const TOUCH = 0.05;
/** Share of the bounce after a landing that shows, once the springs have had theirs, and the steps they take over it. */
const REBOUND = 0.55;
const SQUASH = 6;
/** Anything lower is a kerb or a ripple, not a jump. */
const ALOFT = 1.2;
/** How far a wheel hangs out of its arch with nothing under it. */
const HANGING = 1.7;
/** How far a ridge can come up between the wheels before the car rests on it. */
const CLEARANCE = 2.5;
/** What of a car can touch the ground: how far ahead, how far aside, and how deep before it counts. Tyres give with their springs. */
const TOUCHING = [
  ...WHEEL_AT.map(([x, y]) => [x, y, 4] as const),
  ...[-23, -17, -11.5, -6, 0, 6, 11.5, 17, 23].flatMap((x) => [-12, -6, 0, 6, 12].map((y) => [x, y, CLEARANCE] as const)),
];
const spots = new Float64Array(TOUCHING.length);
/** How readily a car tips when it is pushed up off its middle, lengthways and sideways. */
const LONG = 14 * 14, WIDE = 8 * 8;
/** The steepest it is ever pushed over. */
const STEEPEST = 1.4;
/** How fast it can roll off something that holds up its bodywork: change of slope per step. */
const TOPPLE = 0.1;
/** From this high up its tyres have no say in that. */
const NEARLY = 4;

/** The plane a car sits on: its height in the middle, and its slope along the car and across it. */
type Floor = { z: number; along: number; across: number };
/** The turns that put a car on it, nose up and then right side down. */
const lieOf = ({ along, across }: Floor) => ({ pitch: Math.atan(along), roll: -Math.atan(across / Math.hypot(1, along)) });

/** One end of the car: its height, how fast that changes, and whether its tyres touch anything. */
type Axle = { height: number; climb: number; down: boolean };
const parked = (): Axle => ({ height: 0, climb: 0, down: true });

export class CarRig {
  // How far the body is from sitting square on its wheels
  private readonly roll = new Spring();
  private readonly pitch = new Spring();
  private readonly heave = new Spring();
  private readonly steer = new Spring();
  /** How the car lies in the air: the slope of its floor along world x and y. */
  private readonly tiltX = new Spring();
  private readonly tiltY = new Spring();
  /** Extra lean into a spin. */
  private readonly bank = new Spring();
  private readonly axles: [Axle, Axle] = [parked(), parked()];
  private last: { speed: number; angle: number; z: number; ground: number; pitch: number; roll: number } | null = null;
  private now = still();
  private before = still();
  private flame = 0;
  /** Drawn height, and how fast it is changing. */
  private z = 0;
  private climb = 0;
  /** True once nothing of it touches anything. */
  private flying = false;
  /** Held up by its bodywork, on a ridge or a corner of something. */
  private resting = false;
  /** The highest it has been above the ground since then, and the steps since it last came down. */
  private highest = 0;
  private settled = Infinity;
  /** In the hop after a hard landing. */
  private bounce = false;
  /** How far the drawn car is above the arc of the physics, and the height of that arc a step ago. */
  private gap = 0;
  private gapSpeed = 0;
  private arc = 0;
  /** How much the ground rose in the last step, and how much the wheels did. */
  private rise = 0;
  private lift = 0;
  /** How far each wheel is out of its arch. */
  private readonly hang = [0, 0, 0, 0];
  /** How sideways the car is going, in radians, signed like steering. */
  slip = 0;
  /** How rough the ride is right now, 0 to 1. */
  shake = 0;
  /** 1 with wheels on a kerb, easing off after. */
  kerb = 0;
  /** Speed gained in the last step, along the way the car points. */
  push = 0;
  /** True while the handbrake holds the tail out. */
  private sideways = false;

  /** `phase`: where in the bumps of the road it starts, so that no two cars shake alike. */
  constructor(private phase = Math.random() * 100) {}

  /** Forget everything: the car was picked up and put somewhere else. */
  reset() {
    for (const spring of [this.roll, this.pitch, this.heave, this.steer, this.tiltX, this.tiltY, this.bank]) spring.rest();
    for (const axle of this.axles) Object.assign(axle, parked());
    this.last = null;
    this.now = still();
    this.before = still();
    this.z = this.climb = this.shake = this.slip = this.kerb = this.push = this.gap = this.gapSpeed = this.arc = this.rise = this.lift = 0;
    this.hang.fill(0);
    this.flying = this.resting = this.sideways = false;
    this.highest = 0;
    this.settled = Infinity;
    this.bounce = false;
  }

  /** A flame out of the exhaust, 0 to 1. */
  pop(strength: number) {
    this.flame = Math.max(this.flame, strength);
  }

  /** The tail snaps back in line: the body swings through and past the middle. */
  catch(strength: number) {
    this.roll.speed -= Math.sign(this.roll.value || this.slip) * 0.045 * strength;
  }

  step(m: Motion) {
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const speed = m.vx * cos + m.vy * sin;
    const lateral = -m.vx * sin + m.vy * cos;
    const pace = Math.min(1, Math.abs(speed) / 19);

    const under = WHEEL_AT.map(([x, y]) => m.ground?.(m.x + x * cos - y * sin, m.y + x * sin + y * cos) ?? 0) as Ride;
    const last = this.last ?? { speed, angle: m.angle, z: this.z, ground: 0, pitch: 0, roll: 0 };
    const push = this.push = clamp(speed - last.speed, -1.2, 1.2);
    let yaw = m.angle - last.angle;
    yaw -= Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;

    const jumped = this.flying && this.highest > ALOFT;
    const { ground, lie, fall } = this.stand(m, under, cos, sin, yaw);
    const airborne = this.flying && this.z > ground + ALOFT;
    const landed = jumped && !this.flying;
    this.settled = landed ? 0 : this.settled + 1;
    this.highest = this.flying ? Math.max(this.highest, this.z - ground) : 0;
    // The nose runs into the foot of a jump
    const rise = this.flying ? 0 : ground - last.ground;
    const jolt = this.flying || landed ? 0 : clamp((rise - this.rise - 0.9) / 2.6, 0, 1);
    this.rise = rise;
    const lift = this.flying || landed ? 0 : this.z - last.z, kick = landed ? 0 : lift - this.lift;
    this.lift = lift;

    const steering = m.input ? m.input.steer : clamp(yaw / 0.045, -1, 1);
    const braking = m.input ? m.input.brake : push < -0.35;
    const gas = m.input ? m.input.gas : push > -0.05 && speed > 1;
    this.slip = Math.abs(speed) + Math.abs(lateral) > 1.5 ? Math.atan2(lateral, Math.abs(speed) + 1.5) : 0;
    const pulled = braking && steering !== 0 && Math.abs(speed) > 2.5 && !airborne && m.onRoad;

    // The body keeps going the way it went when the wheels hit something, and on a steady climb it catches up
    if (!this.flying) {
      this.heave.speed -= clamp(kick, -2.4, 2.4);
      this.pitch.value -= clamp((lie.pitch - last.pitch) * 0.5, -0.05, 0.05);
      this.roll.value -= clamp((lie.roll - last.roll) * 0.5, -0.06, 0.06);
    }

    if (airborne) {
      this.roll.pull(0, 0.10, 0.8, 0.2);
      this.pitch.pull(0, 0.12, 0.9, 0.15);
      // Weight comes off the springs: the body floats up
      this.heave.pull(0.5, 0.16, 0.7, 1.4);
      this.shake = 0;
      this.kerb = 0;
    } else {
      if (landed) this.heave.speed -= clamp(fall * 0.24 + 0.6, 0.6, 3.2);
      // Lets go all at once: the body is thrown to the outside before the slide has built up
      if (pulled && !this.sideways) this.roll.speed -= steering * 0.052 * pace;
      // Leans away from the corner, squats on the gas, dives on the brakes, and rocks with the engine when it is held
      const twist = gas && Math.abs(speed) < 0.6 ? 0.045 : 0;
      this.roll.pull(clamp(lateral * 0.027, -0.205, 0.205) + twist, 0.23, 0.38, 0.25);
      this.pitch.pull(clamp(push * 0.215, -0.15, 0.125), 0.30, 0.34, 0.20);
      // The surface comes up through the springs
      this.phase += pace * (m.onRoad ? 0.9 : 1.7);
      const onKerb = m.onRoad && Math.max(...under) - Math.min(...under) > 0.3;
      this.kerb += ((onKerb ? 1 : 0) - this.kerb) * 0.4;
      const rough = m.onRoad ? (onKerb ? 0.9 : 0.05 + 0.13 * clamp((pace - 0.85) / 0.12, 0, 1)) : 0.55;
      const bump = Math.sin(this.phase * 1.7) * 0.6 + Math.sin(this.phase * 3.1 + 1) * 0.4;
      this.heave.pull(bump * rough * pace - Math.abs(this.roll.value) * 1.5, 0.42, 0.32, 2.2);
      if (rough > 0.1) this.roll.speed += Math.sin(this.phase * 2.3) * 0.0045 * pace * rough * 2;
      this.shake = rough > 0.3 ? pace * rough : 0;
    }
    this.sideways = pulled;

    // The fronts go where the driver points them until the tail lets go; then
    // they are wound against the slide to hold it
    const lock = (0.50 - 0.24 * pace) * (pulled ? clamp(1 - Math.abs(this.slip) / 0.22, 0, 1) : 1);
    this.steer.pull(clamp(steering * lock + this.slip * (pulled ? 1.25 : 0.95), -0.62, 0.62), 0.34, 0.85);

    const roll = speed / WHEEL_RADIUS;
    const locked = braking && steering !== 0 && !gas && Math.abs(speed) > 2.5 && !airborne;
    const spinning = gas && !airborne && !m.reverse ? Math.max(0, Math.abs(lateral) * 0.10 + (1 - pace) * 0.35 - 0.1) : 0;
    this.flame *= 0.72;

    const cp = Math.cos(lie.pitch), sp = Math.sin(lie.pitch), cr = Math.cos(lie.roll), sr = Math.sin(lie.roll);
    const arches = archHeights({ heave: this.heave.value, pitch: this.pitch.value, roll: this.roll.value });
    const ride = WHEEL_AT.map(([x, y], i) => {
      if (!this.axles[i >> 1].down) return arches[i] - (this.hang[i] += (HANGING - this.hang[i]) * 0.25);
      // On a slope the wheels stand closer to the middle of the car than on the flat, seen from above
      const ahead = x * cp + y * sp * sr, aside = y * cr;
      const floor = m.ground?.(m.x + ahead * cos - aside * sin, m.y + ahead * sin + aside * cos) ?? 0;
      const height = clamp((floor - (this.z + x * sp - y * sr * cp)) * cp * cr, -4, 4);
      this.hang[i] = arches[i] - height;
      return height;
    });
    this.last = { speed, angle: m.angle, z: this.z, ground, pitch: lie.pitch, roll: lie.roll };
    this.before = this.now;
    this.now = {
      z: this.z,
      lie,
      ride: ride as Ride,
      roll: this.roll.value,
      pitch: this.pitch.value,
      heave: this.heave.value,
      steer: this.steer.value,
      spinFront: this.before.spinFront + roll,
      spinRear: this.before.spinRear + (locked ? 0 : roll + spinning),
      blur: clamp((Math.abs(roll) - 0.35) / 1.1, 0, 1),
      brake: braking ? 1 : 0,
      flame: this.flame,
    };
    return { airborne, landed, fall, height: this.z, jolt };
  }

  /**
   * Works out how high the car is and how it lies. The physics leaves the
   * ground at the foot of a jump; on screen the wheels run up the timber, let
   * go one axle after the other, and settle onto the real arc from there.
   */
  private stand(m: Motion, under: Ride, cos: number, sin: number, yaw: number) {
    const [front, rear] = this.axles;
    // An axle stands on its two tyres, or on the belly between them when it straddles a ridge
    const floor = [AXLE_FRONT, AXLE_REAR].map((x, i) =>
      Math.max((under[i * 2] + under[i * 2 + 1]) / 2, (m.ground?.(m.x + x * cos, m.y + x * sin) ?? 0) - CLEARANCE));
    const ground = (floor[0] + floor[1]) / 2;
    const middle = m.ground?.(m.x, m.y) ?? 0;
    const flat = Math.max(...under, middle) < JUMP;
    const before = this.z;
    const thrown = m.z > 0;
    const arcClimb = m.z - this.arc;
    const had = this.axles.map((axle) => axle.height);
    let fall = 0;

    // On level ground the car is up as soon as the physics says so
    if (!this.flying && thrown && flat && arcClimb > 0 && m.z > this.z + 0.5) {
      this.letGo(m, arcClimb);
      this.gapSpeed = 0;
      this.bounce = this.settled < SQUASH;
    }

    if (this.flying) {
      const drop = this.z + this.climb - (this.z < JUMP ? GRAVITY : HEAVY);
      if (thrown && this.bounce) {
        const up = clamp((this.settled + 1) / SQUASH, 0, 1);
        this.z = m.z * REBOUND * up * up * (3 - 2 * up);
        this.gap = this.z - m.z;
      } else if (thrown) {
        this.gapSpeed -= this.gap * JOIN * JOIN + this.gapSpeed * 2 * JOIN;
        this.gap += this.gapSpeed;
        this.z = m.z + this.gap;
        // Both arcs should come down on the same step, but a car that is still far up falls, it does not snap
        if (arcClimb < 0) this.z = Math.max(m.z + this.gap * clamp(m.z / 14, 0, 1), Math.min(this.z, drop));
      } else {
        this.z = this.gap = drop;
        this.gapSpeed = drop - before;
      }
      const climb = this.z - before;
      this.steerInAir(m, climb, yaw);
      const pitch = Math.atan(this.tiltX.value * cos + this.tiltY.value * sin);
      this.axles.forEach((axle, i) => {
        const height = this.z + Math.sin(pitch) * (i ? AXLE_REAR : AXLE_FRONT);
        axle.down = height <= floor[i] + TOUCH;
        axle.climb = climb;
        axle.height = Math.max(height, floor[i]);
      });
      // Coming down on a slope, only the speed into it counts
      if (front.down || rear.down || this.z <= middle + TOUCH) {
        // and the last step is cut short by the ground, so the one before counts too
        fall = Math.max(0, -Math.min(climb, this.climb) + clamp(ground - (this.last?.ground ?? 0), -10, 0));
        this.flying = false;
        if (flat) for (const axle of this.axles) Object.assign(axle, { height: 0, climb: 0, down: true });
      }
      this.climb = climb;
    } else {
      const together = front.down === rear.down;
      this.axles.forEach((axle, i) => {
        const pull = axle.height < JUMP || (thrown && together) ? GRAVITY : HEAVY;
        const free = axle.height + axle.climb - pull;
        axle.down = free <= floor[i];
        if (axle.down) {
          const rise = Math.min(floor[i] - axle.height, HARDEST_KICK);
          // Springs swallow a kerb; a ramp throws the whole car
          axle.climb = floor[i] < JUMP ? 0 : Math.min(rise, Math.max(HOP, thrown ? arcClimb * 1.4 : 0));
          axle.height += rise;
        } else {
          axle.climb -= pull;
          axle.height = free;
        }
      });
      if (front.down !== rear.down) {
        const [up, held] = front.down ? [rear, front] : [front, rear];
        up.climb = Math.min(up.climb, Math.max(0, held.climb) + HOP);
      }
    }

    if (!this.flying) {
      this.z = (front.height + rear.height) / 2;
      this.climb = this.z - before;
      if (!front.down && !rear.down && (thrown || !this.resting)) {
        this.climb = Math.min(this.climb, (front.climb + rear.climb) / 2);
        this.letGo(m, arcClimb);
      }
    }
    this.arc = m.z;

    const along = this.tiltX.value * cos + this.tiltY.value * sin, across = this.tiltY.value * cos - this.tiltX.value * sin;
    if (this.flying) {
      const at = { z: this.z, along, across: Math.tan(Math.atan(across) - this.bank.value) * Math.hypot(1, along) };
      this.resting = this.pushOut(m, cos, sin, at);
      if (this.resting) {
        this.gap += at.z - this.z;
        this.z = at.z;
        this.rest(at, had);
        const lean = Math.tan(this.bank.value - lieOf(at).roll);
        this.tiltX.value = at.along * cos - lean * sin;
        this.tiltY.value = at.along * sin + lean * cos;
        if (!thrown) {
          // It has come down on its bodywork
          fall = Math.max(0, -this.climb);
          this.flying = false;
        }
      }
      return { ground, fall, lie: lieOf(at) };
    }
    // Whichever tyres touch decide how it leans. On its bodywork it takes a moment to roll off, and tyres that nearly touch count a little
    const [a, b] = this.axles.map((axle, i) => (axle.down ? 1 : this.resting ? clamp(1 - (axle.height - floor[i]) / NEARLY, 0, 1) : 0));
    const lean = a + b > 0 ? (a * (under[1] - under[0]) + b * (under[3] - under[2])) / (a + b) / (TRACK_FRONT + TRACK_REAR) : across;
    const at = { z: this.z, along: (front.height - rear.height) / WHEELBASE, across: this.resting ? across + clamp(lean - across, -TOPPLE, TOPPLE) : lean };
    this.resting = this.pushOut(m, cos, sin, at);
    if (this.resting) {
      this.z = at.z;
      this.rest(at, had);
    }
    const slopeX = at.along * cos - at.across * sin, slopeY = at.along * sin + at.across * cos;
    this.tiltX.speed = clamp(slopeX - this.tiltX.value, -0.03, 0.03);
    this.tiltY.speed = clamp(slopeY - this.tiltY.value, -0.03, 0.03);
    this.tiltX.value = slopeX;
    this.tiltY.value = slopeY;
    this.bank.rest();
    return { ground, fall, lie: lieOf(at) };
  }

  /**
   * Bodywork does not go through timber. Every part that would is pushed out,
   * and the car rises and tips with it, as a solid thing does.
   */
  private pushOut(m: Motion, cos: number, sin: number, at: Floor) {
    if (!m.ground) return false;
    let pushed = false;
    // Tipping moves the parts about a little, so look again after it
    for (let look = 0; look < 3; look++) {
      const { pitch, roll } = lieOf(at), cp = Math.cos(pitch), cr = Math.cos(roll), skew = Math.sin(pitch) * Math.sin(roll);
      const ahead = (x: number, y: number) => x * cp + y * skew, aside = (y: number) => y * cr;
      TOUCHING.forEach(([x, y, give], i) => {
        const u = ahead(x, y), v = aside(y);
        spots[i] = m.ground!(m.x + u * cos - v * sin, m.y + u * sin + v * cos) - give;
      });
      let moved = false;
      // Always at the deepest spot: that gets it out with the least lifting
      for (let push = 0; push < 16; push++) {
        let deepest = 0.02, which = -1;
        TOUCHING.forEach(([x, y], i) => {
          const deep = spots[i] - (at.z + ahead(x, y) * at.along + aside(y) * at.across);
          if (deep > deepest) [deepest, which] = [deep, i];
        });
        if (which < 0) break;
        const [x, y] = TOUCHING[which], u = ahead(x, y), v = aside(y);
        const up = deepest / (1 + (u * u) / LONG + (v * v) / WIDE);
        at.z += up;
        at.along = clamp(at.along + (up * u) / LONG, -STEEPEST, STEEPEST);
        at.across = clamp(at.across + (up * v) / WIDE, -STEEPEST, STEEPEST);
        moved = true;
      }
      if (!moved) break;
      pushed = true;
    }
    return pushed;
  }

  /** The wheels go where the body was pushed, and only fall as fast as that lets them. */
  private rest({ z, along }: Floor, had: readonly number[]) {
    this.axles.forEach((axle, i) => {
      axle.height = z + along * WHEEL_AT[i * 2][0];
      axle.climb = Math.min(axle.height - had[i], Math.max(0, axle.climb));
    });
  }

  /** The last wheel leaves the ground. */
  private letGo(m: Motion, arcClimb: number) {
    this.flying = true;
    this.bounce = false;
    this.gap = this.z - m.z;
    this.gapSpeed = this.climb - arcClimb;
  }

  /**
   * In the air the floor follows the arc: nose up on the way up, down on the
   * way down, flat for the landing. It is tied to where the car is going, not
   * to where it points, so a spinning car turns through it like a coin.
   */
  private steerInAir(m: Motion, climb: number, yaw: number) {
    const pace = Math.hypot(m.vx, m.vy) || 1;
    const landing = climb < 0 ? clamp(1 - m.z / (-climb * 11 + 1), 0, 1) : 0;
    const slope = clamp((climb / Math.max(8, pace)) * 0.5, -0.24, 0.42) * (1 - landing) + 0.02 * landing;
    this.tiltX.pull((m.vx / pace) * slope, 0.13 + landing * 0.12, 1);
    this.tiltY.pull((m.vy / pace) * slope, 0.13 + landing * 0.12, 1);
    this.bank.pull(clamp(yaw * 2.6, -0.2, 0.2) * (1 - landing), 0.16, 0.9);
  }

  /** The pose `alpha` of the way from the last step to the next. */
  pose(alpha: number): Snapshot {
    const { before, now } = this;
    const mix = (key: 'z' | 'roll' | 'pitch' | 'heave' | 'steer' | 'spinFront' | 'spinRear' | 'flame') => lerp(before[key], now[key], alpha);
    return {
      z: mix('z'), roll: mix('roll'), pitch: mix('pitch'), heave: mix('heave'), steer: mix('steer'),
      spinFront: mix('spinFront'), spinRear: mix('spinRear'), blur: now.blur,
      brake: now.brake, flame: mix('flame'),
      lie: { pitch: lerp(before.lie.pitch, now.lie.pitch, alpha), roll: lerp(before.lie.roll, now.lie.roll, alpha) },
      ride: now.ride.map((h, i) => lerp(before.ride[i], h, alpha)) as Ride,
    };
  }
}
