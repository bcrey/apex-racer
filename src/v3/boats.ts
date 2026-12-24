// Everything afloat, and what lies about on the quay beside it. Each boat
// rides the swell on its own time.
import { strut } from './buildings';
import { INK, mixRgb, rgb, type Rgb } from './look';
import type { LooseShape } from './loose';
import { SURFACE, type MeshBuilder, type Scenery, type Surface } from './mesh';

type Random = () => number;
type Ink = string | Rgb;
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const darker = (ink: Ink, by: number): Rgb => {
  const [r, g, b] = typeof ink === 'string' ? rgb(ink) : ink;
  return [r * by, g * by, b * by];
};

/** Length and beam of each. */
export const BOATS = { rowing: [46, 18], gozzo: [62, 22], fishing: [96, 31], runabout: [74, 23], yacht: [84, 24] } as const;

/** Whatever floats gives way to a car, and all that `build` puts up goes with it. */
export const afloat = (land: Scenery, x: number, y: number, angle: number, [length, beam]: readonly [number, number], build: () => void) =>
  land.loose('heavy', { x, y, angle, half: [length / 2, beam / 2], height: 10, afloat: true }, build);

function launch(land: Scenery, x: number, y: number, angle: number, [length, beam]: readonly [number, number], size: number, random: Random, build: (b: MeshBuilder) => void) {
  afloat(land, x, y, angle, [length * size, beam * size], () => {
    const b = land.at(x, y, 0, angle, size);
    b.moving(random(), 0);
    build(b);
    b.moving(0, 0);
  });
}

type HullShape = {
  side: number;
  /** 0 for a pointed stern, 1 for a square one. */
  stern: number;
  hull: Ink;
  stripe: Ink;
  rail?: Ink;
  /** What shows inside the rail: a deck at this depth below it. */
  deck: Ink;
  deep: number;
};

/** Hull with a sheer line, a painted strake along the rail, and a deck. Points along +x. */
function hull(b: MeshBuilder, [length, beam]: readonly [number, number], { side, stern, hull: ink, stripe, rail: cap = INK.cream, deck, deep }: HullShape) {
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
      b.ink(cap, surface);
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

const WOOD = mixRgb(rgb(INK.sand), rgb(INK.bark), 0.25);
/** Whoever owns the boat paints it: outside, the strake under the rail, the rail, inside. */
const PAINTS: readonly (readonly [Ink, Ink, Ink, Ink])[] = [
  [INK.teal, INK.cream, INK.cream, mixRgb(rgb(INK.turquoise), rgb(INK.cream), 0.45)],
  [INK.cream, INK.vermilion, INK.vermilion, WOOD],
  [INK.vermilion, INK.cream, INK.cream, mixRgb(rgb(INK.coral), rgb(INK.cream), 0.4)],
  [INK.navy, INK.mustard, INK.mustard, INK.paper],
  [INK.turquoise, INK.cream, INK.navy, INK.cream],
  [INK.mustard, INK.navy, INK.navy, WOOD],
  [INK.cream, INK.teal, INK.teal, mixRgb(rgb(INK.teal), rgb(INK.cream), 0.55)],
  [INK.pine, INK.cream, INK.cream, WOOD],
];
/** A sail rolled up along its yard or boom, from aft to fore: a soft bundle, drawn in where it is tied. */
function furled(b: MeshBuilder, p: readonly number[], q: readonly number[], thick: number, ink: Ink) {
  const rings = 9, around = 6;
  const d = [0, 1, 2].map((k) => q[k] - p[k]);
  const long = Math.hypot(d[0], d[1], d[2]);
  b.ink(ink, SURFACE.afloat);
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), first = b.vertexCount;
    const r = thick * (0.3 + 0.7 * Math.sin(Math.PI * t) ** 0.6) * (i % 2 ? 1 : 0.72);
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2, up = Math.sin(a);
      const n = [(-d[2] / long) * up, Math.cos(a), (d[0] / long) * up];
      b.vertex(p[0] + d[0] * t + n[0] * r, p[1] + d[1] * t + n[1] * r, p[2] + d[2] * t + n[2] * r, n[0], n[1], n[2], 0.8 + up * 0.2);
    }
    if (i) for (let k = 0; k < around; k++) {
      const [e, f] = [first + k, first + ((k + 1) % around)];
      b.triangle(e - around, f - around, f);
      b.triangle(e - around, f, e);
    }
  }
}

export type BoatOptions = { paint?: number; size?: number; covered?: Ink; rowed?: boolean; sail?: Ink; awning?: readonly [string, string] };

/** Canvas from rail to rail, held up along the middle. */
function cover(b: MeshBuilder, at: ReturnType<typeof hull>, from: number, to: number, ink: Ink) {
  b.ink(ink, SURFACE.afloat);
  for (let i = from; i < to; i++) {
    const p = at(i), q = at(i + 1);
    const ridge = (o: typeof p) => o.rail + 1 + o.half * 0.42;
    b.face([[p.x, 0, ridge(p)], [q.x, 0, ridge(q)], [q.x, q.half, q.rail + 0.5], [p.x, p.half, p.rail + 0.5]]);
    b.face([[p.x, -p.half, p.rail + 0.5], [q.x, -q.half, q.rail + 0.5], [q.x, 0, ridge(q)], [p.x, 0, ridge(p)]]);
  }
}

/** A rowing boat: oars shipped, under a cover, or out on the water with its oars in the air. */
export function rowingBoat(land: Scenery, x: number, y: number, angle: number, random: Random, { paint = Math.floor(random() * PAINTS.length), size = 1, covered, rowed }: BoatOptions = {}) {
  launch(land, x, y, angle, BOATS.rowing, size, random, (b) => {
    const [ink, stripe, rail, inside] = PAINTS[paint];
    const at = hull(b, BOATS.rowing, { side: 6.5, stern: 0.42, hull: ink, stripe, rail, deck: inside, deep: 4 });
    if (covered) cover(b, at, 0, 8, covered);
    else {
      for (const s of [-15, -3, 9]) box(b, INK.bark, s, 0, 4, 4, 13, 1, mixRgb(rgb(INK.sand), rgb(INK.bark), 0.45));
      b.ink(INK.sand, SURFACE.afloat);
      for (const k of [-1, 1]) {
        if (rowed) strut(b, [-1, k * 5, 9.5], [-9, k * 27, 1.5], 0.6);
        else strut(b, [-15, k * 3.4, 8], [13, k * 5, 8.4], 0.6);
      }
      if (!rowed && random() < 0.4) b.ink(INK.coral, SURFACE.afloat).lathe([[3.4, 3], [3.8, 5.4], [2, 7], [0, 7.2]], 7, 1, -9, 0);
    }
  });
}

/** A gozzo: pointed at both ends, a short mast, and its one sail rolled up along a yard that slants across the boat. */
export function gozzo(land: Scenery, x: number, y: number, angle: number, random: Random, { paint = Math.floor(random() * PAINTS.length), size = 1, sail = INK.cream, awning }: BoatOptions = {}) {
  launch(land, x, y, angle, BOATS.gozzo, size, random, (b) => {
    const [ink, stripe, rail, inside] = PAINTS[paint];
    const at = hull(b, BOATS.gozzo, { side: 7.5, stern: 0.05, hull: ink, stripe, rail, deck: inside, deep: 4 });
    // Decked over at both ends, an engine box in the middle
    for (const [from, to] of [[0, 2], [6, 8]]) for (let i = from; i < to; i++) {
      const p = at(i), q = at(i + 1), z = (o: typeof p) => o.rail - 0.4;
      b.ink(WOOD, SURFACE.afloat).face([[p.x, -p.half * 0.84, z(p)], [q.x, -q.half * 0.84, z(q)], [q.x, q.half * 0.84, z(q)], [p.x, p.half * 0.84, z(p)]]);
    }
    box(b, INK.bark, -5, 0, 3.5, 11, 8, 5, WOOD);
    if (awning) {
      for (let i = 0; i < 5; i++) {
        const [s, t] = [-21 + i * 6.4, -14.6 + i * 6.4];
        b.ink(awning[i % 2], SURFACE.afloat);
        b.face([[s, -8.5, 19], [t, -8.5, 19], [t, 0, 21.5], [s, 0, 21.5]]);
        b.face([[s, 0, 21.5], [t, 0, 21.5], [t, 8.5, 19], [s, 8.5, 19]]);
      }
      b.ink(INK.cream, SURFACE.afloat);
      for (const s of [-20, 10]) for (const k of [-8, 8]) box(b, INK.cream, s, k, 7, 0.9, 0.9, 12);
    } else {
      b.ink(INK.bark, SURFACE.afloat).lathe([[1.3, 5], [0.9, 44]], 5, 1, 9, 0);
      b.ink(INK.sand, SURFACE.afloat);
      strut(b, [27, 1.5, 15], [-24, 1.5, 57], 0.7);
      furled(b, [-19, 1.5, 52.4], [22, 1.5, 18.8], 2.7, sail);
    }
  });
}

/** A boat that goes out at night: a wheelhouse, nets on deck, and lamps over the stern to call the fish. Returns where those hang. */
export function fishingBoat(land: Scenery, x: number, y: number, angle: number, random: Random, { paint = Math.floor(random() * PAINTS.length), size = 1 }: BoatOptions = {}) {
  launch(land, x, y, angle, BOATS.fishing, size, random, (b) => {
    const [ink, stripe, rail] = PAINTS[paint];
    hull(b, BOATS.fishing, { side: 12, stern: 0.66, hull: ink, stripe, rail, deck: WOOD, deep: 4.5 });
    // Old tyres along the side
    for (const k of [-1, 1]) for (const s of [-26, -6, 14]) box(b, INK.rubber, s, k * 15.6, 3.5, 6, 2, 6);
    // The wheelhouse, its roof wider than its walls
    box(b, INK.cream, -18, 0, 7.5, 19, 15, 17);
    const pane = (list: number[][]) => b.ink(INK.navy, SURFACE.afloat).face(list);
    for (const s of [-22, -14]) {
      pane([[s + 2.8, 7.8, 16], [s - 2.8, 7.8, 16], [s - 2.8, 7.8, 21.5], [s + 2.8, 7.8, 21.5]]);
      pane([[s - 2.8, -7.8, 16], [s + 2.8, -7.8, 16], [s + 2.8, -7.8, 21.5], [s - 2.8, -7.8, 21.5]]);
    }
    pane([[-8.2, -6, 16], [-8.2, 6, 16], [-8.2, 6, 21.5], [-8.2, -6, 21.5]]);
    box(b, stripe === INK.cream ? ink : stripe, -17.5, 0, 24.5, 24, 19, 2);
    // Mast and derrick
    b.ink(INK.bark, SURFACE.afloat).lathe([[1.6, 7], [1, 58]], 5, 1, -4, 0);
    b.ink(INK.sand, SURFACE.afloat);
    strut(b, [-4, 0, 17], [27, 0, 38], 0.8);
    strut(b, [-4, 0, 57], [27, 0, 38], 0.3);
    strut(b, [-4, 0, 57], [44, 0, 17], 0.3);
    // The net in a heap with its floats, and boxes for the catch
    heap(b, 14, 0, 7.6, 11, 8.5, 5, random, SURFACE.afloat);
    for (const k of [-1, 1]) box(b, INK.turquoise, 31, k * 4.4, 9, 7, 7, 3, INK.cream);
    // Lamps on a bar over the stern
    b.ink(INK.navy, SURFACE.afloat);
    strut(b, [-46, -13, 24], [-46, 13, 24], 0.7);
    for (const k of [-1, 1]) strut(b, [-44, k * 11, 11], [-46, k * 11, 24], 0.7);
    for (const k of [-8, 0, 8]) b.ink(INK.paper, SURFACE.lamp).lathe([[0.8, 19.4], [3.1, 21.4], [3.1, 23.6], [0, 25.6]], 8, 1, -46, k);
  });
  return { x: x - Math.cos(angle) * 46 * size, y: y - Math.sin(angle) * 46 * size, height: 22 * size };
}

/** A net thrown down in folds, with its floats round the edge. */
function heap(b: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, random: Random, surface: Surface = SURFACE.plain) {
  const ink = pick(random, [mixRgb(rgb(INK.coral), rgb(INK.bark), 0.35), mixRgb(rgb(INK.teal), rgb(INK.navy), 0.25), INK.earth, mixRgb(rgb(INK.clay), rgb(INK.bark), 0.3)]);
  b.ink(ink, surface).blob(x, y, z, rx, ry, rz, { rough: 0.16, coarse: true, seed: random() * 90, turn: random() * 3 });
  b.ink(darker(ink, 0.82), surface).blob(x + rx * 0.4, y + ry * 0.3, z, rx * 0.66, ry * 0.7, rz * 1.35, { rough: 0.2, coarse: true, seed: random() * 90 });
  for (let i = 0; i < 6; i++) {
    const a = i * 0.8 + random() * 0.5;
    b.ink(i % 2 ? INK.cream : INK.mustard, surface).blob(x + Math.cos(a) * rx * 0.96, y + Math.sin(a) * ry * 0.96, z + rz * 0.42, 1.5, 1.5, 1.5, { tiny: true });
  }
}

/** Iron posts to tie up to. */
export function bollard(land: Scenery, x: number, y: number) {
  land.at(x, y).ink(INK.navy).lathe([[3, 0], [2, 1.6], [1.9, 4.6], [3.1, 6], [2.6, 7.4], [0, 7.8]], 8, [0.5, 0.8, 0.9, 1, 1, 1]);
}

/** A mooring line, hanging a little. */
export function mooring(land: Scenery, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const b = land.at(x0, y0);
  const [dx, dy] = [x1 - x0, y1 - y0];
  const middle = [dx / 2, dy / 2, (z0 + z1) / 2 - Math.hypot(dx, dy) * 0.07];
  b.ink(INK.sand);
  strut(b, [0, 0, z0], middle, 0.34);
  strut(b, middle, [dx, dy, z1], 0.34);
}

/** What a boat leaves on the quay: a net put out to dry, fish boxes, lobster pots, a coil of rope. */
export function tackle(land: Scenery, x: number, y: number, random: Random, kinds: readonly ('net' | 'boxes' | 'pots' | 'rope')[]) {
  kinds.forEach((kind, i) => {
    const [px, py] = [x + (i - (kinds.length - 1) / 2) * 25 + between(random, -3, 3), y + between(random, -4, 4)];
    const angle = between(random, -0.5, 0.5), [c, d] = [Math.cos(angle), Math.sin(angle)];
    /** Something that lies there on its own, at bx, by from the middle. */
    const put = (thing: 'box' | 'tyre', bx: number, by: number, z: number, half: LooseShape['half'], height: number, build: (b: MeshBuilder) => void) => {
      const [wx, wy] = [px + bx * c - by * d, py + bx * d + by * c];
      land.loose(thing, { x: wx, y: wy, z, angle, half, height }, () => build(land.at(wx, wy, z, angle)));
    };
    if (kind === 'net') heap(land.at(px, py, 0, angle), 0, 0, 0, 12, 8, 3.4, random);
    else if (kind === 'rope') {
      put('tyre', 0, 0, 0, 6, 5, (b) => {
        for (const [r, z] of [[6, 0], [5.2, 1.7], [5.6, 3.4]]) b.ink(z === 1.7 ? INK.earth : INK.sand).lathe([[r, z], [r + 0.5, z + 0.9], [r, z + 1.7], [2.4, z + 1.7]], 10, [0.6, 1, 1, 0.5]);
      });
    } else if (kind === 'boxes') {
      // Shallow trays, some with fish in them and some stacked
      for (const [bx, by, high] of [[-7, 0, 1], [4, 1.5, 2], [5, -8, 1]]) for (let k = 0; k < high; k++) put('box', bx + k, by, k * 4, [5, 3.5], 4, (b) => {
        b.ink(k ? INK.turquoise : INK.cream).box(0, 0, 0, 10, 7, 4, k + 1 === high ? mixRgb(rgb(INK.turquoise), rgb(INK.cream), 0.6) : INK.sand);
        if (k + 1 === high) for (const s of [-2.6, 0, 2.6]) b.ink(INK.stain).face([[s - 0.7, -2.2, 4.2], [s + 0.7, -2.2, 4.2], [s + 0.7, 2.2, 4.2], [s - 0.7, 2.2, 4.2]]);
      });
    } else {
      // Wicker pots, round shouldered
      for (const [bx, by] of [[-5, 1], [4, 3], [1, -5.5]]) put('box', bx, by, 0, 4.6, 7, (b) => b.ink(mixRgb(rgb(INK.earth), rgb(INK.bark), random() * 0.5)).lathe([[0, 0], [4.4, 0], [4.8, 2.4], [3.4, 6], [1.6, 7], [1.3, 5.6]], 8, [0.4, 0.5, 0.9, 1, 0.9, 0.3]));
    }
  });
}

/** Mahogany runabout. */
export function runabout(land: Scenery, x: number, y: number, angle: number, random: Random) {
  launch(land, x, y, angle, BOATS.runabout, 1, random, (b) => {
    const wood = mixRgb(rgb(INK.clay), rgb(INK.bark), 0.45);
    hull(b, BOATS.runabout, { side: 8, stern: 0.78, hull: darker(wood, 0.8), stripe: INK.cream, deck: wood, deep: 0.3 });
    for (const k of [-6, 0, 6]) b.ink(INK.sand, SURFACE.afloat).face([[6, k - 0.5, 10.4], [30, k * 0.4 - 0.4, 13.2], [30, k * 0.4 + 0.4, 13.2], [6, k + 0.5, 10.4]]);
    box(b, INK.navy, -8, 0, 8.4, 24, 16, 0.6, INK.turquoise);
    for (const s of [-14, -3]) box(b, INK.cream, s, 0, 8.6, 4, 15, 4.5, INK.cream);
    b.ink(INK.navy, SURFACE.afloat).face([[7, 8.6, 9.6], [7, -8.6, 9.6], [2, -7.6, 15], [2, 7.6, 15]]);
    b.ink(mixRgb(rgb(INK.turquoise), rgb(INK.cream), 0.4), SURFACE.afloat).face([[7, -8.6, 9.6], [7, 8.6, 9.6], [2, 7.6, 15], [2, -7.6, 15]]);
  });
}

/** Sailing yacht. Under way it carries both sails; moored, a cream roll along the boom. */
export function yacht(land: Scenery, x: number, y: number, angle: number, random: Random, options: { sailing?: boolean; size?: number; sail?: Ink; hull?: Ink } = {}) {
  const { sailing = false, size = 1, sail = INK.cream, hull: ink = pick(random, [INK.cream, INK.cream, INK.navy, INK.teal, INK.vermilion]) } = options;
  launch(land, x, y, angle, BOATS.yacht, size, random, (b) => {
    hull(b, BOATS.yacht, { side: 9, stern: 0.5, hull: ink, stripe: ink === INK.cream ? INK.vermilion : INK.cream, deck: INK.sand, deep: 0.4 });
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
      furled(b, [-29, 0, 23], [10, 0, 23], 2.8, sail);
    }
  });
}

export function buoy(land: Scenery, x: number, y: number, random: Random, ink: Ink = INK.vermilion) {
  launch(land, x, y, 0, [12, 12], 1, random, (b) => {
    b.ink(ink, SURFACE.afloat).lathe([[5, -1], [6, 3], [4.6, 7], [1, 9], [0.8, 14], [0, 14]], 8);
  });
}

/** A wooden cradle holds this one up on the hard. */
export function boatAshore(land: Scenery, x: number, y: number, angle: number, random: Random) {
  land.loose('heavy', { x, y, angle, half: [25, 9], height: 14 }, () => cradled(land, x, y, angle, random));
}

function cradled(land: Scenery, x: number, y: number, angle: number, random: Random) {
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
