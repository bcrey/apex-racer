// What a car does to the world around it: rubber and ruts, smoke, dust, turf,
// sparks and splashes. Watches the same motion as the rig, and like the rig it
// changes nothing about how the car drives.
import { AXLE_FRONT, AXLE_REAR, TRACK_FRONT, TRACK_REAR } from './car';
import { chipInk, type Chips } from './chips';
import { MARK, type Rubber } from './rubber';
import type { Motion } from './rig';
import type { Smoke } from './smoke';

export type Surface = 'road' | 'grass' | 'sand' | 'water';

export type Stage = { rubber: Rubber; smoke: Smoke; chips: Chips };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const jitter = (by: number) => (Math.random() - 0.5) * by;

const WHEELS = [
  { x: AXLE_FRONT, y: -TRACK_FRONT, front: true, half: 1.9 },
  { x: AXLE_FRONT, y: TRACK_FRONT, front: true, half: 1.9 },
  { x: AXLE_REAR, y: -TRACK_REAR, front: false, half: 2.4 },
  { x: AXLE_REAR, y: TRACK_REAR, front: false, half: 2.4 },
] as const;

export class CarEffects {
  private wasAirborne = false;
  private owed = 0;
  private heat = 0;

  constructor(private readonly id: string, private readonly stage: Stage) {}

  /** Lifts all four pens, for a car that was picked up and moved. */
  lift() {
    WHEELS.forEach((_, i) => this.stage.rubber.mark(`${this.id}${i}`, 0, 0, 0, 0, MARK.rubber));
  }

  /** After each physics step. `drive` is how sure we are of the pedals: 1 for the local car. */
  step(m: Motion, surface: Surface, fall: number) {
    const { rubber, smoke, chips } = this.stage;
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const speed = m.vx * cos + m.vy * sin;
    const lateral = -m.vx * sin + m.vy * cos;
    const pace = Math.hypot(m.vx, m.vy);
    const airborne = m.z > 0;
    if (airborne) {
      if (!this.wasAirborne) this.lift();
      this.wasAirborne = true;
      return;
    }
    if (this.wasAirborne) this.touchDown(m, fall);
    this.wasAirborne = false;

    const steer = m.input?.steer ?? 0;
    const gas = m.input?.gas ?? false;
    const brake = m.input?.brake ?? false;
    const slide = Math.abs(lateral);
    const handbrake = brake && steer !== 0 && Math.abs(speed) > 2.5;
    const spinning = gas && !brake ? clamp01(1 - pace / 7.5) : 0;
    const locked = brake && !handbrake ? clamp01((pace - 5) / 9) : 0;

    if (surface === 'road') {
      const rear = clamp01((slide - (handbrake ? 0.8 : 2.0)) / 5.5) + (handbrake ? 0.30 : 0) + spinning * 0.85 + locked * 0.35;
      const front = clamp01((slide - 5) / 9) * 0.6 + locked * 0.7;
      WHEELS.forEach((w, i) => {
        rubber.mark(`${this.id}${i}`, m.x + w.x * cos - w.y * sin, m.y + w.x * sin + w.y * cos, clamp01(w.front ? front : rear), w.half, MARK.rubber);
      });
      const burn = clamp01((slide - 3.4) / 6) * (handbrake ? 1.2 : 0.85) + spinning * 0.8 + locked * 0.2;
      // Tyres take a moment to heat up, and a moment to stop smoking
      this.heat += (clamp01(burn) - this.heat) * (burn > this.heat ? 0.16 : 0.10);
      if (this.heat > 0.10) this.smoke(m, cos, sin, this.heat, pace);
      return;
    }

    const kind = surface === 'sand' ? MARK.sand : MARK.grass;
    const dig = surface === 'water' ? 0 : clamp01(pace / 3.2) * 0.85;
    WHEELS.forEach((w, i) => {
      rubber.mark(`${this.id}${i}`, m.x + w.x * cos - w.y * sin, m.y + w.x * sin + w.y * cos, dig * (w.front ? 0.6 : 1), w.half + 0.4, kind);
    });
    if (pace < 1.2) return;
    const hard = clamp01(pace / 9);
    for (const w of WHEELS) {
      if (w.front && pace < 7) continue;
      const x = m.x + w.x * cos - w.y * sin, y = m.y + w.x * sin + w.y * cos;
      const amount = surface === 'water' ? 1.1 : 0.22 + hard * 1.2;
      for (let n = amount; Math.random() < n; n--) {
        const throwBack = 0.25 + Math.random() * 0.35;
        chips.add({
          x: x + jitter(4), y: y + jitter(4), z: 1.5,
          vx: m.vx * (0.4 - throwBack * 0.5) + jitter(1.8), vy: m.vy * (0.4 - throwBack * 0.5) + jitter(1.8), vz: 0.9 + Math.random() * (1.3 + hard * 2.2),
          size: surface === 'sand' ? 0.6 + Math.random() * 1.1 : 0.8 + Math.random() * 1.5,
          stretch: 1 + Math.random() * 0.8,
          ink: surface === 'water' ? [0.98, 0.95, 0.86] : surface === 'sand' ? chipInk.stone() : chipInk.turf(),
          life: 34 + Math.random() * 40,
        });
      }
      if (surface !== 'water' && Math.random() < 0.18 + hard * 0.8) {
        smoke.puff({ x, y, vx: m.vx * 0.28 + jitter(0.8), vy: m.vy * 0.28 + jitter(0.8), size: 0.72 + hard * 0.35, dense: (surface === 'sand' ? 0.42 : 0.20) * (0.5 + hard), dust: 1, life: 0.72, rise: 0.12 });
      }
      if (surface === 'water' && Math.random() < 0.5) smoke.puff({ x, y, vx: m.vx * 0.3, vy: m.vy * 0.3, size: 0.5, dense: 0.3, life: 0.4 });
    }
  }

  private smoke(m: Motion, cos: number, sin: number, burn: number, pace: number) {
    // Thick enough to follow the wheels without gaps at any speed
    this.owed += 0.7 + burn * 1.3 + (pace / 19) * 1.1;
    while (this.owed > 0) {
      this.owed--;
      const side = Math.random() < 0.5 ? -1 : 1;
      const late = Math.random();
      const x = m.x + AXLE_REAR * cos - side * TRACK_REAR * sin - m.vx * (1 - late);
      const y = m.y + AXLE_REAR * sin + side * TRACK_REAR * cos - m.vy * (1 - late);
      const carry = 0.13 + Math.random() * 0.13;
      this.stage.smoke.puff({
        x: x + jitter(3), y: y + jitter(3), vx: m.vx * carry + jitter(0.9), vy: m.vy * carry + jitter(0.9),
        size: 0.75 + burn * 0.42, dense: 0.13 + burn * 0.50, life: 0.55 + burn * 0.9, late,
      });
    }
  }

  private touchDown(m: Motion, fall: number) {
    const { smoke, chips } = this.stage;
    const hard = clamp01(fall / 12);
    const count = 14 + Math.round(hard * 18);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + jitter(0.3);
      const out = 1.6 + hard * 3.4 + Math.random();
      smoke.puff({ x: m.x + Math.cos(a) * 14, y: m.y + Math.sin(a) * 12, vx: m.vx * 0.35 + Math.cos(a) * out, vy: m.vy * 0.35 + Math.sin(a) * out, size: 0.7 + hard * 0.4, dense: 0.24 + hard * 0.25, dust: 0.45, life: 0.55, rise: 0.08 });
    }
    // The floor kisses the tarmac
    for (let i = 0; i < hard * 26; i++) {
      const a = Math.atan2(m.vy, m.vx) + Math.PI + jitter(1.3);
      const v = 2 + Math.random() * 5;
      chips.add({ x: m.x + jitter(22), y: m.y + jitter(16), z: 1.5, vx: m.vx * 0.7 + Math.cos(a) * v, vy: m.vy * 0.7 + Math.sin(a) * v, vz: 1 + Math.random() * 2.2, size: 0.55, stretch: 5, ink: chipInk.spark(), glow: 1, life: 12 + Math.random() * 16, heavy: 0.14, bounce: 0.5 });
    }
  }

  /** The end of the car: a bang, a column of smoke and a rain of parts. */
  explode(x: number, y: number) {
    const { smoke, chips } = this.stage;
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, out = Math.random() ** 0.6;
      smoke.puff({ x: x + Math.cos(a) * 18 * out, y: y + Math.sin(a) * 18 * out, z: 4 + Math.random() * 14, vx: Math.cos(a) * out * 6, vy: Math.sin(a) * out * 6, size: 0.9 + Math.random() * 0.8, dense: 0.55, dust: Math.random() < 0.3 ? 0.8 : 0, life: 1.2 + Math.random() * 1.2, rise: 0.5 });
    }
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 7;
      chips.add({ x, y, z: 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 2 + Math.random() * 6, size: 1.2 + Math.random() * 2.6, stretch: 1 + Math.random(), ink: chipInk.paper(), life: 90 + Math.random() * 90 });
    }
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 8;
      chips.add({ x, y, z: 7, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 1 + Math.random() * 4, size: 0.8 + Math.random() * 1.6, stretch: 3.4, ink: chipInk.spark(), glow: 1, life: 14 + Math.random() * 22, heavy: 0.12, bounce: 0.5 });
    }
  }

  /** Unburnt fuel going off in the pipes. */
  flame(m: Motion, strength: number) {
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const x = m.x - 25 * cos, y = m.y - 25 * sin;
    for (const [size, stretch, ink] of [[2.6, 2.7, [0.95, 0.34, 0.16]], [1.7, 2.4, [1, 0.72, 0.26]], [0.9, 2.2, [1, 0.95, 0.76]]] as const) {
      this.stage.chips.add({ x, y, z: m.z + 5, vx: m.vx - cos * 2.4, vy: m.vy - sin * 2.4, vz: 0.1, size: size * (0.7 + strength * 0.6), stretch, ink, glow: 1, life: 4 + strength * 3, heavy: 0, drag: 0.9 });
    }
  }
}
