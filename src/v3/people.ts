// The people who came to watch. In a race they are a dozen pixels tall and seen
// mostly from above, so every pose is drawn for its outline: elbows, hats,
// parasols, a child up on somebody's shoulders.
import { strut } from './buildings';
import { INK } from './look';
import { SURFACE, type MeshBuilder, type Scenery } from './mesh';

type Random = () => number;
type Point = readonly [number, number, number];
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
/** Picks by weight. */
export const draw = <T>(random: Random, from: readonly (readonly [T, number])[]) => {
  let at = random() * from.reduce((sum, [, weight]) => sum + weight, 0);
  return (from.find(([, weight]) => (at -= weight) < 0) ?? from[0])[0];
};

export const SKIN = ['#e9b08c', '#d99a74', '#b97a58', '#8d5a46', '#f0c3a0'];
const HAIR = ['#3a2630', '#5b3a34', '#2c2438', '#8a5a48', '#c79a5c'];
const SHIRTS: readonly string[] = [INK.cream, INK.vermilion, INK.turquoise, INK.mustard, INK.navy, INK.coral, INK.cream, INK.teal, INK.rose, INK.paper];
const TROUSERS = [INK.navy, INK.navy, INK.bark, INK.teal, INK.cream, INK.rubber];
const STRIPES: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.coral, INK.paper], [INK.navy, INK.cream]];

// ------------------------------------------------------------------ clothes

type Hat = 'straw' | 'cap' | 'scarf' | null;
export type Outfit = { shirt: string; trousers: string; dress: boolean; skin: string; hair: string; hat: Hat; hatInk: string; size: number };

function outfit(random: Random, over: Partial<Outfit> = {}): Outfit {
  const dress = over.dress ?? random() < 0.4;
  const hat = over.hat !== undefined ? over.hat : draw<Hat>(random, [['straw', dress ? 34 : 20], ['cap', dress ? 4 : 24], ['scarf', dress ? 16 : 0], [null, 50]]);
  return {
    shirt: pick(random, SHIRTS), trousers: pick(random, TROUSERS), dress, skin: pick(random, SKIN), hair: pick(random, HAIR), hat,
    hatInk: pick(random, hat === 'straw' ? [INK.sand, INK.sand, INK.cream, INK.straw] : [INK.cream, INK.vermilion, INK.mustard, INK.navy, INK.teal]),
    size: between(random, 0.94, 1.08) * (dress ? 0.96 : 1), ...over,
  };
}

// --------------------------------------------------------------- body parts
// Everyone faces +y in their own axes, with their feet at 0, their hips at 8
// and their shoulders at 14.

/** How much of a movement a point makes: none at the feet, most of it in a raised hand. */
const share = (z: number) => Math.min(1, Math.max(0, z / 30));

/** Rings of y, z, half width and half depth, joined from the bottom up. */
function body(b: MeshBuilder, rings: readonly (readonly [number, number, number, number])[]) {
  const sides = 6;
  let last: number[] = [];
  rings.forEach(([y, z, wide, deep], k) => {
    const [, above, narrower] = rings[k + 1] ?? [];
    const slope = above === undefined ? 1.6 : Math.max(0.1, (wide - narrower) / (above - z));
    const ring = Array.from({ length: sides + 1 }, (_, i) => {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      return b.vertex(c * wide, y + s * deep, z, c, s, slope, k ? 1 : 0.7, undefined, share(z));
    });
    for (let i = 0; k && i < sides; i++) {
      b.triangle(last[i], last[i + 1], ring[i + 1]);
      b.triangle(last[i], ring[i + 1], ring[i]);
    }
    last = ring;
  });
}

/** An arm, a leg or a stick. Three sides are plenty at this size. */
function limb(b: MeshBuilder, p: Point, q: Point, r: number, s = r, from = share(p[2]), to = share(q[2])) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const [dx, dy, dz] = d.map((v) => v / l);
  // Two directions across it
  const flat = Math.hypot(dx, dy);
  const u = flat > 0.05 ? [-dy / flat, dx / flat, 0] : [1, 0, 0];
  const v = [dy * u[2] - dz * u[1], dz * u[0] - dx * u[2], dx * u[1] - dy * u[0]];
  const ring = (o: Point, radius: number, moves: number) => [0.52, 2.62, 4.71].map((a) => {
    const [x, y, z] = [0, 1, 2].map((k) => u[k] * Math.cos(a) + v[k] * Math.sin(a));
    return b.vertex(o[0] + x * radius, o[1] + y * radius, o[2] + z * radius, x, y, z, 1, undefined, moves);
  });
  const low = ring(p, r, from), high = ring(q, s, to);
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    b.triangle(low[i], low[j], high[j]);
    b.triangle(low[i], high[j], high[i]);
  }
}

function head(b: MeshBuilder, y: number, z: number, { skin, hair, hat, hatInk }: Outfit) {
  b.ink(skin, SURFACE.crowd).lathe([[1.3, z - 2.2], [2.2, z + 0.4]], 6, [0.6, 1], 0, y);
  if (hat === 'straw') {
    b.ink(hatInk, SURFACE.crowd).lathe([[4.2, z + 0.5], [2.3, z + 1.1], [1.9, z + 2.9], [0, z + 3.2]], 8, 1, 0, y);
    return;
  }
  b.ink(hat ? hatInk : hair, SURFACE.crowd).lathe([[2.5, z - 0.4], [2.1, z + 1.5], [0, z + 2.4]], 6, [0.8, 1, 1], 0, y - 0.6);
  if (hat === 'cap') b.face([[1.9, y + 1.2, z + 0.9], [1.5, y + 3.7, z + 0.5], [-1.5, y + 3.7, z + 0.5], [-1.9, y + 1.2, z + 0.9]]);
}

/** An elbow and a hand, with x out from the body. */
const ARM = {
  hangs: [[4.5, 0.2, 11], [4.7, 1.2, 7.6]],
  up: [[5.4, 0.2, 18.2], [7.4, 0.6, 24]],
  hip: [[7, -0.8, 11.4], [3.1, 1, 8.9]],
  ahead: [[4.4, 5, 14.4], [4.8, 10.6, 15.6]],
  eyes: [[6.4, 2.2, 13.6], [1.2, 3.6, 17]],
  rail: [[5, 3.6, 10.8], [2, 7, 10.6]],
  brow: [[6.2, 1.8, 15], [2, 2.6, 18.6]],
  holds: [[4.8, 1.8, 12], [4, 4, 14.6]],
  round: [[5.6, -0.6, 12.2], [8.2, -1.2, 11]],
  lap: [[4.6, 1, 10.8], [2, 4.4, 10.4]],
  back: [[4.4, -3, 10.6], [5, -5.4, 8]],
  knees: [[4.4, 2.4, 14], [2.4, 3, 18]],
} satisfies Record<string, readonly [Point, Point]>;
type Arm = keyof typeof ARM;

// -------------------------------------------------------------------- poses

/** What somebody brought, in their own axes. */
type Belonging = (b: MeshBuilder, random: Random, phase: number) => void;

const parasol: Belonging = (b, random, phase) => {
  const inks = pick(random, STRIPES), gores = 8, r = 9.5;
  b.ink(INK.bark, SURFACE.crowd);
  limb(b, [4, 4, 13], [5.6, 1, 25], 0.5);
  b.moving(phase, 0.8);
  const rim = (i: number) => { const a = (i / gores) * Math.PI * 2; return [5.4 + Math.cos(a) * r, 1.4 + Math.sin(a) * r, 21.4 - Math.sin(a) * 1.6]; };
  for (let i = 0; i < gores; i++) b.ink(inks[i % 2], SURFACE.crowd).face([rim(i), rim(i + 1), [5.7, 0.8, 26]]);
};

const flag: Belonging = (b, random, phase) => {
  const inks = pick(random, STRIPES), parts = 3, long = 12, tall = 8;
  b.ink(INK.cream, SURFACE.crowd);
  limb(b, [7.2, 0.6, 22], [8.6, 0.6, 36], 0.45);
  b.moving(phase, 1);
  const at = (i: number, k: number) => [8.4 + (i / parts) * long, 0.6 + Math.sin(i * 2.1) * 1.5, 35.4 - k * (tall / 2) - i * 0.5];
  for (let i = 0; i < parts; i++) for (let k = 0; k < 2; k++) {
    const quad = [at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), at(i, k)];
    b.ink(inks[k], SURFACE.crowd).face(quad);
    b.face(quad.reverse());
  }
};

const tripod: Belonging = (b, _random, phase) => {
  b.ink(INK.bark, SURFACE.crowd);
  for (const [x, y] of [[-5.5, 5], [5.5, 5], [0, 14]]) limb(b, [x, y, 0], [0, 8, 14], 0.6, 0.6, 0, 0);
  b.moving(phase, 0);
  b.ink(INK.navy, SURFACE.crowd).box(0, 8, 13.6, 4.4, 5, 4, INK.rubber);
  b.box(0, 11.6, 14.4, 2.4, 2.4, 2.4);
};

/** Ways to watch: right arm, left arm, how far the shoulders come forward, and what is in the hands. */
const POSES = {
  stands: ['hangs', 'hangs', 0],
  cheers: ['up', 'up', 0],
  waves: ['up', 'hip', 0],
  points: ['ahead', 'hip', 0.6],
  proud: ['hip', 'hip', -0.4],
  peers: ['brow', 'hangs', 0.5],
  watches: ['eyes', 'eyes', 0.8],
  leans: ['rail', 'rail', 5],
  hugsRight: ['round', 'hangs', 0],
  hugsLeft: ['hangs', 'round', 0],
  carries: ['knees', 'knees', 0],
  strolls: ['holds', 'hip', 0, parasol],
  flags: ['up', 'hangs', 0, flag],
  films: ['eyes', 'eyes', 2.2, tripod],
  sits: ['lap', 'lap', 0.6],
  lounges: ['back', 'back', -1.8],
} satisfies Record<string, readonly [Arm, Arm, number, Belonging?]>;
export type Pose = keyof typeof POSES;

/** Someone looking along `facing`. On a `seat` their hips are at z and their feet that far in front of them. */
export function person(land: Scenery, x: number, y: number, z: number, facing: number, random: Random, pose: Pose, over: Partial<Outfit> = {}, seat = 0) {
  const build = () => figure(land, x, y, z, facing, random, pose, over, seat);
  // Nobody up on a stand or a roof has to run from a car. Whoever does so out of a chair lands on the seat of his trousers
  if (z > 8) build();
  else land.loose('person', { x, y, z, half: 3, height: 18 }, build);
}

function figure(land: Scenery, x: number, y: number, z: number, facing: number, random: Random, pose: Pose, over: Partial<Outfit>, seat: number) {
  const look = outfit(random, over);
  const b = land.at(x, y, z - (seat ? 7.6 * look.size : 0), facing - Math.PI / 2, look.size);
  const phase = random();
  const [right, left, bend, belonging] = POSES[pose] as readonly [Arm, Arm, number, Belonging?];
  b.moving(phase, 0);
  if (seat) {
    b.ink(look.dress ? look.shirt : look.trousers, SURFACE.crowd);
    for (const s of [-1, 1]) limb(b, [s * 1.4, -0.5, 9], [s * 1.7, seat, 8.8], 1.9, 1.4);
  } else if (look.dress) {
    b.ink(look.skin, SURFACE.crowd);
    for (const s of [-1.3, 1.3]) limb(b, [s, 0, 5], [s * 1.1, 0.3, 0], 0.9);
  } else {
    b.ink(look.trousers, SURFACE.crowd);
    const apart = between(random, 1.6, 2.7), step = between(random, -1.2, 1.2);
    for (const s of [-1, 1]) limb(b, [s * 1.3, -bend * 0.4, 9], [s * apart, s * step, 0], 1.75, 1.35);
  }
  b.ink(look.shirt, SURFACE.crowd);
  const hips = -bend * 0.4;
  if (look.dress && !seat) body(b, [[hips, 4, 4.7, 4], [hips, 10, 2.3, 1.9], [bend * 0.6, 13.2, 3, 2.1], [bend, 15.6 - bend * 0.4, 1.1, 1.1]]);
  else body(b, [[hips, 7.8, 2.7, 2.2], [bend * 0.7, 13.2 - bend * 0.25, 3.6, 2.4], [bend, 15.6 - bend * 0.4, 1.2, 1.2]]);
  for (const [side, name] of [[1, right], [-1, left]] as const) {
    const [elbow, hand] = ARM[name].map(([ax, ay, az]): Point => [ax * side, ay, az]);
    // Empty hands fly up in a cheer. The others hold on, or are up there already
    const [e, h] = belonging || hand[2] > 16 ? [] : [0.85, 1];
    b.ink(look.shirt, SURFACE.crowd);
    limb(b, [2.9 * side, bend * 0.8, 14 - bend * 0.3], elbow, 1.35, 1.1, undefined, e);
    b.ink(look.skin, SURFACE.crowd);
    limb(b, elbow, hand, 1.05, 0.95, e, h);
  }
  b.moving(phase, share(17));
  head(b, bend + 0.4, 17.4 - bend * 0.45, look);
  belonging?.(b, random, phase);
  b.moving(0, 0);
}

export function dog(land: Scenery, x: number, y: number, facing: number, random: Random) {
  land.loose('person', { x, y, half: 3, height: 9 }, () => pet(land, x, y, facing, random));
}

function pet(land: Scenery, x: number, y: number, facing: number, random: Random) {
  const b = land.at(x, y, 0, facing - Math.PI / 2, between(random, 0.8, 1.15));
  b.moving(random(), 0).ink(pick(random, [INK.cream, INK.bark, INK.rubber, INK.earth]), SURFACE.crowd);
  limb(b, [0, -4, 5], [0, 3.6, 5.4], 1.9, 2.1);
  for (const [px, py] of [[-1.2, -3.4], [1.2, -3.4], [-1.2, 3], [1.2, 3]]) limb(b, [px, py, 4.6], [px, py + 0.4, 0], 0.7, 0.5);
  limb(b, [0, 3.2, 6.2], [0, 6, 9], 1.5, 1.7);
  limb(b, [0, 5.4, 9], [0, 9, 8.2], 1.5, 0.8);
  limb(b, [0, -4, 6], [0, -6.6, 9.6], 0.6, 0.4, 0, 1);
  b.moving(0, 0);
}

// ------------------------------------------------------------------- crowds

/** Puts somebody in a party: along the line, back from it, and turned a little. */
type Put = (along: number, back: number, pose: Pose, over?: Partial<Outfit>, turn?: number) => void;
type Party = { people: number; wide: number; build: (put: Put, random: Random) => void };

const alone: readonly Pose[] = ['stands', 'cheers', 'proud', 'watches', 'peers', 'points', 'waves'];
const PARTIES: readonly (readonly [Party, number])[] = [
  [{ people: 1, wide: 10, build: (put, random) => put(0, 0, pick(random, alone)) }, 18],
  // Two of them, close
  [{ people: 2, wide: 17, build: (put) => { put(-3.3, 0, 'hugsRight', { dress: false }, -0.1); put(3.3, 0.6, 'hugsLeft', { dress: true, hat: 'straw' }, 0.15); } }, 22],
  // Friends who do not agree about the last corner
  [{ people: 3, wide: 27, build: (put, random) => { put(-8.5, 1, 'proud', { dress: false }, -0.6); put(0, -1, pick(random, ['points', 'cheers'])); put(8.5, 3, pick(random, ['watches', 'waves', 'stands']), {}, 0.5); } }, 20],
  // The family
  [{ people: 3, wide: 22, build: (put, random) => { put(-4, 0, 'carries', { dress: false, hat: null }); put(5.5, 2, pick(random, ['peers', 'stands', 'waves']), { dress: true }, 0.2); } }, 14],
  [{ people: 3, wide: 24, build: (put, random) => { put(-6, 2, pick(random, ['stands', 'proud'])); put(1, -2, 'cheers', { size: 0.62 }); put(7, 1, pick(random, ['points', 'watches']), { size: 0.72 }, -0.2); } }, 10],
  [{ people: 1, wide: 19, build: (put) => put(-2, 0, 'strolls', { dress: true, hat: null }, 0.2) }, 11],
  [{ people: 1, wide: 18, build: (put) => put(0, 0, 'films', { dress: false, hat: 'cap' }) }, 6],
  [{ people: 1, wide: 20, build: (put) => put(-4, 1, 'flags') }, 9],
];

/** People along a line, looking along `facing`. They come in couples, families and bunches of friends, with room between them. Some lean on the `rail` if there is one. */
export function onlookers(land: Scenery, x0: number, y0: number, x1: number, y1: number, facing: number, count: number, random: Random, deep = 16, rail = false) {
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length], [bx, by] = [-Math.cos(facing), -Math.sin(facing)];
  const parties: Party[] = [];
  for (let people = 0; people < count; people += parties[parties.length - 1].people) parties.push(draw(random, PARTIES));
  const wide = (row: readonly Party[]) => row.reduce((sum, party) => sum + party.wide, 0);
  const depth = Math.ceil(wide(parties) / length);
  for (let k = 0; k < depth; k++) {
    const row = parties.filter((_, i) => i % depth === k);
    // The room that is left over goes into a few long gaps, not many short ones
    const gaps = [...row, null].map(() => random() ** 4 + 0.01);
    const loose = Math.max(0, length - wide(row)) / gaps.reduce((sum, gap) => sum + gap);
    let at = 0;
    row.forEach((party, i) => {
      at += gaps[i] * loose + party.wide / 2;
      const behind = k * 13 + (rail && !k ? 0 : random() * Math.max(2, deep - depth * 13 + 13));
      const middle = at;
      party.build((along, back, pose, over = {}, turn = 0) => {
        const [s, d] = [middle + along, behind + back];
        const [x, y] = [x0 + ux * s + bx * d, y0 + uy * s + by * d];
        const way = facing + turn + between(random, -0.3, 0.3);
        const leaning = rail && !k && pose !== 'films' && pose !== 'carries' && random() < 0.6;
        // A child up on somebody's shoulders goes wherever they go
        land.loose('person', { x, y, half: 3, height: 18 }, () => {
          person(land, x, y, 0, way, random, leaning ? 'leans' : pose, over);
          if (pose === 'carries') person(land, x, y, 15.4, way, random, 'cheers', { size: 0.6 }, 3.4);
        });
      }, random);
      at += party.wide / 2;
      if (random() < 0.05) dog(land, x0 + ux * at + bx * (behind + 8), y0 + uy * at + by * (behind + 8), random() * 6.28, random);
    });
  }
}

/** Somebody with a rod, legs over the edge of a quay. */
export function angler(land: Scenery, x: number, y: number, facing: number, random: Random) {
  land.loose('person', { x, y, z: 3.4, half: 3, height: 18 }, () => {
    person(land, x, y, 3.4, facing, random, 'sits', { hat: 'straw' }, 5);
    const b = land.at(x, y, 0, facing);
    b.ink(INK.earth);
    strut(b, [7, 0, 13], [36, 3, 33], 0.45);
    b.ink(INK.cream);
    strut(b, [36, 3, 33], [40, 3, 0], 0.22);
  });
  const [px, py] = [x - Math.cos(facing) * 4 - Math.sin(facing) * 11, y - Math.sin(facing) * 4 + Math.cos(facing) * 11];
  land.loose('box', { x: px, y: py, half: 3, height: 5 }, () => land.at(px, py).ink(INK.teal).lathe([[2.6, 0], [3.1, 5], [2.4, 5], [0, 1.4]], 7, [0.6, 1, 0.8, 0.4]));
}

/** A blanket on the grass with a basket, a lantern for later and a few people round it. */
export function picnic(land: Scenery, x: number, y: number, random: Random) {
  const angle = random() * 6.28, inks = pick(random, STRIPES);
  const b = land.at(x, y, 0, angle);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
    const [px, py] = [(i - 2) * 6.5, (k - 1.5) * 6.5];
    b.ink(inks[(i + k) % 2]).face([[px, py, 0.4], [px + 6.5, py, 0.4], [px + 6.5, py + 6.5, 0.4], [px, py + 6.5, 0.4]]);
  }
  const [bx, by] = [x + Math.cos(angle) * 3, y + Math.sin(angle) * 3];
  land.loose('box', { x: bx, y: by, angle, half: [3, 2], height: 3.8 }, () => land.at(bx, by, 0, angle).ink(INK.earth).box(0, 0, 0.4, 6, 4, 3.4, INK.straw));
  const guests = 2 + Math.floor(random() * 3);
  // Clear of everybody's legs
  const free = angle - Math.PI / guests;
  const [lx, ly] = [x + Math.cos(free) * 8.5, y + Math.sin(free) * 8.5];
  land.loose('box', { x: lx, y: ly, half: 1.5, height: 5.6 }, () => {
    const b = land.at(lx, ly);
    b.ink(INK.navy).lathe([[1.6, 0.4], [1.6, 1.4]], 6);
    b.lathe([[1.7, 4.4], [0, 5.8]], 6);
    b.ink(INK.paper, SURFACE.lamp).lathe([[1.3, 1.4], [1.3, 4.4]], 6);
  });
  for (let i = 0; i < guests; i++) {
    const a = angle + (i / guests) * 6.28 + between(random, -0.4, 0.4);
    person(land, x + Math.cos(a) * 14, y + Math.sin(a) * 11, 0.6, a + Math.PI + between(random, -0.5, 0.5), random, random() < 0.6 ? 'lounges' : 'sits', {}, 8.5);
  }
}

/** A café table with chairs round it, most of them taken. */
export function table(land: Scenery, x: number, y: number, random: Random, chairs = 3) {
  land.loose('box', { x, y, half: 6.4, height: 9 }, () => {
    const b = land.at(x, y);
    b.ink(INK.navy).box(0, 0, 0, 1.4, 1.4, 8.4);
    b.ink(INK.cream).lathe([[0, 7.9], [6.4, 8], [6.4, 9], [0, 9.1]], 10, [0.3, 0.6, 1, 1]);
    for (let i = 0; i < 2; i++) b.ink(pick(random, [INK.vermilion, INK.mustard, INK.coral, INK.teal])).box(between(random, -3, 3), between(random, -3, 3), 9, 1.4, 1.4, 2);
  });
  const from = random() * 6.28;
  for (let i = 0; i < chairs; i++) {
    const a = from + (i / chairs) * 6.28 + between(random, -0.3, 0.3);
    const [cx, cy] = [x + Math.cos(a) * 12, y + Math.sin(a) * 12];
    land.loose('box', { x: cx, y: cy, half: 2.8, height: 10.4 }, () => {
      const chair = land.at(cx, cy, 0, a - Math.PI / 2 + Math.PI);
      chair.ink(INK.earth).box(0, 0, 0, 5, 5, 5.4, INK.straw);
      chair.box(0, -2.8, 5.4, 5, 0.8, 5);
    });
    if (random() < 0.8) person(land, cx, cy, 5.6, a + Math.PI, random, 'sits', {}, 5);
  }
}
