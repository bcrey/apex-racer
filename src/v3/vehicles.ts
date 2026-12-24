// Everybody else's cars: what the crowd drove here in. Low, simple shapes, so
// the racing cars stay the stars.
import { INK, mixRgb, rgb, type Rgb } from './look';
import { SURFACE, type MeshBuilder, type Scenery } from './mesh';

type Random = () => number;
type Ink = string | Rgb;
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const GLASS = mixRgb(rgb(INK.navy), rgb(INK.teal), 0.35);
const PAINTS = [INK.cream, INK.vermilion, INK.turquoise, INK.mustard, INK.teal, INK.navy, INK.coral, INK.paper, INK.scrub, INK.rose];

/** x, half width, shoulder height, height along the middle. */
type Station = readonly [number, number, number, number];

/** A body lofted through a few cross-sections, nose towards +x. */
function shell(b: MeshBuilder, stations: readonly Station[], low: number) {
  for (let i = 0; i + 1 < stations.length; i++) {
    const [x0, w0, s0, c0] = stations[i], [x1, w1, s1, c1] = stations[i + 1];
    b.face([[x1, w1, low], [x0, w0, low], [x0, w0, s0], [x1, w1, s1]], [0.5, 0.5, 1, 1]);
    b.face([[x0, -w0, low], [x1, -w1, low], [x1, -w1, s1], [x0, -w0, s0]], [0.5, 0.5, 1, 1]);
    b.face([[x0, 0, c0], [x1, 0, c1], [x1, w1, s1], [x0, w0, s0]]);
    b.face([[x0, -w0, s0], [x1, -w1, s1], [x1, 0, c1], [x0, 0, c0]]);
  }
  const [xa, wa, sa, ca] = stations[0], [xb, wb, sb, cb] = stations[stations.length - 1];
  b.face([[xa, wa, low], [xa, -wa, low], [xa, -wa, sa], [xa, 0, ca], [xa, wa, sa]], [0.5, 0.5, 1, 1, 1]);
  b.face([[xb, -wb, low], [xb, wb, low], [xb, wb, sb], [xb, 0, cb], [xb, -wb, sb]], [0.5, 0.5, 1, 1, 1]);
}

/** Glass all round with a roof on top. */
function cabin(b: MeshBuilder, base: readonly [number, number, number], roof: readonly [number, number, number], z0: number, z1: number, ink: Ink) {
  const [xa, xb, w] = base, [xc, xd, r] = roof;
  b.ink(GLASS, SURFACE.plain);
  b.face([[xb, -w, z0], [xb, w, z0], [xd, r, z1], [xd, -r, z1]]);
  b.face([[xa, w, z0], [xa, -w, z0], [xc, -r, z1], [xc, r, z1]]);
  b.face([[xb, w, z0], [xa, w, z0], [xc, r, z1], [xd, r, z1]]);
  b.face([[xa, -w, z0], [xb, -w, z0], [xd, -r, z1], [xc, -r, z1]]);
  b.ink(ink);
  b.face([[xc, -r, z1], [xd, -r, z1], [xd, r, z1], [xc, r, z1]]);
  // The pillar behind the door
  const t = 0.42;
  const [m0, m1] = [xa + (xb - xa) * t, xc + (xd - xc) * t];
  b.face([[m0 + 1.2, w + 0.2, z0], [m0 - 1.2, w + 0.2, z0], [m1 - 1.2, r + 0.2, z1], [m1 + 1.2, r + 0.2, z1]]);
  b.face([[m0 - 1.2, -w - 0.2, z0], [m0 + 1.2, -w - 0.2, z0], [m1 + 1.2, -r - 0.2, z1], [m1 - 1.2, -r - 0.2, z1]]);
}

function wheels(b: MeshBuilder, xs: readonly number[], y: number, r = 3.8) {
  for (const x of xs) for (const k of [-1, 1]) {
    b.ink(INK.rubber).box(x, k * y, 0, r * 2, 3, r * 1.9);
  }
}

const lampsOn = (b: MeshBuilder, x: number, y: number, z: number, ink: string) => {
  b.ink(ink);
  for (const k of [-1, 1]) b.box(x, k * y, z, 1.6, 3, 2.6);
};

export type VehicleKind = 'utilitaria' | 'berlina' | 'spider' | 'furgone' | 'corriera' | 'roulotte';

const SIZE: Record<VehicleKind, readonly [number, number]> = { utilitaria: [17, 9.6], berlina: [24, 11.2], spider: [20.5, 9.8], furgone: [26, 12], corriera: [53, 14], roulotte: [23, 12] };

/** A parked vehicle, nose along `angle`. */
export function vehicle(land: Scenery, x: number, y: number, angle: number, kind: VehicleKind, random: Random, ink: Ink = pick(random, PAINTS)) {
  land.loose('heavy', { x, y, angle, half: SIZE[kind], height: 18 }, () => park(land, x, y, angle, kind, random, ink));
}

function park(land: Scenery, x: number, y: number, angle: number, kind: VehicleKind, random: Random, ink: Ink) {
  const b = land.at(x, y, 0, angle);
  if (kind === 'utilitaria') {
    wheels(b, [-10.5, 10], 7.6, 3.4);
    b.ink(ink);
    shell(b, [[-17, 7.2, 7, 7.6], [-14, 9, 9.4, 11], [-4, 9.6, 10, 11], [8, 9.3, 9.4, 10.6], [14, 8.4, 8, 9.2], [17, 6.6, 6, 6.8]], 2.4);
    cabin(b, [-13, 7.5, 8.2], [-9, 2, 6.6], 9.8, 17, ink);
    // Rolled canvas roof
    if (random() < 0.6) b.ink(INK.navy).face([[-8, -4.8, 17.3], [0.5, -4.8, 17.3], [0.5, 4.8, 17.3], [-8, 4.8, 17.3]]);
    lampsOn(b, 16.2, 5, 5, INK.cream);
  } else if (kind === 'berlina') {
    wheels(b, [-14.5, 14.5], 8.8);
    b.ink(ink);
    shell(b, [[-24, 9, 8.6, 9], [-21, 10.6, 10, 10.8], [-8, 11.2, 10.6, 11.4], [9, 11.2, 10.4, 11.4], [20, 10.4, 9.4, 10.4], [24, 8.8, 7.4, 8]], 2.6);
    cabin(b, [-15, 9, 9.8], [-10.5, 3, 8], 10.6, 18, random() < 0.4 ? INK.cream : ink);
    lampsOn(b, 23.2, 7, 5.4, INK.cream);
    lampsOn(b, -23.4, 7, 6, INK.vermilion);
  } else if (kind === 'spider') {
    wheels(b, [-11.5, 12.5], 8.2);
    b.ink(ink);
    shell(b, [[-20, 7.4, 7.4, 7.8], [-15, 9.8, 9.2, 9.8], [-5, 9.6, 8.4, 8.6], [4, 9.8, 8.8, 9.6], [14, 9.4, 8.4, 9.6], [21, 6.4, 5.4, 6]], 2.2);
    b.ink(INK.navy).box(-4.5, 0, 8.6, 13, 13.5, 0.5, darkLeather);
    for (const k of [-1, 1]) b.ink(INK.bark).box(-8, k * 3.6, 8.6, 3, 5.6, 4.4);
    b.ink(GLASS).face([[4.5, 7.5, 9.4], [4.5, -7.5, 9.4], [1.2, -6.8, 14], [1.2, 6.8, 14]]);
    b.face([[4.5, -7.5, 9.4], [4.5, 7.5, 9.4], [1.2, 6.8, 14], [1.2, -6.8, 14]]);
    lampsOn(b, 19, 4.8, 5, INK.cream);
  } else if (kind === 'furgone') {
    wheels(b, [-15, 15], 9.4);
    b.ink(ink);
    shell(b, [[-26, 11, 12, 12], [-24, 12, 14, 14], [20, 12, 14, 14], [26, 10.8, 11, 11.6]], 2.8);
    cabin(b, [-25, 23.5, 11.6], [-23.5, 18, 10], 14, 25, INK.cream);
    // Solid sides on a van: panels over the glass, all but the cab
    b.ink(INK.cream);
    b.face([[8, 11.9, 14], [-24, 11.9, 14], [-22.6, 10.4, 25], [8, 10.4, 25]]);
    b.face([[-24, -11.9, 14], [8, -11.9, 14], [8, -10.4, 25], [-22.6, -10.4, 25]]);
    lampsOn(b, 25.6, 7.4, 6, INK.cream);
  } else if (kind === 'corriera') {
    wheels(b, [-32, 31], 11.6, 4.6);
    b.ink(ink);
    shell(b, [[-52, 12, 15, 15], [-49, 14, 17, 17], [46, 14, 17, 17], [53, 12, 14, 15]], 3.2);
    cabin(b, [-50, 50, 13.6], [-47, 44, 12], 17, 31, INK.cream);
    b.ink(INK.cream);
    for (let s = -40; s < 44; s += 12) for (const k of [1, -1]) {
      const post = [[s + 1.2, k * 13.8, 17], [s - 1.2, k * 13.8, 17], [s - 1.2, k * 12.2, 31], [s + 1.2, k * 12.2, 31]];
      b.face(k > 0 ? post : post.reverse());
    }
    // Suitcases on the roof
    for (let s = -36; s < 20; s += 13) b.ink(pick(random, [INK.bark, INK.clay, INK.navy, INK.mustard, INK.teal])).box(s, (random() - 0.5) * 8, 31, 10, 9, 5);
    lampsOn(b, 52, 8, 7, INK.cream);
  } else {
    wheels(b, [-1], 10.4);
    b.ink(INK.cream);
    shell(b, [[-23, 9, 10, 12], [-20, 11.4, 15, 21], [-8, 12, 18, 25], [8, 12, 18, 25], [19, 11.4, 15, 20], [22, 9, 9, 11]], 5);
    b.ink(ink);
    for (const k of [1, -1]) {
      const band = [[19, k * 11.7, 7], [-19, k * 11.7, 7], [-19, k * 11.7, 10.5], [19, k * 11.7, 10.5]];
      b.face(k > 0 ? band : band.reverse());
      b.ink(GLASS);
      const pane = [[9, k * 12.3, 12], [-3, k * 12.3, 12], [-3, k * 12.3, 17], [9, k * 12.3, 17]];
      b.face(k > 0 ? pane : pane.reverse());
      b.ink(ink);
    }
    b.ink(INK.navy).box(27, 0, 4, 10, 1.4, 1.4);
  }
}
/** A two-wheeled cart, waiting between its shafts or behind a donkey, and what it is loaded with. */
export function cart(land: Scenery, x: number, y: number, angle: number, load: 'hay' | 'grapes', random: Random, donkey = true) {
  land.loose('heavy', { x, y, angle, half: [donkey ? 48 : 34, 12], height: 20 }, () => loadCart(land, x, y, angle, load, random, donkey));
}

function loadCart(land: Scenery, x: number, y: number, angle: number, load: 'hay' | 'grapes', random: Random, donkey: boolean) {
  const b = land.at(x, y, 0, angle);
  const wood = mixRgb(rgb(INK.bark), rgb(INK.clay), 0.4);
  b.ink(wood).box(0, 0, 9, 36, 19, 2, mixRgb(rgb(INK.sand), rgb(INK.bark), 0.3));
  b.ink(INK.teal);
  for (const k of [-1, 1]) {
    b.box(0, k * 9.6, 11, 36, 1.2, 5);
    b.box(k * 17.6, 0, 11, 1.2, 19, 5);
    b.ink(wood).box(28, k * 6, 9, 24, 1.4, 1.4);
    // Tall spoked wheels, as good as solid from this far up
    b.ink(INK.vermilion);
    const rim = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * 6.283) * 9, Math.sin((i / 12) * 6.283) * 9]);
    for (const [out, way] of [[12.6, 1], [11, -1]]) b.face((way * k > 0 ? [...rim].reverse() : rim).map(([s, z]) => [s, k * out, 9 + z]), 0.9);
    b.ink(INK.bark);
    rim.forEach(([s, z], i) => {
      const [t, w] = rim[(i + 1) % 12];
      b.face([[s, 11, 9 + z], [s, 12.6, 9 + z], [t, 12.6, 9 + w], [t, 11, 9 + w]].map(([px, py, pz]) => [px, py * k, pz]));
      b.face([[t, 11, 9 + w], [t, 12.6, 9 + w], [s, 12.6, 9 + z], [s, 11, 9 + z]].map(([px, py, pz]) => [px, py * k, pz]));
    });
    b.ink(INK.teal);
  }
  if (load === 'hay') {
    const hay = mixRgb(rgb(INK.straw), rgb(INK.mustard), 0.4);
    b.ink(hay, SURFACE.stone).blob(-1, 0, 15, 21, 12, 9, { rough: 0.08, coarse: true, seed: random() * 90 });
    b.ink(mixRgb(hay, rgb(INK.cream), 0.25), SURFACE.stone).blob(-3, -1, 22, 15, 9, 6, { rough: 0.1, coarse: true, seed: random() * 90 });
  } else {
    for (const [s, k] of [[-10, -4], [-10, 5], [1, -4], [1, 5], [11, 0]]) {
      b.ink(INK.earth).box(s, k, 11, 9, 8, 6, INK.bark);
      b.ink(mixRgb(rgb(INK.navy), rgb(INK.coral), 0.45)).blob(s, k, 16.6, 4, 3.6, 2.4, { coarse: true, rough: 0.2, seed: random() * 90 });
    }
  }
  if (!donkey) return;
  const coat = mixRgb(rgb(INK.stain), rgb(INK.bark), 0.45);
  b.ink(coat).blob(38, 0, 13.5, 11, 5, 5.4, { coarse: true });
  for (const s of [31, 45]) for (const k of [-2.6, 2.6]) b.box(s, k, 0, 2, 2, 11);
  b.blob(50, 0, 18.5, 5, 2.8, 3.8, { coarse: true });
  b.ink(INK.cream).blob(54.6, 0, 16.6, 2.8, 2.1, 2.1, { tiny: true });
  b.ink(coat);
  for (const k of [-1.6, 1.6]) b.box(48, k, 21, 1.6, 1.2, 6.4);
  // A straw hat, with holes for the ears
  b.ink(INK.straw).lathe([[5, 21.6], [2.6, 22.2], [2, 24.4], [0, 24.6]], 8, 1, 49.4, 0);
}

const darkLeather = mixRgb(rgb(INK.bark), rgb(INK.navy), 0.4);

/** A row of parked cars, side by side, all nosed in the same way more or less. */
export function carPark(land: Scenery, x: number, y: number, along: number, nose: number, count: number, random: Random, gap = 29, kinds: readonly VehicleKind[] = ['utilitaria', 'berlina', 'utilitaria', 'spider', 'berlina', 'furgone']) {
  for (let i = 0; i < count; i++) {
    if (random() < 0.12) continue;
    const s = i * gap;
    vehicle(land, x + Math.cos(along) * s, y + Math.sin(along) * s, nose + (random() - 0.5) * 0.09 + (random() < 0.3 ? Math.PI : 0), pick(random, kinds), random);
  }
}
