// The round bumps the circus brought: low timber domes, painted to look like
// much rounder things lying in the sun. The boards follow jumps.ts exactly. Only
// the paint and the light on it pretend: stripes run the way they would over a
// ball seen from the south, where the camera always is, and so do the shade on
// its far side and the shadow behind it.
import type { Ramp } from '../stuntPark';
import { domeHeight } from './jumps';
import type { Light } from './lights';
import { DAY, INK } from './look';
import { chance, type Card } from './lotPlan';
import type { MeshBuilder } from './mesh';
import { bulb } from './stuntProps';

/** How far up the page the crown of the painted ball sits, in radii. From a half on, the paint would fold over itself. */
const LEAN = 0.4;
/** How round the light takes it to be: 1 is half a ball. */
const FULL = 0.85;
/** How high its shadow takes it to be, in radii. */
const TALL = 0.42;

const TAU = Math.PI * 2;
const RIM = Math.PI / 2;

/** A spot on a dome, in radii from its middle. */
type Spot = readonly [x: number, y: number];

class Dome {
  private readonly R: number;

  constructor(private readonly b: MeshBuilder, ramp: Ramp) {
    this.R = ramp.halfWidth;
    b.place(ramp.x, ramp.y);
  }

  /** Where a point of the painted ball lies: `down` from its crown and `round` from the east, in radians. */
  on(down: number, round: number): Spot {
    return [Math.sin(down) * Math.cos(round), Math.sin(down) * Math.sin(round) - LEAN * Math.cos(down) ** 2];
  }

  /** `swell` turns the light aside, for cloth that bellies out between its ribs. */
  private vertex([x, y]: Spot, lift: number, swell: number) {
    const { b, R } = this;
    const r = Math.hypot(x, y);
    // The other way round: how flat the ball is at the point painted here
    const k = 1 + 2 * LEAN * y;
    const flat = Math.max(0, (Math.sqrt(k * k + 4 * LEAN * LEAN * (1 - r * r)) - k) / (2 * LEAN * LEAN));
    const ny = y + LEAN * flat;
    return b.vertex(x * R, y * R, domeHeight(r * R, R) + lift, x - ny * swell, ny + x * swell, Math.sqrt(flat) / FULL, Math.min(1, 0.5 + (1 - r) * 5));
  }

  private face(corners: readonly Spot[], ink: string, lift = 0, swell: readonly number[] = []) {
    this.b.ink(ink);
    const ids = corners.map((corner, i) => this.vertex(corner, lift, swell[i] ?? 0));
    for (let i = 2; i < ids.length; i++) this.b.triangle(ids[0], ids[i - 1], ids[i]);
  }

  /** Panels sewn together from the crown to the rim. `ink` says what colour each ring of each panel is. */
  panels(rings: readonly number[], count: number, ink: (ring: number, panel: number) => string, { turn = 0, swell = 0 } = {}) {
    const cuts = Math.max(2, Math.round(32 / count));
    for (let p = 0; p < count; p++) for (let c = 0; c < cuts; c++) {
      const [a0, a1] = [c, c + 1].map((k) => turn + ((p + k / cuts) / count) * TAU);
      const [s0, s1] = [c, c + 1].map((k) => swell * ((2 * k) / cuts - 1));
      for (let r = 0; r + 1 < rings.length; r++) {
        const [from, to] = [rings[r], rings[r + 1]];
        this.face([this.on(from, a0), this.on(to, a0), this.on(to, a1), this.on(from, a1)], ink(r, p), 0, [s0, s0, s1, s1]);
      }
    }
  }

  /** One plate of many: a field between two rings and two directions, with a gap left all round it. */
  plate(from: number, to: number, a0: number, a1: number, gap: number, ink: string, lift = 0.7) {
    const corner = (i: number, k: number) => {
      const down = from + gap + ((to - from - gap * 2) * i) / 2, inset = gap / Math.max(0.05, Math.sin(down));
      return this.on(down, a0 + inset + ((a1 - a0 - inset * 2) * k) / 4);
    };
    for (let i = 0; i < 2; i++) for (let k = 0; k < 4; k++) this.face([corner(i, k), corner(i + 1, k), corner(i + 1, k + 1), corner(i, k + 1)], ink, lift);
  }

  /** A ribbon rolled up from the rim to the crown, with a line between its turns. */
  spiral(turns: number, ink: string, line: string) {
    const steps = 36, pitch = RIM / turns;
    for (let k = 0; k < steps * (turns + 1); k++) {
      const at = (step: number, share: number) => this.on(Math.min(RIM, Math.max(0, pitch * (step / steps - 1 + share))), (step / steps) * TAU);
      for (const [from, to, color] of [[0, 0.24, line], [0.24, 1, ink]] as const) this.face([at(k, from), at(k, to), at(k + 1, to), at(k + 1, from)], color);
    }
  }

  blot(x: number, y: number, rx: number, ry: number, ink: string, lift = 0.8) {
    const around = Array.from({ length: 19 }, (_, i): Spot => [x + rx * Math.cos((i / 18) * TAU), y + ry * Math.sin((i / 18) * TAU)]);
    for (let i = 0; i < 18; i++) this.face([[x, y], around[i], around[i + 1]], ink, lift);
  }

  /** One stroke of a brush along part of an ellipse, thickest in the middle. */
  stroke(x: number, y: number, rx: number, ry: number, from: number, to: number, wide: number, ink: string) {
    const at = (t: number, side: number): Spot => {
      const a = from + (to - from) * t, half = side * wide * (0.35 + 0.65 * Math.sin(t * Math.PI) ** 0.6);
      return [x + (rx + half) * Math.cos(a), y + (ry + half) * Math.sin(a)];
    };
    for (let k = 0; k < 10; k++) this.face([at(k / 10, -1), at(k / 10, 1), at((k + 1) / 10, 1), at((k + 1) / 10, -1)], ink, 0.8);
  }

  /** The knob the ribs are screwed to. */
  knob(ink: string) {
    const { b, R } = this;
    const [x, y] = this.on(0, 0);
    b.ink(ink).blob(x * R, y * R, domeHeight(LEAN * R, R) + 0.6, 6.5, 6.5, 3.4, { under: 0 });
  }

  /** A bevelled board all round, with the bulbs on it. */
  rim(ink: string) {
    const { b, R } = this;
    const z = (r: number, lift: number): [number, number] => [r, domeHeight(r, R) + lift];
    b.ink(INK.navy).lathe([[R, 0], [R, 1.8], [R - 1.8, 3]], 48, [0.5, 1, 1]);
    b.ink(ink).lathe([[R - 1.8, 3], z(R - 7.5, 1.3)], 48);
    b.ink(INK.navy).lathe([z(R - 7.5, 1.3), z(R - 9, 0.5)], 48);
    for (let k = 0; k < 16; k++) {
      const a = ((k + 0.5) / 16) * TAU, r = R - 4.6;
      bulb(b, Math.cos(a) * r, Math.sin(a) * r, domeHeight(r, R) + 2.4);
    }
  }
}

const UMBRELLAS: readonly (readonly [string, string])[] = [
  [INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.coral, INK.cream], [INK.navy, INK.cream], [INK.turquoise, INK.cream], [INK.vermilion, INK.mustard],
];
/** From the crown to where the valance hangs down, and on to the rim. */
const CLOTH = [0, 0.13, 0.5, 0.85, 1.12, RIM];

type Coat = (dome: Dome, pair: readonly [string, string], turn: number) => string;

/** What most domes wear: things you find on a beach. Each returns the ink for the rim. */
const BEACH = {
  umbrella(dome, pair, turn) {
    dome.panels(CLOTH, 16, (ring, panel) => pair[ring === 0 ? 0 : (panel + (ring === 4 ? 1 : 0)) % 2], { turn, swell: 0.42 });
    dome.knob(INK.navy);
    return INK.cream;
  },
  rings(dome, pair) {
    dome.panels([0, 0.2, 0.46, 0.72, 0.98, 1.24, RIM], 16, (ring) => pair[ring % 2]);
    return INK.cream;
  },
  ball(dome, _, turn) {
    const inks = [INK.vermilion, INK.cream, INK.mustard, INK.cream, INK.teal, INK.cream];
    dome.panels([0, 0.2, 0.55, 0.9, 1.2, RIM], 6, (ring, panel) => (ring === 0 ? INK.vermilion : inks[panel]), { turn });
    return INK.vermilion;
  },
  lemon(dome, _, turn) {
    dome.panels([0, 0.5, 1.02, 1.2, RIM], 16, (ring) => (ring === 3 ? INK.mustard : INK.cream));
    for (let k = 0; k < 9; k++) dome.plate(0.05, 1.06, turn + (k / 9) * TAU, turn + ((k + 1) / 9) * TAU, 0.032, INK.mustard);
    return INK.mustard;
  },
  melon(dome, _, turn) {
    dome.panels([0, 0.5, 1.0, 1.12, RIM], 16, (ring) => (ring < 2 ? INK.vermilion : ring === 2 ? INK.cream : INK.pine));
    for (const [count, down] of [[6, 0.36], [11, 0.72]]) for (let k = 0; k < count; k++) {
      const a = turn + ((k + down) / count) * TAU;
      dome.blot(...dome.on(down, a), 0.024, 0.038, INK.navy);
    }
    return INK.pineDark;
  },
} satisfies Record<string, Coat>;

/** What a dome wears when it is part of the picture round it. */
const PICTURES: Partial<Record<Card, Coat>> = {
  octopus(dome) {
    dome.panels([0, 0.4, 0.8, 1.15, RIM], 16, () => INK.vermilion);
    for (const [x, y, size] of [[-0.12, -0.62, 0.1], [0.2, -0.7, 0.07], [0.06, -0.42, 0.055]]) dome.blot(x, y, size, size * 0.8, INK.coral);
    for (const side of [-1, 1]) {
      dome.blot(side * 0.33, 0.02, 0.21, 0.23, INK.cream);
      dome.blot(side * 0.29, 0.07, 0.115, 0.135, INK.navy, 1.2);
      dome.blot(side * 0.29 + 0.04, 0.02, 0.034, 0.038, INK.cream, 1.6);
    }
    dome.stroke(0, 0.26, 0.16, 0.13, 0.35, Math.PI - 0.35, 0.026, INK.navy);
    return INK.vermilion;
  },
  sun(dome) {
    dome.panels([0, 0.4, 0.8, 1.15, RIM], 16, () => INK.mustard);
    for (const side of [-1, 1]) {
      dome.stroke(side * 0.31, -0.1, 0.15, 0.13, Math.PI + 0.25, TAU - 0.25, 0.032, INK.navy);
      dome.blot(side * 0.47, 0.17, 0.15, 0.12, INK.coral);
    }
    dome.stroke(0, 0.05, 0.36, 0.38, 0.4, Math.PI - 0.4, 0.04, INK.vermilion);
    dome.stroke(-0.02, 0.05, 0.07, 0.1, -0.6, 1.2, 0.02, INK.earth);
    return INK.vermilion;
  },
  snail(dome) {
    dome.spiral(3, INK.mustard, INK.navy);
    return INK.mustard;
  },
  tortoise(dome) {
    dome.panels([0, 0.4, 0.8, 1.15, RIM], 16, () => INK.cream);
    for (let k = 0; k < 6; k++) {
      const [a0, a1] = [(k / 6) * TAU, ((k + 1) / 6) * TAU];
      dome.plate(0, 0.46, a0, a1, 0, INK.vermilion);
      dome.plate(0.46, 1.06, a0 + 0.52, a1 + 0.52, 0.035, k % 2 ? INK.vermilion : INK.coral);
      for (const half of [0, 0.5]) dome.plate(1.06, RIM, a0 + half * (a1 - a0), a0 + (half + 0.5) * (a1 - a0), 0.03, half ? INK.vermilion : INK.mustard);
    }
    return INK.cream;
  },
  circus(dome) {
    dome.panels(CLOTH, 16, (ring, panel) => (ring === 0 ? INK.navy : ring === 4 ? (panel % 2 ? INK.navy : INK.mustard) : panel % 2 ? INK.vermilion : INK.cream), { turn: Math.PI / 16, swell: 0.55 });
    dome.knob(INK.mustard);
    return INK.cream;
  },
};

/** One bump. `card` names the picture it is part of, if there is one. */
export function dome(b: MeshBuilder, ramp: Ramp, card?: Card): Light[] {
  const dice = (salt: number) => chance(Math.round(ramp.x * 8), Math.round(ramp.y * 8), salt);
  const kinds = [BEACH.umbrella, BEACH.umbrella, BEACH.umbrella, BEACH.umbrella, BEACH.rings, BEACH.ball, BEACH.lemon, BEACH.melon];
  const coat = (card && PICTURES[card]) ?? kinds[Math.floor(dice(71) * kinds.length)];
  const it = new Dome(b, ramp);
  it.rim(coat(it, UMBRELLAS[Math.floor(dice(72) * UMBRELLAS.length)], dice(73) * TAU));
  return [{ x: ramp.x, y: ramp.y, reach: ramp.halfWidth * 2.5, height: ramp.halfWidth * 0.62, color: [1.0, 0.68, 0.34] }];
}

/** Only for the shadow map: a wall along the far side of the rim, as high as the ball would have been. */
export function domeShade(b: MeshBuilder, { x, y, halfWidth: R }: Ramp) {
  const aim = Math.atan2(-DAY.sun[1], -DAY.sun[0]), steps = 18;
  const post = (k: number) => {
    const a = (k / steps - 0.5) * Math.PI;
    return [Math.cos(aim + a) * R, Math.sin(aim + a) * R, TALL * R * Math.cos(a)] as const;
  };
  b.place(x, y);
  for (let k = 0; k < steps; k++) {
    const [p, q] = [post(k), post(k + 1)];
    b.face([[p[0], p[1], 0], [q[0], q[1], 0], q, p]);
  }
}

/** What a headlight sees of it. */
export function solidDome(b: MeshBuilder, ramp: Ramp) {
  b.place(ramp.x, ramp.y).lathe([[ramp.halfWidth * 0.4, 15], [0, 15.2]], 16);
}
