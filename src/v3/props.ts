// The set pieces: trees, walls, stands, people. Sizes are in world units, and
// everything is to the same scale as the car, at about 11 units to the metre.
import { INK, mixRgb, rgb, type Rgb } from './look';
import type { MeshBuilder, Scenery } from './mesh';
import { SURFACE } from './mesh';
import type { Sign } from './signs';
import { spaced, type EdgePoint } from './course';
import { draw, person, type Outfit, type Pose } from './people';

type Random = () => number;
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const shade = (color: string, by: number): Rgb => {
  const [r, g, b] = rgb(color);
  return [r * by, g * by, b * by];
};

// --- Trees -----------------------------------------------------------------

/** Umbrella pine: a bare leaning trunk and a flat cloud of needles. */
export function pine(land: Scenery, x: number, y: number, random: Random, size = 1) {
  const height = between(random, 96, 132) * size;
  const reach = between(random, 44, 58) * size;
  const lean = between(random, -9, 9), leanY = between(random, -5, 7);
  const b = land.at(x, y, 0, 0);
  b.ink(INK.bark);
  trunk(b, 0, 0, 0, lean, leanY, height * 0.84, 4.6 * size, 3.0 * size);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + random();
    trunk(b, lean, leanY, height * 0.72, lean + Math.cos(a) * reach * 0.5, leanY + Math.sin(a) * reach * 0.5, height * 0.96, 2.2 * size, 1.2 * size);
  }
  const tint = random();
  const green = mixRgb(rgb(INK.pine), tint > 0.6 ? rgb(INK.scrub) : rgb(INK.pineDark), Math.abs(tint - 0.6) * 0.7);
  const crown = { x: lean, y: leanY, z: height - reach * 0.9, mix: 0.42 };
  const puff = (px: number, py: number, pz: number, r: number, flat: number) => {
    b.ink(mixRgb(green, rgb(INK.pineDark), random() * 0.25), SURFACE.leaves);
    b.blob(lean + px, leanY + py, pz, r, r * between(random, 0.85, 1.1), r * flat, { rough: 0.10, seed: Math.floor(random() * 1e6), crown, under: 0.9, turn: random() * 6 });
  };
  const outer = 8 + Math.floor(random() * 3);
  const turn = random() * 6;
  for (let i = 0; i < outer; i++) {
    const a = turn + (i / outer) * Math.PI * 2 + between(random, -0.2, 0.2);
    const d = reach * between(random, 0.68, 0.86);
    puff(Math.cos(a) * d, Math.sin(a) * d, height - reach * 0.10, reach * between(random, 0.27, 0.38), 0.62);
  }
  for (let i = 0; i < 5; i++) {
    const a = turn + i * 1.257 + between(random, -0.25, 0.25);
    puff(Math.cos(a) * reach * 0.40, Math.sin(a) * reach * 0.40, height + reach * 0.08, reach * between(random, 0.36, 0.44), 0.56);
  }
  puff(between(random, -4, 4), between(random, -4, 4), height + reach * 0.20, reach * 0.36, 0.5);
}

/** A limb from one point to another. */
function trunk(b: MeshBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number) {
  const sides = 6;
  const ids: number[] = [];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    ids.push(b.vertex(x0 + c * r0, y0 + s * r0, z0, c, s, 0, z0 < 1 ? 0.4 : 0.8), b.vertex(x1 + c * r1, y1 + s * r1, z1, c, s, 0, 0.55));
  }
  for (let i = 0; i < sides; i++) {
    const [a, d, c, e] = [ids[i * 2], ids[i * 2 + 1], ids[i * 2 + 2], ids[i * 2 + 3]];
    b.triangle(a, c, e);
    b.triangle(a, e, d);
  }
}

/** Cypress: a dark flame with a long shadow. */
export function cypress(land: Scenery, x: number, y: number, random: Random, size = 1) {
  const height = between(random, 88, 126) * size;
  const width = between(random, 9.5, 13) * size;
  const b = land.at(x, y);
  b.ink(INK.bark);
  trunk(b, 0, 0, 0, 0, 0, 14, 2.4, 2.2);
  const green = mixRgb(rgb(INK.pineDark), rgb(INK.pine), random() * 0.6);
  const lean = between(random, -3, 3);
  // Too dense for the sun to get through
  b.moving(0, 1);
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = width * Math.sin(Math.PI * Math.pow(0.14 + t * 0.80, 0.75)) * (1 - t * 0.25) + 1.6;
    b.ink(mixRgb(green, rgb(INK.pineDark), random() * 0.4), SURFACE.leaves);
    b.blob(lean * t * t + between(random, -1, 1), between(random, -1, 1), 14 + t * (height - 22), r, r, height * 0.17, {
      rough: 0.09, seed: Math.floor(random() * 1e6), under: 0.35, crown: { x: 0, y: 0, z: 10 + t * (height - 30), mix: 0.55 },
    });
  }
  b.moving(0, 0);
}

/** Olive: silver-green, twisted, never the same twice. */
export function olive(land: Scenery, x: number, y: number, random: Random, size = 1) {
  const height = between(random, 38, 50) * size;
  const reach = between(random, 20, 27) * size;
  const b = land.at(x, y);
  b.ink(INK.bark);
  trunk(b, 0, 0, 0, between(random, -6, 6), between(random, -5, 5), height * 0.8, 4, 2.4);
  const silver: Rgb = mixRgb([0.60, 0.68, 0.52], rgb(INK.scrub), random() * 0.45);
  const crown = { x: 0, y: 0, z: height * 0.45, mix: 0.4 };
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + random();
    const d = i === 0 ? 0 : reach * between(random, 0.35, 0.62);
    b.ink(mixRgb(silver, rgb(INK.pine), random() * 0.18), SURFACE.leaves);
    b.blob(Math.cos(a) * d, Math.sin(a) * d, height + between(random, -5, 6), reach * between(random, 0.38, 0.55), reach * between(random, 0.38, 0.55), reach * 0.38, { rough: 0.13, seed: Math.floor(random() * 1e6), crown, under: 0.8 });
  }
}

/** Low scrub, or oleander when given a flower colour. */
export function bush(land: Scenery, x: number, y: number, random: Random, size = 1, flower?: string) {
  const b = land.at(x, y);
  const green = mixRgb(rgb(INK.scrub), rgb(INK.pine), random() * 0.8);
  const count = 3 + Math.floor(random() * 3);
  for (let i = 0; i < count; i++) {
    const a = random() * 6.28, d = i === 0 ? 0 : between(random, 5, 11) * size;
    const r = between(random, 6, 11) * size;
    b.ink(mixRgb(green, rgb(INK.pineDark), random() * 0.3), SURFACE.leaves);
    b.blob(Math.cos(a) * d, Math.sin(a) * d, r * 0.62, r, r, r * 0.8, { rough: 0.14, seed: Math.floor(random() * 1e6), under: 0.8 });
    if (!flower) continue;
    for (let k = 0; k < 5; k++) {
      const c = random() * 6.28, e = random() * r * 0.8;
      b.ink(k % 3 ? flower : INK.cream).blob(Math.cos(a) * d + Math.cos(c) * e, Math.sin(a) * d + Math.sin(c) * e, r * 0.62 + Math.sqrt(Math.max(0, r * r - e * e)) * 0.8, 2, 2, 1.5, { tiny: true, under: 0 });
    }
  }
}

/** A boulder or a run of them. */
export function rock(land: Scenery, x: number, y: number, random: Random, size = 1) {
  const b = land.at(x, y, -2, random() * 6.28);
  const tone = mixRgb(rgb(INK.concrete), rgb(pick(random, [INK.rose, INK.sand, INK.joint])), between(random, 0.2, 0.6));
  b.ink(tone, SURFACE.stone);
  const r = between(random, 9, 20) * size;
  b.blob(0, 0, r * 0.25, r, r * between(random, 0.6, 0.95), r * between(random, 0.5, 0.8), { rough: 0.13, seed: Math.floor(random() * 1e6), coarse: true, under: 0.8 });
}

// --- Trackside -------------------------------------------------------------

const TYRE: readonly (readonly [number, number])[] = [[6.1, 0], [7.2, 2.2], [6.1, 4.4], [7.2, 6.6], [6.1, 8.8], [7.2, 11], [5.6, 13.2], [3.3, 12.6], [3.1, 7]];
const TYRE_OPEN = [0.35, 0.7, 0.45, 0.8, 0.5, 0.95, 1, 0.7, 0.1];

/** Stacked tyres in painted runs, two deep. */
export function tyreWall(land: Scenery, line: readonly EdgePoint[], random: Random, inks: readonly string[] = [INK.vermilion, INK.cream]) {
  const gap = 14.4;
  let i = 0;
  for (const p of spaced(line, gap)) {
    const run = Math.floor(i / 5);
    for (let row = 0; row < 2; row++) {
      const worn = 0.9 + random() * 0.14;
      const painted = row === 0;
      const x = p.x + p.nx * row * 12.6 - p.ny * (row * gap) / 2, y = p.y + p.ny * row * 12.6 + p.nx * (row * gap) / 2;
      const b = land.at(x, y, 0, random() * 6);
      b.ink(painted ? shade(inks[run % inks.length], worn) : shade(INK.rubber, 1.25 * worn));
      b.lathe(TYRE, 9, TYRE_OPEN);
    }
    i++;
  }
}

/** Steel barrier: two rails on posts. */
export function armco(land: Scenery, line: readonly EdgePoint[]) {
  const posts = [...spaced(line, 26)];
  posts.forEach((p, i) => {
    const b = land.at(p.x, p.y, 0, Math.atan2(p.ny, p.nx));
    b.ink(INK.joint).box(1.6, 0, 0, 2, 2.4, 11);
    const q = posts[i + 1];
    if (!q) return;
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    const rail = land.at((p.x + q.x) / 2, (p.y + q.y) / 2, 0, Math.atan2(q.y - p.y, q.x - p.x));
    rail.ink(INK.concrete);
    rail.box(0, 0, 3.2, length, 1.4, 2.8, INK.cream);
    rail.box(0, 0, 7.4, length, 1.4, 3.2, INK.cream);
  });
}

export type SignRect = { u0: number; v0: number; u1: number; v1: number };

/** An advertising board, 5 to 1, facing `angle` and leaning back a little. */
export function board(land: Scenery, x: number, y: number, angle: number, sign: SignRect | null, plain: string, length = 124, height = 25, raised = 3) {
  const b = land.at(x, y, 0, angle - Math.PI / 2);
  const lean = height * 0.24;
  const [w, z0, z1] = [length / 2, raised, raised + height];
  // The face looks along +y here, which puts +x on the right for whoever reads it
  const face = [[w, 0, z0], [-w, 0, z0], [-w, -lean, z1], [w, -lean, z1]];
  if (sign) b.ink('#ffffff', SURFACE.sign).face(face, 1, [[sign.u1, sign.v1], [sign.u0, sign.v1], [sign.u0, sign.v0], [sign.u1, sign.v0]]);
  else b.ink(plain).face(face);
  b.ink(INK.cream).face([[-w, -lean - 2, z1], [w, -lean - 2, z1], [w, -lean, z1], [-w, -lean, z1]]);
  b.ink(INK.navy).face([[-w, -2, z0], [w, -2, z0], [w, -lean - 2, z1], [-w, -lean - 2, z1]], 0.8);
  for (let k = -1; k <= 1; k++) b.box(k * w * 0.8, -lean - 6, 0, 2, 9, raised + height * 0.6);
}

/** Flag on a pole. `wave` picks where in the wind it is. */
export function flag(land: Scenery, x: number, y: number, z: number, height: number, inks: readonly string[], length = 26, random: Random = Math.random) {
  const b = land.at(x, y, z);
  b.ink(INK.cream).box(0, 0, 0, 1.4, 1.4, height);
  const parts = 6, drop = length * 0.62;
  for (let i = 0; i < parts; i++) {
    const [a, c] = [i / parts, (i + 1) / parts];
    for (let k = 0; k < inks.length; k++) {
      const top = height - 1 - (drop * k) / inks.length, low = height - 1 - (drop * (k + 1)) / inks.length;
      b.ink(inks[k], SURFACE.cloth);
      const quad = [[a * length, 0, low], [c * length, 0, low], [c * length, 0, top], [a * length, 0, top]];
      const uv = [[a, 0], [c, 0], [c, 1], [a, 1]];
      b.face(quad, 1, uv);
      b.face([...quad].reverse(), 1, [...uv].reverse());
    }
  }
  void random;
}

/** Runs of seats taken by people who came together and dressed for it. */
const MOBS: readonly { over: Partial<Outfit>; shirts?: readonly string[] }[] = [
  { over: { hat: 'cap', hatInk: INK.vermilion }, shirts: [INK.vermilion, INK.cream] },
  { over: { hat: 'straw', hatInk: INK.sand } },
  // The town band, in uniform
  { over: { hat: 'cap', hatInk: INK.cream, shirt: INK.navy, trousers: INK.navy, dress: false } },
  { over: { hat: 'cap', hatInk: INK.turquoise }, shirts: [INK.teal, INK.turquoise, INK.cream] },
  { over: { hat: 'scarf', hatInk: INK.mustard }, shirts: [INK.mustard, INK.navy, INK.cream] },
];

export type StandOptions = { length: number; rows?: number; inks?: readonly [string, string]; full?: number; roof?: boolean; seats?: string; banners?: readonly (readonly [at: number, row: number, sheet: Sign])[] };

/** Grandstand with its crowd. The front row is at x, y and the seats look along `angle`. */
export function grandstand(land: Scenery, x: number, y: number, angle: number, random: Random, options: StandOptions) {
  const { length, rows = 7, inks = [INK.vermilion, INK.cream], full = 0.86, roof = true, seats = INK.concrete, banners = [] } = options;
  const deep = 12.5, rise = 6.6, base = 12;
  const turn = angle - Math.PI / 2;
  const b = land.at(x, y, 0, turn);
  const w = length / 2;
  // Front wall, then a step for every row
  b.ink(INK.cream).box(0, -2, 0, length, 4, base + 5);
  for (let r = 0; r < rows; r++) {
    const top = base + r * rise;
    b.ink(shade(seats, 0.9)).box(0, -4 - deep * (r + 0.5), 0, length, deep, top, r % 2 ? seats : shade(seats, 1.06));
  }
  const back = -4 - deep * rows, high = base + rows * rise;
  b.ink(INK.rose, SURFACE.stone).box(0, back - 2, 0, length + 6, 5, high + 22, INK.cream);
  for (const side of [-1, 1]) b.ink(INK.cream).box(side * (w + 1.5), back / 2, 0, 3, -back, base + 4);
  // Stairs keep the crowd in blocks
  const stairs = Math.max(1, Math.round(length / 150));
  const isStair = (px: number) => Array.from({ length: stairs - 1 }, (_, i) => -w + (length * (i + 1)) / stairs).some((s) => Math.abs(px - s) < 7);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const world = (px: number, py: number): [number, number] => [x + px * cos - py * sin, y + px * sin + py * cos];
  // Friends sit together, so hats and colours come in runs, and so do empty seats
  const mobs = Array.from({ length: Math.round(length / 62) }, (_, i) => ({
    ...MOBS[i % MOBS.length], from: -w + (length * (i + random() * 0.8)) / Math.round(length / 62), wide: between(random, 34, 66), row: Math.floor(random() * 4), rows: 2 + Math.floor(random() * 2),
  }));
  const drift = random() * 9;
  for (let r = 0; r < rows; r++) {
    for (let px = -w + 5 + random() * 6; px < w - 5; px += between(random, 7.4, 10.8)) {
      const gap = Math.sin(px * 0.047 - r * 1.1 + drift * 3) + Math.sin(px * 0.021 + r * 0.6 + drift);
      if (isStair(px) || random() > full - Math.max(0, gap - 0.8) * 0.8) continue;
      const mob = mobs.find((m) => px > m.from + r * 5 && px < m.from + r * 5 + m.wide && r >= m.row && r < m.row + m.rows);
      const over: Partial<Outfit> = mob && random() < 0.85 ? { ...mob.over, ...(mob.shirts && { shirt: pick(random, mob.shirts) }) } : {};
      const [wx, wy] = world(px, -4 - deep * (r + 0.6) + between(random, -1.2, 1.2));
      const pose = draw<Pose>(random, [['sits', 74], ['watches', 6], ['cheers', 6], ['points', 5], ['peers', 5], ['waves', 4], ['flags', r < rows * 0.4 ? 2 : 0]]);
      const seat = land.at(wx, wy).casting(false);
      person(land, wx, wy, base + r * rise, angle + between(random, -0.45, 0.45), random, pose, over, random() < 0.95 ? 5 : 0);
      seat.casting(true);
    }
  }
  for (const [px, r, { u0, u1, v0, v1, aspect }] of banners) {
    const tall = 20, half = (tall * aspect) / 2, parts = 4;
    const [py, pz] = [-4 - deep * (r + 0.6), base + r * rise];
    for (const s of [-1, 1]) {
      const [wx, wy] = world(px + s * (half + 5), py);
      person(land, wx, wy, pz, angle, random, 'cheers', { dress: false, size: 1.05 });
    }
    // Tipped back so that the whole straight can read it, and sagging between the two who hold it
    const b = land.at(x, y, 0, turn);
    const at = (t: number, up: number) => [px + (t - 0.5) * half * 2, py + 5 - up * tall * 0.7, pz + 19 - Math.sin(t * Math.PI) * 4 + up * tall * 0.72];
    for (let i = 0; i < parts; i++) {
      const [t, k] = [i / parts, (i + 1) / parts], u = (at: number) => u0 + (u1 - u0) * at;
      b.ink('#ffffff', SURFACE.sign).face([at(k, 0), at(t, 0), at(t, 1), at(k, 1)], 1, [[u(k), v1], [u(t), v1], [u(t), v0], [u(k), v0]]);
    }
  }
  if (roof) {
    const [front, rear] = [-4 - deep * (rows * 0.42), back - 8];
    const [zf, zr] = [high + 34, high + 46];
    const stripes = Math.round(length / 24);
    for (let i = 0; i < stripes; i++) {
      const [a, c] = [-w - 4 + ((length + 8) * i) / stripes, -w - 4 + ((length + 8) * (i + 1)) / stripes];
      b.ink(inks[i % 2], SURFACE.plain);
      b.face([[a, rear, zr], [c, rear, zr], [c, front, zf], [a, front, zf]]);
      // Scalloped edge hanging down at the front
      const m = (a + c) / 2;
      b.face([[c, front, zf - 5], [m, front + 0.5, zf - 9], [a, front, zf - 5], [a, front, zf], [c, front, zf]], 0.9);
      b.face([[a, front, zf - 1], [c, front, zf - 1], [c, rear, zr - 1], [a, rear, zr - 1]], 0.35);
    }
    for (let i = 0; i <= stairs * 2; i++) {
      const px = -w + 4 + ((length - 8) * i) / (stairs * 2);
      b.ink(INK.navy).box(px, front - 4, base, 2, 2, zf - base - 1);
    }
  }
  return { back, high };
}

/** Beach umbrella or marshal's shade. */
export function parasol(land: Scenery, x: number, y: number, random: Random, inks: readonly [string, string], size = 1) {
  const b = land.at(x, y, 0, random() * 6, size);
  b.ink(INK.cream).box(0, 0, 0, 1.4, 1.4, 27);
  const r = 17, parts = 10;
  for (let i = 0; i < parts; i++) {
    const [a, c] = [(i / parts) * Math.PI * 2, ((i + 1) / parts) * Math.PI * 2];
    b.ink(inks[i % 2]);
    const p = [Math.cos(a) * r, Math.sin(a) * r, 21], q = [Math.cos(c) * r, Math.sin(c) * r, 21];
    b.face([p, q, [0, 0, 29]]);
    b.face([q, p, [0, 0, 27.6]], 0.3);
  }
}

/** Lamp post leaning over the road. Returns where its light falls. */
export function lampPost(land: Scenery, x: number, y: number, towards: number, height = 96, arm = 34) {
  const b = land.at(x, y, 0, towards);
  b.ink(INK.navy);
  b.lathe([[3.2, 0], [2.2, 8], [1.5, height]], 6, [0.5, 1, 1]);
  trunk(b, 0, 0, height - 2, arm, 0, height + 7, 1.4, 1.1);
  b.ink(INK.navy).box(arm + 4, 0, height + 5, 13, 6, 3.4);
  b.ink(INK.paper, SURFACE.lamp).box(arm + 4, 0, height + 3.4, 11, 4.6, 1.8);
  return { x: x + Math.cos(towards) * (arm + 4), y: y + Math.sin(towards) * (arm + 4), height };
}
