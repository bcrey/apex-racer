// What stands on Capo Apice, stretch by stretch round the lap. capo.ts is the
// map underneath; the numbers here are world units on it.
import { boatAshore, buoy, gozzo, runabout, yacht } from './boats';
import { beachCabins, campanile, chapel, house, jetty, lighthouse, PLASTER, stoneWall, terrace } from './buildings';
import { trackPoints } from '../track';
import type { CarPose } from './car';
import type { Pair } from './capo';
import { alongCorner, CORNERS, spaced, type EdgePoint } from './course';
import { INK, mixRgb, rgb, type Rgb } from './look';
import { kerb, KERBS } from './kerbs';
import { SURFACE } from './mesh';
import { agave, hedge, lemon, palm, stook, vineRow } from './plants';
import { armco, board, bush, cypress, flag, grandstand, lampPost, olive, pine, rock, tyreWall } from './props';
import { SPONSORS, type SignId } from './signs';
import type { Site } from './site';
import { createRandom } from './textures';
import {
  cargo, farm, festoon, gulls, lantern, marquee, marshalPost, onlookers, pitBuilding, railFence, shade, startGantry, sunbather, tent, tyreStack,
} from './trackside';
import { carPark, vehicle } from './vehicles';

const SOUTH = Math.PI / 2, NORTH = -Math.PI / 2, EAST = 0, WEST = Math.PI;
const corner = (number: number) => CORNERS[number - 1];
/** A line round the outside of a corner, `d` from the middle of the road. */
const outside = (number: number, d: number, before: number, after: number) => alongCorner(corner(number), 'outside', d, before, after);
const flagInks: readonly (readonly string[])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream, INK.mustard], [INK.navy, INK.mustard], [INK.cream, INK.teal]];

export type Dressing = {
  /** The lamp of the lighthouse. */
  beacon: { x: number; y: number; height: number };
  /** Racing cars standing in the pits. */
  parked: CarPose[];
};

/** Builds everything, a stretch at a time, so a page that is loading can breathe in between. */
export function* dressCapo(site: Site): Generator<void, Dressing> {
  nextSponsor = 0;
  for (const run of KERBS) kerb(site.land, site.paint, run);
  let count = 0;
  const stretch = <T>(build: (site: Site) => T) => {
    site.begin(count++);
    return build(site);
  };
  stretch(roadworks);
  stretch(marshals);
  yield;
  stretch(startStraight);
  yield;
  const parked = stretch(pits);
  yield;
  stretch(turnOneAndTwo);
  yield;
  stretch(eastStraight);
  yield;
  stretch(harbour);
  stretch(village);
  yield;
  stretch(fields);
  stretch(vineyard);
  yield;
  stretch(boatyard);
  stretch(corniche);
  stretch(villa);
  yield;
  stretch(beach);
  yield;
  stretch(groves);
  const beacon = stretch(point);
  yield;
  stretch(westCliffs);
  stretch(pineWood);
  yield;
  stretch(town);
  stretch(shoreline);
  gulls(site.land, 900, 1900, 11, site.random);
  return { beacon, parked };
}

// ------------------------------------------------------------------- helpers

/** The sponsors take turns, in the same order every time the place is built. */
let nextSponsor = 0;

/** Boards along a line, each facing the road. The ones whose back is to the camera are left out. */
function boards(site: Site, line: readonly EdgePoint[], from = 64, to = Infinity) {
  for (const p of spaced(line, 129, from, to)) {
    const sign = SPONSORS[nextSponsor++ % SPONSORS.length];
    if (-p.ny < -0.2) continue;
    board(site.land, p.x, p.y, Math.atan2(-p.ny, -p.nx), site.signs[sign], INK.cream);
    site.claim(p.x, p.y, 40);
  }
}

/** Boards in a straight row, facing south. */
function boardRow(site: Site, x0: number, x1: number, y: number) {
  const count = Math.floor((x1 - x0) / 129);
  for (let i = 0; i < count; i++) {
    const x = (x0 + x1) / 2 + (i - (count - 1) / 2) * 129;
    board(site.land, x, y, SOUTH, site.signs[SPONSORS[nextSponsor++ % SPONSORS.length]], INK.cream);
    site.claim(x, y, 40);
  }
}

/** Tall lamps behind a line of tyres, leaning in over the road. */
function floodlights(site: Site, line: readonly EdgePoint[], gap: number, from: number, reach = 340) {
  for (const p of spaced(line, gap, from)) {
    const at = lampPost(site.land, p.x, p.y, Math.atan2(-p.ny, -p.nx));
    site.lamps.push({ ...at, reach, warm: 0.75 });
    site.claim(p.x, p.y, 20);
  }
}

function streetLamp(site: Site, x: number, y: number, reach = 170) {
  lantern(site.land, x, y);
  site.lamps.push({ x, y, height: 44, reach, warm: 1, strength: 0.8 });
  site.claim(x, y, 10);
}

/** Light spilling out of windows and doors. */
const glow = (site: Site, x: number, y: number, reach = 90, strength = 0.5) => site.lamps.push({ x, y, height: 18, reach, warm: 1, strength });

function flagRow(site: Site, x0: number, y0: number, x1: number, y1: number, count: number, z = 0, height = 58) {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    flag(site.land, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z, height, flagInks[i % flagInks.length], 30);
  }
}

// ---------------------------------------------------------------- the circuit

/**
 * The tarmac was laid in pieces, no two from the same batch, and mended since.
 * Its joints pass under the car like telegraph poles past a train.
 */
function roadworks({ paint, random }: Site) {
  const tar = mixRgb(rgb(INK.roadWorn), rgb(INK.navy), 0.34);
  const batches: Rgb[] = [[1.10, 1.075, 1.03], [0.90, 0.90, 0.95], [1, 1, 1], [1.05, 1.01, 0.965], [0.95, 0.955, 1.0]];
  // Its own dice, so nothing planted after it moves
  const dice = createRandom(56);
  let batch = 0;
  for (let i = 0; i + 1 < trackPoints.length; i++) {
    const [a, b] = [trackPoints[i], trackPoints[i + 1]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    const at = (s: number, d: number): Pair => [a.x + ux * s - uy * d, a.y + uy * s + ux * d];
    let last: Pair | null = null;
    for (let s = 130 + random() * 60; s < length - 120; s += 130 + random() * 170) {
      const skew = (random() - 0.5) * 10;
      paint.shape([at(s, -191), at(s + 1.7, -191), at(s + 1.7 + skew, 191), at(s + skew, 191)], tar, 0.42);
      if (last) {
        const [from, lean] = last;
        batch = (batch + 1 + Math.floor(dice() * (batches.length - 1))) % batches.length;
        paint.tint([at(from, -192.5), at(s, -192.5), at(s + skew, 192.5), at(from + lean, 192.5)], batches[batch]);
        // Dug up once, and filled in with whatever was on the lorry
        if (dice() < 0.42 && s - from > 150) {
          const [long, wide] = [44 + dice() * 60, 34 + dice() * 70];
          const [s0, d0] = [from + 20 + dice() * (s - from - long - 40), (dice() - 0.5) * (330 - wide) - wide / 2];
          paint.tint([at(s0, d0), at(s0 + long, d0), at(s0 + long, d0 + wide), at(s0, d0 + wide)], [0.90, 0.885, 0.94], 0.10);
        }
      }
      last = [s, skew];
    }
  }
}

/** A numbered hut before every corner, and painted bars counting down to the three slow ones. */
function marshals(site: Site) {
  // Clear of the gravel, the kerbs and each other: how long before the corner, how far from the middle of the road
  const special: Partial<Record<number, Pair>> = { 2: [150, 468], 5: [354, 246], 6: [252, 262], 8: [362, 246], 11: [372, 246] };
  CORNERS.forEach((c, i) => {
    const sharp = Math.abs(c.turn) > 1;
    const [before, far] = special[i + 1] ?? [sharp ? 372 : 300, 246];
    const at = alongCorner(c, 'outside', far, before, 0)[0];
    marshalPost(site.land, at.x, at.y, site.signs[`post${i + 1}` as SignId], site.random);
    site.claim(at.x, at.y, 34);
    // Turn 6 comes up too soon after Turn 5 for a countdown
    if (!sharp || i === 5) return;
    for (const count of [3, 2, 1]) {
      const p = alongCorner(c, 'outside', 228, 330 + count * 92, 0)[0];
      for (let k = 0; k < count; k++) {
        const s = (k - (count - 1) / 2) * 15;
        const [x, y] = [p.x + c.inX * s, p.y + c.inY * s];
        const bar = (d: number, w: number) => [[x + p.nx * -d - c.inX * w, y + p.ny * -d - c.inY * w], [x + p.nx * d - c.inX * w, y + p.ny * d - c.inY * w], [x + p.nx * d + c.inX * w, y + p.ny * d + c.inY * w], [x - p.nx * d + c.inX * w, y - p.ny * d + c.inY * w]] as const;
        site.paint.shape(bar(14, 4.2), count === 1 ? INK.vermilion : INK.cream, 0.12);
      }
    }
  });
}

function startStraight(site: Site) {
  const { land, random, signs, paint } = site;
  // The line itself, and the grid behind it
  for (let i = 0; i < 32; i++) for (let k = 0; k < 2; k++) {
    paint.box(900 + k * 12.5, -200 + i * 12.5, 912.5 + k * 12.5, -187.5 + i * 12.5, (i + k) % 2 ? INK.cream : INK.navy, 0.16);
  }
  for (let slot = 0; slot < 8; slot++) {
    const x = 760 - 120 * Math.floor(slot / 2) + 33, y = slot % 2 ? 80 : -80;
    paint.box(x, y - 24, x + 3.4, y + 24, INK.cream, 0.24);
    for (const k of [-1, 1]) paint.box(x - 20, y + k * 24 - 1.7, x + 1, y + k * 24 + 1.7, INK.cream, 0.24);
  }
  startGantry(land, 900, 226, signs.gantry);

  const stand = grandstand(land, 800, -296, SOUTH, random, { length: 712, rows: 9, inks: [INK.vermilion, INK.cream], full: 0.9 });
  site.claim(800, -350, 80);
  for (let x = 480; x <= 1120; x += 80) site.claim(x, -360, 70);
  const [front, high] = [-296 - 4 - 12.5 * 9 * 0.42, stand.high + 34];
  // The name along the front of the roof
  const { u0, u1, v0, v1 } = signs.tribuna;
  const b = land.at(800, front - 1);
  b.ink('#ffffff', SURFACE.sign).face([[122, 0, high], [-122, 0, high], [-122, 0, high + 30], [122, 0, high + 30]], 1, [[u1, v1], [u0, v1], [u0, v0], [u1, v0]]);
  b.ink(INK.navy);
  for (const s of [-100, 0, 100]) b.box(s, -5, high, 2, 9, 24);
  flagRow(site, 460, front, 640, front, 4, high, 50);
  flagRow(site, 960, front, 1140, front, 4, high, 50);
  for (const x of [490, 680, 920, 1110]) {
    site.lamps.push({ x, y: -262, height: 120, reach: 430, warm: 0.55, strength: 1 });
    const post = land.at(x, front - 2, high);
    post.ink(INK.navy).box(0, 0, 0, 2, 2, 14);
    post.box(0, 4, 14, 22, 5, 6);
    post.ink(INK.paper, SURFACE.lamp).box(0, 7, 15, 19, 1.4, 4);
  }
  boardRow(site, 300, 1090, -258);
  onlookers(land, 330, -276, 430, -276, SOUTH, 14, random, 10);
  onlookers(land, 1170, -276, 1262, -276, SOUTH, 12, random, 10);
  site.scatter(26, [430, -640, 1200, -440], { radius: 44, height: 130, avoid: ['path'] }, (x, y) => pine(land, x, y, random));
}

function pits(site: Site): CarPose[] {
  const { land, random, signs, paint } = site;
  const numbers = Array.from({ length: 10 }, (_, i) => signs[`box${i + 1}` as SignId]);
  pitBuilding(land, 345, 352, 88, numbers, random);
  // Pit wall, with a gap where the crews lean over, and the lane beside it
  for (const [x0, x1] of [[345, 640], [664, 880], [930, 1225]]) stoneWall(land, x0, 219, x1, 219, 7, 5, INK.cream);
  paint.box(330, 248, 1250, 250.4, INK.cream, 0.3);
  for (let x = 345; x < 1230; x += 44) paint.box(x, 236, x + 20, 238.4, INK.mustard, 0.3);
  for (let x = 380; x < 1220; x += 176) onlookers(land, x, 228, x + 60, 228, NORTH, 4, random, 3);
  for (let i = 0; i < 10; i++) {
    glow(site, 345 + 88 * (i + 0.5), 306, 100, 0.8);
    if (i % 2) tyreStack(land, 345 + 88 * i + 4, 312, random, 2 + (i % 3));
    onlookers(land, 345 + 88 * i + 18, 296, 345 + 88 * i + 74, 296, NORTH + (random() - 0.5), 2, random, 6);
  }

  // The paddock behind: awnings, transporters, tyres
  const tents: readonly (readonly [number, readonly [string, string]])[] = [[392, [INK.vermilion, INK.cream]], [560, [INK.teal, INK.cream]], [742, [INK.mustard, INK.cream]], [930, [INK.navy, INK.cream]], [1120, [INK.coral, INK.cream]]];
  for (const [x, inks] of tents) {
    marquee(land, x, 436, 0, inks, 58);
    vehicle(land, x + 72, 440, SOUTH + 0.05, 'furgone', random, inks[0]);
    vehicle(land, x + 104, 446, SOUTH - 0.04, random() < 0.5 ? 'furgone' : 'berlina', random);
    tyreStack(land, x - 38, 414, random, 4);
    tyreStack(land, x - 38, 428, random, 3);
    onlookers(land, x - 30, 480, x + 30, 478, SOUTH + random(), 4, random, 12);
    glow(site, x, 452, 130, 0.6);
  }
  carPark(land, 360, 552, EAST, NORTH, 29, random);
  hedge(land, 330, 622, 1240, 622, random);

  // A few of the field, noses out of the garages
  const field: readonly (readonly [number, string, string])[] = [[1, '#eab308', '7'], [3, '#14b8a6', '12'], [6, '#a855f7', '21'], [8, '#84cc16', '36']];
  return field.map(([i, color, initials]) => ({
    x: 345 + 88 * (i + 0.5) + (random() - 0.5) * 12, y: 294, z: 0, angle: NORTH + (random() - 0.5) * 0.25, roll: 0, pitch: 0, heave: 0, steer: (random() - 0.5) * 0.5,
    spinFront: random() * 6, spinRear: random() * 6, blur: 0, droop: 0, brake: 0, lamps: 0, lie: { pitch: 0, roll: 0 }, ride: [0, 0, 0, 0] as [number, number, number, number], color, initials, flame: 0,
  }));
}

function turnOneAndTwo(site: Site) {
  const { land, random } = site;
  tyreWall(land, outside(1, 406, 170, 340), random);
  tyreWall(land, outside(2, 406, 352, 190), random);
  boards(site, outside(1, 440, 170, 340));
  boards(site, outside(2, 440, 345, 190));
  floodlights(site, [...outside(1, 426, 170, 340)], 300, 150);
  floodlights(site, [...outside(2, 426, 200, 190)], 300, 60);

  // The stand on the outside, with the sea behind it
  const t1 = corner(1);
  const out = { x: -Math.cos(Math.PI / 2 + t1.turn / 2), y: -Math.sin(Math.PI / 2 + t1.turn / 2) };
  const [sx, sy] = [t1.x + out.x * 478, t1.y + out.y * 478];
  const stand = grandstand(land, sx, sy, Math.atan2(-out.y, -out.x), random, { length: 360, rows: 7, inks: [INK.teal, INK.cream] });
  for (let i = 0; i < 7; i++) {
    const s = -165 + i * 55;
    flag(land, sx - out.x * stand.back - out.y * s, sy - out.y * stand.back + out.x * s, stand.high + 40, 46, flagInks[i % 3], 30);
    site.claim(sx + out.x * 50 - out.y * s, sy + out.y * 50 + out.x * s, 62);
  }

  // Lawn on the inside: parasols, oleander, a row of cypresses
  for (const [x, y] of [[1405, 372], [1436, 408], [1468, 444], [1500, 480], [1532, 516]]) cypress(land, x, y, random);
  shade(land, 1432, 318, random, [INK.vermilion, INK.cream], 1.15);
  shade(land, 1566, 470, random, [INK.mustard, INK.cream], 1.15);
  shade(land, 1618, 552, random, [INK.teal, INK.cream], 1.15);
  onlookers(land, 1430, 330, 1640, 590, -Math.PI / 4, 26, random, 34);
  armco(land, alongCorner(t1, 'inside', 262, 60, 120));
  railFence(land, [[1560, 412], [1742, 596], [1744, 820]]);
  site.claim(1650, 500, 30);
  site.scatter(26, [1390, 320, 1760, 850], { radius: 13, height: 12, avoid: ['path', 'paved'], verge: 40 }, (x, y) => bush(land, x, y, random, 0.75, random() < 0.6 ? INK.coral : INK.cream));

  site.scatter(40, [1240, -760, 2520, 420], { radius: 46, height: 130, avoid: ['sand', 'path', 'soil'], verge: 150 }, (x, y) => pine(land, x, y, random));
  site.scatter(60, [1900, -400, 2500, 700], { radius: 15, height: 12, verge: 60 }, (x, y) => bush(land, x, y, random, 0.8 + random() * 0.6, random() < 0.4 ? INK.coral : undefined));
  for (let y = -790; y < -430; y += 30) vineRow(land, 1215, y, 1490, y + 10, random);
}

function eastStraight(site: Site) {
  const { land, random } = site;
  // Landward: everyone who came by car, parked well back from where people cut the corner
  railFence(land, [[1744, 850], [1744, 1236]]);
  for (const [x, nose] of [[1662, EAST], [1596, WEST], [1508, EAST], [1442, WEST]] as const) {
    carPark(land, x, 876, SOUTH, nose, 12, random);
    for (let y = 860; y < 1230; y += 40) site.claim(x, y, 32);
  }
  site.scatter(34, [1080, 800, 1396, 1240], { radius: 27, height: 22, avoid: ['path', 'paved'], verge: 70 }, (x, y) => (random() < 0.28 ? vehicle(land, x, y, random() * 6, 'roulotte', random) : tent(land, x, y, random() * 0.8 - 0.4, random)));
  boardRow(site, 1345, 1740, 1262);
  onlookers(land, 1350, 1246, 1720, 1246, SOUTH, 30, random, 14);
  // Pines along the fence, to throw their shade across the road
  for (const y of [884, 1016, 1072, 1186]) pine(land, 1734, y, random, 0.92);

  // Seaward: a path along the cliff and a few umbrella pines
  for (const [x, y] of [[2296, 790], [2322, 930], [2286, 1010], [2330, 1136]]) { pine(land, x, y, random, 0.95); site.claim(x, y, 40); }
  onlookers(land, 2262, 800, 2262, 1180, WEST, 20, random, 24);
  shade(land, 2288, 880, random, [INK.vermilion, INK.cream], 1.1);
  yacht(land, 2520, 1000, -2.2, random, { sailing: true, hull: INK.cream });
  yacht(land, 2610, 760, -2.4, random, { sailing: true, hull: INK.navy, size: 0.9 });
}

function harbour(site: Site) {
  const { land, random } = site;
  // Turn 3, the slowest on the lap, right above the water
  tyreWall(land, outside(3, 404, 230, 210), random, [INK.teal, INK.cream]);
  boards(site, outside(3, 436, 230, 0));
  floodlights(site, outside(3, 424, 180, 120), 330, 60);
  onlookers(land, 1830, 1912, 2160, 1912, NORTH, 26, random, 8);
  flagRow(site, 1860, 1916, 2240, 1916, 5);

  // Café life along the north quay
  for (let x = 1120; x <= 1580; x += 154) streetLamp(site, x, 1800);
  for (const [x, inks] of [[1150, [INK.vermilion, INK.cream]], [1192, [INK.mustard, INK.cream]], [1234, [INK.teal, INK.cream]], [1470, [INK.coral, INK.cream]], [1512, [INK.vermilion, INK.cream]]] as const) {
    shade(land, x, 1783, random, inks, 0.95);
    onlookers(land, x - 14, 1790, x + 14, 1790, random() * 6, 3, random, 12);
  }
  onlookers(land, 1270, 1770, 1600, 1770, NORTH, 26, random, 10);
  for (const x of [1330, 1400, 1560]) cargo(land, x, 1802, random, 4);
  for (let x = 1100; x < 1600; x += 27) if (random() < 0.8) gozzo(land, x + random() * 6, 1846 + random() * 6, SOUTH + (random() - 0.5) * 0.24, random);
  for (let x = 1108; x < 1236; x += 28) gozzo(land, x, 2156, NORTH + (random() - 0.5) * 0.2, random);
  yacht(land, 1322, 1988, 0.18, random, { hull: INK.navy });
  yacht(land, 1472, 1944, -0.14, random, { hull: INK.cream });
  yacht(land, 1640, 1990, 2.9, random, { hull: INK.vermilion, size: 0.9 });
  runabout(land, 1560, 1908, 0.5, random);
  runabout(land, 1250, 1932, -2.8, random);
  gozzo(land, 1395, 2040, 0.9, random);
  yacht(land, 1980, 2040, -0.5, random, { sailing: true, hull: INK.cream });
  for (const [x, y] of [[1720, 1960], [1870, 1990], [1780, 2080], [2150, 1990]]) buoy(land, x, y, random, random() < 0.5 ? INK.vermilion : INK.mustard);
  jetty(land, 1085, 2002, EAST, 128);
  for (const [x, y] of [[1118, 1974], [1156, 1976], [1130, 2031], [1172, 2029]]) gozzo(land, x, y, random() < 0.5 ? 0.05 : Math.PI, random, 0.95);

  // The mole and its light
  const b = land.at(2342, 2056);
  b.ink(INK.concrete, SURFACE.stone).lathe([[15, 0], [14, 5], [8, 5.2]], 10, [0.6, 1, 0.8]);
  b.ink(INK.vermilion, SURFACE.stone).lathe([[7, 5], [6, 20]], 10, [0.7, 1]);
  b.ink(INK.cream, SURFACE.stone).lathe([[6, 20], [5.2, 34], [7.4, 36], [7.4, 38]], 10);
  b.ink(INK.paper, SURFACE.lamp).lathe([[4, 38], [4, 45]], 8);
  b.ink(INK.vermilion).lathe([[5.4, 45], [0, 50]], 8);
  site.lamps.push({ x: 2342, y: 2056, height: 40, reach: 210, warm: 1, strength: 0.8 });
  onlookers(land, 2200, 2160, 2290, 2080, -2.3, 5, random, 6);
}

/** The fishing village between the harbour and the road out of Turn 4. */
function village(site: Site) {
  const { land, random } = site;
  const shops: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream]];
  const rows: readonly (readonly [number, number, number, number, number, 'hip' | 'gable' | 'terrace', number, number])[] = [
    // x, y, length, width, floors, roof, colour, awning + 1
    [1022, 1904, 66, 52, 2, 'hip', 1, 0],
    [932, 2004, 76, 58, 3, 'hip', 2, 0], [1014, 1990, 66, 54, 2, 'gable', 3, 1],
    [848, 2090, 72, 58, 2, 'terrace', 0, 0], [930, 2090, 70, 56, 2, 'gable', 5, 2], [1012, 2082, 68, 58, 3, 'hip', 4, 3],
    [796, 2180, 62, 54, 2, 'hip', 6, 0], [872, 2186, 70, 56, 2, 'hip', 7, 0],
  ];
  for (const [x, y, length, width, floors, roof, wall, shop] of rows) {
    house(land, x, y, (random() - 0.5) * 0.07, random, { length, width, floors, roof, wall: PLASTER[wall], awning: shop ? shops[shop - 1] : undefined });
    site.claim(x, y, 52);
    glow(site, x, y + width / 2 + 12, 80, 0.55);
  }
  campanile(land, 948, 2176, 0.03, 164, { wall: mixRgb(rgb(INK.coral), rgb(INK.cream), 0.45) });
  chapel(land, 1018, 2182, 0.02, random, { length: 84, width: 52, wall: INK.paper });
  site.claim(948, 2176, 30);
  site.claim(1018, 2182, 60);
  for (const y of [1850, 1950, 2050, 2150]) streetLamp(site, 1070, y);
  onlookers(land, 1056, 1840, 1056, 2160, EAST, 16, random, 10);
  for (const [x, y] of [[1052, 2030], [1050, 2110]]) shade(land, x, y, random, shops[Math.floor(random() * 3)], 0.9);
  site.scatter(10, [720, 1900, 1080, 2262], { radius: 17, height: 26, verge: 26 }, (x, y) => lemon(land, x, y, random, 0.8));
}

/** Wheat, sunflowers and a farm outside Turns 4, 5 and 6. */
function fields(site: Site) {
  const { land, random } = site;
  tyreWall(land, outside(4, 372, 120, 200), random);
  boards(site, outside(4, 402, 120, 200), 60);
  farm(land, 452, 1318, random);
  site.claim(470, 1330, 120);
  glow(site, 452, 1360, 110, 0.6);
  site.grid([200, 1060, 860, 1700], [74, 66], 0.35, 12, { radius: 14, height: 20, only: 'straw', verge: 60 }, (x, y) => stook(land, x, y, random));
  balesAlong(site, outside(5, 376, 220, 160));
  tyreWall(land, outside(6, 404, 200, 220), random);
  floodlights(site, outside(6, 424, 120, 160), 330, 90);
  flagRow(site, 130, 2830, 420, 2946, 5);
  onlookers(land, 160, 2800, 470, 2934, -1.0, 34, random, 26);
  for (const [x, y] of [[178, 2836], [300, 2920], [420, 2952]]) shade(land, x, y, random, [[INK.vermilion, INK.cream], [INK.mustard, INK.cream], [INK.teal, INK.cream]][(x >> 5) % 3] as [string, string], 1.1);
  carPark(land, 60, 2760, SOUTH, EAST, 6, random);

  // Sunflowers, all facing the evening
  for (let x = -136; x < 96; x += 15) for (let y = 1920; y < 2240; y += 13) {
    const [px, py] = [x + (random() - 0.5) * 6, y + (random() - 0.5) * 5];
    if (!site.plan.inside('soil', px, py)) continue;
    const b = land.at(px, py);
    b.ink(INK.pine).box(0, 0, 0, 1.2, 1.2, 12);
    b.ink(mixRgb(rgb(INK.pine), rgb(INK.meadow), random())).face([[-6, -2, 6], [6, -2, 6], [6, 2, 7], [-6, 2, 7]]);
    b.ink(INK.mustard).lathe([[4.6, 12.4], [1.7, 14]], 7);
    b.ink(INK.bark).lathe([[1.9, 14], [0, 14.6]], 6);
  }
  site.scatter(12, [-240, 1840, 300, 2700], { radius: 24, height: 45, avoid: ['soil', 'path', 'straw', 'sand'], verge: 60 }, (x, y) => olive(land, x, y, random));
}

/** Straw bales, two high, where a farm track runs up to the circuit. */
function balesAlong(site: Site, line: readonly EdgePoint[]) {
  const { land, random } = site;
  let i = 0;
  for (const p of spaced(line, 18.5)) {
    const b = land.at(p.x, p.y, 0, Math.atan2(p.ny, p.nx) + SOUTH + (random() - 0.5) * 0.1);
    const ink = mixRgb(rgb(INK.straw), rgb(INK.mustard), 0.25 + random() * 0.3);
    b.ink(ink).box(0, 0, 0, 17.5, 10, 8, mixRgb(ink, rgb(INK.sand), 0.45));
    if (i++ % 2) b.box(9, 0, 8, 17.5, 10, 8, mixRgb(ink, rgb(INK.sand), 0.45));
  }
}

function vineyard(site: Site) {
  const { land, random, plan, paint, signs } = site;
  const lean = 0.16;
  for (let x = 540; x < 1760; x += 33) {
    // Follow each row down the field and keep the parts that are on tilled earth
    let from: Pair | null = null, last: Pair = [x, 2790];
    for (let y = 2790; y <= 3450; y += 12) {
      const px = x + (y - 2790) * lean;
      const inside = plan.inside('soil', px, y) && plan.edge('soil', px, y) > 7 && Math.abs(px - 1010) + Math.abs(y - 2950) > 78;
      if (inside && !from) from = [px, y];
      if (from && (!inside || y > 3436)) {
        if (last[1] - from[1] > 26) vineRow(land, from[0], from[1], last[0], last[1], random);
        from = null;
      }
      last = [px, y];
    }
  }
  paint.word(signs.paintRondine, 900, 2748, 330, 0, INK.cream, 0.16);
  house(land, 1010, 2950, 0.1, random, { length: 46, width: 38, floors: 1, wall: INK.cream, roof: 'gable', shutter: INK.teal });
  boardRow(site, 700, 1150, 2262);
  for (const x of [1130, 1210, 1262]) bush(land, x, 2752 + random() * 14, random, 0.7, INK.cream);
}

/** Boats hauled out behind Turn 7. */
function boatyard(site: Site) {
  const { land, random } = site;
  tyreWall(land, outside(7, 392, 120, 250), random, [INK.navy, INK.cream]);
  boards(site, outside(7, 417, 120, 250), 40);
  // s runs down the road from Turn 7 to Turn 8, d out from the middle of it towards the water
  const at = (s: number, d: number): Pair => [1500 + (s + d) * Math.SQRT1_2, 2500 + (s - d) * Math.SQRT1_2];
  const [hx, hy] = at(353, 364);
  house(land, hx, hy, Math.PI / 4, random, { length: 118, width: 62, floors: 1, wall: INK.teal, roof: 'gable', shutter: INK.cream });
  site.claim(hx, hy, 80);
  const door = at(353, 316);
  glow(site, door[0], door[1], 130, 0.7);
  cargo(land, ...at(316, 312), random, 5);
  boatAshore(land, ...at(398, 306), Math.PI / 4 + 0.12, random);
  for (const s of [52, 98, 146, 196, 470, 520, 572, 618]) {
    const [x, y] = at(s + random() * 8, 466);
    boatAshore(land, x, y, -Math.PI / 4 + (random() - 0.5) * 0.3, random);
    site.claim(x, y, 28);
  }
  jetty(land, ...at(353, 500), -Math.PI / 4, 96);
  gozzo(land, ...at(322, 552), -Math.PI / 4 + 0.06, random);
  gozzo(land, ...at(385, 566), -Math.PI / 4 - 0.05, random);
  streetLamp(site, ...at(272, 330));
  streetLamp(site, ...at(434, 330));
  yacht(land, 2470, 2560, 1.0, random, { sailing: true, hull: INK.teal });
}

/** Down the coast road from Turn 8, with nothing but air on the left. */
function corniche(site: Site) {
  const { land, random } = site;
  tyreWall(land, outside(8, 402, 260, 200), random);
  boards(site, outside(8, 434, 260, 60), 40);
  armco(land, spacedLine([[2292, 3300], [2288, 3500], [2296, 3650]]));
  onlookers(land, 2266, 3340, 2266, 3620, WEST, 12, random, 14);
  site.scatter(34, [2230, 3240, 2440, 3720], { radius: 14, height: 14, avoid: ['sand'], verge: 34 }, (x, y) => (random() < 0.5 ? agave(land, x, y, random, 1 + random() * 0.4) : bush(land, x, y, random, 0.8, random() < 0.6 ? INK.coral : undefined)));
  yacht(land, 2520, 3420, 1.9, random, { sailing: true, hull: INK.cream });
  yacht(land, 2590, 3640, 1.7, random, { sailing: true, hull: INK.vermilion, size: 0.85 });
  // Cypresses on the inside: their shadows lie across the road like the rungs of a ladder
  for (let y = 3226; y < 3600; y += 46) { cypress(land, 1771, y, random, 0.95 + random() * 0.12); site.claim(1771, y, 14); }
  // Turn 9, the last hard stop, with the sea on two sides
  tyreWall(land, outside(9, 402, 200, 220), random, [INK.mustard, INK.cream]);
  boards(site, outside(9, 434, 200, 0), 30);
  floodlights(site, outside(9, 424, 140, 160), 330, 70);
  flagRow(site, 1800, 4430, 2210, 4394, 6);
  onlookers(land, 1760, 4424, 2160, 4420, NORTH, 30, random, 12);
  for (const x of [1790, 1880, 2010]) shade(land, x, 4438, random, [INK.vermilion, INK.cream], 1.1);
}

function spacedLine(list: readonly Pair[]): EdgePoint[] {
  const out: EdgePoint[] = [];
  let s = 0;
  list.forEach(([x, y], i) => {
    const [px, py] = list[Math.max(0, i - 1)], [qx, qy] = list[Math.min(list.length - 1, i + 1)];
    const l = Math.hypot(qx - px, qy - py) || 1;
    if (i) s += Math.hypot(x - px, y - py);
    out.push({ x, y, nx: -(qy - py) / l, ny: (qx - px) / l, s });
  });
  return out;
}

/** The big house on the inside of Turn 9. */
function villa(site: Site) {
  const { land, random } = site;
  terrace(land, 1580, 3626, 0, 250, 118, 7, INK.sand, INK.concrete);
  house(land, 1580, 3606, 0, random, { length: 132, width: 62, floors: 2, z: 7, wall: PLASTER[1], shutter: INK.scrub, roof: 'hip' });
  house(land, 1494, 3612, 0, random, { length: 42, width: 46, floors: 3, z: 7, wall: PLASTER[1], shutter: INK.scrub, roof: 'hip' });
  house(land, 1666, 3616, 0, random, { length: 48, width: 44, floors: 1, z: 7, wall: PLASTER[1], shutter: INK.scrub, roof: 'terrace' });
  site.claim(1580, 3620, 130);
  glow(site, 1580, 3660, 170, 0.8);
  // Steps, a round pool, clipped hedges
  const pool = land.at(1580, 3718);
  pool.ink(INK.cream, SURFACE.stone).lathe([[21, 0], [21, 5], [17, 5], [17, 2]], 18, [0.6, 1, 1, 0.5]);
  pool.ink(INK.turquoise).lathe([[17, 2.6], [0, 2.7]], 18);
  pool.ink(INK.cream, SURFACE.stone).lathe([[3, 2], [2, 11], [7, 13], [0, 14]], 10);
  for (const k of [-1, 1]) {
    hedge(land, 1580 + k * 34, 3744, 1580 + k * 130, 3744, random);
    for (let i = 0; i < 4; i++) lemon(land, 1580 + k * (44 + i * 26), 3702, random, 0.62);
  }
  // The avenue
  for (let x = 1236; x <= 1450; x += 31) for (const y of [3540, 3596]) { cypress(land, x, y, random, 0.95); site.claim(x, y, 14); }
  site.grid([480, 3570, 1196, 3738], [44, 42], 0, 5, { radius: 17, height: 32, only: 'garden', verge: 58 }, (x, y) => lemon(land, x, y, random));
  boardRow(site, 480, 1220, 3764);
}

function beach(site: Site) {
  const { land, random } = site;
  const inks: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.navy, INK.cream]];
  for (let x = 380; x <= 1640; x += 90) palm(land, x + (random() - 0.5) * 14, 4276, random, 0.7);
  const poles: Pair[] = [];
  for (let x = 346; x <= 1646; x += 65) poles.push([x, 4249]);
  for (const { x, y } of festoon(land, poles, 30)) site.lamps.push({ x, y, height: 26, reach: 105, warm: 1, strength: 0.75 });
  onlookers(land, 360, 4262, 1640, 4262, NORTH, 60, random, 10);
  beachCabins(land, 640, 4302, 0, 8);
  beachCabins(land, 1290, 4302, 0, 9);
  jetty(land, 965, 4346, SOUTH, 150, 20);
  for (const [x, y] of [[930, 4430], [1000, 4442], [1004, 4470]]) gozzo(land, x, y, SOUTH + 0.1, random);
  for (let row = 0; row < 2; row++) {
    for (let x = 366 + row * 17; x < 1640; x += 35) {
      const y = 4318 + row * 27;
      if ((Math.abs(x - 640) < 90 || Math.abs(x - 1290) < 98) && row === 0) continue;
      if (Math.abs(x - 965) < 26 || !site.plan.inside('sand', x, y)) continue;
      // Each bathing station has its own colours
      const [a, b] = inks[Math.floor((x - 366) / 320) % inks.length];
      if (random() < 0.86) shade(land, x, y, random, [a, b], 0.74);
      if (random() < 0.75) sunbather(land, x + 13, y + 9, 1.2 + random() * 0.7, random);
    }
  }
  yacht(land, 1420, 4560, 0.2, random, { sailing: true, hull: INK.cream });
  yacht(land, 520, 4600, 2.9, random, { sailing: true, hull: INK.navy });
  tyreWall(land, outside(10, 398, 220, 260), random);
  flagRow(site, -230, 4340, 200, 4426, 6);
  onlookers(land, -160, 4396, 220, 4424, NORTH, 24, random, 10);
}

/** Olives between the beach and Turn 11. */
function groves(site: Site) {
  const { land, random } = site;
  site.grid([-700, 2700, 440, 3742], [82, 80], 0.42, 18, { radius: 24, height: 48, avoid: ['path', 'garden', 'straw', 'sand'], verge: 40 }, (x, y) => olive(land, x, y, random, 1.05));
  stoneWall(land, 152, 3752, 440, 3752, 9, 6, INK.concrete);
  site.scatter(26, [-560, 2960, 400, 3750], { radius: 9, height: 10, verge: 26 }, (x, y) => rock(land, x, y, random, 0.7));
}

/** The point: the lighthouse, and the wall outside Turn 11. */
function point(site: Site) {
  const { land, random } = site;
  const beacon = lighthouse(land, -800, 3800, random, 186);
  site.claim(-800, 3800, 60);
  site.claim(-734, 3814, 56);
  glow(site, -734, 3850, 110, 0.7);
  tyreWall(land, outside(11, 398, 260, 200), random, [INK.vermilion, INK.cream]);
  stoneWall(land, -690, 3930, -560, 4058, 8, 5);
  onlookers(land, -640, 3820, -520, 3930, -Math.PI / 4, 12, random, 20);
  site.scatter(40, [-1420, 3300, -300, 4300], { radius: 15, height: 14, verge: 60 }, (x, y) => (random() < 0.55 ? agave(land, x, y, random, 1.1) : bush(land, x, y, random, 0.9)));
  return beacon;
}

/** The fast run north along the cliffs. */
function westCliffs(site: Site) {
  const { land, random, signs, paint } = site;
  // The name of the place in the grass, to be read on the way past
  paint.word(signs.paintApice, -688, 2430, 560, NORTH, INK.cream, 0.16);
  armco(land, spacedLine([[-1236, 1420], [-1236, 2000], [-1236, 2520]]));
  onlookers(land, -1254, 1700, -1254, 2200, EAST, 26, random, 20);
  site.scatter(46, [-1400, 1330, -1262, 2640], { radius: 38, height: 126, avoid: ['path', 'sand'], verge: 24 }, (x, y) => pine(land, x, y, random, 0.92));
  site.scatter(60, [-1420, 1300, -1216, 2760], { radius: 13, height: 12, avoid: ['path', 'sand'] }, (x, y) => (random() < 0.4 ? agave(land, x, y, random) : bush(land, x, y, random, 0.8, random() < 0.35 ? INK.coral : undefined)));
  yacht(land, -1530, 1500, -1.4, random, { sailing: true, hull: INK.cream });
  yacht(land, -1560, 2060, -1.7, random, { sailing: true, hull: INK.teal, size: 0.9 });
  yacht(land, -1545, 2680, -1.5, random, { sailing: true, hull: INK.vermilion });
  // Landward: wheat, then an old wall with fig and olive behind it
  site.grid([-780, 1290, -320, 1970], [72, 64], -0.2, 12, { radius: 14, height: 20, only: 'straw', verge: 46 }, (x, y) => stook(land, x, y, random));
  stoneWall(land, -752, 2010, -752, 2110, 9, 6);
  site.scatter(30, [-660, 2020, -300, 2960], { radius: 26, height: 48, avoid: ['path', 'straw'], verge: 70 }, (x, y) => {
    if (x < -620 && y < 2740) return;
    olive(land, x, y, random, 1.1);
  });
}

/** Turn 12 and the climb through the pines. */
function pineWood(site: Site) {
  const { land, random } = site;
  tyreWall(land, outside(12, 394, 200, 260), random);
  boards(site, outside(12, 428, 60, 260), 30);
  floodlights(site, outside(12, 414, 100, 200), 330, 160);
  const tents: readonly Pair[] = [[-742, 318], [-700, 272], [-640, 214]];
  for (const [x, y] of tents) { tent(land, x, y, 0.4, random); site.claim(x, y, 40); }
  onlookers(land, -640, 306, -420, 86, Math.PI / 4, 34, random, 30);
  for (const [x, y] of [[-600, 260], [-520, 190], [-450, 118]]) site.claim(x, y, 46);
  site.scatter(150, [-1500, -420, -330, 780], { radius: 43, height: 130, avoid: ['sand', 'path'], verge: 126 }, (x, y) => pine(land, x, y, random));
  site.scatter(60, [-1300, -200, -300, 760], { radius: 12, height: 12, verge: 34 }, (x, y) => bush(land, x, y, random, 0.8));
  // Straw stooks in the field on the inside
  site.grid([-720, 420, -40, 1100], [76, 66], 0.78, 12, { radius: 14, height: 20, only: 'straw', verge: 60 }, (x, y) => stook(land, x, y, random));
  site.scatter(16, [-560, 560, 240, 1500], { radius: 26, height: 48, avoid: ['straw', 'path', 'paved', 'sand'], verge: 70 }, (x, y) => olive(land, x, y, random));
}

/** The old town above the last corner. */
function town(site: Site) {
  const { land, random } = site;
  tyreWall(land, outside(13, 372, 170, 70), random);
  boards(site, outside(13, 402, 170, 40), 30);
  floodlights(site, outside(13, 390, 140, 170), 330, 120);

  // Three streets, each a terrace higher than the one in front
  terrace(land, -330, -470, -0.72, 330, 90, 20);
  terrace(land, -40, -586, -0.12, 330, 100, 20);
  terrace(land, -300, -640, -0.4, 420, 130, 42);
  const homes: readonly (readonly [number, number, number, number, number, number, 'hip' | 'gable' | 'terrace', number, number, number])[] = [
    // x, y, angle, length, width, floors, roof, colour, z, awning
    [-436, -306, -0.70, 76, 58, 2, 'hip', 0, 0, 0], [-368, -370, -0.70, 72, 58, 3, 'gable', 2, 0, 1], [-196, -468, -0.34, 76, 58, 2, 'hip', 4, 0, 2], [-106, -492, -0.22, 74, 56, 3, 'hip', 3, 0, 0], [-14, -506, -0.1, 80, 58, 2, 'terrace', 6, 0, 3], [76, -508, 0, 72, 56, 3, 'gable', 1, 0, 0],
    [-420, -404, -0.72, 78, 56, 2, 'gable', 5, 20, 0], [-280, -534, -0.7, 76, 56, 2, 'hip', 7, 20, 0], [-130, -580, -0.12, 78, 58, 2, 'gable', 0, 20, 0], [-40, -592, -0.12, 74, 58, 3, 'hip', 2, 20, 0], [52, -604, -0.12, 78, 58, 2, 'hip', 4, 20, 0],
    [-420, -590, -0.4, 80, 60, 2, 'hip', 3, 42, 0], [-330, -630, -0.4, 74, 60, 3, 'gable', 1, 42, 0], [-160, -700, -0.4, 80, 60, 2, 'hip', 5, 42, 0],
  ];
  const shops: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream]];
  for (const [x, y, angle, length, width, floors, roof, wall, z, shop] of homes) {
    house(land, x, y, angle, random, { length, width, floors, roof, wall: PLASTER[wall], z, awning: shop ? shops[shop - 1] : undefined });
    site.claim(x, y, 54);
    if (z === 0) glow(site, x - Math.sin(angle) * 42, y + Math.cos(angle) * 42, 90, 0.6);
  }
  campanile(land, -282, -424, -0.6, 186, { wall: PLASTER[0], z: 0, size: 32 });
  chapel(land, 176, -520, 0, random, { wall: PLASTER[2] });
  site.claim(-282, -424, 30);
  site.claim(176, -520, 64);

  // The square, between the last corner and the grandstand
  house(land, 352, -342, 0, random, { length: 88, width: 60, floors: 2, roof: 'hip', wall: PLASTER[1], awning: shops[0] });
  site.claim(352, -342, 60);
  glow(site, 352, -296, 130, 0.9);
  for (const x of [312, 352, 392]) shade(land, x, -282, random, shops[1], 0.95);
  onlookers(land, 290, -262, 420, -262, SOUTH, 16, random, 12);
  for (const x of [60, 160, 262]) streetLamp(site, x, -436);
  for (const [x, y] of [[84, -400], [128, -384], [196, -396], [246, -380]]) { shade(land, x, y, random, shops[(x >> 4) % 3], 1); onlookers(land, x - 16, y + 12, x + 16, y + 12, random() * 6, 4, random, 14); }
  flagRow(site, -120, -416, 210, -424, 5);
  site.scatter(12, [-700, -520, 420, -300], { radius: 14, height: 100, verge: 150 }, (x, y) => cypress(land, x, y, random));

  // The paddock gate on the inside
  carPark(land, 70, 300, SOUTH, EAST, 7, random);
  hedge(land, 120, 286, 120, 520, random);
}

/** Rocks where the land runs out. */
function shoreline(site: Site) {
  const { land, random, plan } = site;
  const place = (line: readonly Pair[], gap: number) => {
    for (let i = 0; i + 1 < line.length; i++) {
      const [x0, y0] = line[i], [x1, y1] = line[i + 1];
      const length = Math.hypot(x1 - x0, y1 - y0);
      for (let s = random() * gap; s < length; s += gap * (0.4 + random() * 1.4)) {
        const t = s / length;
        const [x, y] = [x0 + (x1 - x0) * t + (random() - 0.5) * 40, y0 + (y1 - y0) * t + (random() - 0.5) * 40];
        if (plan.inside('sand', x, y) || plan.inside('paved', x, y) || plan.edge('land', x, y) > 24) continue;
        if (!site.clear(x, y, { radius: 4, height: 16, avoid: ['sand', 'paved'], verge: 24 }) && plan.inside('land', x, y)) continue;
        rock(land, x, y, random, 0.7 + random() * 1.1);
      }
    }
  };
  place([[2540, -260], [2520, 40], [2500, 330], [2505, 580], [2450, 760], [2394, 900], [2376, 1040], [2400, 1170], [2480, 1300], [2500, 1560], [2480, 1780]], 22);
  place([[1430, 2070], [1560, 2060], [1700, 2086], [1830, 2158], [1960, 2248], [2070, 2350], [2200, 2470], [2330, 2620], [2430, 2790], [2478, 2960], [2486, 3130], [2430, 3330], [2388, 3480], [2384, 3620], [2440, 3780], [2510, 3960], [2486, 4180], [2370, 4370], [2200, 4470], [2010, 4500], [1820, 4478]], 22);
  place([[250, 4446], [60, 4484], [-130, 4456], [-290, 4366], [-420, 4236], [-560, 4096], [-660, 4006], [-760, 3970], [-890, 3934], [-968, 3830], [-952, 3706], [-1010, 3604], [-1120, 3510], [-1250, 3408], [-1380, 3290], [-1456, 3130], [-1472, 2950], [-1446, 2760], [-1400, 2600], [-1384, 2400], [-1410, 2200], [-1378, 2000], [-1396, 1800], [-1370, 1600], [-1404, 1400], [-1456, 1220], [-1478, 1000], [-1546, 800], [-1660, 640]], 20);
}
