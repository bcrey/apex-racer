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

/** Every pine on the headland has grown up in the same wind off the sea. */
const WIND = { x: 0.95, y: -0.31 };

/** A flat cloud of needles, wide across the page: a low dome with a wandering rim, dark along its lower edge. Only its top is made, since nobody ever sees the rest. */
function cloud(b: MeshBuilder, x: number, y: number, z: number, wide: number, deep: number, thick: number, random: Random) {
  const sides = 12, [p, q] = [random() * 6.28, random() * 6.28];
  const top = b.vertex(x, y, z + thick, 0, 0, 1);
  const rings = [0.62, 1].map((share) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), rim = share === 1;
    const r = share * (1 + 0.10 * Math.sin(2 * a + p) + 0.10 * Math.sin(3 * a + q)) * between(random, 0.93, 1.07);
    return b.vertex(x + c * r * wide, y + d * r * deep, z + thick * (rim ? -0.2 : 0.78), c * (rim ? 1.1 : 0.34), d * (rim ? 1.1 : 0.34), rim ? -0.5 : 0.94, rim ? 0.72 - 0.4 * d : 1);
  }));
  for (let i = 0; i < sides; i++) {
    const k = (i + 1) % sides;
    b.triangle(top, rings[0][i], rings[0][k]);
    b.triangle(rings[0][i], rings[1][i], rings[1][k]);
    b.triangle(rings[0][i], rings[1][k], rings[0][k]);
  }
}

/** The storeys of a crown, from the lowest: across, towards the camera, up, and how wide, all in shares of its reach. */
const STOREYS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[-0.58, 0.26, -0.36, 0.46], [0.56, 0.30, -0.38, 0.44], [0.92, 0.08, -0.26, 0.28]],
  [[-0.80, 0.02, -0.16, 0.34], [-0.30, 0.06, -0.12, 0.54], [0.36, 0.04, -0.12, 0.52], [0.76, -0.12, -0.08, 0.34]],
  [[-0.42, -0.22, 0.03, 0.42], [0.10, -0.18, 0.08, 0.54], [0.54, -0.28, 0.05, 0.34]],
];

/** Umbrella pine: a bare trunk bent by the wind, branches reaching up out of it like a candlestick, and a wide flat crown in storeys. */
export function pine(land: Scenery, x: number, y: number, random: Random, size = 1) {
  land.loose('tree', { x, y, half: 5 * size, height: 78 * size }, () => growPine(land, x, y, random, size));
}

function growPine(land: Scenery, x: number, y: number, random: Random, size: number) {
  const height = between(random, 84, 112) * size, reach = between(random, 44, 62) * size;
  const bent = between(random, 10, 24) * size, aside = between(random, -6, 6) * size;
  const [lx, ly] = [WIND.x * bent - WIND.y * aside, WIND.y * bent + WIND.x * aside];
  const b = land.at(x, y);
  const bark = mixRgb(rgb(INK.bark), rgb(INK.clay), random() * 0.35);
  b.ink(bark);
  const fork = height * between(random, 0.46, 0.58);
  trunk(b, 0, 0, 0, lx * 0.3, ly * 0.3, fork * 0.55, 4.8 * size, 3.7 * size);
  trunk(b, lx * 0.3, ly * 0.3, fork * 0.55, lx * 0.72, ly * 0.72, fork, 3.7 * size, 3 * size);
  const tint = random();
  const green = mixRgb(rgb(INK.pine), rgb(tint > 0.5 ? INK.scrub : INK.pineDark), Math.abs(tint - 0.5) * 0.8);
  const inks = [mixRgb(green, rgb(INK.pineDark), 0.6), green, mixRgb(green, rgb(INK.meadow), 0.34)];
  const mirror = random() < 0.5 ? -1 : 1;
  STOREYS.forEach((storey, k) => storey.forEach(([across, near, up, wide], i) => {
    // A branch came down one winter
    if (i !== 1 && random() < 0.16) return;
    const [px, py, pz] = [lx + (across * mirror + between(random, -0.1, 0.1)) * reach, ly + (near + between(random, -0.07, 0.07)) * reach, height + (up + between(random, -0.05, 0.05)) * reach];
    if (k < 2) {
      b.ink(bark);
      trunk(b, lx * 0.72, ly * 0.72, fork - 2, px, py, pz, 2 * size, 0.9 * size, 4);
    }
    const r = wide * between(random, 0.86, 1.14) * reach;
    b.ink(inks[k], SURFACE.leaves);
    cloud(b, px, py, pz, r, r * between(random, 0.5, 0.62), r * 0.3, random);
  }));
}

/** A limb from one point to another. */
function trunk(b: MeshBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, sides = 6) {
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
  land.loose('tree', { x, y, half: 3 * size, height: 92 * size }, () => growCypress(land, x, y, random, size));
}

function growCypress(land: Scenery, x: number, y: number, random: Random, size: number) {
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

const SILVER: Rgb = [0.60, 0.68, 0.52];

/** Olive, silver-green: a sapling on its stake, a grown tree, or one so old that its trunk has split and gone hollow. */
export function olive(land: Scenery, x: number, y: number, random: Random, size = 1, age = random()) {
  land.loose('tree', { x, y, half: (age < 0.22 ? 2 : age > 0.76 ? 7 : 4) * size, height: 34 * size }, () => growOlive(land, x, y, random, size, age));
}

function growOlive(land: Scenery, x: number, y: number, random: Random, size: number, age: number) {
  const b = land.at(x, y);
  const silver = mixRgb(SILVER, rgb(INK.scrub), random() * 0.5);
  const puff = (px: number, py: number, pz: number, r: number) => {
    b.ink(mixRgb(silver, rgb(INK.pine), random() * 0.22), SURFACE.leaves);
    cloud(b, px, py, pz, r, r * between(random, 0.76, 0.96), r * between(random, 0.5, 0.7), random);
  };
  b.ink(mixRgb(rgb(INK.bark), rgb(INK.joint), 0.4));
  if (age < 0.22) {
    const high = between(random, 24, 32) * size, lean = between(random, -4, 4);
    trunk(b, 0, 0, 0, lean, 0, high * 0.8, 1.6, 1.1, 4);
    b.ink(INK.earth);
    trunk(b, 4, 1, 0, 3.4, 1, high * 0.72, 0.8, 0.8, 4);
    puff(lean - 4 * size, 2, high - 3, between(random, 8, 10) * size);
    puff(lean + 5 * size, -1, high - 2, between(random, 7, 10) * size);
    puff(lean, -3, high + 3, between(random, 7, 9) * size);
    return;
  }
  const old = age > 0.76;
  const high = between(random, old ? 34 : 38, old ? 42 : 50) * size, reach = between(random, old ? 29 : 20, old ? 37 : 27) * size;
  const way = random() * 6.28, apart = old ? 9 : 4;
  // Two or three stems out of one foot, leaning away from each other
  for (let i = 0; i < (old ? 3 : 2); i++) {
    const a = way + i * (old ? 2.1 : 3.14), [c, d] = [Math.cos(a), Math.sin(a)];
    trunk(b, c * apart * 0.4, d * apart * 0.4, 0, c * apart * 1.3, d * apart, high * 0.5, old ? 5 : 3.2, old ? 3.2 : 2.2);
    trunk(b, c * apart * 1.3, d * apart, high * 0.5, c * reach * 0.52, d * reach * 0.46, high * 0.92, old ? 3 : 2.1, 1.2, 4);
  }
  if (old) b.ink(INK.navy).lathe([[3.4, 0], [3, 9], [0, 10]], 6, 0.4);
  // Loose puffs with a hole on one side, wider and lower as the tree gets on
  const count = old ? 8 : 6;
  for (let i = 0; i < count; i++) {
    const a = way + 0.5 + (i / count) * (old ? 5.3 : 5.9);
    puff(Math.cos(a) * reach * between(random, 0.52, 0.72), Math.sin(a) * reach * between(random, 0.44, 0.62), high + between(random, -6, 1), reach * between(random, 0.34, 0.46));
  }
  const [mx, my] = [Math.cos(way) * reach * 0.2, Math.sin(way) * reach * 0.16];
  puff(-mx, -my, high + 3, reach * between(random, 0.44, 0.54));
  puff(mx, my - reach * 0.12, high + 7, reach * between(random, 0.32, 0.42));
}

/** Low scrub, or oleander when given a flower colour. */
export function bush(land: Scenery, x: number, y: number, random: Random, size = 1, flower?: string) {
  land.loose('tree', { x, y, half: 5 * size, height: 12 * size }, () => growBush(land, x, y, random, size, flower));
}

function growBush(land: Scenery, x: number, y: number, random: Random, size: number, flower?: string) {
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
  const turn = random() * 6.28;
  const tone = mixRgb(rgb(INK.concrete), rgb(pick(random, [INK.rose, INK.sand, INK.joint])), between(random, 0.2, 0.6));
  const r = between(random, 9, 20) * size;
  land.loose('heavy', { x, y, half: r * 0.95, height: r * 0.8 }, () => land.at(x, y, -2, turn).ink(tone, SURFACE.stone)
    .blob(0, 0, r * 0.25, r, r * between(random, 0.6, 0.95), r * between(random, 0.5, 0.8), { rough: 0.13, seed: Math.floor(random() * 1e6), coarse: true, under: 0.8 }));
}

// --- Trackside -------------------------------------------------------------

const STACK: readonly (readonly [number, number])[] = [[6.1, 0], [7.2, 2.2], [6.1, 4.4], [7.2, 6.6], [6.1, 8.8], [7.2, 11], [5.6, 13.2], [3.3, 12.6], [0, 8]];
const STACK_OPEN = [0.35, 0.7, 0.45, 0.8, 0.5, 0.95, 1, 0.7, 0.05];
/** A single tyre, closed below so that it can land any way up, and how open to the sky it is on each floor of a stack. */
const TYRE: readonly (readonly [number, number])[] = [[0, 1], [6.1, 0], [7.2, 2.2], [5.8, 4.4], [3.3, 3.9], [0, 2.4]];
const TYRE_OPEN = [[0.1, 0.35, 0.7, 0.45, 0.2, 0.05], [0.1, 0.45, 0.8, 0.5, 0.2, 0.05], [0.1, 0.5, 0.95, 1, 0.7, 0.05]];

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
      const turn = random() * 6, ink = painted ? shade(inks[run % inks.length], worn) : shade(INK.rubber, 1.25 * worn);
      // The row that gets hit is made of single tyres; behind it they are strapped together
      const pile = painted ? TYRE_OPEN.map((open, k) => ({ profile: TYRE, open, z: k * 4.4, height: 4.4 })) : [{ profile: STACK, open: STACK_OPEN, z: 0, height: 13.2 }];
      for (const { profile, open, z, height } of pile) land.loose('tyre', { x, y, z, half: 7.2, height }, () => land.at(x, y, z, turn).ink(ink).lathe(profile, 8, open));
    }
    i++;
  }
}

/** Steel barrier: two rails on posts. A car tears out the bays it hits, each with the post it starts from, and the rest stay up. */
export function armco(land: Scenery, line: readonly EdgePoint[]) {
  const posts = [...spaced(line, 26)];
  for (let i = 0; i + 1 < posts.length; i++) {
    const p = posts[i], q = posts[i + 1];
    const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2, angle = Math.atan2(q.y - p.y, q.x - p.x), length = Math.hypot(q.x - p.x, q.y - p.y);
    land.loose('panel', { x, y, angle, half: [length / 2, 1.6], height: 11 }, () => {
      const rail = land.at(x, y, 0, angle).ink(INK.concrete);
      rail.box(0, 0, 3.2, length, 1.4, 2.8, INK.cream);
      rail.box(0, 0, 7.4, length, 1.4, 3.2, INK.cream);
      // Only the last bay has a post at both ends
      for (const post of i + 2 < posts.length ? [p] : [p, q]) land.at(post.x, post.y, 0, Math.atan2(post.ny, post.nx)).ink(INK.joint).box(1.6, 0, 0, 2, 2.4, 11);
    });
  }
}

export type SignRect = { u0: number; v0: number; u1: number; v1: number };

/** How far back an advertising board leans, for each unit it stands high. */
const LEANING = 0.24;

/** An advertising board, 5 to 1, facing `angle` and leaning back a little. */
export function board(land: Scenery, x: number, y: number, angle: number, sign: SignRect | null, plain: string, length = 124, height = 25, raised = 3) {
  land.loose('panel', { x, y, angle: angle - Math.PI / 2, half: [length / 2, 4], height: raised + height, slant: Math.atan(LEANING) }, () => putUp(land, x, y, angle, sign, plain, length, height, raised));
}

function putUp(land: Scenery, x: number, y: number, angle: number, sign: SignRect | null, plain: string, length: number, height: number, raised: number) {
  const b = land.at(x, y, 0, angle - Math.PI / 2);
  const lean = height * LEANING;
  const [w, z0, z1] = [length / 2, raised, raised + height];
  // The face looks along +y here, which puts +x on the right for whoever reads it
  const face = [[w, 0, z0], [-w, 0, z0], [-w, -lean, z1], [w, -lean, z1]];
  if (sign) b.ink('#ffffff', SURFACE.sign).face(face, 1, [[sign.u1, sign.v1], [sign.u0, sign.v1], [sign.u0, sign.v0], [sign.u1, sign.v0]]);
  else b.ink(plain).face(face);
  b.ink(INK.cream).face([[-w, -lean - 2, z1], [w, -lean - 2, z1], [w, -lean, z1], [-w, -lean, z1]]);
  b.ink(INK.navy).face([[-w, -2, z0], [w, -2, z0], [w, -lean - 2, z1], [-w, -lean - 2, z1]], 0.8);
  for (let k = -1; k <= 1; k++) b.box(k * w * 0.8, -lean - 6, 0, 2, 9, raised + height * 0.6);
}

/** Flag on a pole, on the ground or on a roof. */
export function flag(land: Scenery, x: number, y: number, z: number, height: number, inks: readonly string[], length = 26) {
  const build = () => hoist(land, x, y, z, height, inks, length);
  if (z) build();
  else land.loose('pole', { x, y, half: 1.5, height }, build);
}

function hoist(land: Scenery, x: number, y: number, z: number, height: number, inks: readonly string[], length: number) {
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
  land.fixed({ x: x - Math.sin(turn) * back / 2, y: y + Math.cos(turn) * back / 2, angle: turn, half: [w, -back / 2], height: high });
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
