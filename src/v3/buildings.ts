// Houses, towers and the rest of the masonry of Capo Apice. The camera always
// looks north, so walls that face north are left plain: nobody sees them.
import { INK, mixRgb, rgb, type Rgb } from './look';
import { SURFACE, TILE_SPAN, type MeshBuilder, type Scenery } from './mesh';

type Random = () => number;
type Ink = string | Rgb;
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const tone = (ink: Ink): Rgb => (typeof ink === 'string' ? rgb(ink) : ink);
const darker = (ink: Ink, by: number): Rgb => {
  const [r, g, b] = tone(ink);
  return [r * by, g * by, b * by];
};

/** Height of one storey, about two and a half metres. */
export const STOREY = 28;

/** Lime-washed walls, the way a fishing town paints them. */
export const PLASTER: readonly Rgb[] = [
  mixRgb(rgb(INK.rose), rgb(INK.cream), 0.25), mixRgb(rgb(INK.coral), rgb(INK.cream), 0.30), mixRgb(rgb(INK.mustard), rgb(INK.cream), 0.48),
  rgb(INK.paper), mixRgb(rgb(INK.vermilion), rgb(INK.rose), 0.58), rgb(INK.sand), mixRgb(rgb(INK.turquoise), rgb(INK.cream), 0.55), mixRgb(rgb(INK.earth), rgb(INK.cream), 0.45),
];
const TILES: readonly Rgb[] = [rgb(INK.clay), mixRgb(rgb(INK.clay), rgb(INK.coral), 0.4), mixRgb(rgb(INK.clay), rgb(INK.earth), 0.45), darker(INK.clay, 0.92)];
const SHUTTERS = [INK.teal, INK.scrub, INK.navy, INK.vermilion, INK.pine, INK.turquoise];

/** A thin strut from one point to another, square in section. */
export function strut(b: MeshBuilder, p: readonly number[], q: readonly number[], r: number) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  // Two directions across it
  const flat = Math.hypot(d[0], d[1]);
  const s = flat > 1e-3 ? [-d[1] / flat, d[0] / flat, 0] : [1, 0, 0];
  const t = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l];
  const corner = (o: readonly number[], a: number, c: number) => [0, 1, 2].map((k) => o[k] + (s[k] * a + t[k] * c) * r);
  const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  ring.forEach(([a, c], i) => {
    const [e, f] = ring[(i + 1) % 4];
    b.face([corner(p, a, c), corner(p, e, f), corner(q, e, f), corner(q, a, c)]);
  });
}

type Side = 'south' | 'north' | 'east' | 'west';

/** An upright rectangle on one side of a box: from a0 to a1 along it, `out` in front of `at`. */
function panel(b: MeshBuilder, side: Side, at: number, a0: number, a1: number, z0: number, z1: number, open: number | readonly number[] = 1, uv?: readonly (readonly number[])[]) {
  if (side === 'south') b.face([[a1, at, z0], [a0, at, z0], [a0, at, z1], [a1, at, z1]], open, uv);
  else if (side === 'north') b.face([[a0, -at, z0], [a1, -at, z0], [a1, -at, z1], [a0, -at, z1]], open, uv);
  else if (side === 'east') b.face([[at, a0, z0], [at, a1, z0], [at, a1, z1], [at, a0, z1]], open, uv);
  else b.face([[-at, a1, z0], [-at, a0, z0], [-at, a0, z1], [-at, a1, z1]], open, uv);
}

type Turn = readonly [number, number];
/** A point drawn on one side of a box, `h` to the right as you stand looking at it. */
const onSide = (side: Side, at: number, h: number, z: number) => (side === 'south' ? [h, at, z] : side === 'north' ? [-h, -at, z] : side === 'east' ? [at, -h, z] : [-at, h, z]);

/** The sides of something turned by `angle` that can be seen from the south. */
const SIDES: readonly (readonly [Side, number])[] = [['south', Math.PI / 2], ['east', 0], ['north', -Math.PI / 2], ['west', Math.PI]];
const seen = (angle: number) => SIDES.filter(([, facing]) => Math.sin(angle + facing) > -0.35).map(([side]) => side);

/** A window with its shutters open, or shut for the siesta. */
function window_(b: MeshBuilder, side: Side, at: number, s: number, z: number, random: Random, shutter: Ink, wide = 8, high = 13) {
  const lit = random() < 0.6 ? 0.4 + random() * 0.6 : 0;
  if (random() < 0.22) {
    b.ink(shutter);
    panel(b, side, at + 0.5, s - wide / 2 - 0.6, s + wide / 2 + 0.6, z, z + high, 0.85);
    b.ink(darker(shutter, 0.62));
    panel(b, side, at + 0.6, s - 0.5, s + 0.5, z, z + high, 0.85);
  } else {
    b.ink(INK.navy, SURFACE.window);
    panel(b, side, at + 0.4, s - wide / 2, s + wide / 2, z, z + high, [0.8, 0.8, 0.35, 0.35], [[lit, 0], [lit, 0], [lit, 0], [lit, 0]]);
    b.ink(shutter);
    for (const k of [-1, 1]) {
      const from = s + k * (wide / 2 + 0.4), to = from + k * 4.6;
      panel(b, side, at + 1, Math.min(from, to), Math.max(from, to), z - 0.6, z + high + 0.4);
    }
  }
  b.ink(INK.cream);
  panel(b, side, at + 1.2, s - wide / 2 - 1, s + wide / 2 + 1, z - 2.2, z - 0.6);
}

/** Tiled roof over a box `length` by `width`, its eaves at height `z`. */
export function tiledRoof(b: MeshBuilder, length: number, width: number, z: number, ink: Ink, kind: 'hip' | 'gable', pitch = 0.46, eaves = 5) {
  // The ridge runs along the longer side
  const swap = width > length;
  const [L, W] = [(swap ? width : length) / 2 + eaves, (swap ? length : width) / 2 + eaves];
  const at = (x: number, y: number, h: number) => (swap ? [-y, x, h] : [x, y, h]);
  const top = z + W * pitch;
  const slope = Math.hypot(W, top - z) / TILE_SPAN;
  const R = kind === 'hip' ? Math.max(0.5, L - W) : L;
  const u = (x: number) => (x + L) / TILE_SPAN;
  b.ink(ink, SURFACE.tiles);
  b.face([at(-R, 0, top), at(R, 0, top), at(L, W, z), at(-L, W, z)], [1, 1, 0.9, 0.9], [[u(-R), 0], [u(R), 0], [u(L), slope], [u(-L), slope]]);
  b.face([at(-L, -W, z), at(L, -W, z), at(R, 0, top), at(-R, 0, top)], [0.9, 0.9, 1, 1], [[u(-L), slope], [u(L), slope], [u(R), 0], [u(-R), 0]]);
  if (kind === 'hip') {
    const v = (y: number) => (y + W) / TILE_SPAN;
    b.face([at(R, 0, top), at(L, -W, z), at(L, W, z)], [1, 0.9, 0.9], [[v(0), 0], [v(-W), slope], [v(W), slope]]);
    b.face([at(-R, 0, top), at(-L, W, z), at(-L, -W, z)], [1, 0.9, 0.9], [[v(0), 0], [v(W), slope], [v(-W), slope]]);
  }
  // The thickness of the eaves, then a line of ridge tiles
  b.ink(darker(ink, 0.66));
  const edge = [at(L, W, 0), at(-L, W, 0), at(-L, -W, 0), at(L, -W, 0)];
  edge.forEach(([x0, y0], i) => {
    const [x1, y1] = edge[(i + 1) % 4];
    b.face([[x0, y0, z - 2.4], [x1, y1, z - 2.4], [x1, y1, z], [x0, y0, z]]);
  });
  b.ink(mixRgb(tone(ink), rgb(INK.cream), 0.28));
  if (R > 1) b.face([at(-R, -1.5, top + 0.2), at(R, -1.5, top + 0.2), at(R, 1.5, top + 0.2), at(-R, 1.5, top + 0.2)]);
  return top;
}

export type HouseOptions = {
  length: number;
  width: number;
  floors?: number;
  wall?: Ink;
  roof?: 'hip' | 'gable' | 'terrace';
  tiles?: Ink;
  shutter?: Ink;
  /** Stands this far up, on a terrace. */
  z?: number;
  /** A striped awning over the ground floor, for a shop or a bar. */
  awning?: readonly [string, string];
};

/** A town house. Its front looks towards +y before turning. Returns its height. */
export function house(land: Scenery, x: number, y: number, angle: number, random: Random, options: HouseOptions) {
  const { length: l, width: w, floors = 2, wall = pick(random, PLASTER), roof = 'hip', tiles = pick(random, TILES), shutter = pick(random, SHUTTERS), z = 0, awning } = options;
  const b = land.at(x, y, z, angle);
  const high = floors * STOREY + 4;
  land.fixed({ x, y, z, angle, half: [l / 2, w / 2], height: high, block: true });
  b.ink(wall, SURFACE.stone).box(0, 0, 0, l, w, high);
  for (const side of seen(angle)) {
    const [across, at] = side === 'south' || side === 'north' ? [l, w / 2] : [w, l / 2];
    // A band of paler plaster at the foot and the corners holds the wall together
    b.ink(mixRgb(tone(wall), rgb(INK.cream), 0.55));
    panel(b, side, at + 0.3, -across / 2, across / 2, high - 4, high - 1);
    b.ink(darker(wall, 0.80));
    panel(b, side, at + 0.3, -across / 2, across / 2, 0, 5, 0.5);
    const bays = Math.max(1, Math.floor((across - 8) / 22));
    for (let floor = 0; floor < floors; floor++) {
      for (let i = 0; i < bays; i++) {
        const s = ((i + 0.5) / bays - 0.5) * (across - 6);
        const door = floor === 0 && side === 'south' && i === Math.floor(bays / 2);
        if (door) {
          b.ink(shutter);
          panel(b, side, at + 0.5, s - 5, s + 5, 0, 19, 0.7);
          b.ink(INK.cream);
          panel(b, side, at + 0.7, s - 6.5, s + 6.5, 19, 21.5);
          b.ink(INK.concrete, SURFACE.stone).box(s, at + 3.4, 0, 15, 7, 2.2, INK.cream);
        } else if (floor > 0 || !awning || side !== 'south') {
          window_(b, side, at, s, floor * STOREY + 9, random, shutter);
        } else {
          b.ink(INK.navy, SURFACE.window);
          panel(b, side, at + 0.4, s - 7, s + 7, 4, 20, 0.6, [[0.9, 0], [0.9, 0], [0.9, 0], [0.9, 0]]);
        }
      }
    }
    if (awning && side === 'south') stripedAwning(b, l * 0.94, w / 2, 24, 17, 15, awning);
  }
  let top = high;
  if (roof === 'terrace') {
    // Low walls round a tiled floor, with something going on up there
    b.ink(mixRgb(rgb(INK.rose), rgb(INK.sand), 0.5)).face([[-l / 2, -w / 2, high + 0.4], [l / 2, -w / 2, high + 0.4], [l / 2, w / 2, high + 0.4], [-l / 2, w / 2, high + 0.4]], 0.75);
    b.ink(wall, SURFACE.stone);
    b.box(0, -w / 2 + 1.5, high, l, 3, 8, INK.cream);
    b.box(0, w / 2 - 1.5, high, l, 3, 8, INK.cream);
    for (const k of [-1, 1]) b.box(k * (l / 2 - 1.5), 0, high, 3, w - 6, 8, INK.cream);
    laundry(b, -l * 0.3, -w * 0.12, l * 0.3, -w * 0.12, high, random);
    top = high + 8;
  } else {
    if (roof === 'gable') {
      const rise = (Math.min(l, w) / 2) * 0.46;
      b.ink(wall, SURFACE.stone);
      if (l >= w) {
        b.face([[l / 2, -w / 2, high], [l / 2, w / 2, high], [l / 2, 0, high + rise]]);
        b.face([[-l / 2, w / 2, high], [-l / 2, -w / 2, high], [-l / 2, 0, high + rise]]);
      } else {
        b.face([[l / 2, w / 2, high], [-l / 2, w / 2, high], [0, w / 2, high + rise]]);
        b.face([[-l / 2, -w / 2, high], [l / 2, -w / 2, high], [0, -w / 2, high + rise]]);
      }
    }
    top = tiledRoof(b, l, w, high, tiles, roof);
    const [cx, cy] = [l * between(random, -0.3, 0.3), w * between(random, -0.22, 0.05)];
    b.ink(wall, SURFACE.stone).box(cx, cy, high + 6, 6, 7, top - high + 2);
    b.ink(darker(tiles, 0.9)).box(cx, cy, top + 8, 8.4, 9.4, 2);
  }
  return z + top;
}

/** Cloth on a frame, sloping out from a wall that faces +y. */
export function stripedAwning(b: MeshBuilder, length: number, from: number, z0: number, z1: number, deep: number, inks: readonly [Ink, Ink]) {
  const stripes = Math.max(4, Math.round(length / 9));
  for (let i = 0; i < stripes; i++) {
    const [a, c] = [(-0.5 + i / stripes) * length, (-0.5 + (i + 1) / stripes) * length];
    b.ink(inks[i % 2]);
    b.face([[a, from, z0], [c, from, z0], [c, from + deep, z1], [a, from + deep, z1]]);
    const m = (a + c) / 2;
    b.face([[c, from + deep, z1 - 2.6], [m, from + deep, z1 - 4], [a, from + deep, z1 - 2.6], [a, from + deep, z1], [c, from + deep, z1]], 0.9);
  }
}

/** A line of washing between two posts. */
export function laundry(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z: number, random: Random) {
  b.ink(INK.bark).box(x0, y0, z, 1.2, 1.2, 15);
  b.box(x1, y1, z, 1.2, 1.2, 15);
  washing(b, x0, y0, x1, y1, z + 14, random);
}

/** Washing on a line at height `z`, from wall to wall across a lane. */
export function washing(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z: number, random: Random) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  b.ink(INK.cream);
  strut(b, [x0, y0, z], [x1, y1, z], 0.3);
  let s = length > 40 ? 5 : 2;
  while (s < length - (length > 40 ? 8 : 5)) {
    const wide = between(random, 4, 8), t0 = s / length, t1 = Math.min(1, (s + wide) / length), drop = between(random, 6, 9.5);
    b.ink(pick(random, [INK.cream, INK.cream, INK.paper, INK.coral, INK.turquoise, INK.mustard]));
    const [ax, ay, bx, by] = [x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1];
    const lift = 3.5;
    b.face([[bx, by + lift, z - drop], [ax, ay + lift, z - drop], [ax, ay, z], [bx, by, z]]);
    s += wide + between(random, 1.5, 4);
  }
}

/** Steps up a lane that runs away from the camera. Returns how high they end. */
export function steps(land: Scenery, x: number, y: number, width: number, count: number, deep = 13, rise = 1.7) {
  const b = land.at(x, y);
  for (let i = 0; i < count; i++) {
    b.ink(mixRgb(rgb(INK.stain), rgb(INK.concrete), 0.35), SURFACE.stone).box(0, -(i + 0.5) * deep, 0, width, deep, (i + 1) * rise, i % 3 ? INK.concrete : mixRgb(rgb(INK.concrete), rgb(INK.stain), 0.4));
    // The worn edge of each step
    b.ink(INK.cream).face([[-width / 2, -i * deep - 2.4, (i + 1) * rise + 0.15], [width / 2, -i * deep - 2.4, (i + 1) * rise + 0.15], [width / 2, -i * deep, (i + 1) * rise + 0.15], [-width / 2, -i * deep, (i + 1) * rise + 0.15]]);
  }
  return count * rise;
}

/** A flower pot. */
export function pot(land: Scenery, x: number, y: number, random: Random, z = 0, flower: Ink = pick(random, [INK.coral, INK.vermilion, INK.cream, INK.mustard, INK.pine])) {
  land.loose('box', { x, y, z, half: 3, height: 9 }, () => {
    const b = land.at(x, y, z, random() * 6, between(random, 0.85, 1.25));
    b.ink(INK.clay).lathe([[0, 0], [2, 0], [3.1, 4.4], [2.4, 4.6]], 7, [0.4, 0.6, 1, 0.4]);
    b.ink(INK.pine, SURFACE.leaves).blob(0, 0, 7, 4, 4, 3.6, { coarse: true, rough: 0.2, seed: random() * 90 });
    if (flower !== INK.pine) for (let i = 0; i < 4; i++) b.ink(flower).blob(Math.cos(i * 1.7) * 2.6, Math.sin(i * 1.7) * 2.6, 9 + (i % 2) * 1.2, 1.5, 1.5, 1.2, { tiny: true });
  });
}

/** The harbour cat. */
export function cat(land: Scenery, x: number, y: number, z: number, angle: number, ink: Ink = INK.rubber) {
  land.loose('person', { x, y, z, half: 3, height: 8 }, () => {
    const b = land.at(x, y, z, angle, 1.15);
    b.ink(ink).blob(0, 0, 2.2, 3.2, 1.7, 2.1, { coarse: true });
    b.blob(3, 0, 4.4, 1.6, 1.5, 1.4, { coarse: true });
    for (const k of [-0.9, 0.9]) b.face([[3.4, k - 0.6, 5.2], [3.4, k + 0.6, 5.2], [3.1, k, 7]], 1);
    strut(b, [-2.8, 0, 1.4], [-5.4, 1.6, 1], 0.5);
    strut(b, [-5.4, 1.6, 1], [-5.8, 3.8, 1.6], 0.45);
  });
}

/** A stone fountain in a square, with water in it. */
export function fountain(land: Scenery, x: number, y: number, size = 1) {
  const b = land.at(x, y, 0, 0, size);
  land.fixed({ x, y, angle: 0, half: [17 * size, 17 * size], height: 7.5 * size });
  b.ink(INK.concrete, SURFACE.stone).lathe([[25, 0], [25, 2], [21, 2.1]], 16, [0.6, 1, 1]);
  b.ink(INK.cream, SURFACE.stone).lathe([[19, 2], [20, 7.5], [16.6, 7.6], [16.6, 4.5]], 16, [0.6, 1, 1, 0.5]);
  b.ink(INK.turquoise).lathe([[16.6, 5.4], [0, 5.5]], 16);
  b.ink(INK.cream, SURFACE.stone).lathe([[3.4, 5], [2.4, 15], [8.6, 18], [8.8, 19.4], [6.8, 19.5], [6.6, 18.4]], 12, [0.6, 0.8, 1, 1, 1, 0.6]);
  b.ink(INK.turquoise).lathe([[6.7, 18.8], [0, 18.9]], 12);
  b.ink(INK.cream, SURFACE.stone).lathe([[1.6, 18], [1.1, 25], [2.4, 27.4], [0, 29.4]], 8);
}

/** The lip of a quay: big worn stones, no two the same length. The land lies to the right of the line. */
export function coping(land: Scenery, line: readonly Turn[], random: Random) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [x0, y0] = line[i], [x1, y1] = line[i + 1];
    const length = Math.hypot(x1 - x0, y1 - y0), [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
    const count = Math.max(1, Math.round(length / 27));
    let from = 0;
    for (let k = 0; k < count; k++) {
      const to = k + 1 === count ? length : ((k + 1 + between(random, -0.24, 0.24)) / count) * length;
      const middle = (from + to) / 2, deep = between(random, 7.6, 9);
      land.at(x0 + ux * middle - uy * (deep / 2 - 0.4), y0 + uy * middle + ux * (deep / 2 - 0.4), 0, Math.atan2(uy, ux))
        .ink(INK.stain, SURFACE.stone).box(0, 0, 0, to - from - 0.9, deep, between(random, 2.6, 3.3), mixRgb(rgb(INK.concrete), rgb(random() < 0.3 ? INK.stain : INK.cream), random() * 0.55));
      from = to;
    }
  }
}

/** Bell tower, square and slim, with a cap of tiles or old copper. */
export function campanile(land: Scenery, x: number, y: number, angle: number, height: number, options: { wall?: Ink; cap?: 'tiles' | 'copper'; size?: number; z?: number } = {}) {
  const { wall = mixRgb(rgb(INK.rose), rgb(INK.cream), 0.4), cap = 'copper', size = 30, z = 0 } = options;
  const b = land.at(x, y, z, angle);
  const belfry = height - 40;
  land.fixed({ x, y, z, angle, half: [size / 2, size / 2], height });
  b.ink(darker(wall, 0.9), SURFACE.stone).box(0, 0, 0, size + 5, size + 5, 12, INK.cream);
  b.ink(wall, SURFACE.stone).box(0, 0, 12, size, size, height - 12);
  for (const at of [height * 0.36, belfry - 6, height - 4]) b.ink(INK.cream).box(0, 0, at, size + 3, size + 3, 3.2);
  for (const side of seen(angle)) {
    b.ink(INK.navy, SURFACE.window);
    const lit = [[0.75, 0], [0.75, 0], [0.75, 0], [0.75, 0]];
    for (const s of [-size * 0.21, size * 0.21]) {
      panel(b, side, size / 2 + 0.5, s - 4.2, s + 4.2, belfry + 2, belfry + 22, [0.6, 0.6, 0.2, 0.2], lit);
      // Rounded heads
      for (const [k, h] of [[3.4, 24.5], [2, 26]] as const) panel(b, side, size / 2 + 0.5, s - k, s + k, belfry + h - 2.5, belfry + h, 0.2, lit);
    }
    // The clock, at ten past ten, with a light behind it
    const dial = (out: number, points: readonly Turn[]) => b.face(points.map(([h, v]) => onSide(side, size / 2 + out, h, belfry - 19 + v)));
    const ring = (r: number) => Array.from({ length: 14 }, (_, i): Turn => [Math.sin((i / 14) * Math.PI * 2) * r, Math.cos((i / 14) * Math.PI * 2) * r]);
    const hand = (turn: number, long: number, wide: number) => {
      const [h, v] = [Math.sin(turn), Math.cos(turn)];
      dial(1.2, [[-h * 1.6 - v * wide, -v * 1.6 + h * wide], [h * long, v * long], [-h * 1.6 + v * wide, -v * 1.6 - h * wide]]);
    };
    b.ink(INK.navy);
    dial(0.6, ring(10));
    b.ink(INK.paper, SURFACE.lamp);
    dial(0.9, ring(8.4));
    b.ink(INK.navy);
    hand(-1.02, 5, 1.5);
    hand(1.05, 7.4, 1.1);
  }
  if (cap === 'tiles') {
    tiledRoof(b, size, size, height, INK.clay, 'hip', 0.95, 3);
  } else {
    b.ink(INK.teal).lathe([[size * 0.54, height], [size * 0.52, height + 7], [size * 0.40, height + 16], [size * 0.2, height + 22], [3, height + 25]], 10);
    b.ink(INK.mustard).lathe([[2.4, height + 25], [2.4, height + 29], [0.8, height + 30], [0.8, height + 42], [0, height + 42]], 5);
  }
}

/** A chapel: a plain nave with a rose window over the door. */
export function chapel(land: Scenery, x: number, y: number, angle: number, random: Random, options: { length?: number; width?: number; wall?: Ink; z?: number } = {}) {
  const { length = 104, width = 58, wall = INK.cream, z = 0 } = options;
  const b = land.at(x, y, z, angle);
  // The nave runs away from the front, which looks along +y
  const high = 58;
  land.fixed({ x, y, z, angle, half: [width / 2, length / 2], height: high, block: true });
  b.ink(wall, SURFACE.stone).box(0, 0, 0, width, length, high);
  b.face([[width / 2, length / 2, high], [-width / 2, length / 2, high], [0, length / 2, high + (width / 2) * 0.6]]);
  tiledRoof(b, width, length, high, pick(random, TILES), 'gable', 0.6, 3);
  const f = length / 2;
  b.ink(mixRgb(rgb(INK.coral), rgb(INK.cream), 0.35));
  for (const s of [-1, 1]) panel(b, 'south', f + 0.6, s * (width / 2 - 3) - 3, s * (width / 2 - 3) + 3, 0, high);
  panel(b, 'south', f + 0.6, -width / 2, width / 2, high - 6, high - 1);
  b.ink(INK.teal);
  panel(b, 'south', f + 0.8, -8, 8, 0, 25, 0.7);
  const ring = (r: number, out: number) => Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2) * -r, f + out, 41 + Math.sin((i / 12) * Math.PI * 2) * r]);
  b.ink(INK.cream).face(ring(8.6, 0.7));
  b.ink(INK.navy, SURFACE.window).face(ring(7, 0.9), 0.6, ring(7, 0.9).map(() => [0.95, 0]));
  b.ink(INK.cream);
  for (let i = 0; i < 3; i++) {
    const [c, s] = [Math.cos((i / 3) * Math.PI), Math.sin((i / 3) * Math.PI)];
    b.face([[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([k, o]) => [c * 7 * k - s * 0.55 * o, f + 1.1, 41 + s * 7 * k + c * 0.55 * o]));
  }
}

/** The light on the point: banded tower, gallery and lantern, with the keeper's house. */
export function lighthouse(land: Scenery, x: number, y: number, random: Random, height = 180) {
  const b = land.at(x, y);
  land.fixed({ x, y, angle: 0, half: [30, 30], height });
  b.ink(INK.concrete, SURFACE.stone).lathe([[40, 0], [38, 9], [26, 9.2], [26, 16], [19, 16.2]], 14, [0.5, 1, 0.8, 1, 0.7]);
  const bands = 5, r0 = 17, r1 = 11.5, base = 16;
  for (let i = 0; i < bands; i++) {
    const [a, c] = [i / bands, (i + 1) / bands];
    b.ink(i % 2 ? INK.vermilion : INK.cream, SURFACE.stone);
    b.lathe([[r0 + (r1 - r0) * a, base + (height - 34 - base) * a], [r0 + (r1 - r0) * c, base + (height - 34 - base) * c]], 14, i ? 1 : [0.7, 1]);
  }
  const top = height - 34;
  b.ink(INK.navy).lathe([[r1, top], [r1 + 6, top + 4], [r1 + 6, top + 6], [8, top + 6.2]], 14, [0.6, 0.8, 1, 0.7]);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    b.ink(INK.cream).box(Math.cos(a) * (r1 + 5), Math.sin(a) * (r1 + 5), top + 6, 1, 1, 6);
  }
  b.ink(INK.paper, SURFACE.lamp).lathe([[7.6, top + 6], [7.6, top + 20]], 10);
  b.ink(INK.navy);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    b.box(Math.cos(a) * 7.8, Math.sin(a) * 7.8, top + 6, 1.2, 1.2, 14);
  }
  b.ink(INK.teal).lathe([[10.5, top + 20], [8, top + 25], [3, top + 30], [1.2, top + 31], [1.2, top + 38], [0, top + 38]], 12);
  house(land, x + 66, y + 14, 0.12, random, { length: 74, width: 46, floors: 1, wall: INK.cream, shutter: INK.vermilion, tiles: INK.clay, roof: 'gable' });
  return { x, y, height: top + 13 };
}

/** A low wall of whitewashed blocks laid end to end, as straight as a string. A car goes through it. */
export function blockWall(land: Scenery, x0: number, y0: number, x1: number, y1: number, height = 7, thick = 5) {
  const length = Math.hypot(x1 - x0, y1 - y0), angle = Math.atan2(y1 - y0, x1 - x0);
  const blocks = Math.round(length / 18), long = length / blocks;
  for (let i = 0; i < blocks; i++) {
    const t = (i + 0.5) / blocks, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    // It takes up a little more room than it needs: only what is broad for its height comes to rest lying down, and not on its end
    land.loose('box', { x, y, angle, half: [long / 2, height * 0.63], height }, () => land.at(x, y, 0, angle).ink(INK.cream, SURFACE.stone).box(0, 0, 0, long, thick, height));
  }
}

/** A dry-stone wall: two rows of blocks fitted by hand, sunk here and fallen there. Nothing holds them but their weight. */
export function dryWall(land: Scenery, line: readonly Turn[], random: Random, height = 10) {
  const age = random() * 6;
  for (let i = 0; i + 1 < line.length; i++) {
    const [x0, y0] = line[i], [x1, y1] = line[i + 1];
    const length = Math.hypot(x1 - x0, y1 - y0), angle = Math.atan2(y1 - y0, x1 - x0), [c, d] = [Math.cos(angle), Math.sin(angle)];
    for (const side of [-1, 1]) for (let s = 0; s < length;) {
      const long = between(random, 6, 12), at = Math.min(length, s + long / 2), out = side * 2.7 + between(random, -0.6, 0.6);
      const sunk = 0.84 + 0.16 * Math.sin((x0 + y0 + s) * 0.045 + age);
      const ink = mixRgb(rgb(INK.concrete), rgb(pick(random, [INK.stain, INK.sand, INK.joint])), random() * 0.7);
      const [x, y, turn] = [x0 + c * at - d * out, y0 + d * at + c * out, angle + between(random, -0.08, 0.08)];
      land.loose('box', { x, y, angle: turn, half: [long / 2, 2.6], height: height * sunk }, () => land.at(x, y, 0, turn)
        .ink(darker(ink, 0.86), SURFACE.stone).box(0, 0, 0, long - 0.7, between(random, 4.6, 6), height * sunk * between(random, 0.8, 1.1), mixRgb(ink, rgb(INK.cream), random() * 0.35)));
      s += long;
    }
  }
}

/** A raised stretch of ground held up by a wall, paved on top. */
export function terrace(land: Scenery, x: number, y: number, angle: number, length: number, width: number, height: number, top: Ink = INK.concrete, wall: Ink = INK.rose) {
  land.fixed({ x, y, angle, half: [length / 2, width / 2], height, block: true });
  land.at(x, y, 0, angle).ink(wall, SURFACE.stone).box(0, 0, 0, length, width, height, top);
}

/** Changing cabins on the beach, each in its own stripes. */
export function beachCabins(land: Scenery, x: number, y: number, angle: number, count: number) {
  const pairs: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.coral, INK.cream], [INK.navy, INK.cream], [INK.turquoise, INK.cream]];
  const wide = 15, deep = 17, high = 25;
  for (let i = 0; i < count; i++) {
    const s = (i - (count - 1) / 2) * (wide + 2.5);
    const [cx, cy] = [x + Math.cos(angle) * s, y + Math.sin(angle) * s];
    const [ink, pale] = pairs[i % pairs.length];
    land.loose('heavy', { x: cx, y: cy, angle, half: [wide / 2, deep / 2], height: high }, () => {
      const b = land.at(cx, cy, 0, angle);
      b.ink(pale).box(0, 0, 0, wide, deep, high);
      // Upright stripes on the front and a peaked roof
      b.ink(ink);
      for (let k = 0; k < 3; k++) panel(b, 'south', deep / 2 + 0.3, -wide / 2 + 1 + k * 5.2, -wide / 2 + 3.6 + k * 5.2, 0, high);
      for (const side of ['east', 'west'] as const) for (let k = 0; k < 3; k++) panel(b, side, wide / 2 + 0.3, -deep / 2 + 1.5 + k * 5.6, -deep / 2 + 4.3 + k * 5.6, 0, high);
      b.ink(pale).face([[wide / 2, deep / 2, high], [-wide / 2, deep / 2, high], [0, deep / 2, high + 8]]);
      b.ink(ink);
      b.face([[0, -deep / 2 - 2, high + 9], [wide / 2 + 2, -deep / 2 - 2, high - 1], [wide / 2 + 2, deep / 2 + 2, high - 1], [0, deep / 2 + 2, high + 9]]);
      b.ink(darker(ink, 0.92));
      b.face([[-wide / 2 - 2, -deep / 2 - 2, high - 1], [0, -deep / 2 - 2, high + 9], [0, deep / 2 + 2, high + 9], [-wide / 2 - 2, deep / 2 + 2, high - 1]]);
    });
  }
}

/** Planks on piles, reaching out over the water. */
export function jetty(land: Scenery, x: number, y: number, angle: number, length: number, width = 22, height = 6) {
  const b = land.at(x, y, 0, angle);
  const planks = Math.round(length / 5);
  for (let i = 0; i < planks; i++) {
    const s = ((i + 0.5) / planks) * length;
    b.ink(mixRgb(rgb(INK.concrete), rgb(INK.bark), 0.28 + 0.24 * ((i * 7919) % 5) / 5)).face([[s - 2.3, -width / 2, height], [s + 2.3, -width / 2, height], [s + 2.3, width / 2, height], [s - 2.3, width / 2, height]]);
  }
  b.ink(darker(INK.bark, 0.7));
  b.face([[length, width / 2, height - 3], [0, width / 2, height - 3], [0, width / 2, height], [length, width / 2, height]]);
  b.face([[length, -width / 2, height - 3], [length, width / 2, height - 3], [length, width / 2, height], [length, -width / 2, height]]);
  for (let s = 6; s <= length; s += 28) for (const k of [-1, 1]) b.ink(INK.bark).lathe([[2, -4], [2, height + 5], [0, height + 5]], 6, 1, s, k * (width / 2));
}
