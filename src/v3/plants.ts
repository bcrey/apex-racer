// What grows on the headland besides the trees in props.ts: palms on the
// promenade, lemons, vines, and sheaves standing in the wheat.
import { INK, mixRgb, rgb, type Rgb } from './look';
import { SURFACE, type MeshBuilder, type Scenery } from './mesh';

type Random = () => number;
const between = (random: Random, a: number, b: number) => a + (b - a) * random();

/** One frond: out, up a little, and over. A spine with a blade folded down on each side. */
function frond(b: MeshBuilder, angle: number, x: number, y: number, z: number, length: number, lift: number, droop: number, wide: number) {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const parts = 5;
  const at = (t: number, side: number) => {
    const r = length * t, w = side * wide * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7;
    return [x + dx * r - dy * w, y + dy * r + dx * w, z + lift * Math.sin(t * 2.0) - droop * t * t - Math.abs(side) * wide * 0.42];
  };
  for (let i = 0; i < parts; i++) {
    const [t0, t1] = [i / parts, (i + 1) / parts];
    b.face([at(t0, 0), at(t1, 0), at(t1, 1), at(t0, 1)], 1);
    b.face([at(t0, 0), at(t0, -1), at(t1, -1), at(t1, 0)], 1);
  }
}

/** Date palm: a rough leaning trunk and a star of fronds. */
export function palm(land: Scenery, x: number, y: number, random: Random, size = 1) {
  land.loose('tree', { x, y, half: 4 * size, height: 70 * size }, () => growPalm(land, x, y, random, size));
}

function growPalm(land: Scenery, x: number, y: number, random: Random, size: number) {
  const height = between(random, 62, 84) * size;
  const [lx, ly] = [between(random, -10, 10), between(random, -4, 8)];
  const b = land.at(x, y);
  const parts = 6;
  let last: number[] | null = null;
  for (let i = 0; i <= parts; i++) {
    const t = i / parts, r = (4.6 - 1.6 * t + (i === 0 ? 1.4 : 0)) * size;
    b.ink(mixRgb(rgb(INK.bark), rgb(INK.sand), i % 2 ? 0.28 : 0.12));
    const ring: number[] = [];
    for (let k = 0; k <= 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      ring.push(b.vertex(lx * t * t + Math.cos(a) * r, ly * t * t + Math.sin(a) * r, height * t, Math.cos(a), Math.sin(a), 0, 0.55 + 0.3 * t));
    }
    if (last) for (let k = 0; k < 7; k++) {
      b.triangle(last[k], last[k + 1], ring[k + 1]);
      b.triangle(last[k], ring[k + 1], ring[k]);
    }
    last = ring;
  }
  const turn = random() * 6.28;
  const tint = random();
  const green: Rgb = mixRgb(rgb(INK.pine), rgb(INK.scrub), 0.25 + tint * 0.5);
  const layers: readonly (readonly [number, number, number, number, number])[] = [[9, 1, 5, 27, 5.2], [7, 0.86, 13, 15, 4.6], [5, 0.62, 19, 5, 3.8]];
  layers.forEach(([count, reach, lift, droop, wide], ring) => {
    for (let i = 0; i < count; i++) {
      const a = turn + ring * 0.4 + ((i + between(random, -0.16, 0.16)) / count) * Math.PI * 2;
      b.ink(mixRgb(green, rgb(ring === 0 ? INK.pineDark : INK.meadow), ring === 0 ? 0.35 : 0.2 * ring + random() * 0.16), SURFACE.leaves);
      frond(b, a, lx, ly, height, between(random, 35, 42) * reach * size, lift * size, droop * size, wide * size);
    }
  });
  b.ink(INK.mustard).blob(lx + 3, ly + 4, height - 3, 3.4 * size, 3.4 * size, 4 * size, { coarse: true });
}

/** Lemon tree: a dark ball hung with lamps of yellow. */
export function lemon(land: Scenery, x: number, y: number, random: Random, size = 1) {
  land.loose('tree', { x, y, half: 4 * size, height: 26 * size }, () => growLemon(land, x, y, 0, random, size));
}

/** A small one in a clay pot, as they stand on every square and terrace in Italy. */
export function pottedLemon(land: Scenery, x: number, y: number, random: Random) {
  // No roots: it goes over, and comes to rest on its crown
  land.loose('pole', { x, y, half: 5, height: 24, rest: 1.12 }, () => {
    const b = land.at(x, y);
    b.ink(INK.clay).lathe([[4, 0], [5.4, 6.4], [6.2, 6.6], [6.2, 8.4], [5, 8.4], [5, 7.4]], 10, [0.4, 0.8, 0.9, 1, 1, 0.5]);
    b.ink(INK.bark).lathe([[5, 7.4], [0, 7.6]], 10, 0.6);
    growLemon(land, x, y, 6, random, 0.62);
  });
}

function growLemon(land: Scenery, x: number, y: number, foot: number, random: Random, size: number) {
  const b = land.at(x, y, foot);
  const r = between(random, 15, 19) * size, z = 17 * size + r * 0.55;
  b.ink(INK.bark).box(0, 0, 0, 3.2, 3.2, z);
  const crown = { x: 0, y: 0, z: z - r * 0.4, mix: 0.4 };
  const green = mixRgb(rgb(INK.pine), rgb(INK.scrub), random() * 0.3);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.09 + random(), d = i === 3 ? 0 : r * 0.42;
    b.ink(green, SURFACE.leaves).dense(() => b.blob(Math.cos(a) * d, Math.sin(a) * d, z + (i === 3 ? r * 0.35 : 0), r * 0.68, r * 0.68, r * 0.6, { rough: 0.1, seed: Math.floor(random() * 1e6), crown, under: 0.9 }));
  }
  b.ink(INK.mustard);
  for (let i = 0; i < 9; i++) {
    const a = random() * 6.28, e = between(random, 0.2, 1.25);
    const [c, s] = [Math.cos(e), Math.sin(e)];
    b.blob(Math.cos(a) * c * r * 1.02, Math.sin(a) * c * r * 1.02, z + s * r * 0.92, 2.2, 2.2, 2.6, { tiny: true, under: 0 });
  }
}

/** A row of vines on their wires, from one end to the other. */
export function vineRow(land: Scenery, x0: number, y0: number, x1: number, y1: number, random: Random) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const [dx, dy] = [(x1 - x0) / length, (y1 - y0) / length];
  const turn = Math.atan2(dy, dx);
  for (let s = 6; s < length - 4; s += 15) {
    if (random() < 0.05) continue;
    const [x, y] = [x0 + dx * s, y0 + dy * s];
    land.loose('tree', { x, y, angle: turn, half: [7, 4], height: 14 }, () => {
      const b = land.at(x, y, 0, turn);
      const tint = random();
      b.ink(mixRgb(rgb(tint < 0.25 ? INK.scrub : INK.pine), rgb(INK.meadow), random() * 0.55), SURFACE.leaves);
      // Leaves down to the ground, so that a row and its shade are one drawing
      const [along, across, wide, high] = [between(random, -1.5, 1.5), between(random, -1, 1), between(random, 5, 6.6), between(random, 6, 7.4)];
      b.dense(() => b.blob(along, across, high * 0.94, 9.6, wide, high, { rough: 0.16, seed: Math.floor(random() * 1e6), coarse: true, under: 0.9 }));
      if (tint > 0.82) b.ink(INK.rose).blob(between(random, -5, 5), 5.6, 7, 1.6, 1.6, 2.6, { tiny: true });
    });
  }
}

/** A picker's basket, full. */
export function basket(land: Scenery, x: number, y: number) {
  land.loose('box', { x, y, half: 3.6, height: 6 }, () => {
    const b = land.at(x, y);
    b.ink(INK.earth).lathe([[0, 0], [2.8, 0], [3.8, 5]], 8, [0.4, 0.6, 1]);
    b.ink(mixRgb(rgb(INK.navy), rgb(INK.coral), 0.45)).lathe([[3.6, 4.6], [2, 6], [0, 6.3]], 8);
  });
}

/** Sheaves stood up together to dry. */
export function stook(land: Scenery, x: number, y: number, random: Random, size = 1) {
  land.loose('heavy', { x, y, half: 8 * size, height: 20 * size }, () => {
    const b = land.at(x, y, 0, random() * 6, size);
    b.ink(mixRgb(rgb(INK.straw), rgb(INK.mustard), 0.35 + random() * 0.3), SURFACE.stone);
    b.lathe([[9, 0], [6.4, 8], [3, 15], [2.6, 16]], 8, [0.5, 0.9, 1, 1]);
    b.ink(mixRgb(rgb(INK.sand), rgb(INK.mustard), 0.3)).lathe([[2.6, 16], [6.5, 21], [0, 19.4]], 8, [0.9, 1, 0.7]);
  });
}

/** Clipped hedge between two points. */
export function hedge(land: Scenery, x0: number, y0: number, x1: number, y1: number, random: Random, height = 13, thick = 12) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const parts = Math.max(1, Math.round(length / 24));
  for (let i = 0; i < parts; i++) {
    const t = (i + 0.5) / parts;
    const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    land.loose('tree', { x, y, angle, half: [length / parts / 2, thick * 0.4], height }, () => {
      const b = land.at(x, y, 0, angle);
      b.ink(mixRgb(rgb(INK.pine), rgb(INK.scrub), 0.2 + random() * 0.25), SURFACE.leaves);
      b.dense(() => b.blob(0, 0, height * 0.5, (length / parts) * 0.66, thick * 0.6, height * 0.62, { rough: 0.06, seed: Math.floor(random() * 1e6), under: 0.8 }));
    });
  }
}

/** Agave on a dry bank: a rosette of blue-green blades. */
export function agave(land: Scenery, x: number, y: number, random: Random, size = 1) {
  land.loose('tree', { x, y, half: 5 * size, height: 12 * size }, () => {
    const b = land.at(x, y);
    const turn = random() * 6;
    for (let i = 0; i < 11; i++) {
      const a = turn + i * 2.4, up = i / 11, r = (16 - up * 7) * size;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      b.ink(mixRgb(rgb(INK.turquoise), rgb(INK.pine), 0.55 - up * 0.25));
      const tip = [c * r, s * r, (5 + up * 15) * size], w = 2.6 * size;
      b.face([[c * 2, s * 2, 2], [c * r * 0.5 + s * w, s * r * 0.5 - c * w, (4 + up * 7) * size], tip, [c * r * 0.5 - s * w, s * r * 0.5 + c * w, (4 + up * 7) * size]]);
    }
  });
}
