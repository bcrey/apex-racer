// Gives a car weight. The physics moves a point; the rig works out what the
// body and wheels would be doing on top of it. It only ever watches: nothing
// here feeds back into how the car drives.
import { lerp, type DriveInput } from '../physics';
import { AXLE_FRONT, AXLE_REAR, TRACK_FRONT, TRACK_REAR, WHEEL_RADIUS, type CarPose } from './car';

/** What the rig needs to know about a car after each physics step. */
export type Motion = {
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

type Snapshot = Pick<CarPose, 'z' | 'lie' | 'roll' | 'pitch' | 'heave' | 'steer' | 'spinFront' | 'spinRear' | 'blur' | 'droop' | 'brake' | 'flame' | 'ride'>;
type Ride = [number, number, number, number];

const still = (): Snapshot => ({
  z: 0, lie: { pitch: 0, roll: 0 }, roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0.3, spinRear: 0.9, blur: 0, droop: 0, brake: 0, flame: 0, ride: [0, 0, 0, 0],
});

const WHEEL_AT = [[AXLE_FRONT, -TRACK_FRONT], [AXLE_FRONT, TRACK_FRONT], [AXLE_REAR, -TRACK_REAR], [AXLE_REAR, TRACK_REAR]] as const;
const WHEELBASE = AXLE_FRONT - AXLE_REAR;
const GRAVITY = 0.45;

export class CarRig {
  // How far the body is from sitting square on its wheels
  private readonly roll = new Spring();
  private readonly pitch = new Spring();
  private readonly heave = new Spring();
  private readonly steer = new Spring();
  private readonly droop = new Spring();
  /** Nose attitude in the air. */
  private readonly nose = new Spring();
  private last: { speed: number; angle: number; z: number; ground: number; pitch: number; roll: number } | null = null;
  private now = still();
  private before = still();
  private flame = 0;
  private phase = Math.random() * 100;
  /** Drawn height, and how fast it is changing. */
  private z = 0;
  private climb = 0;
  /** How sideways the car is going, in radians, signed like steering. */
  slip = 0;
  /** How rough the ride is right now, 0 to 1. */
  shake = 0;
  /** 1 with wheels on a kerb, easing off after. */
  kerb = 0;

  /** Forget everything: the car was picked up and put somewhere else. */
  reset() {
    for (const spring of [this.roll, this.pitch, this.heave, this.steer, this.droop, this.nose]) spring.rest();
    this.last = null;
    this.now = still();
    this.before = still();
    this.z = this.climb = this.shake = this.slip = this.kerb = 0;
  }

  /** A flame out of the exhaust, 0 to 1. */
  pop(strength: number) {
    this.flame = Math.max(this.flame, strength);
  }

  step(m: Motion) {
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const speed = m.vx * cos + m.vy * sin;
    const lateral = -m.vx * sin + m.vy * cos;
    const pace = Math.min(1, Math.abs(speed) / 19);

    // The ground under each wheel, and the plane they stand on
    const under = WHEEL_AT.map(([x, y]) => m.ground?.(m.x + x * cos - y * sin, m.y + x * sin + y * cos) ?? 0) as Ride;
    const ground = (under[0] + under[1] + under[2] + under[3]) / 4;
    const layPitch = Math.atan2((under[0] + under[1] - under[2] - under[3]) / 2, WHEELBASE);
    const layRoll = -Math.atan2((under[1] + under[3] - under[0] - under[2]) / 2, TRACK_FRONT + TRACK_REAR);

    const last = this.last ?? { speed, angle: m.angle, z: m.z, ground, pitch: layPitch, roll: layRoll };
    const push = clamp(speed - last.speed, -1.2, 1.2);
    let yaw = m.angle - last.angle;
    yaw -= Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;

    // Drawn height. The physics leaves the ground at the foot of a ramp; on
    // screen the car runs up it first and catches up with the real arc after
    // the lip. Coming off an edge slowly, it drops rather than snaps.
    const flying = m.z > 0 && ground < 0.5;
    const previous = this.z;
    if (flying) {
      this.z += (m.z - this.z) * (m.z > this.z ? 0.34 : 0.6);
      this.climb = this.z - previous;
    } else {
      this.climb -= GRAVITY;
      const rise = clamp(ground - this.z, 0, 16);
      this.z = Math.max(this.z + Math.min(0, this.climb), ground > this.z ? this.z + rise : ground);
      if (this.z <= ground + 0.01) this.climb = 0;
    }
    const airborne = this.z > ground + 1.2;
    const landed = !airborne && last.z > last.ground + 1.2;
    const fall = previous - this.z;

    const steering = m.input ? m.input.steer : clamp(yaw / 0.045, -1, 1);
    const braking = m.input ? m.input.brake : push < -0.35;
    const gas = m.input ? m.input.gas : push > -0.05 && speed > 1;
    this.slip = Math.abs(speed) + Math.abs(lateral) > 1.5 ? Math.atan2(lateral, Math.abs(speed) + 1.5) : 0;

    // The body keeps going where it was when the wheels hit something
    this.heave.value -= clamp(ground - last.ground, -2.4, 2.4);
    this.pitch.value -= clamp(layPitch - last.pitch, -0.1, 0.1);
    this.roll.value -= clamp(layRoll - last.roll, -0.12, 0.12);

    if (airborne) {
      this.roll.pull(0, 0.10, 0.8, 0.2);
      this.pitch.pull(0, 0.12, 0.9, 0.15);
      this.nose.pull(clamp(Math.atan2(this.climb, Math.max(6, Math.abs(speed))) * 0.62, -0.42, 0.5), 0.16, 1);
      this.heave.pull(1.5, 0.16, 0.7, 2.6);
      this.droop.pull(2.0, 0.3, 0.9);
      this.shake = 0;
      this.kerb = 0;
    } else {
      this.nose.value = layPitch;
      this.nose.speed = 0;
      if (landed) this.heave.speed -= clamp(fall * 0.22 + 0.7, 0.7, 2.6);
      // Leans away from the corner, squats on the gas, dives on the brakes
      this.roll.pull(clamp(lateral * 0.0195, -0.155, 0.155), 0.21, 0.42, 0.19);
      this.pitch.pull(clamp(push * 0.108, -0.08, 0.066), 0.23, 0.40, 0.11);
      this.droop.pull(0, 0.5, 0.9);
      // The surface comes up through the springs
      this.phase += pace * (m.onRoad ? 0.9 : 1.7);
      const onKerb = m.onRoad && Math.max(...under) - Math.min(...under) > 0.3;
      this.kerb += ((onKerb ? 1 : 0) - this.kerb) * 0.4;
      const rough = m.onRoad ? (onKerb ? 0.4 : 0.05) : 0.55;
      const bump = Math.sin(this.phase * 1.7) * 0.6 + Math.sin(this.phase * 3.1 + 1) * 0.4;
      this.heave.pull(bump * rough * pace - Math.abs(this.roll.value) * 1.5, 0.42, 0.32, 2.2);
      if (rough > 0.1) this.roll.speed += Math.sin(this.phase * 2.3) * 0.0035 * pace * rough * 2;
      this.shake = rough > 0.1 ? pace * rough * 2 : 0;
    }

    // The fronts go where the driver points them, then follow the slide:
    // opposite lock appears by itself once the tail is out
    const lock = 0.50 - 0.24 * pace;
    this.steer.pull(clamp(steering * lock + this.slip * 0.95, -0.62, 0.62), 0.34, 0.85);

    const roll = speed / WHEEL_RADIUS;
    const locked = braking && steering !== 0 && !gas && Math.abs(speed) > 2.5 && !airborne;
    const spinning = gas && !airborne ? Math.max(0, Math.abs(lateral) * 0.10 + (1 - pace) * 0.35 - 0.1) : 0;
    this.flame *= 0.72;

    const lie = airborne ? { pitch: this.nose.value, roll: 0 } : { pitch: layPitch, roll: layRoll };
    const ride = airborne ? [0, 0, 0, 0] : under.map((h, i) =>
      h - (ground + WHEEL_AT[i][0] * Math.sin(layPitch) - WHEEL_AT[i][1] * Math.sin(layRoll)));
    this.last = { speed, angle: m.angle, z: this.z, ground, pitch: layPitch, roll: layRoll };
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
      droop: this.droop.value,
      brake: braking ? 1 : 0,
      flame: this.flame,
    };
    return { airborne, landed, fall };
  }

  /** The pose `alpha` of the way from the last step to the next. */
  pose(alpha: number): Snapshot {
    const { before, now } = this;
    const mix = (key: 'z' | 'roll' | 'pitch' | 'heave' | 'steer' | 'spinFront' | 'spinRear' | 'droop' | 'flame') => lerp(before[key], now[key], alpha);
    return {
      z: mix('z'), roll: mix('roll'), pitch: mix('pitch'), heave: mix('heave'), steer: mix('steer'),
      spinFront: mix('spinFront'), spinRear: mix('spinRear'), blur: now.blur, droop: mix('droop'),
      brake: now.brake, flame: mix('flame'),
      lie: { pitch: lerp(before.lie.pitch, now.lie.pitch, alpha), roll: lerp(before.lie.roll, now.lie.roll, alpha) },
      ride: now.ride.map((h, i) => lerp(before.ride[i], h, alpha)) as Ride,
    };
  }
}
