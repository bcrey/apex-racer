// Everything afloat. Each boat rides the swell on its own time.
import { INK, mixRgb, rgb, type Rgb } from './look';
import { SURFACE, type MeshBuilder, type Scenery } from './mesh';

type Random = () => number;
type Ink = string | Rgb;
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const darker = (ink: Ink, by: number): Rgb => {
  const [r, g, b] = typeof ink === 'string' ? rgb(ink) : ink;
  return [r * by, g * by, b * by];
};

type HullShape = {
  length: number;
  beam: number;
  side: number;
  /** 0 for a pointed stern, 1 for a square one. */
  stern: number;
  hull: Ink;
  stripe: Ink;
  /** What shows inside the rail: a deck at this depth below it. */
  deck: Ink;
  deep: number;
};

/** Hull with a sheer line, a painted strake along the rail, and a deck. Points along +x. */
function hull(b: MeshBuilder, { length, beam, side, stern, hull: ink, stripe, deck, deep }: HullShape) {
  const n = 9;
  const at = (i: number) => {
    const t = i / (n - 1);
    const aft = Math.min(1, t / 0.4), fore = Math.max(0, (t - 0.4) / 0.6);
    const half = (beam / 2) * (t < 0.4 ? stern + (1 - stern) * Math.sin((aft * Math.PI) / 2) ** 0.8 : Math.cos((fore * Math.PI) / 2) ** 0.72);
    return { x: (t - 0.5) * length, half: Math.max(0.05, half), rail: side + (fore ** 2) * side * 0.55 + (1 - aft) * side * 0.12 };
  };
  const surface = SURFACE.afloat;
  for (let i = 0; i + 1 < n; i++) {
    const p = at(i), q = at(i + 1);
    for (const k of [1, -1]) {
      const quad = (y0: number, z0: number, y1: number, z1: number, y2: number, z2: number, y3: number, z3: number, open: readonly number[]) => {
        const list = [[q.x, k * y0, z0], [p.x, k * y1, z1], [p.x, k * y2, z2], [q.x, k * y3, z3]];
        b.face(k > 0 ? list : list.reverse(), k > 0 ? open : [...open].reverse());
      };
      const low = 0.74;
      b.ink(ink, surface);
      quad(q.half * low, -1, p.half * low, -1, p.half * 0.96, p.rail * 0.72, q.half * 0.96, q.rail * 0.72, [0.5, 0.5, 1, 1]);
      b.ink(stripe, surface);
      quad(q.half * 0.96, q.rail * 0.72, p.half * 0.96, p.rail * 0.72, p.half, p.rail, q.half, q.rail, [1, 1, 1, 1]);
      // Rail, then the inside down to the deck
      const inner = 0.84;
      b.ink(INK.cream, surface);
      const rail = [[p.x, k * p.half * inner, p.rail], [q.x, k * q.half * inner, q.rail], [q.x, k * q.half, q.rail], [p.x, k * p.half, p.rail]];
      b.face(k > 0 ? rail : rail.reverse());
      if (deep > 1) {
        b.ink(darker(deck, 0.72), surface);
        const wall = [[p.x, k * p.half * inner, p.rail - deep], [q.x, k * q.half * inner, q.rail - deep], [q.x, k * q.half * inner, q.rail], [p.x, k * p.half * inner, p.rail]];
        b.face(k > 0 ? wall : wall.reverse(), 0.6);
      }
      b.ink(deck, surface);
      const floor = [[p.x, 0, p.rail - deep], [q.x, 0, q.rail - deep], [q.x, k * q.half * inner, q.rail - deep], [p.x, k * p.half * inner, p.rail - deep]];
      b.face(k > 0 ? floor : floor.reverse(), deep > 1 ? 0.75 : 1);
    }
  }
  const s = at(0);
  if (stern > 0.1) {
    b.ink(ink, surface);
    b.face([[s.x, s.half * 0.74, -1], [s.x, -s.half * 0.74, -1], [s.x, -s.half, s.rail], [s.x, s.half, s.rail]], [0.5, 0.5, 1, 1]);
  }
  return at;
}

const box = (b: MeshBuilder, ink: Ink, x: number, y: number, z: number, l: number, w: number, h: number, top?: Ink) => b.ink(ink, SURFACE.afloat).box(x, y, z, l, w, h, top);

/** The little fishing boats of the harbour, pointed at both ends. */
export function gozzo(land: Scenery, x: number, y: number, angle: number, random: Random, size = 1) {
  const b = land.at(x, y, 0, angle, size);
  b.moving(random(), 0);
  const [ink, stripe] = pick(random, [[INK.teal, INK.cream], [INK.cream, INK.vermilion], [INK.vermilion, INK.cream], [INK.navy, INK.mustard], [INK.turquoise, INK.cream], [INK.mustard, INK.navy], [INK.cream, INK.teal]] as const);
  hull(b, { length: 52, beam: 19, side: 7, stern: 0.05, hull: ink, stripe, deck: mixRgb(rgb(INK.sand), rgb(INK.bark), 0.25), deep: 4 });
  for (const s of [-11, 1, 12]) box(b, INK.bark, s, 0, 4.2, 4, 14, 1, mixRgb(rgb(INK.sand), rgb(INK.bark), 0.45));
  const load = random();
  if (load < 0.35) box(b, INK.coral, -4.5, 0, 3, 8, 8, 4, INK.coral);
  else if (load < 0.6) {
    b.ink(INK.navy, SURFACE.afloat).lathe([[4.4, 3], [4, 6], [1.5, 7.5], [0, 7.6]], 7, 1, 6.5, 0);
  }
  for (const k of [-1, 1]) {
    b.ink(INK.sand, SURFACE.afloat).face(k > 0 ? [[-14, 4, 8.6], [16, 7, 8.6], [16, 8.6, 8.6], [-14, 5.6, 8.6]] : [[-14, -5.6, 8.6], [16, -8.6, 8.6], [16, -7, 8.6], [-14, -4, 8.6]]);
  }
  b.moving(0, 0);
}

/** Mahogany runabout. */
export function runabout(land: Scenery, x: number, y: number, angle: number, random: Random) {
  const b = land.at(x, y, 0, angle);
  b.moving(random(), 0);
  const wood = mixRgb(rgb(INK.clay), rgb(INK.bark), 0.45);
  hull(b, { length: 74, beam: 23, side: 8, stern: 0.78, hull: darker(wood, 0.8), stripe: INK.cream, deck: wood, deep: 0.3 });
  for (const k of [-6, 0, 6]) b.ink(INK.sand, SURFACE.afloat).face([[6, k - 0.5, 10.4], [30, k * 0.4 - 0.4, 13.2], [30, k * 0.4 + 0.4, 13.2], [6, k + 0.5, 10.4]]);
  box(b, INK.navy, -8, 0, 8.4, 24, 16, 0.6, INK.turquoise);
  for (const s of [-14, -3]) box(b, INK.cream, s, 0, 8.6, 4, 15, 4.5, INK.cream);
  b.ink(INK.navy, SURFACE.afloat).face([[7, 8.6, 9.6], [7, -8.6, 9.6], [2, -7.6, 15], [2, 7.6, 15]]);
  b.ink(mixRgb(rgb(INK.turquoise), rgb(INK.cream), 0.4), SURFACE.afloat).face([[7, -8.6, 9.6], [7, 8.6, 9.6], [2, 7.6, 15], [2, -7.6, 15]]);
  b.moving(0, 0);
}

/** Sailing yacht. Under way it carries both sails; moored, a cream roll along the boom. */
export function yacht(land: Scenery, x: number, y: number, angle: number, random: Random, options: { sailing?: boolean; size?: number; sail?: Ink; hull?: Ink } = {}) {
  const { sailing = false, size = 1, sail = INK.cream, hull: ink = pick(random, [INK.cream, INK.cream, INK.navy, INK.teal, INK.vermilion]) } = options;
  const b = land.at(x, y, 0, angle, size);
  b.moving(random(), 0);
  hull(b, { length: 84, beam: 24, side: 9, stern: 0.5, hull: ink, stripe: ink === INK.cream ? INK.vermilion : INK.cream, deck: INK.sand, deep: 0.4 });
  box(b, INK.cream, 2, 0, 9, 30, 12, 6, INK.paper);
  b.ink(INK.navy, SURFACE.afloat);
  for (const k of [-1, 1]) for (const s of [-6, 2, 10]) {
    const pane = [[s + 2.4, k * 6.2, 11], [s - 2.4, k * 6.2, 11], [s - 2.4, k * 6.2, 13.6], [s + 2.4, k * 6.2, 13.6]];
    b.face(k > 0 ? pane : pane.reverse());
  }
  box(b, INK.bark, -24, 0, 8.6, 14, 12, 0.4, mixRgb(rgb(INK.bark), rgb(INK.sand), 0.4));
  const mast = 104;
  b.ink(INK.sand, SURFACE.afloat).lathe([[1.3, 9], [0.9, mast]], 5, 1, 12, 0);
  box(b, INK.sand, -9, 0, 20, 42, 1.4, 1.6);
  if (sailing) {
    // Two sails with some belly in them, printed on both sides
    const belly = 9;
    const panels = [
      [[11, 0, 22], [-29, belly, 23], [-10, belly * 0.8, 62], [11, 0, mast - 4]],
      [[41, 0, 14], [15, belly * 0.9, 20], [18, belly * 0.6, 54], [13, 0, mast - 14]],
    ];
    panels.forEach((list, i) => {
      b.ink(i ? mixRgb(typeof sail === 'string' ? rgb(sail) : sail, rgb(INK.vermilion), 0.75) : sail, SURFACE.afloat);
      b.face(list);
      b.face([...list].reverse());
    });
  } else {
    b.ink(sail, SURFACE.afloat);
    for (const s of [-26, -14, -2]) box(b, sail, s, 0, 21.4, 11, 4.4, 4, sail);
  }
  b.moving(0, 0);
}

export function buoy(land: Scenery, x: number, y: number, random: Random, ink: Ink = INK.vermilion) {
  const b = land.at(x, y);
  b.moving(random(), 0);
  b.ink(ink, SURFACE.afloat).lathe([[5, -1], [6, 3], [4.6, 7], [1, 9], [0.8, 14], [0, 14]], 8);
  b.moving(0, 0);
}

/** A wooden cradle holds this one up on the hard. */
export function boatAshore(land: Scenery, x: number, y: number, angle: number, random: Random) {
  const b = land.at(x, y, 4, angle);
  const [ink, stripe] = pick(random, [[INK.teal, INK.cream], [INK.vermilion, INK.cream], [INK.cream, INK.navy], [INK.mustard, INK.navy]] as const);
  // Same hull, but nothing here rides the swell: phase 0 still sways, so it is left standing on dry ground
  const n = 7;
  const at = (i: number) => {
    const t = i / (n - 1);
    return { x: (t - 0.5) * 50, half: Math.max(0.05, 9 * Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, t))) ** 0.6), rail: 7 + Math.abs(t - 0.5) ** 2 * 10 };
  };
  for (let i = 0; i + 1 < n; i++) {
    const p = at(i), q = at(i + 1);
    for (const k of [1, -1]) {
      const strip = (list: number[][], open: number | number[] = 1) => b.face(k > 0 ? list : list.reverse(), open);
      b.ink(ink);
      strip([[q.x, k * q.half * 0.6, 0], [p.x, k * p.half * 0.6, 0], [p.x, k * p.half, p.rail - 2], [q.x, k * q.half, q.rail - 2]], 0.9);
      b.ink(stripe);
      strip([[q.x, k * q.half, q.rail - 2], [p.x, k * p.half, p.rail - 2], [p.x, k * p.half, p.rail], [q.x, k * q.half, q.rail]]);
      b.ink(INK.cream);
      strip([[p.x, k * p.half * 0.82, p.rail], [q.x, k * q.half * 0.82, q.rail], [q.x, k * q.half, q.rail], [p.x, k * p.half, p.rail]]);
      b.ink(mixRgb(rgb(INK.sand), rgb(INK.bark), 0.35));
      strip([[p.x, 0, p.rail - 4], [q.x, 0, q.rail - 4], [q.x, k * q.half * 0.82, q.rail - 4], [p.x, k * p.half * 0.82, p.rail - 4]], 0.7);
    }
  }
  for (const s of [-9, 6]) b.ink(INK.bark).box(s, 0, 4, 3.6, 14, 1);
  for (const s of [-13, 13]) b.ink(INK.bark).box(s, 0, -4, 3, 15, 4);
}
