// Gives a car weight. The physics moves a point; the rig works out what the
// body and wheels would be doing on top of it. It only ever watches: nothing
// here feeds back into how the car drives.
import { lerp, type DriveInput } from '../physics';
import type { CarPose } from './car';
import { WHEEL_RADIUS } from './car';

/** What the rig needs to know about a car after each physics step. */
export type Motion = {
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  /** Height off the ground. */
  z: number;
  /** Known for the local car, guessed for everyone else. */
  input?: DriveInput;
  onRoad: boolean;
  /** 0 to 1: how much of the car is riding a kerb. */
  kerb?: number;
};

type Spring = { value: number; speed: number };

/** One 60 Hz step of a damped spring. `rate` in radians per step, `damping` 1 for no overshoot. */
function pull(spring: Spring, target: number, rate: number, damping: number) {
  spring.speed += (target - spring.value) * rate * rate - spring.speed * 2 * damping * rate;
  spring.value += spring.speed;
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

type Snapshot = Pick<CarPose, 'roll' | 'pitch' | 'heave' | 'steer' | 'spinFront' | 'spinRear' | 'blur' | 'droop' | 'brake' | 'flame'>;

const STILL: Snapshot = { roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0.3, spinRear: 0.9, blur: 0, droop: 0, brake: 0, flame: 0 };

export class CarRig {
  private readonly roll: Spring = { value: 0, speed: 0 };
  private readonly pitch: Spring = { value: 0, speed: 0 };
  private readonly heave: Spring = { value: 0, speed: 0 };
  private readonly steer: Spring = { value: 0, speed: 0 };
  private readonly droop: Spring = { value: 0, speed: 0 };
  private last: { speed: number; angle: number; z: number } | null = null;
  private now: Snapshot = { ...STILL };
  private before: Snapshot = { ...STILL };
  private flame = 0;
  private bumpPhase = Math.random() * 100;
  /** How sideways the car is going, in radians, signed like steering. */
  slip = 0;

  /** Forget everything: the car was picked up and put somewhere else. */
  reset() {
    for (const spring of [this.roll, this.pitch, this.heave, this.steer, this.droop]) spring.value = spring.speed = 0;
    this.last = null;
    this.now = { ...STILL };
    this.before = { ...STILL };
  }

  /** A flame out of the exhaust, 0 to 1. */
  pop(strength: number) {
    this.flame = Math.max(this.flame, strength);
  }

  step(m: Motion) {
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const speed = m.vx * cos + m.vy * sin;
    const lateral = -m.vx * sin + m.vy * cos;
    const last = this.last ?? { speed, angle: m.angle, z: m.z };
    const push = clamp(speed - last.speed, -1.2, 1.2);
    let yaw = m.angle - last.angle;
    yaw -= Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
    const airborne = m.z > 0;
    const landed = !airborne && last.z > 0;
    const drop = last.z - m.z;
    this.last = { speed, angle: m.angle, z: m.z };

    const steering = m.input ? m.input.steer : clamp(yaw / 0.045, -1, 1);
    const braking = m.input ? m.input.brake : push < -0.35;
    const gas = m.input ? m.input.gas : push > -0.05 && speed > 1;
    const pace = Math.min(1, Math.abs(speed) / 19);

    this.slip = Math.abs(speed) + Math.abs(lateral) > 1.5 ? Math.atan2(lateral, Math.abs(speed) + 1.5) : 0;

    if (airborne) {
      // Nose follows the arc of the jump a little; the body hangs level
      pull(this.roll, 0, 0.10, 0.8);
      pull(this.pitch, clamp((m.z - last.z) * 0.012, -0.12, 0.10), 0.09, 0.9);
      pull(this.heave, 1.5, 0.16, 0.7);
      pull(this.droop, 2.0, 0.3, 0.9);
    } else {
      if (landed) this.heave.speed -= Math.min(2.4, Math.max(0, drop) * 0.22 + 0.7);
      // Leans the way it slides, squats on the gas, dives on the brakes
      pull(this.roll, clamp(lateral * 0.0185, -0.15, 0.15), 0.21, 0.42);
      pull(this.pitch, clamp(push * 0.105, -0.075, 0.062), 0.23, 0.40);
      pull(this.droop, 0, 0.5, 0.9);
      // The surface comes up through the springs
      this.bumpPhase += pace * (m.onRoad ? 0.9 : 1.7);
      const rough = m.onRoad ? 0.05 + (m.kerb ?? 0) * 0.62 : 0.55;
      const bump = Math.sin(this.bumpPhase * 1.7) * 0.6 + Math.sin(this.bumpPhase * 3.1 + 1) * 0.4;
      pull(this.heave, bump * rough * pace - Math.abs(this.roll.value) * 1.5, 0.42, 0.32);
      this.heave.value = Math.max(-1.7, this.heave.value);
      if (!m.onRoad || m.kerb) this.roll.speed += Math.sin(this.bumpPhase * 2.3) * 0.0035 * pace * (m.onRoad ? m.kerb ?? 0 : 1);
    }

    // The fronts go where the driver points them, then follow the slide:
    // opposite lock appears by itself once the tail is out
    const lock = 0.50 - 0.24 * pace;
    pull(this.steer, clamp(steering * lock + this.slip * 0.95, -0.62, 0.62), 0.34, 0.85);

    const roll = speed / WHEEL_RADIUS;
    const locked = braking && steering !== 0 && !gas && Math.abs(speed) > 2.5 && !airborne;
    const spinning = gas && !airborne ? Math.max(0, Math.abs(lateral) * 0.10 + (1 - pace) * 0.35 - 0.1) : 0;
    this.flame *= 0.72;

    this.before = this.now;
    this.now = {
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
  }

  /** The pose `alpha` of the way from the last step to the next. */
  pose(alpha: number): Snapshot {
    const { before, now } = this;
    const mix = (key: keyof Snapshot) => lerp(before[key], now[key], alpha);
    return {
      roll: mix('roll'), pitch: mix('pitch'), heave: mix('heave'), steer: mix('steer'),
      spinFront: mix('spinFront'), spinRear: mix('spinRear'), blur: now.blur, droop: mix('droop'),
      brake: now.brake, flame: mix('flame'),
    };
  }
}
