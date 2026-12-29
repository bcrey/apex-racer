// What a car does to the world around it: rubber and ruts, smoke, dust, turf,
// sparks and splashes. Watches the same motion as the rig, and like the rig it
// changes nothing about how the car drives.
import { AXLE_FRONT, AXLE_REAR, TRACK_FRONT, TRACK_REAR } from './car';
import { chipInk, type Chips } from './chips';
import type { Rgb } from './look';
import type { Knock } from './loose';
import { MARK, type Rubber } from './rubber';
import type { Motion } from './rig';
import type { Smoke } from './smoke';

export type Surface = 'road' | 'grass' | 'sand' | 'water';

export type Stage = { rubber: Rubber; smoke: Smoke; chips: Chips };

/** Where the rig put the car: off the ground or on it, how hard it came down, how high it is drawn, and how hard it ran into the foot of a jump. */
export type Contact = { airborne: boolean; landed: boolean; fall: number; height: number; jolt: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const jitter = (by: number) => (Math.random() - 0.5) * by;
const FOAM = { ink: [0.98, 0.95, 0.86] as Rgb, glow: -1 };
/** Foam that lies on the water. */
const CREST = { ...FOAM, z: 0.5, vz: 0, heavy: 0, tumble: 0, roll: 0, spin: 0 };
const STREAK: Rgb = [0.93, 0.87, 0.82];

/** Bits that come off, for a hard hit. */
const SPLINTERS = { tyre: 3, box: 9, pole: 5, panel: 9, heavy: 9 } as const;

const WHEELS = [
  { x: AXLE_FRONT, y: -TRACK_FRONT, front: true, half: 1.9 },
  { x: AXLE_FRONT, y: TRACK_FRONT, front: true, half: 1.9 },
  { x: AXLE_REAR, y: -TRACK_REAR, front: false, half: 2.4 },
  { x: AXLE_REAR, y: TRACK_REAR, front: false, half: 2.4 },
] as const;

export class CarEffects {
  private wasAirborne = false;
  /** Steps of scrubbing left while the tyres come up to speed after a landing, and how hard. */
  private chirp = 0;
  private bite = 0;
  private owed = 0;
  /** Steps since it was last in the water. */
  private dry = 0;
  private heat = 0;

  constructor(private readonly id: string, private readonly stage: Stage) {}

  /** Lifts all four pens, for a car that was picked up and moved. */
  lift() {
    WHEELS.forEach((_, i) => this.stage.rubber.mark(`${this.id}${i}`, 0, 0, 0, 0, MARK.rubber));
  }

  /** After each physics step. `drive` is how sure we are of the pedals: 1 for the local car. */
  step(m: Motion, surface: Surface, { airborne, landed, fall, height, jolt }: Contact) {
    const { rubber, smoke, chips } = this.stage;
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const speed = m.vx * cos + m.vy * sin;
    const lateral = -m.vx * sin + m.vy * cos;
    const pace = Math.hypot(m.vx, m.vy);
    if (airborne) {
      if (!this.wasAirborne) this.takeOff(m, height);
      this.wasAirborne = true;
      return;
    }
    const wet = surface === 'water';
    if (wet && (landed || this.dry > 20)) this.plunge(m, cos, sin, clamp01((landed ? fall * 0.16 : 0) + (pace - 1) / 11));
    else if (landed) this.touchDown(m, fall, height);
    this.dry = wet ? 0 : this.dry + 1;
    this.wasAirborne = false;
    if (jolt > 0 && !wet) this.runUp(m, jolt, height);
    // Marks are left on the ground, not on the timber above it
    if (height > 3) this.lift();

    const steer = m.input?.steer ?? 0;
    const gas = m.input?.gas ?? false;
    const brake = m.input?.brake ?? false;
    const slide = Math.abs(lateral);
    const handbrake = brake && steer !== 0 && Math.abs(speed) > 2.5;
    const spinning = gas && !brake && !m.reverse ? clamp01(1.15 - pace / 10.5) : 0;
    const locked = brake && !handbrake ? clamp01((pace - 5) / 9) : 0;

    if (surface === 'road') {
      const chirp = this.chirp > 0 ? this.bite * Math.min(1, this.chirp / 4) : 0;
      this.chirp--;
      const rear = clamp01((slide - (handbrake ? 0.8 : 2.0)) / 5.5) + (handbrake ? 0.30 : 0) + spinning * 0.85 + locked * 0.35 + chirp;
      const front = clamp01((slide - 5) / 9) * 0.6 + locked * 0.7 + chirp;
      if (height <= 3) WHEELS.forEach((w, i) => {
        rubber.mark(`${this.id}${i}`, m.x + w.x * cos - w.y * sin, m.y + w.x * sin + w.y * cos, clamp01(w.front ? front : rear), w.half, MARK.rubber);
      });
      // The handbrake answers at once; the plume grows with the angle
      const bite = handbrake ? 0.44 * clamp01((pace - 3) / 8) : 0;
      const burn = bite + clamp01((slide - 3.4) / 6) * (handbrake ? 1.0 : 0.85) + spinning * 0.8 + locked * 0.2;
      // Tyres take a moment to heat up, and longer to stop smoking
      this.heat += (clamp01(burn) - this.heat) * (burn > this.heat ? 0.36 : 0.09);
      if (this.heat > 0.10) this.smoke(m, cos, sin, this.heat, pace, height);
      else if (pace > 16.8) this.rush(m, cos, sin, clamp01((pace - 16.8) / 2.2), height);
      return;
    }

    if (wet) return this.wade(m, cos, sin, pace);

    const kind = surface === 'sand' ? MARK.sand : MARK.grass;
    const dig = clamp01(pace / 3.2) * 0.85;
    WHEELS.forEach((w, i) => {
      rubber.mark(`${this.id}${i}`, m.x + w.x * cos - w.y * sin, m.y + w.x * sin + w.y * cos, dig * (w.front ? 0.6 : 1), w.half + 0.4, kind);
    });
    if (pace < 1.2) return;
    const hard = clamp01(pace / 9);
    for (const w of WHEELS) {
      if (w.front && pace < 7) continue;
      const x = m.x + w.x * cos - w.y * sin, y = m.y + w.x * sin + w.y * cos;
      const amount = 0.22 + hard * 1.2;
      for (let n = amount; Math.random() < n; n--) {
        const throwBack = 0.25 + Math.random() * 0.35;
        chips.add({
          x: x + jitter(4), y: y + jitter(4), z: 1.5,
          vx: m.vx * (0.4 - throwBack * 0.5) + jitter(1.8), vy: m.vy * (0.4 - throwBack * 0.5) + jitter(1.8), vz: 0.9 + Math.random() * (1.3 + hard * 2.2),
          size: surface === 'sand' ? 0.6 + Math.random() * 1.1 : 0.8 + Math.random() * 1.5,
          stretch: 1 + Math.random() * 0.8,
          ink: surface === 'sand' ? chipInk.stone() : chipInk.turf(),
          life: 34 + Math.random() * 40,
        });
      }
      if (Math.random() < 0.18 + hard * 0.8) {
        const loose = surface === 'sand' ? 1 : 0.62;
        smoke.puff({ x, y, vx: m.vx * 0.28 + jitter(0.8), vy: m.vy * 0.28 + jitter(0.8), size: (0.5 + hard * 0.42) * loose, dense: (0.3 + hard * 0.6) * loose, dust: 1, life: (0.34 + hard * 0.36) * loose, rise: 0.12 });
      }
    }
  }

  /** Through the shallows: a wave peels off either side of the nose, the tail churns, and the wheels throw drops. */
  private wade(m: Motion, cos: number, sin: number, pace: number) {
    this.lift();
    const push = clamp01(pace / 2.6);
    if (push < 0.15) return;
    const { chips } = this.stage;
    const at = (ahead: number, aside: number) => ({ x: m.x + ahead * cos - aside * sin, y: m.y + ahead * sin + aside * cos });
    for (const side of [-1, 1]) {
      // Brush strokes, like the crests out at sea: long ones for the wave, dabs where the tail stirs it up
      const out = (0.5 + Math.random() * 0.2) * push * side;
      if (Math.random() < 0.6 * push) chips.add({ ...CREST, ...at(18 + jitter(5), side * 12), vx: -sin * out, vy: cos * out, turn: m.angle - side * 0.32 + jitter(0.2), size: 0.55 + Math.random() * 0.35, stretch: 5 + Math.random() * 5, life: 60 + Math.random() * 30, drag: 0.99 });
      if (Math.random() < 0.5 * push) chips.add({ ...CREST, ...at(-25 + jitter(6), jitter(22)), vx: m.vx * 0.12 + jitter(0.3), vy: m.vy * 0.12 + jitter(0.3), turn: m.angle + jitter(1.2), spin: jitter(0.02), size: 0.7 + Math.random() * 0.9, stretch: 1.6 + Math.random() * 1.6, life: 34 + Math.random() * 34, drag: 0.97 });
      for (let n = 0.35 * push + clamp01(pace / 9) * 4; Math.random() < n; n--) {
        const spray = side * (0.4 + Math.random() * 1.0);
        chips.add({ ...at(16 + jitter(6), side * 12), z: 1, vx: m.vx * 0.5 - sin * spray, vy: m.vy * 0.5 + cos * spray, vz: 0.7 + Math.random() * (1.0 + pace * 0.25), size: 0.4 + Math.random() * 0.5, ...FOAM, life: 14 + Math.random() * 12 });
      }
    }
  }

  /** Off the quay and in: a sheet of water goes up round the nose, and leaves a ring of foam. */
  private plunge(m: Motion, cos: number, sin: number, hard: number) {
    if (hard <= 0) return;
    const { chips, smoke } = this.stage;
    /** Somewhere on the edge of the car, and which way is out from there. */
    const edge = () => {
      const a = Math.random() * Math.PI * 2, ahead = 6 + Math.cos(a) * 21, aside = Math.sin(a) * 14;
      return { x: m.x + ahead * cos - aside * sin, y: m.y + ahead * sin + aside * cos, way: a + m.angle };
    };
    for (let i = 0; i < 10 + hard * 90; i++) {
      const { x, y, way } = edge(), out = 0.4 + Math.random() * (0.8 + hard * 2.8), along = 0.25 + Math.random() * 0.45;
      chips.add({ ...FOAM, x, y, vx: m.vx * along + Math.cos(way) * out, vy: m.vy * along + Math.sin(way) * out, vz: 0.8 + Math.random() * (1.2 + hard * 4.4), size: 0.4 + Math.random() ** 2 * (0.7 + hard * 1.1), life: 16 + Math.random() * 28 });
    }
    for (let i = 0; i < 3 + hard * 12; i++) {
      const { x, y, way } = edge(), out = 0.5 + Math.random() * (0.6 + hard * 1.4);
      smoke.puff({ x, y, vx: m.vx * 0.3 + Math.cos(way) * out, vy: m.vy * 0.3 + Math.sin(way) * out, size: 0.34 + hard * 0.3, dense: 0.5 + hard * 0.5, late: 0, life: 0.16 + hard * 0.16, rise: 0.25 });
    }
    for (let i = 0; i < 8 + hard * 26; i++) {
      const { x, y, way } = edge(), out = 0.4 + Math.random() * (0.6 + hard * 1.2);
      chips.add({ ...CREST, x, y, vx: m.vx * 0.12 + Math.cos(way) * out, vy: m.vy * 0.12 + Math.sin(way) * out, turn: way + Math.PI / 2 + jitter(0.5), size: 0.7 + Math.random() * 0.9, stretch: 3 + Math.random() * 6, life: 50 + Math.random() * 50, drag: 0.95 });
    }
  }

  /** Two things meet in the water: drops go up between them, and foam is left where they were. */
  private splash(x: number, y: number, vx: number, vy: number, hard: number) {
    const { chips } = this.stage;
    for (let i = 0; i < 6 + hard * 34; i++) {
      const along = 0.1 + Math.random() * 0.6;
      chips.add({ x: x + jitter(18), y: y + jitter(18), z: 1, vx: vx * along + jitter(3.4), vy: vy * along + jitter(3.4), vz: 1 + Math.random() * (1.4 + hard * 3.6), size: 0.45 + Math.random() * 0.75, ...FOAM, life: 16 + Math.random() * 20 });
    }
    for (let i = 0; i < 3 + hard * 9; i++) {
      const a = Math.random() * Math.PI * 2, out = 0.4 + Math.random() * (0.6 + hard * 1.6);
      chips.add({ ...CREST, x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 10, vx: vx * 0.2 + Math.cos(a) * out, vy: vy * 0.2 + Math.sin(a) * out, turn: a + Math.PI / 2 + jitter(0.7), size: 0.6 + Math.random() * 0.7, stretch: 3 + Math.random() * 5, life: 40 + Math.random() * 34, drag: 0.95 });
    }
  }

  /** Flat out: the air tears into thin strokes off the tips of the wing, and grit lifts off the road behind. */
  private rush(m: Motion, cos: number, sin: number, share: number, z: number) {
    const { chips } = this.stage;
    for (const side of [-1, 1]) {
      if (Math.random() > 0.34 * share) continue;
      const size = 0.34 + Math.random() * 0.22, stretch = 32 + Math.random() * 34;
      const out = side * (11.5 + Math.random() * 3), back = -26 - size * stretch - Math.random() * 8;
      chips.add({
        x: m.x + back * cos - out * sin, y: m.y + back * sin + out * cos, z: z + 9 + Math.random() * 6, vx: m.vx * 0.22, vy: m.vy * 0.22, vz: 0, heavy: 0, drag: 0.97, spin: 0, roll: 0,
        size, stretch, ink: STREAK, life: 9 + Math.random() * 7, glow: 0.01,
      });
    }
    if (Math.random() < 0.5 * share) {
      const out = jitter(26);
      chips.add({ x: m.x - 26 * cos - out * sin, y: m.y - 26 * sin + out * cos, z: z + 1, vx: m.vx * 0.45 + jitter(1.5), vy: m.vy * 0.45 + jitter(1.5), vz: 0.5 + Math.random() * 1.1, size: 0.35 + Math.random() * 0.4, ink: chipInk.stone(), life: 16 + Math.random() * 18 });
    }
  }

  private smoke(m: Motion, cos: number, sin: number, burn: number, pace: number, z: number) {
    const trail = { x: m.vx * 0.5, y: m.vy * 0.5 };
    const { smoke } = this.stage;
    for (const side of [-1, 1]) {
      // One puff from each rear tyre every step, drawn out over the way it went: the roots of the plume
      const x = m.x + AXLE_REAR * cos - side * TRACK_REAR * sin, y = m.y + AXLE_REAR * sin + side * TRACK_REAR * cos;
      const carry = 0.10 + Math.random() * 0.12;
      smoke.puff({
        x: x - trail.x + jitter(2), y: y - trail.y + jitter(2), z, vx: m.vx * carry + jitter(0.6), vy: m.vy * carry + jitter(0.6),
        size: 0.52 + burn * 0.26, dense: 0.25 + burn * 0.6, life: 0.5 + burn * 0.6, trail,
      });
      // Then the big ones, that billow up behind and roll on the way the car was going
      this.owed += (0.10 + burn * 0.34) * (0.4 + pace / 19);
      if (this.owed < 1) continue;
      this.owed--;
      const late = Math.random(), throwOn = 0.16 + Math.random() * 0.22;
      smoke.puff({
        x: x - m.vx * (1 - late) + jitter(9), y: y - m.vy * (1 - late) + jitter(9), z: z + 3, vx: m.vx * throwOn + jitter(1.2), vy: m.vy * throwOn + jitter(1.2),
        size: 0.85 + burn * 0.45, dense: 0.35 + burn * 0.65, life: 0.6 + burn * 0.6, late, rise: 0.22,
      });
    }
  }

  /** The tyres bite again after a great slide: one last cloud off both of them. */
  flourish(m: Motion) {
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    for (const side of [-1, 1]) {
      const x = m.x + AXLE_REAR * cos - side * TRACK_REAR * sin, y = m.y + AXLE_REAR * sin + side * TRACK_REAR * cos;
      for (let i = 0; i < 5; i++) {
        const back = i / 5;
        this.stage.smoke.puff({
          x: x - m.vx * back + jitter(4), y: y - m.vy * back + jitter(4), z: 2, vx: m.vx * 0.3 - side * sin * 1.3 + jitter(0.8), vy: m.vy * 0.3 + side * cos * 1.3 + jitter(0.8),
          size: 0.9 + Math.random() * 0.4, dense: 0.8, life: 0.8 + Math.random() * 0.3, rise: 0.2,
        });
      }
    }
  }

  /** The front tyres hit the foot of a jump, and the dust that lay along its edge jumps. */
  private runUp(m: Motion, hard: number, height: number) {
    const { smoke, chips } = this.stage;
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    const at = (across: number) => ({ x: m.x + AXLE_FRONT * cos - across * sin, y: m.y + AXLE_FRONT * sin + across * cos });
    const count = 8 + Math.round(hard * 26);
    for (let i = 0; i < count; i++) {
      const across = ((i + Math.random()) / count - 0.5) * 34, out = across * (0.05 + hard * 0.13) + jitter(0.8), along = 0.06 + Math.random() * 0.2;
      smoke.puff({ ...at(across), z: height + 0.5, vx: m.vx * along - sin * out, vy: m.vy * along + cos * out, size: 0.30 + hard * 0.22, dense: 0.13 + hard * 0.20, dust: 0.9, life: 0.28 + hard * 0.2, rise: 0.05 });
    }
    for (let i = 0; i < hard * 14; i++) {
      const across = jitter(26), out = across * 0.16 + jitter(1.6), along = 0.4 + Math.random() * 0.4;
      chips.add({ ...at(across), z: height + 1, vx: m.vx * along - sin * out, vy: m.vy * along + cos * out, vz: 1 + Math.random() * 2.4, size: 0.4 + Math.random() * 0.5, stretch: 1.6, ink: chipInk.stone(), life: 26 + Math.random() * 20 });
    }
  }

  /** The wheels let go. Off a ramp they take some of the dust and a few splinters with them. */
  private takeOff(m: Motion, height: number) {
    this.lift();
    this.chirp = 0;
    const pace = clamp01(Math.hypot(m.vx, m.vy) / 19);
    if (height < 25 || pace < 0.2) return;
    const { smoke, chips } = this.stage;
    for (let i = 0; i < 16; i++) {
      const back = Math.random();
      smoke.puff({ x: m.x - m.vx * (0.4 + back * 1.6) + jitter(26), y: m.y - m.vy * (0.4 + back * 1.6) + jitter(26), z: height - 8 * back, vx: m.vx * 0.3 * (1 - back) + jitter(1), vy: m.vy * 0.3 * (1 - back) + jitter(1), size: 0.35 + pace * 0.25, dense: 0.07 + pace * 0.05, dust: 1, life: 0.5, rise: 0.05 });
    }
    for (let i = 0; i < 4 + pace * 8; i++) {
      chips.add({ x: m.x - m.vx * 0.8 + jitter(22), y: m.y - m.vy * 0.8 + jitter(22), z: height - 4, vx: m.vx * (0.35 + Math.random() * 0.4) + jitter(2.4), vy: m.vy * (0.35 + Math.random() * 0.4) + jitter(2.4), vz: 1 + Math.random() * 3.4, size: 0.5 + Math.random() * 0.8, stretch: 1.4 + Math.random() * 1.6, ink: chipInk.stone(), life: 34 + Math.random() * 26 });
    }
  }

  /** All that weight arriving at once: dust driven out in a ring, four tyres chirping, grit, and sparks if the floor hits. */
  private touchDown(m: Motion, fall: number, height: number) {
    const { rubber, smoke, chips } = this.stage;
    const hard = clamp01(fall / 12);
    const cos = Math.cos(m.angle), sin = Math.sin(m.angle);
    this.chirp = 4 + Math.round(hard * 6);
    this.bite = 0.35 + hard * 0.75;
    if (hard < 0.12) return;

    // Each tyre is dragged up to speed: a dab of rubber and a puff, even if the car bounces off again at once
    WHEELS.forEach((w, i) => {
      const x = m.x + w.x * cos - w.y * sin, y = m.y + w.x * sin + w.y * cos;
      if (height <= 3) {
        const drag = 0.9 + hard * 1.3;
        rubber.mark(`${this.id}${i}`, x - m.vx * drag, y - m.vy * drag, 0.3, w.half, MARK.rubber);
        rubber.mark(`${this.id}${i}`, x - m.vx * drag * 0.6, y - m.vy * drag * 0.6, this.bite, w.half * 1.15, MARK.rubber);
        rubber.mark(`${this.id}${i}`, x, y, this.bite * 0.8, w.half, MARK.rubber);
      }
      for (let n = 0; n < 1 + hard * 3; n++) {
        smoke.puff({ x: x + jitter(3), y: y + jitter(3), z: height, vx: m.vx * (0.1 + Math.random() * 0.25) + jitter(1), vy: m.vy * (0.1 + Math.random() * 0.25) + jitter(1), size: 0.6 + hard * 0.3, dense: 0.26 + hard * 0.3, life: 0.5 + hard * 0.4 });
      }
    });

    // Dust driven out from under the car, low and fast, with a clean front
    const count = 16 + Math.round(hard * 52);
    const [a3, a7] = [Math.random() * 6.28, Math.random() * 6.28];
    for (let i = 0; i < count; i++) {
      const a = ((i + Math.random() * 0.9) / count) * Math.PI * 2;
      const [x, y] = [Math.cos(a) * 25, Math.sin(a) * 15];
      // Never a perfect circle: it bulges and tears where the ground lets it
      const tongue = 1 + 0.17 * Math.sin(a * 3 + a3) + 0.11 * Math.sin(a * 7 + a7);
      const straggler = Math.random() < 0.22 ? 0.35 + Math.random() * 0.4 : 1;
      const out = (1.6 + hard * 5.2) * tongue * straggler * (0.9 + Math.random() * 0.16);
      const [dx, dy] = [Math.cos(a) * 0.86, Math.sin(a)];
      smoke.puff({
        x: m.x + x * cos - y * sin, y: m.y + x * sin + y * cos, z: height + 1,
        vx: m.vx * 0.34 + (dx * cos - dy * sin) * out, vy: m.vy * 0.34 + (dx * sin + dy * cos) * out,
        size: (0.40 + hard * 0.26) * (0.8 + tongue * 0.25), dense: (0.26 + hard * 0.32) * (1.3 - tongue * 0.35), dust: 0.85, life: 0.26 + hard * 0.2 + Math.random() * 0.1, rise: 0.04,
      });
    }
    for (let i = 0; i < hard * 26; i++) {
      const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 5 * hard;
      chips.add({ x: m.x + Math.cos(a) * 20, y: m.y + Math.sin(a) * 15, z: height + 1, vx: m.vx * 0.5 + Math.cos(a) * v, vy: m.vy * 0.5 + Math.sin(a) * v, vz: 1.4 + Math.random() * 3.6 * hard, size: 0.6 + Math.random() * 1.1, stretch: 1 + Math.random() * 0.6, ink: chipInk.stone(), life: 40 + Math.random() * 40 });
    }
    // The floor kisses the ground
    const scrape = clamp01((hard - 0.42) / 0.4);
    for (let i = 0; i < scrape * 46; i++) {
      const a = Math.atan2(m.vy, m.vx) + Math.PI + jitter(1.5);
      const v = 2 + Math.random() * 7;
      chips.add({ x: m.x + jitter(26), y: m.y + jitter(18), z: height + 1.5, vx: m.vx * 0.72 + Math.cos(a) * v, vy: m.vy * 0.72 + Math.sin(a) * v, vz: 0.8 + Math.random() * 3, size: 0.6 + Math.random() * 0.4, stretch: 5, ink: chipInk.spark(), glow: 1, life: 14 + Math.random() * 20, heavy: 0.14, bounce: 0.5 });
    }
  }

  /** Something was hit: whatever comes off it, and the dust it stood in, or the water. */
  knock({ kind, x, y, z, height, hard, vx, vy }: Knock, wet = false) {
    if (kind === 'person') return;
    const { smoke, chips } = this.stage;
    if (wet) this.splash(x, y, vx, vy, hard);
    if (kind === 'fixed') {
      // Metal on stone: sparks off the wall, and a little of the wall
      for (let i = 0; i < 3 + hard * 26; i++) {
        chips.add({
          x: x + jitter(6), y: y + jitter(6), z: z + 3 + Math.random() * 7, vx: vx * (0.25 + Math.random() * 0.6) + jitter(4), vy: vy * (0.25 + Math.random() * 0.6) + jitter(4), vz: 0.6 + Math.random() * 2.6,
          size: 0.55 + Math.random() * 0.4, stretch: 4.5, ink: chipInk.spark(), glow: 1, life: 10 + Math.random() * 18, heavy: 0.14, bounce: 0.5,
        });
      }
      for (let i = 0; i < hard * 9; i++) {
        chips.add({ x: x + jitter(8), y: y + jitter(8), z: z + 3 + Math.random() * 8, vx: vx * 0.2 + jitter(2.4), vy: vy * 0.2 + jitter(2.4), vz: 1 + Math.random() * 2, size: 0.8 + Math.random() * 0.9, stretch: 1.2, ink: chipInk.stone(), life: 40 + Math.random() * 40 });
      }
      if (hard > 0.3 && !wet) for (let i = 0; i < hard * 4; i++) {
        smoke.puff({ x: x + jitter(10), y: y + jitter(10), z: z + 3, vx: vx * 0.1 + jitter(1.4), vy: vy * 0.1 + jitter(1.4), size: 0.36 + hard * 0.3, dense: 0.2 + hard * 0.2, dust: 1, life: 0.4 + hard * 0.3, rise: 0.08 });
      }
      return;
    }
    if (!wet) for (let i = 0; i < 1 + hard * (kind === 'tyre' ? 2 : 5); i++) {
      smoke.puff({ x: x + jitter(14), y: y + jitter(14), z: z + 1, vx: vx * 0.2 + jitter(1.6), vy: vy * 0.2 + jitter(1.6), size: 0.32 + hard * 0.3, dense: 0.16 + hard * 0.22, dust: 1, life: 0.35 + hard * 0.3, rise: 0.08 });
    }
    if (kind === 'tree') {
      // Leaves shaken loose, taking their time
      for (let i = 0; i < 6 + hard * 22; i++) {
        chips.add({
          x: x + jitter(46), y: y + jitter(46), z: z + height * (0.45 + Math.random() * 0.4), vx: vx * 0.05 + jitter(1.4), vy: vy * 0.05 + jitter(1.4), vz: Math.random() * 1.2,
          size: 0.9 + Math.random() * 0.9, stretch: 1.5, ink: chipInk.leaf(), life: 80 + Math.random() * 90, heavy: 0.045, drag: 0.95, bounce: 0,
        });
      }
      return;
    }
    for (let i = 0; i < SPLINTERS[kind] * (0.4 + hard); i++) {
      chips.add({
        x: x + jitter(10), y: y + jitter(10), z: z + 2 + Math.random() * Math.min(14, height * 0.6), vx: vx * (0.2 + Math.random() * 0.5) + jitter(2.6), vy: vy * (0.2 + Math.random() * 0.5) + jitter(2.6), vz: 0.8 + Math.random() * (1.4 + hard * 2.6),
        size: 0.6 + Math.random() * 0.9, stretch: kind === 'tyre' ? 1.2 : 1.4 + Math.random() * 1.6, ink: chipInk.debris(kind), life: 40 + Math.random() * 40,
      });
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
