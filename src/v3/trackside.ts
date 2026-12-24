// What a race weekend brings with it: the start gantry, the pits, marshals,
// tents, and people everywhere there is something to see.
import { house, stripedAwning, strut } from './buildings';
import { INK, mixRgb, rgb, type Rgb } from './look';
import { PARASOL_SPAN, SURFACE, type Scenery } from './mesh';
import { person, SKIN } from './people';
import { basket } from './plants';
import type { SignRect } from './props';

type Random = () => number;
type Ink = string | Rgb;
type Point = readonly [number, number, number];
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];

/**
 * The start gantry: a light steel arch, so that its shadow is a bow and not a
 * plank, with the name of the circuit on top, where the camera can read it,
 * running up the page like the title on the spine of a book.
 */
export function startGantry(land: Scenery, x: number, half: number, sign: SignRect) {
  const deep = 7.5, foot = 5, low = 84;
  const high = (y: number) => low + 20 * Math.cos((y / half) * (Math.PI / 2));
  for (const y of [-half, half]) {
    const b = land.at(x, y);
    land.fixed({ x, y, angle: 0, half: [11, 9], height: low });
    b.ink(INK.concrete, SURFACE.stone).box(0, 0, 0, 28, 24, foot, INK.cream);
    b.ink(INK.navy);
    // Four legs that come together a little on the way up, laced from corner to corner
    const bays = 4;
    const leg = (i: number, k: number): Point => {
      const [sx, sy] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4], in_ = 1 - (k / bays) * 0.3;
      return [sx * 10.5 * in_, sy * 8 * in_, foot + ((low - foot) * k) / bays];
    };
    for (let i = 0; i < 4; i++) {
      strut(b, leg(i, 0), leg(i, bays), 1.2);
      for (let k = 0; k < bays; k++) {
        strut(b, leg(k % 2 ? i : i + 1, k), leg(k % 2 ? i + 1 : i, k + 1), 0.65);
        strut(b, leg(i, k + 1), leg(i + 1, k + 1), 0.65);
      }
    }
  }
  // Two rails over the road and one below them, with lacing between
  const b = land.at(x, 0);
  const bays = 26;
  const rail = (k: number, side: number): Point => {
    const y = -half + (2 * half * k) / bays;
    return [side * deep, y, high(y) - (side ? 0 : 6)];
  };
  b.ink(INK.navy);
  for (let k = 0; k < bays; k++) {
    for (const side of [-1, 0, 1]) strut(b, rail(k, side), rail(k + 1, side), side ? 1.1 : 0.8);
    const [near, far] = k % 2 ? [-1, 1] : [1, -1];
    strut(b, rail(k, near), rail(k + 1, far), 0.55);
    for (const side of [-1, 1]) strut(b, rail(k + (k % 2), side), rail(k + 1 - (k % 2), 0), 0.55);
  }
  // The board. What throws its shadow is the plank under the lettering
  const [long, wide, parts] = [116, 10.5, 6];
  const { u0, u1, v0, v1 } = sign;
  for (let i = 0; i < parts; i++) {
    const [y0, y1] = [-long + (2 * long * i) / parts, -long + (2 * long * (i + 1)) / parts];
    const [a, c] = [u1 + ((u0 - u1) * i) / parts, u1 + ((u0 - u1) * (i + 1)) / parts];
    const top = (lift: number, out: number) => [[-wide - out, y0, high(y0) + lift], [wide + out, y0, high(y0) + lift], [wide + out, y1, high(y1) + lift], [-wide - out, y1, high(y1) + lift]];
    b.ink(INK.cream).face(top(1.6, 1.4));
    b.ink('#ffffff', SURFACE.sign).face(top(2.2, 0), 1, [[a, v0], [a, v1], [c, v1], [c, v0]]);
  }
  // Start lamps on the side the grid looks at
  const lamp = high(0);
  b.ink(INK.navy).box(-wide - 5, 0, lamp - 6, 7.5, 60, 8);
  // that come on from the outside in as the start is counted down
  for (let i = 0; i < 5; i++) {
    const turn = 3 - Math.abs(i - 2);
    b.ink(INK.vermilion, SURFACE.signal).lathe([[4.1, lamp + 2], [4.1, lamp + 3], [0, lamp + 3.6]], 12, [turn / 4, turn / 4, (turn + 0.9) / 4], -wide - 5, (i - 2) * 11.4);
  }
  // And two floodlights that look down on the line. Returns where they hang
  return [-150, 150].map((y) => {
    const z = high(y);
    b.ink(INK.navy).box(-deep - 6, y, z + 1, 7, 17, 3.4);
    b.ink(INK.paper, SURFACE.lamp).box(-deep - 10, y, z + 0.6, 2, 15, 3);
    return { x: x - deep - 14, y, height: z };
  });
}

const TEAMS: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.navy], [INK.navy, INK.cream], [INK.coral, INK.cream]];

/** Ten garages in a row with a terrace on the roof. The pit lane runs along the north side. */
export function pitBuilding(land: Scenery, x0: number, y: number, bay: number, numbers: readonly SignRect[], random: Random) {
  const deep = 58, high = 32;
  land.fixed({ x: x0 + (numbers.length / 2) * bay, y, angle: 0, half: [(numbers.length / 2) * bay, deep / 2], height: high, block: true });
  numbers.forEach((number, i) => {
    const x = x0 + (i + 0.5) * bay;
    const [ink, pale] = TEAMS[i % TEAMS.length];
    const b = land.at(x, y);
    b.ink(INK.paper, SURFACE.stone).box(0, 0, 0, bay, deep, high, mixRgb(rgb(INK.concrete), rgb(INK.cream), 0.35));
    // Back doors, a window either side, and the team's colour along the top
    b.ink(ink).face([[bay / 2, deep / 2 + 0.4, high - 7], [-bay / 2, deep / 2 + 0.4, high - 7], [-bay / 2, deep / 2 + 0.4, high - 1], [bay / 2, deep / 2 + 0.4, high - 1]]);
    b.face([[13, deep / 2 + 0.4, 0], [-13, deep / 2 + 0.4, 0], [-13, deep / 2 + 0.4, 21], [13, deep / 2 + 0.4, 21]], [0.6, 0.6, 1, 1]);
    for (const s of [-29, 29]) {
      b.ink(INK.navy, SURFACE.window).face([[s + 7, deep / 2 + 0.4, 9], [s - 7, deep / 2 + 0.4, 9], [s - 7, deep / 2 + 0.4, 21], [s + 7, deep / 2 + 0.4, 21]], 0.8, [[0.8, 0], [0.8, 0], [0.8, 0], [0.8, 0]]);
    }
    b.ink(INK.navy).box(bay / 2, deep / 2 + 0.4, 0, 1.6, 1.6, high);
    // Railing round the terrace, and the wall between two teams
    b.ink(INK.cream);
    b.box(0, deep / 2 - 1.5, high, bay, 2, 7);
    b.box(0, -deep / 2 + 1.5, high, bay, 2, 7);
    // Awning out over the pit lane
    stripedAwning(land.at(x, y, 0, Math.PI), bay * 0.92, deep / 2, high - 3, high - 11, 24, [ink, pale]);
    // The number on the concrete in front
    const s = 14, ny = -deep / 2 - 46;
    land.at(x, y).ink('#ffffff', SURFACE.sign).face([[-s, ny - s, 0.3], [s, ny - s, 0.3], [s, ny + s, 0.3], [-s, ny + s, 0.3]], 1, [[number.u0, number.v0], [number.u1, number.v0], [number.u1, number.v1], [number.u0, number.v1]]);
    // Guests up on the roof, some of them under a parasol
    const guests = 2 + Math.floor(random() * 5);
    for (let k = 0; k < guests; k++) person(land, x + between(random, -bay * 0.4, bay * 0.4), y + between(random, -deep * 0.38, -deep * 0.1), high, -Math.PI / 2 + between(random, -0.6, 0.6), random, pick(random, ['stands', 'watches', 'proud', 'points', 'cheers']));
    if (i % 3 === 1) shade(land, x - bay * 0.18, y + 10, random, TEAMS[(i + 2) % 5], 1.05, { z: high, sun: true });
  });
}

/** A parasol. One that is there for the `sun` is folded at night; over a café table it stays open. */
export function shade(land: Scenery, x: number, y: number, random: Random, inks: readonly [string, string], size = 1, { z = 0, sun = false }: { z?: number; sun?: boolean } = {}) {
  const build = () => {
    const turn = random() * 6, b = land.at(x, y, z, turn, size);
    b.ink(INK.cream).box(0, 0, 0, 1.4, 1.4, 27);
    const r = 17, parts = 10, whole = Math.PI * 2;
    const rim = (i: number) => [Math.cos((i / parts) * whole) * r, Math.sin((i / parts) * whole) * r, 21];
    const out = (i: number) => [(turn / whole + i / parts) % 1, (r * size) / PARASOL_SPAN];
    for (let i = 0; i < parts; i++) {
      b.ink(inks[i % 2], sun ? SURFACE.parasol : SURFACE.plain);
      b.face([rim(i), rim(i + 1), [0, 0, 29]], 1, [out(i), out(i + 1), [0, 0]]);
      b.face([rim(i + 1), rim(i), [0, 0, 27.6]], 0.3, [out(i + 1), out(i), [0, 0]]);
    }
  };
  // Knocked over, it comes to rest on its foot and its rim
  if (z) build();
  else land.loose('pole', { x, y, half: 7 * size, height: 28 * size, rest: 0.89 }, build);
}

/** Marshal's hut with its number, and the marshal beside it holding a flag. */
export function marshalPost(land: Scenery, x: number, y: number, number: SignRect, random: Random) {
  land.loose('heavy', { x, y, half: [11, 9], height: 27 }, () => {
    const b = land.at(x, y);
    b.ink(INK.cream).box(0, 0, 0, 20, 17, 23);
    b.ink(INK.mustard);
    b.face([[-12.5, -11, 24], [12.5, -11, 24], [12.5, 11.5, 27.5], [-12.5, 11.5, 27.5]].map(([px, py, pz]) => [px, py, pz]));
    b.box(0, 10.6, 24, 25, 1.6, 3.4);
    b.ink('#ffffff', SURFACE.sign).face([[6.5, 8.9, 5], [-6.5, 8.9, 5], [-6.5, 8.9, 18], [6.5, 8.9, 18]], 1, [[number.u1, number.v1], [number.u0, number.v1], [number.u0, number.v0], [number.u1, number.v0]]);
  });
  // White overalls, one arm up with the flag
  const m = 1.05;
  land.loose('person', { x: x + 19, y: y + 5, half: 3, height: 18 }, () => {
    person(land, x + 19, y + 5, 0, Math.PI / 2, random, 'waves', { dress: false, shirt: INK.cream, trousers: INK.cream, hat: 'cap', hatInk: INK.vermilion, size: m });
    const f = land.at(x + 19 + 7.4 * m, y + 5.6);
    f.ink(INK.cream).box(0, 0, 20, 0.9, 0.9, 19);
    // Never red: that one stops the race
    const ink = pick(random, [INK.mustard, INK.mustard, INK.teal, INK.mustard]);
    for (let i = 0; i < 4; i++) {
      const [p, q] = [(i / 4) * 15, ((i + 1) / 4) * 15];
      const quad = [[p, 0, 28], [q, 0, 28], [q, 0, 38], [p, 0, 38]], uv = [[i / 4, 0], [(i + 1) / 4, 0], [(i + 1) / 4, 1], [i / 4, 1]];
      f.ink(ink, SURFACE.cloth).face(quad, 1, uv);
      f.face([...quad].reverse(), 1, [...uv].reverse());
    }
  });
}

/** A sandwich board on the grass, with the same number on both sides: drivers read the one, the camera the other. Its width runs along `angle`. */
export function countdownBoard(land: Scenery, x: number, y: number, angle: number, { u0, u1, v0, v1 }: SignRect) {
  const [w, deep, low, high] = [15, 9, 4, 33];
  land.loose('panel', { x, y, angle, half: [w, deep], height: high }, () => {
    for (const turn of [0, Math.PI]) {
      const b = land.at(x, y, 0, angle + turn);
      const at = (px: number, z: number, out = 0): Point => [px, deep * (1 - z / high) + out, z];
      b.ink(INK.navy);
      for (const s of [-1, 1]) strut(b, at(s * (w - 1.5), 0), at(s * (w - 1.5), high), 1);
      b.ink('#ffffff', SURFACE.sign).face([at(w, low, 1), at(-w, low, 1), at(-w, high, 1), at(w, high, 1)], 1, [[u1, v1], [u0, v1], [u0, v0], [u1, v0]]);
    }
    land.at(x, y, 0, angle).ink(INK.navy).box(0, 0, high, w * 2, 3, 1.2);
  });
}

/** A striped pole across a farm track, for the one lorry that is allowed through. */
export function barrier(land: Scenery, x: number, y: number, angle: number, wide = 40) {
  land.loose('panel', { x, y, angle, half: [wide / 2 + 6, 2], height: 13 }, () => {
    const b = land.at(x, y, 0, angle), parts = 6, long = wide / parts;
    b.ink(INK.navy);
    for (const s of [-1, 1]) b.box(s * (wide / 2), 0, 0, 3, 3, 13);
    for (let i = 0; i < parts; i++) b.ink(i % 2 ? INK.cream : INK.vermilion).box(-wide / 2 + (i + 0.5) * long, 0, 10, long, 2.2, 2.6);
    // What makes it easy to lift
    b.ink(INK.navy).box(-wide / 2 - 6, 0, 8.6, 8, 5, 5.4);
  });
}

/** Ridge tent, open at the end that faces +y. */
export function tent(land: Scenery, x: number, y: number, angle: number, random: Random, ink: Ink = pick(random, [INK.mustard, INK.coral, INK.teal, INK.cream, INK.scrub, INK.vermilion])) {
  const [w, l, h] = [between(random, 13, 17), between(random, 17, 22), between(random, 19, 23)];
  land.loose('heavy', { x, y, angle, half: [w, l], height: h }, () => {
    const b = land.at(x, y, 0, angle);
    b.ink(ink);
    b.face([[0, -l, h], [w, -l, 0], [w, l, 0], [0, l + 2, h]], [1, 0.8, 0.8, 1]);
    b.face([[-w, -l, 0], [0, -l, h], [0, l + 2, h], [-w, l, 0]], [0.8, 1, 1, 0.8]);
    b.ink(mixRgb(typeof ink === 'string' ? rgb(ink) : ink, rgb(INK.navy), 0.7)).face([[w, l, 0], [-w, l, 0], [0, l + 1, h]], 0.6);
    b.ink(INK.cream).box(0, l + 2, 0, 1, 1, h);
    for (const k of [-1, 1]) strut(b, [0, k * (l + 1), h], [0, k * (l + 16), 0], 0.35);
  });
}

/** Square marquee with a peaked roof and a pennant. */
export function marquee(land: Scenery, x: number, y: number, angle: number, inks: readonly [string, string], size = 56) {
  land.loose('heavy', { x, y, angle, half: size / 2, height: 40 }, () => pitchMarquee(land, x, y, angle, inks, size));
}

function pitchMarquee(land: Scenery, x: number, y: number, angle: number, inks: readonly [string, string], size: number) {
  const b = land.at(x, y, 0, angle);
  const s = size / 2, [low, high] = [24, 46], per = 6;
  for (let side = 0; side < 4; side++) {
    const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side];
    const at = (u: number, v: number, z: number) => [u * cos - v * sin, u * sin + v * cos, z];
    for (let i = 0; i < per; i++) {
      const [p, q] = [-s + (size * i) / per, -s + (size * (i + 1)) / per];
      b.ink(inks[i % 2]);
      // The peak is not a straight cone: cloth sags on its way down
      const m = 0.42;
      b.face([at(p * m, s * m, low + (high - low) * 0.42), at(q * m, s * m, low + (high - low) * 0.42), at(q, s, low), at(p, s, low)]);
      b.face([at(0, 0, high), at(q * m, s * m, low + (high - low) * 0.42), at(p * m, s * m, low + (high - low) * 0.42)]);
      b.face([at(q, s, low - 5), at(p, s, low - 5), at(p, s, low), at(q, s, low)]);
    }
    b.ink(INK.cream).box(...(at(s - 1.5, s - 1.5, 0) as [number, number, number]), 2, 2, low);
  }
  b.ink(INK.cream).box(0, 0, high, 1, 1, 14);
  for (let i = 0; i < 3; i++) {
    const [p, q] = [i * 5, i * 5 + 5];
    const taper = (v: number) => 5 * (1 - v / 16);
    const quad = [[p, 0, high + 9 - taper(p)], [q, 0, high + 9 - taper(q)], [q, 0, high + 9 + taper(q)], [p, 0, high + 9 + taper(p)]];
    const uv = [[p / 16, 0], [q / 16, 0], [q / 16, 1], [p / 16, 1]];
    b.ink(inks[0], SURFACE.cloth).face(quad, 1, uv);
    b.face([...quad].reverse(), 1, [...uv].reverse());
  }
}

/** Post and rail, painted white. */
export function railFence(land: Scenery, line: readonly (readonly [number, number])[], height = 10) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i], line[i + 1]];
    const length = Math.hypot(x1 - x0, y1 - y0), parts = Math.max(1, Math.round(length / 26));
    for (let k = 0; k < parts; k++) {
      const t = k / parts, u = (k + 1) / parts;
      const [ax, ay, bx, by] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
      land.loose('panel', { x: (ax + bx) / 2, y: (ay + by) / 2, angle: Math.atan2(y1 - y0, x1 - x0), half: [length / parts / 2, 1.5], height }, () => {
        const b = land.at(ax, ay);
        b.ink(INK.cream).box(0, 0, 0, 2, 2, height);
        for (const z of [height * 0.45, height * 0.85]) strut(b, [0, 0, z], [bx - ax, by - ay, z], 0.8);
      });
    }
  }
}

/** Street lamp with a round globe. */
export function lantern(land: Scenery, x: number, y: number, height = 50) {
  land.loose('pole', { x, y, half: 3, height }, () => castLantern(land, x, y, height));
}

function castLantern(land: Scenery, x: number, y: number, height: number) {
  const b = land.at(x, y);
  b.ink(INK.navy).lathe([[3.4, 0], [2, 5], [1.2, 9], [1, height - 9]], 6, [0.5, 0.9, 1, 1]);
  b.lathe([[1, height - 9], [3, height - 6.4]], 6);
  // A milk-glass globe, so the light shows from above as well
  const r = 4.9, z = height - 1.6;
  b.ink(INK.paper, SURFACE.lamp).lathe([-1, -0.72, -0.28, 0.2, 0.62, 0.9, 1].map((h) => [Math.sqrt(1 - h * h) * r, z + h * r] as const), 16, [0.4, 0.6, 0.85, 1, 1, 1, 1]);
  b.ink(INK.navy).lathe([[1.5, height + 2.8], [0, height + 5.4]], 5);
}

/** Bulbs on a wire between poles. Returns the middle of each span for the light map. */
export function festoon(land: Scenery, line: readonly (readonly [number, number])[], height = 34) {
  const spans: { x: number; y: number }[] = [];
  line.forEach(([x, y], i) => {
    // Only the pole goes over when it is hit: the wire still hangs from all the others
    land.loose('pole', { x, y, half: 2, height }, () => land.at(x, y).ink(INK.cream).lathe([[1.7, 0], [1, height]], 5, [0.5, 1]));
    const next = line[i + 1];
    if (!next) return;
    const [dx, dy] = [next[0] - x, next[1] - y];
    const length = Math.hypot(dx, dy), bulbs = Math.max(2, Math.round(length / 12));
    const sag = (t: number) => height - 1 - 4 * t * (1 - t) * length * 0.10;
    const b = land.at(x, y);
    for (let k = 0; k < bulbs; k++) {
      const [t, u] = [k / bulbs, (k + 1) / bulbs];
      b.ink(INK.navy);
      strut(b, [dx * t, dy * t, sag(t)], [dx * u, dy * u, sag(u)], 0.35);
      if (k) b.ink(k % 4 === 2 ? INK.mustard : INK.paper, SURFACE.lamp).blob(dx * t, dy * t, sag(t) - 2, 1.7, 1.7, 2, { tiny: true, under: 0 });
    }
    spans.push({ x: x + dx / 2, y: y + dy / 2 });
  });
  return spans;
}

/** Towel on the sand, sometimes with somebody on it. */
export function sunbather(land: Scenery, x: number, y: number, angle: number, random: Random) {
  const b = land.at(x, y, 0, angle);
  const [ink, pale] = pick(random, [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.navy, INK.cream], [INK.coral, INK.paper]] as const);
  for (let i = 0; i < 5; i++) b.ink(i % 2 ? pale : ink).face([[-11 + i * 4.4, -5, 0.5], [-6.6 + i * 4.4, -5, 0.5], [-6.6 + i * 4.4, 5, 0.5], [-11 + i * 4.4, 5, 0.5]]);
  if (random() < 0.3) return;
  // The towel stays behind when its owner has to get up
  const skin = pick(random, SKIN);
  land.loose('person', { x: x - Math.cos(angle) * 9.5, y: y - Math.sin(angle) * 9.5, half: 3, height: 18, lying: true, angle }, () => {
    const b = land.at(x, y, 0, angle);
    b.ink(skin).box(-5, 0, 0.6, 9, 3.4, 1.8);
    b.ink(pick(random, [INK.vermilion, INK.navy, INK.turquoise, INK.mustard])).box(1, 0, 0.6, 4, 4, 2.2);
    b.ink(skin).box(4.6, 0, 0.6, 4, 4.4, 2.2);
    b.blob(8.6, 0, 2.2, 2, 2, 1.9, { tiny: true });
  });
}

/** Stacks of tyres and a trolley: the back of a garage. */
export function tyreStack(land: Scenery, x: number, y: number, random: Random, high = 3) {
  const turn = random() * 6;
  for (let i = 0; i < high; i++) {
    land.loose('tyre', { x, y, z: i * 5, half: 6.6, height: 4.8 }, () => land.at(x, y, i * 5, turn).ink(INK.rubber).lathe([[0, 1], [6, 0], [6.6, 2.4], [6, 4.8], [3.4, 4.4], [0, 2]], 9, [0.1, 0.5, 0.9, 1, 0.3, 0.05]));
  }
}

/** Gulls crossing the headland, each on its own heading, for ever. */
export function gulls(land: Scenery, x: number, y: number, count: number, random: Random) {
  const b = land.roaming();
  for (let i = 0; i < count; i++) {
    const heading = random();
    const a = heading * Math.PI * 2;
    b.place(x + between(random, -900, 900), y + between(random, -900, 900), between(random, 95, 160), a);
    b.moving(heading, 0).ink(INK.cream, SURFACE.flying).blob(0, 0, 0, 6.5, 1.9, 1.7, { coarse: true, under: 0.4 });
    b.ink(INK.mustard, SURFACE.flying).box(7.4, 0, -0.4, 2.4, 1, 0.9);
    for (const k of [-1, 1]) {
      const wing = (p: readonly number[][], ink: Ink) => {
        const uv = p.map(([, py]) => [heading, Math.min(1, Math.abs(py) / 15)]);
        b.ink(ink, SURFACE.flying).face(k > 0 ? p : [...p].reverse(), 1, k > 0 ? uv : [...uv].reverse());
      };
      wing([[-2, k * 1, 0.8], [3, k * 1, 0.8], [3.8, k * 7.5, 2.4], [-0.6, k * 7.5, 2.4]], INK.cream);
      wing([[-0.6, k * 7.5, 2.4], [3.8, k * 7.5, 2.4], [0.4, k * 13, 1.6], [-1.8, k * 13, 1.6]], mixRgb(rgb(INK.cream), rgb(INK.joint), 0.55));
      wing([[-1.8, k * 13, 1.6], [0.4, k * 13, 1.6], [-2.6, k * 16, 1], [-2.8, k * 16, 1]], INK.navy);
    }
    b.moving(0, 0);
  }
}

/** Small farm: a house, a barn at right angles, and a cart track's worth of mess. */
export function farm(land: Scenery, x: number, y: number, random: Random) {
  house(land, x, y, 0.06, random, { length: 96, width: 58, floors: 2, wall: INK.paper, shutter: INK.scrub, roof: 'gable' });
  house(land, x + 92, y + 22, Math.PI / 2 + 0.04, random, { length: 84, width: 48, floors: 1, wall: mixRgb(rgb(INK.earth), rgb(INK.cream), 0.4), shutter: INK.bark, roof: 'gable' });
  tyreStack(land, x + 58, y + 30, random, 2);
  for (const [px, py] of [[-34, 38], [-25, 40], [22, 37]]) basket(land, x + px, y + py);
}
