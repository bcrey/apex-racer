// The set pieces: trees, walls, stands, people. Sizes are in world units, and
// everything is to the same scale as the car, at about 11 units to the metre.
import { INK, mixRgb, rgb, type Rgb } from './look';
import type { MeshBuilder, Scenery } from './mesh';
import { SURFACE } from './mesh';
import { HALF_TRACK_WIDTH } from '../track';
import { spaced, type EdgePoint } from './course';
import { KERB_BLOCK, KERB_PROFILE, type KerbRun } from './kerbs';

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
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = width * Math.sin(Math.PI * Math.pow(0.14 + t * 0.80, 0.75)) * (1 - t * 0.25) + 1.6;
    b.ink(mixRgb(green, rgb(INK.pineDark), random() * 0.4), SURFACE.leaves);
    b.blob(lean * t * t + between(random, -1, 1), between(random, -1, 1), 14 + t * (height - 22), r, r, height * 0.17, {
      rough: 0.09, seed: Math.floor(random() * 1e6), under: 0.35, crown: { x: 0, y: 0, z: 10 + t * (height - 30), mix: 0.55 },
    });
  }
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
  const tone = mixRgb(rgb(INK.concrete), rgb(pick(random, [INK.rose, INK.sand, INK.roadWorn])), between(random, 0.2, 0.6));
  b.ink(tone, SURFACE.stone);
  const r = between(random, 9, 20) * size;
  b.blob(0, 0, r * 0.25, r, r * between(random, 0.6, 0.95), r * between(random, 0.5, 0.8), { rough: 0.13, seed: Math.floor(random() * 1e6), coarse: true, under: 0.8 });
}

// --- Trackside -------------------------------------------------------------

/**
 * Kerb blocks between two matching edge lines. The top rises away from the
 * tarmac and drops off behind, and the stripes run right through each block.
 */
export function kerb(land: Scenery, { lineAt, middle }: KerbRun, first: string = INK.vermilion, second: string = INK.cream) {
  const profile = KERB_PROFILE;
  const lines = profile.map(([d]) => lineAt(HALF_TRACK_WIDTH + d));
  const total = middle[middle.length - 1].s;
  const blocks = Math.max(2, Math.round(total / KERB_BLOCK));
  const sample = (line: EdgePoint[], along: number) => {
    // Position by distance along the middle of the kerb, so stripes stay square to it
    let i = 0;
    while (i < middle.length - 2 && middle[i + 1].s < along) i++;
    const t = Math.min(1, Math.max(0, (along - middle[i].s) / (middle[i + 1].s - middle[i].s || 1)));
    return [line[i].x + (line[i + 1].x - line[i].x) * t, line[i].y + (line[i + 1].y - line[i].y) * t] as const;
  };
  const stops: { at: number; block: number }[] = [];
  for (let k = 0; k < blocks; k++) {
    const from = (total * k) / blocks, to = (total * (k + 1)) / blocks;
    stops.push({ at: from, block: k });
    for (const p of middle) if (p.s > from + 0.5 && p.s < to - 0.5) stops.push({ at: p.s, block: k });
    stops.push({ at: to, block: k });
  }
  const b = land.at(middle[Math.floor(middle.length / 2)].x, middle[Math.floor(middle.length / 2)].y).place(0, 0);
  // Which way round the strip runs decides which side faces up
  const a0 = sample(lines[0], 0), a1 = sample(lines[0], 5), o0 = sample(lines[2], 0);
  const up = (a1[0] - a0[0]) * (o0[1] - a0[1]) - (a1[1] - a0[1]) * (o0[0] - a0[0]) > 0;
  for (let i = 0; i + 1 < stops.length; i++) {
    if (stops[i].block !== stops[i + 1].block) continue;
    b.ink(stops[i].block % 2 ? second : first);
    for (let k = 0; k + 1 < profile.length; k++) {
      const p = sample(lines[k], stops[i].at), q = sample(lines[k], stops[i + 1].at);
      const r = sample(lines[k + 1], stops[i + 1].at), t = sample(lines[k + 1], stops[i].at);
      const [z0, z1] = [profile[k][1], profile[k + 1][1]];
      const quad = [[...p, z0], [...q, z0], [...r, z1], [...t, z1]];
      b.face(up ? quad : quad.reverse());
    }
  }
}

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
    b.ink(INK.roadWorn).box(1.6, 0, 0, 2, 2.4, 11);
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

const SHIRTS = [INK.cream, INK.vermilion, INK.turquoise, INK.mustard, INK.navy, INK.coral, INK.cream, INK.teal, INK.rose, INK.paper];
const HAIR = ['#3a2630', '#5b3a34', '#2c2438', '#8a5a48', '#c79a5c'];
const SKIN = ['#e9b08c', '#d99a74', '#b97a58', '#8d5a46', '#f0c3a0'];

/** Someone watching. Faces +y in the builder's own axes. */
export function person(b: MeshBuilder, x: number, y: number, z: number, random: Random, seated = true, colours: readonly string[] = SHIRTS) {
  const phase = random();
  const tall = between(random, 0.92, 1.08) * (seated ? 1 : 1.45);
  const shirt = pick(random, colours);
  const [hip, neck] = [seated ? 0 : 5, 9.5 * tall];
  b.moving(phase, 0.6);
  if (!seated) b.ink(pick(random, [INK.navy, INK.cream, INK.teal, INK.bark]), SURFACE.crowd).lathe([[1.7, z], [2.5, z + hip + 2]], 5, [0.4, 0.8], x, y);
  b.ink(shirt, SURFACE.crowd).lathe([[2.7, z + hip], [3.3, z + neck * 0.72], [1.5, z + neck]], 5, [0.55, 0.95, 1], x, y);
  if (seated) b.box(x, y + 2.8, z, 4.6, 3.4, 2.4);
  b.moving(phase, 1);
  b.ink(pick(random, SKIN), SURFACE.crowd).blob(x, y + 0.5, z + neck + 1.7, 2.1, 2.1, 2.3, { tiny: true, under: 0.3 });
  const hat = random();
  if (hat < 0.3) b.ink(hat < 0.2 ? INK.sand : pick(random, SHIRTS), SURFACE.crowd).lathe([[3.4, z + neck + 2.6], [1.9, z + neck + 3.0], [1.6, z + neck + 4.6], [0, z + neck + 4.8]], 7, 1, x, y);
  else b.ink(pick(random, HAIR), SURFACE.crowd).blob(x, y - 0.3, z + neck + 2.6, 2.3, 2.3, 1.9, { tiny: true, under: 0 });
  b.moving(0, 0);
}

/** What the two loudest sets of supporters wear. */
const FANS: readonly (readonly string[])[] = [[INK.vermilion, INK.vermilion, INK.cream], [INK.teal, INK.turquoise, INK.mustard]];

export type StandOptions = { length: number; rows?: number; inks?: readonly [string, string]; full?: number; roof?: boolean; seats?: string };

/** Grandstand with its crowd. The front row is at x, y and the seats look along `angle`. */
export function grandstand(land: Scenery, x: number, y: number, angle: number, random: Random, options: StandOptions) {
  const { length, rows = 7, inks = [INK.vermilion, INK.cream], full = 0.86, roof = true, seats = INK.concrete } = options;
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
  // Friends sit together and rivals do not: colours come in patches, and so do empty seats
  const drift = random() * 9;
  const held: [number, number, number, readonly string[]][] = [];
  b.casting(false);
  for (let r = 0; r < rows; r++) {
    for (let px = -w + 5 + random() * 6; px < w - 5; px += between(random, 7.2, 10.6)) {
      const mob = Math.sin(px * 0.031 + r * 0.55 + drift) + 0.7 * Math.sin(px * 0.013 - r * 0.8 + drift * 2);
      const gap = Math.sin(px * 0.047 - r * 1.1 + drift * 3) + Math.sin(px * 0.021 + r * 0.6);
      if (isStair(px) || random() > full - Math.max(0, gap - 0.9) * 0.7) continue;
      const side = mob > 0.75 ? FANS[0] : mob < -0.85 ? FANS[1] : null;
      const [py, pz] = [-4 - deep * (r + 0.55) + between(random, -1.4, 1.2), base + r * rise];
      const up = random() < 0.07;
      person(b, px, py, pz, random, !up, side && random() < 0.72 ? side : SHIRTS);
      if (side && random() < 0.05) held.push([px, py, pz, side]);
    }
  }
  b.casting(true);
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
  // Flags held up over the crowd, where there is no roof in the way
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (const [px, py, pz, side] of held) {
    if (roof && py < -4 - deep * (rows * 0.42)) continue;
    flag(land, x + px * cos - py * sin, y + px * sin + py * cos, pz + 6, between(random, 17, 23), side.slice(1), 15);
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
