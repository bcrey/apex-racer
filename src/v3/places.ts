// What stands on Capo Apice, stretch by stretch round the lap. capo.ts is the
// map underneath; the numbers here are world units on it.
import { afloat, boatAshore, BOATS, bollard, buoy, fishingBoat, gozzo, mooring, rowingBoat, runabout, tackle, yacht } from './boats';
import { beachCabins, blockWall, campanile, cat, chapel, coping, dryWall, fountain, house, jetty, lighthouse, PLASTER, pot, steps, terrace, washing } from './buildings';
import { trackPoints } from '../track';
import type { CarPose } from './car';
import { MOLE, QUAY, type Pair } from './capo';
import { alongCorner, CORNERS, spaced, type EdgePoint } from './course';
import { INK, mixRgb, rgb, type Rgb } from './look';
import { kerb, KERBS } from './kerbs';
import { SURFACE } from './mesh';
import { agave, basket, hedge, lemon, palm, pottedLemon, stook, vineRow } from './plants';
import { angler, onlookers, person, picnic, table } from './people';
import { armco, board, bush, cypress, flag, grandstand, lampPost, olive, pine, rock, tyreWall } from './props';
import { SPONSORS, type SignId } from './signs';
import type { Clearance, Site } from './site';
import { createRandom } from './textures';
import {
  barrier, countdownBoard, farm, festoon, gulls, lantern, marquee, marshalPost, pitBuilding, railFence, shade, startGantry, sunbather, tent, tyreStack,
} from './trackside';
import { carPark, cart, vehicle } from './vehicles';

const SOUTH = Math.PI / 2, NORTH = -Math.PI / 2, EAST = 0, WEST = Math.PI;
const corner = (number: number) => CORNERS[number - 1];
/** A line round the outside of a corner, `d` from the middle of the road. */
const outside = (number: number, d: number, before: number, after: number) => alongCorner(corner(number), 'outside', d, before, after);
/** Where the tyres stand: the corner, how far from the middle of the road, how far before the corner and after it, and their colours. */
const TYRES: readonly (readonly [number, number, number, number, (readonly string[])?])[] = [
  [1, 406, 170, 340], [2, 406, 352, 190], [3, 404, 230, 210, [INK.teal, INK.cream]], [4, 372, 120, 200], [6, 404, 200, 220], [7, 392, 120, 250, [INK.navy, INK.cream]],
  [8, 402, 260, 200], [9, 402, 200, 220, [INK.mustard, INK.cream]], [10, 398, 220, 260], [11, 398, 260, 200], [12, 394, 200, 260], [13, 372, 170, 70],
];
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
  stretch(safety);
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

/** Keeps a strip of ground free, `r` to either side of a line. */
function keep(site: Site, x0: number, y0: number, x1: number, y1: number, r: number) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / r) || 1;
  for (let i = 0; i <= steps; i++) site.claim(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, r);
}

/** People along a line. Nothing may grow among them, or just south of them, where it would hide them. */
function crowd(site: Site, x0: number, y0: number, x1: number, y1: number, facing: number, count: number, deep = 16, rail = false) {
  onlookers(site.land, x0, y0, x1, y1, facing, count, site.random, deep, rail);
  const [bx, by] = [-Math.cos(facing) * deep * 0.5, -Math.sin(facing) * deep * 0.5];
  keep(site, x0 + bx, y0 + by, x1 + bx, y1 + by, deep * 0.5 + 6);
  keep(site, x0 + bx, y0 + by + 22, x1 + bx, y1 + by + 22, 14);
}

/** A crowd round the outside of a corner, thick in one place and thin in the next. */
function crowdAlong(site: Site, line: readonly EdgePoint[], from: number, to: number, count: number, deep = 16) {
  const stops = [...spaced(line, 62, from, to)];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [p, q] = [stops[i], stops[i + 1]];
    crowd(site, p.x, p.y, q.x, q.y, Math.atan2(-p.ny - q.ny, -p.nx - q.nx), (count / (stops.length - 1)) * (0.25 + site.random() * 1.5), deep);
  }
}

/** An old wall, with nothing growing out of it. */
function wall(site: Site, line: readonly Pair[], height = 9) {
  dryWall(site.land, line, site.random, height);
  line.forEach(([x, y], i) => i && keep(site, line[i - 1][0], line[i - 1][1], x, y, 7));
}

/** Boards along a line, each facing the road. The ones whose back is to the camera are left out. */
function boards(site: Site, line: readonly EdgePoint[], from = 64, dark = false) {
  for (const p of spaced(line, 129, from)) {
    const sign = SPONSORS[nextSponsor++ % SPONSORS.length], facing = Math.atan2(-p.ny, -p.nx);
    if (-p.ny < -0.2) continue;
    board(site.land, p.x, p.y, facing, site.signs[sign], INK.cream);
    if (dark) footlight(site, p.x, p.y, facing);
    keep(site, p.x - p.ny * 54, p.y + p.nx * 54, p.x + p.ny * 54, p.y - p.nx * 54, 18);
  }
}

/** Boards in a straight row, facing south. */
function boardRow(site: Site, x0: number, x1: number, y: number, dark = false) {
  const count = Math.floor((x1 - x0) / 129);
  for (let i = 0; i < count; i++) {
    const x = (x0 + x1) / 2 + (i - (count - 1) / 2) * 129;
    board(site.land, x, y, SOUTH, site.signs[SPONSORS[nextSponsor++ % SPONSORS.length]], INK.cream);
    if (dark) footlight(site, x, y, SOUTH);
    keep(site, x - 54, y, x + 54, y, 18);
  }
}

/** A small lamp in the grass that shines up at a board, where it is `dark` because no floodlight stands near. */
function footlight(site: Site, x: number, y: number, facing: number, before = 3.2) {
  const at = { x: x + Math.cos(facing) * before, y: y + Math.sin(facing) * before };
  site.land.loose('box', { ...at, angle: facing, half: [2, 4], height: 3 }, () => {
    const b = site.land.at(at.x, at.y, 0, facing);
    b.ink(INK.navy).box(0, 0, 0, 4, 8, 3);
    b.ink(INK.paper, SURFACE.lamp).face([[-1.2, -3.2, 3.1], [1.2, -3.2, 3.1], [1.2, 3.2, 3.1], [-1.2, 3.2, 3.1]]);
  });
  site.lamps.push({ ...at, height: 30, reach: 100, warm: 0.8, strength: 0.8 });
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

/** Bulbs on a wire, in so many spans from x0 to x1. */
function bulbs(site: Site, x0: number, x1: number, y: number, spans: number, height: number, strength: number) {
  const poles = Array.from({ length: spans + 1 }, (_, i): Pair => [x0 + ((x1 - x0) * i) / spans, y]);
  for (const at of festoon(site.land, poles, height)) site.lamps.push({ ...at, height: height - 4, reach: 105, warm: 1, strength });
}

/** Light spilling out of windows, doors and tents. */
const glow = (site: Site, x: number, y: number, reach = 90, strength = 0.5) => site.lamps.push({ x, y, height: 18, reach, warm: 1, strength });

function flagRow(site: Site, x0: number, y0: number, x1: number, y1: number, count: number, z = 0, height = 58) {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    flag(site.land, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z, height, flagInks[i % flagInks.length], 30);
  }
}

/** Flags that follow a line. */
function flagsAlong(site: Site, line: readonly EdgePoint[], gap: number, from: number, to = Infinity) {
  let i = 0;
  for (const p of spaced(line, gap, from, to)) {
    flag(site.land, p.x, p.y, 0, 58, flagInks[i++ % flagInks.length], 30);
    site.claim(p.x, p.y, 8);
  }
}

/** Pines the way they seed themselves: a few close together, then open ground, and here and there one on its own that had room to grow. */
function pines(site: Site, tries: number, box: readonly [number, number, number, number], need: Partial<Clearance>, size = 1) {
  const { land, random } = site;
  const [left, top, right, bottom] = box;
  for (let i = 0; i < tries; i++) {
    const [x, y] = [left + random() * (right - left), top + random() * (bottom - top)];
    const alone = random() < 0.3;
    const room = (px: number, py: number, radius: number, scale: number) => site.clear(px, py, { height: 118 * scale, spread: 78 * scale, avoid: ['sand', 'path'], ...need, radius });
    if (!room(x, y, alone ? 64 : 46, size)) continue;
    const family: number[][] = [];
    for (let k = 0; k < (alone ? 1 : 2 + Math.floor(random() * 4)); k++) {
      const a = random() * 6.28, far = k ? 40 + random() * 34 : 0, scale = size * (alone ? 1.05 + random() * 0.15 : 0.62 + random() * 0.46);
      const [px, py] = [x + Math.cos(a) * far, y + Math.sin(a) * far];
      if (family.some(([fx, fy]) => Math.hypot(fx - px, fy - py) < 34) || !room(px, py, 16, scale)) continue;
      pine(land, px, py, random, scale);
      family.push([px, py]);
    }
    for (const [px, py] of family) site.claim(px, py, 34);
    site.claim(x, y, alone ? 74 : 88);
  }
}

/** Sheaves stood up to dry after the harvest: in rows more or less, some of them fetched already. */
function stooks(site: Site, box: readonly [number, number, number, number], angle: number, verge: number) {
  const { land, random } = site;
  site.grid(box, [62, 78], angle, 30, { radius: 13, height: 20, only: 'straw', verge }, (x, y) => {
    if (random() < 0.24) return;
    stook(land, x, y, random, 0.85 + random() * 0.35);
    if (random() < 0.3) stook(land, x + 17, y + (random() - 0.5) * 16, random, 0.8 + random() * 0.2);
  });
}

/** Terraces: old walls across a slope, one below the other, never quite straight and open where the path goes through. */
function terraces(site: Site, box: readonly [number, number, number, number], angle: number, gap: number, need: Clearance) {
  const { random } = site;
  const [left, top, right, bottom] = box;
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2], reach = Math.hypot(right - left, bottom - top) / 2;
  const [c, d] = [Math.cos(angle), Math.sin(angle)];
  for (let v = -reach + gap * random(); v < reach; v += gap * (0.8 + random() * 0.4)) {
    const bend = random() * 6;
    let run: Pair[] = [];
    const build = () => {
      if (run.length > 3) wall(site, run, 8);
      run = [];
    };
    for (let u = -reach; u <= reach; u += 30) {
      const w = v + Math.sin(u * 0.006 + bend) * 24;
      const [x, y] = [cx + u * c - w * d, cy + u * d + w * c];
      if (x < left || x > right || y < top || y > bottom || random() < 0.05 || !site.clear(x, y, need)) { build(); continue; }
      run.push([x, y]);
    }
    build();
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
        // Dug up once, for a hole or to lay a pipe, filled in with whatever was on the lorry, and sealed with hot tar
        const dug = dice();
        if (dug < 0.28 && s - from > 150) {
          const [long, wide] = dug < 0.13 ? [13 + dice() * 7, 120 + dice() * 160] : [40 + dice() * 60, 34 + dice() * 60];
          const [s0, d0] = [from + 20 + dice() * (s - from - long - 40), (dice() - 0.5) * (330 - wide) - wide / 2];
          const off = (by: number) => (dice() - 0.5) * 2 * by;
          const corners = [[s0, d0], [s0 + long, d0], [s0 + long, d0 + wide], [s0, d0 + wide]].map(([u, v]) => [u + off(3), v + off(3)]);
          const outline: Pair[] = [];
          corners.forEach(([u0, v0], k) => {
            const [u1, v1] = corners[(k + 1) % 4], run = Math.hypot(u1 - u0, v1 - v0), pieces = Math.max(3, Math.round(run / 13));
            const [du, dv] = [(u1 - u0) / run, (v1 - v0) / run];
            // The saw went a little too far at both ends, and the pourer's hand was not steady
            const seam = Array.from({ length: pieces + 1 }, (_, n) => {
              const end = n === 0 || n === pieces, along = n === 0 ? -1.5 - dice() * 4 : n === pieces ? run + 1.5 + dice() * 4 : (n / pieces) * run;
              const aside = end ? 0 : off(0.8);
              return { u: u0 + du * along - dv * aside, v: v0 + dv * along + du * aside, half: end ? 0.35 : 0.75 + dice() * 0.75 };
            });
            seam.slice(0, -1).forEach(({ u, v }, n) => outline.push(n === 0 ? at(u0, v0) : at(u, v)));
            for (let n = 0; n < pieces; n++) {
              const [p, q] = [seam[n], seam[n + 1]];
              paint.shape([at(p.u + dv * p.half, p.v - du * p.half), at(q.u + dv * q.half, q.v - du * q.half), at(q.u - dv * q.half, q.v + du * q.half), at(p.u - dv * p.half, p.v + du * p.half)], tar, 0.30);
            }
          });
          paint.mend(outline, [0.86, 0.84, 0.91], Math.atan2(uy, ux) + Math.PI / 2 + off(0.12));
        }
      }
      last = [s, skew];
    }
  }
}

/** What keeps everybody safe: tyres round the corners, a numbered hut before each, and boards counting down to the two slowest. */
function safety(site: Site) {
  const { land, random, signs } = site;
  // Clear of the gravel, the kerbs and each other: how long before the corner, how far from the middle of the road
  const special: Partial<Record<number, Pair>> = { 2: [150, 468], 5: [354, 246], 6: [252, 262], 8: [362, 246], 11: [372, 246] };
  CORNERS.forEach((c, i) => {
    const sharp = Math.abs(c.turn) > 1;
    const [before, far] = special[i + 1] ?? [sharp ? 372 : 300, 246];
    const at = alongCorner(c, 'outside', far, before, 0)[0];
    marshalPost(land, at.x, at.y, signs[`post${i + 1}` as SignId], random);
    site.claim(at.x, at.y, 34);
    // Turn 6 comes up too soon after Turn 5 for a countdown
    if (!sharp || i === 5) return;
    for (const count of [3, 2, 1]) {
      const p = alongCorner(c, 'outside', 250, 330 + count * 92, 0)[0];
      countdownBoard(land, p.x, p.y, Math.atan2(c.inY, c.inX) - SOUTH, signs[`count${count}` as SignId]);
      footlight(site, p.x, p.y, SOUTH, 14);
      site.claim(p.x, p.y, 24);
    }
  });
  for (const [number, d, before, after, inks] of TYRES) {
    const line = outside(number, d, before, after);
    tyreWall(land, line, random, inks);
    for (const p of spaced(line, 24)) site.claim(p.x + p.nx * 6, p.y + p.ny * 6, 18);
  }
  // At Turn 5 they had run out of tyres, but the farm had straw
  balesAlong(site, outside(5, 376, 220, 160));
}

function startStraight(site: Site) {
  const { land, random, signs, paint } = site;
  // The line itself, a car's length deep and freshly painted. Its near edge is where the lap counts
  for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) {
    paint.box(900 + k * 16, -192 + i * 16, 916 + k * 16, -176 + i * 16, (i + k) % 2 ? INK.cream : INK.navy, -0.2);
  }
  for (let slot = 0; slot < 8; slot++) {
    const x = 760 - 120 * Math.floor(slot / 2) + 33, y = slot % 2 ? 80 : -80;
    paint.box(x, y - 24, x + 3.4, y + 24, INK.cream, 0.24);
    for (const k of [-1, 1]) paint.box(x - 20, y + k * 24 - 1.7, x + 1, y + k * 24 + 1.7, INK.cream, 0.24);
  }
  for (const lamp of startGantry(land, 990, 228, signs.gantry)) site.lamps.push({ ...lamp, reach: 300, warm: 0.6, strength: 0.95 });

  const stand = grandstand(land, 800, -296, SOUTH, random, { length: 712, rows: 9, inks: [INK.vermilion, INK.cream], full: 0.94, banners: [[-150, 1, signs.ciaoMamma], [252, 2, signs.daiGas]] });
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
  // The gantry stands between two of the boards
  boardRow(site, 300, 950, -258);
  boardRow(site, 1024, 1156, -258);
  railFence(land, [[1166, -262], [1246, -262]]);
  crowd(site, 1168, -269, 1246, -269, SOUTH, 9, 10, true);
  pines(site, 26, [430, -660, 1200, -440], { avoid: ['path'] });
}

function pits(site: Site): CarPose[] {
  const { land, random, signs, paint } = site;
  const numbers = Array.from({ length: 10 }, (_, i) => signs[`box${i + 1}` as SignId]);
  pitBuilding(land, 345, 352, 88, numbers, random);
  // Pit wall, with a gap where the crews lean over, and the lane beside it
  for (const [x0, x1] of [[345, 640], [664, 968], [1012, 1225]]) blockWall(land, x0, 219, x1, 219);
  paint.box(330, 248, 1250, 250.4, INK.cream, 0.3);
  for (let x = 345; x < 1230; x += 44) paint.box(x, 236, x + 20, 238.4, INK.mustard, 0.3);
  for (let x = 380; x < 1220; x += 176) onlookers(land, x, 227, x + 60, 227, NORTH, 4, random, 3, true);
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
    onlookers(land, x - 30, 490, x + 30, 488, SOUTH + random(), 4, random, 12);
    glow(site, x, 452, 130, 0.6);
  }
  carPark(land, 360, 552, EAST, NORTH, 29, random);
  hedge(land, 330, 622, 1240, 622, random);

  // A few of the field, noses out of the garages
  const field: readonly (readonly [number, string, string])[] = [[1, '#eab308', '7'], [3, '#14b8a6', '12'], [6, '#a855f7', '21'], [8, '#84cc16', '36']];
  const cars = field.map(([i, color, initials]) => ({
    x: 345 + 88 * (i + 0.5) + (random() - 0.5) * 12, y: 294, z: 0, angle: NORTH + (random() - 0.5) * 0.25, roll: 0, pitch: 0, heave: 0, steer: (random() - 0.5) * 0.5,
    spinFront: random() * 6, spinRear: random() * 6, blur: 0, brake: 0, lamps: 0, lie: { pitch: 0, roll: 0 }, ride: [0, 0, 0, 0] as [number, number, number, number], color, initials, flame: 0,
  }));
  // They are drawn like any racing car, but give way like any parked one
  for (const { x, y, angle } of cars) land.loose('heavy', { x, y, angle, half: [24, 13], height: 14 }, () => {});
  return cars;
}

function turnOneAndTwo(site: Site) {
  const { land, random } = site;
  boards(site, outside(1, 440, 170, 340));
  boards(site, outside(2, 440, 345, 130), 90);
  floodlights(site, outside(1, 431, 170, 340), 300, 150);
  floodlights(site, outside(2, 431, 200, 190), 300, 60);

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

  // Lawn on the inside, fenced off from the road: parasols, lunch on the grass, oleander, and cypresses down the side where they hide nobody
  railFence(land, [[1300, 256], [1424, 276], [1742, 594], [1744, 820]]);
  crowd(site, 1436, 298, 1616, 478, -Math.PI / 4, 24, 20, true);
  crowd(site, 1735, 640, 1735, 790, EAST, 7, 12, true);
  for (const [x, y, inks] of [[1452, 352, [INK.vermilion, INK.cream]], [1576, 480, [INK.mustard, INK.cream]], [1662, 584, [INK.teal, INK.cream]]] as const) { shade(land, x, y, random, inks, 1.15, { sun: true }); site.claim(x, y, 20); }
  // The camera looks along this row: any closer together and it sees a hedge
  for (let y = 446; y < 690; y += 80) { cypress(land, 1408 + random() * 5, y, random, 0.84 + random() * 0.1); site.claim(1408, y, 20); }
  for (const [x, y] of [[1492, 470], [1560, 640], [1650, 720], [1482, 690]]) { picnic(land, x, y, random); glow(site, x, y, 76, 0.7); site.claim(x, y, 30); }
  site.scatter(26, [1390, 320, 1760, 850], { radius: 13, height: 12, avoid: ['path', 'paved'], verge: 40 }, (x, y) => bush(land, x, y, random, 0.75, random() < 0.6 ? INK.coral : INK.cream));

  pines(site, 44, [1240, -760, 2520, 420], { avoid: ['sand', 'path', 'soil'], verge: 150 });
  site.scatter(60, [1900, -400, 2500, 700], { radius: 15, height: 12, verge: 60 }, (x, y) => bush(land, x, y, random, 0.8 + random() * 0.6, random() < 0.4 ? INK.coral : undefined));
  for (let y = -790; y < -610; y += 30) vineRow(land, 1215, y, 1490, y + 10, random);
}

function eastStraight(site: Site) {
  const { land, random } = site;
  // Landward: everyone who came by car, parked well back from where people cut the corner
  railFence(land, [[1744, 850], [1744, 1236]]);
  for (const [x, nose] of [[1662, EAST], [1596, WEST], [1508, EAST], [1442, WEST]] as const) {
    carPark(land, x, 876, SOUTH, nose, 12, random);
    for (let y = 860; y < 1230; y += 40) site.claim(x, y, 32);
  }
  let pitched = 0;
  site.scatter(34, [1080, 800, 1396, 1240], { radius: 27, height: 22, avoid: ['path', 'paved'], verge: 70 }, (x, y) => {
    if (random() < 0.28) vehicle(land, x, y, random() * 6, 'roulotte', random);
    else {
      tent(land, x, y, random() * 0.8 - 0.4, random);
      // In every other one somebody is still up
      if (pitched++ % 2) glow(site, x, y, 80, 0.7);
    }
  });
  boardRow(site, 1345, 1740, 1262, true);
  crowd(site, 1350, 1240, 1720, 1240, SOUTH, 30, 14);
  // Pines along the fence, to throw their shade across the road
  for (const [x, y, size] of [[1702, 888, 0.8], [1712, 1024, 0.66], [1698, 1066, 0.84], [1708, 1196, 0.74]]) pine(land, x, y, random, size);

  // Seaward: a fence to lean on, the path behind it, and a few umbrella pines on the very edge
  railFence(land, [[2274, 742], [2274, 1156]]);
  crowd(site, 2281, 760, 2281, 1140, WEST, 26, 14, true);
  shade(land, 2308, 868, random, [INK.vermilion, INK.cream], 1.1, { sun: true });
  for (const [x, y, size] of [[2342, 806, 0.9], [2364, 962, 0.95], [2352, 1098, 0.8]]) { pine(land, x, y, random, size); site.claim(x, y, 40); }
  yacht(land, 2520, 1000, -2.2, random, { sailing: true, hull: INK.cream });
  yacht(land, 2610, 760, -2.4, random, { sailing: true, hull: INK.navy, size: 0.9 });
}

function harbour(site: Site) {
  const { land, random } = site;
  // Turn 3, the slowest on the lap, right above the water
  boards(site, outside(3, 436, 230, 0), 110);
  floodlights(site, outside(3, 429, 180, 120), 330, 60);
  flagsAlong(site, outside(3, 432, 0, 0), 118, 170, 560);
  crowd(site, 2214, 1893, 2392, 1893, NORTH, 24, 14);
  for (const [x, y, facing] of [[1752, 1895, 2.1], [1779, 1911, 2.0], [2112, 1922, SOUTH], [2138, 1922, SOUTH + 0.2], [2176, 1922, SOUTH - 0.2]]) angler(land, x, y, facing, random);

  coping(land, [[2424, 1925], ...QUAY], random);
  coping(land, [...MOLE, MOLE[0]], random);

  // Café life along the north quay, behind a fence
  railFence(land, [[1112, 1757], [1350, 1757], [1588, 1757]]);
  bulbs(site, 1112, 1588, 1752, 7, 36, 0.5);
  for (let x = 1120; x <= 1580; x += 154) streetLamp(site, x, 1801);
  for (const [x, inks] of [[1156, [INK.vermilion, INK.cream]], [1204, [INK.mustard, INK.cream]], [1246, [INK.teal, INK.cream]], [1482, [INK.coral, INK.cream]], [1528, [INK.vermilion, INK.cream]]] as const) {
    shade(land, x, 1781, random, inks, 0.95);
    table(land, x - 12, 1786, random);
    table(land, x + 14, 1791, random);
  }
  onlookers(land, 1290, 1764, 1450, 1764, NORTH, 24, random, 12, true);
  onlookers(land, 1116, 1764, 1190, 1764, NORTH, 4, random, 3, true);
  onlookers(land, 1510, 1764, 1584, 1764, NORTH, 4, random, 3, true);

  // Who lies where, as the harbour master has it: along the quay, bow to the stones, a line ashore from each
  const berth = (x: number, y: number, angle: number, kind: keyof typeof BOATS, ashore: readonly Pair[], build: (x: number, y: number, angle: number) => void) => {
    for (const [bx, by] of ashore) bollard(land, bx, by);
    // Run down, a boat takes its lines along
    afloat(land, x, y, angle, BOATS[kind], () => {
      build(x, y, angle);
      ashore.forEach(([bx, by], i) => {
        const end = BOATS[kind][0] * (i % 2 ? -0.475 : 0.475);
        mooring(land, x + Math.cos(angle) * end, y + Math.sin(angle) * end, 9, bx, by, 5);
      });
    });
  };
  const rowing = (x: number, y: number, angle: number, ashore: readonly Pair[], options = {}) => berth(x, y, angle, 'rowing', ashore, (...at) => rowingBoat(land, ...at, random, options));
  const sailed = (x: number, y: number, angle: number, ashore: readonly Pair[], options = {}) => berth(x, y, angle, 'gozzo', ashore, (...at) => gozzo(land, ...at, random, options));
  // The lamps over the stern light the water
  const lit = (lamps: { x: number; y: number; height: number }) => { site.lamps.push({ ...lamps, reach: 130, warm: 1, strength: 0.7 }); };
  const fishing = (x: number, y: number, angle: number, ashore: readonly Pair[], options = {}) => berth(x, y, angle, 'fishing', ashore, (...at) => lit(fishingBoat(land, ...at, random, options)));
  rowing(1113, 1853, NORTH + 0.08, [[1109, 1806]], { paint: 1 });
  rowing(1139, 1856, NORTH - 0.13, [[1139, 1806]], { paint: 0, covered: INK.cream });
  sailed(1171, 1862, NORTH + 0.05, [[1166, 1806]], { paint: 3 });
  fishing(1252, 1843, EAST + 0.03, [[1312, 1806], [1192, 1806]], { paint: 2 });
  rowing(1334, 1855, NORTH + 0.2, [[1340, 1806]], { paint: 4 });
  rowing(1356, 1859, NORTH + 0.03, [[1357, 1806]], { paint: 5 });
  sailed(1398, 1863, NORTH - 0.09, [[1394, 1806]], { paint: 6, awning: [INK.teal, INK.cream] });
  berth(1457, 1839, WEST - 0.05, 'runabout', [[1417, 1806], [1500, 1806]], (...at) => runabout(land, ...at, random));
  sailed(1522, 1861, NORTH + 0.12, [[1527, 1806]], { paint: 0, sail: INK.coral });
  rowing(1549, 1853, NORTH - 0.02, [[1549, 1806]], { paint: 7, covered: INK.coral });
  rowing(1573, 1857, NORTH + 0.1, [[1575, 1806]], { paint: 1 });
  fishing(1637, 1871, 0.55, [[1704, 1862], [1612, 1812]], { paint: 6 });
  // The west quay, and a jetty for the smallest
  rowing(1121, 1893, WEST + 0.12, [[1079, 1888]], { paint: 6 });
  sailed(1127, 1932, WEST - 0.06, [[1079, 1937]], { paint: 5, sail: INK.earth });
  jetty(land, 1085, 2002, EAST, 128);
  rowing(1152, 1980, EAST + 0.05, [], { paint: 2 });
  sailed(1140, 2027, WEST + 0.03, [], { paint: 1, awning: [INK.vermilion, INK.cream] });
  rowing(1242, 2008, WEST + 0.5, [], { paint: 0 });
  fishing(1109, 2100, NORTH + 0.02, [[1079, 2044], [1079, 2158]], { paint: 3 });
  // The south quay
  rowing(1143, 2158, SOUTH - 0.1, [[1146, 2197]], { paint: 4, covered: INK.navy });
  rowing(1167, 2155, SOUTH + 0.07, [[1165, 2197]], { paint: 7 });
  sailed(1203, 2150, SOUTH + 0.02, [[1203, 2197]], { paint: 2 });
  sailed(1273, 2145, -0.56, [[1312, 2147], [1240, 2194]], { paint: 0, sail: INK.vermilion });
  // Work goes on between the tables
  tackle(land, 1304, 1793, random, ['boxes', 'net']);
  tackle(land, 1376, 1801, random, ['rope', 'pots', 'boxes']);
  tackle(land, 1640, 1806, random, ['net', 'boxes', 'rope']);
  tackle(land, 1170, 2212, random, ['net', 'pots', 'net']);
  tackle(land, 1290, 2184, random, ['boxes', 'rope']);
  person(land, 1316, 1782, 5, SOUTH, random, 'sits', { hat: 'cap', shirt: INK.navy }, 5);
  person(land, 1196, 2215, 4, WEST + 0.5, random, 'sits', { hat: 'straw', shirt: INK.cream }, 5);
  cat(land, 1332, 1798, 0, 2.2);

  // At anchor, and one on his way out to his nets
  yacht(land, 1322, 1990, 0.18, random, { hull: INK.navy });
  yacht(land, 1478, 1952, -0.14, random, { hull: INK.cream });
  yacht(land, 1640, 1996, 2.9, random, { hull: INK.vermilion, size: 0.9 });
  runabout(land, 1256, 1936, -2.8, random);
  afloat(land, 1402, 2030, 0.45, BOATS.rowing, () => {
    rowingBoat(land, 1402, 2030, 0.45, random, { paint: 5, rowed: true });
    person(land, 1400, 2029, 5, WEST + 0.45, random, 'sits', { hat: 'straw', shirt: INK.cream }, 4);
  });
  yacht(land, 1980, 2040, -0.5, random, { sailing: true, hull: INK.cream });
  for (const [x, y] of [[1720, 1968], [1870, 1994], [1780, 2080], [2150, 1990]]) buoy(land, x, y, random, random() < 0.5 ? INK.vermilion : INK.mustard);

  // The mole and its light, and two who came to fish
  const b = land.at(2342, 2056);
  b.ink(INK.concrete, SURFACE.stone).lathe([[15, 0], [14, 5], [8, 5.2]], 10, [0.6, 1, 0.8]);
  b.ink(INK.vermilion, SURFACE.stone).lathe([[7, 5], [6, 20]], 10, [0.7, 1]);
  b.ink(INK.cream, SURFACE.stone).lathe([[6, 20], [5.2, 34], [7.4, 36], [7.4, 38]], 10);
  b.ink(INK.paper, SURFACE.lamp).lathe([[4, 38], [4, 45]], 8);
  b.ink(INK.vermilion).lathe([[5.4, 45], [0, 50]], 8);
  site.lamps.push({ x: 2342, y: 2056, height: 40, reach: 210, warm: 1, strength: 0.8 });
  onlookers(land, 2200, 2160, 2290, 2080, -2.3, 5, random, 6);
  for (const [x, y] of [[2249, 2204], [2179, 2273]]) angler(land, x, y, 0.8, random);
  lit(fishingBoat(land, 2191, 2115, -0.76, random, { paint: 5 }));
}

/** The fishing village between the harbour and the road out of Turn 4: two streets of houses and a lane that climbs between them. */
function village(site: Site) {
  const { land, random } = site;
  const shops: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream]];
  // What is at the top of the steps stands on its own terrace
  terrace(land, 1024, 1890, 0, 70, 66, 24);
  terrace(land, 1026, 1980, 0, 66, 74, 14);
  terrace(land, 925, 1998, 0, 84, 76, 14);
  const homes: readonly (readonly [number, number, number, number, number, 'hip' | 'gable' | 'terrace', number, number, number])[] = [
    // x, y, length, width, floors, roof, colour, awning + 1, z
    [1027, 1890, 58, 50, 1, 'hip', 1, 0, 24], [1026, 1980, 62, 52, 2, 'gable', 3, 0, 14], [1023, 2078, 66, 56, 2, 'hip', 4, 3, 0],
    [923, 2000, 74, 54, 2, 'hip', 2, 0, 14], [926, 2088, 72, 56, 3, 'gable', 5, 0, 0],
    [857, 2080, 64, 58, 2, 'terrace', 0, 1, 0], [868, 2180, 74, 54, 2, 'hip', 6, 2, 0],
  ];
  for (const [x, y, length, width, floors, roof, wall, shop, z] of homes) {
    house(land, x, y, (random() - 0.5) * 0.04, random, { length, width, floors, roof, wall: PLASTER[wall], awning: shop ? shops[shop - 1] : undefined, z });
    site.claim(x, y, 52);
    glow(site, x, y + width / 2 + 12, 80, 0.55);
  }
  campanile(land, 940, 2178, 0.03, 164, { wall: mixRgb(rgb(INK.coral), rgb(INK.cream), 0.45) });
  chapel(land, 1022, 2176, 0.02, random, { length: 80, width: 52, wall: INK.paper });
  for (const [k, deep] of [[0, 13], [1, 8]]) land.at(1021, 2216 + deep / 2, k * 2).ink(INK.concrete, SURFACE.stone).box(0, 0, 0, 36 - k * 7, deep, 2, INK.cream);
  site.claim(940, 2178, 30);
  site.claim(1022, 2182, 60);

  // The lane: steps, pots along them, somebody's washing overhead
  steps(land, 976, 2140, 24, 14);
  for (const [x, y, z] of [[967, 2146, 0], [985, 2147, 0], [966, 2107, 5], [986, 2080, 8.4], [966, 2054, 12]]) pot(land, x, y, random, z);
  for (const [y, z] of [[2098, 47], [2064, 58]]) washing(land.at(976, y), -14, 0, 14, -4, z, random);
  cat(land, 972, 2128, 1.8, 0.9, INK.cream);

  // The square at the bottom of it
  fountain(land, 797, 2172, 0.9);
  for (const [x, y] of [[806, 2214], [842, 2222]]) { shade(land, x, y, random, shops[x > 820 ? 1 : 2], 0.9); table(land, x - 13, y + 4, random); }
  for (const [x, y] of [[776, 2122], [806, 2118], [776, 2226]]) pottedLemon(land, x, y, random);
  for (const [x, y] of [[826, 2114], [836, 2208], [900, 2210], [1000, 2222], [1044, 2222], [1052, 2110], [893, 2119]]) pot(land, x, y, random);
  onlookers(land, 886, 2226, 1000, 2230, SOUTH, 9, random, 6);
  streetLamp(site, 812, 2146);
  for (const y of [1850, 1950, 2050, 2150]) streetLamp(site, 1070, y);
  onlookers(land, 1064, 1850, 1064, 2160, EAST, 12, random, 6);
  site.scatter(26, [720, 1830, 1080, 2130], { radius: 11, height: 12, verge: 14 }, (x, y) => bush(land, x, y, random, 0.7, random() < 0.5 ? INK.coral : random() < 0.5 ? INK.cream : undefined));
}

/** Wheat, sunflowers and a farm outside Turns 4, 5 and 6. */
function fields(site: Site) {
  const { land, random } = site;
  boards(site, outside(4, 402, 120, 200), 60, true);
  farm(land, 396, 1318, random);
  site.claim(420, 1330, 118);
  glow(site, 396, 1360, 110, 0.6);
  cart(land, 566, 1238, 0.5, 'hay', random);
  site.claim(570, 1240, 54);
  person(land, 532, 1262, 0, 0.4, random, 'points', { hat: 'straw', shirt: INK.cream });
  person(land, 566, 1206, 0, 1.2, random, 'proud', { hat: 'scarf' });
  stooks(site, [200, 1060, 860, 1700], 0.35, 60);
  floodlights(site, outside(6, 429, 120, 160), 330, 90);
  flagsAlong(site, outside(6, 434, 0, 0), 96, 210);
  crowdAlong(site, outside(6, 442, 0, 0), 150, 660, 38, 24);
  for (const [x, y, inks] of [[92, 2752, [INK.mustard, INK.cream]], [216, 2890, [INK.vermilion, INK.cream]], [392, 2972, [INK.teal, INK.cream]]] as const) { shade(land, x, y, random, inks, 1.1, { sun: true }); site.claim(x, y, 22); }
  carPark(land, -80, 2622, SOUTH, EAST, 6, random);
  keep(site, -80, 2622, -80, 2780, 34);

  // Sunflowers, all facing the evening
  for (let x = -136; x < 96; x += 15) for (let y = 1920; y < 2240; y += 13) {
    const [px, py] = [x + (random() - 0.5) * 6, y + (random() - 0.5) * 5];
    if (!site.plan.inside('soil', px, py)) continue;
    land.loose('pole', { x: px, y: py, half: 1.5, height: 14 }, () => {
      const b = land.at(px, py);
      b.ink(INK.pine).box(0, 0, 0, 1.2, 1.2, 12);
      b.ink(mixRgb(rgb(INK.pine), rgb(INK.meadow), random())).face([[-6, -2, 6], [6, -2, 6], [6, 2, 7], [-6, 2, 7]]);
      b.ink(INK.mustard).lathe([[4.6, 12.4], [1.7, 14]], 7);
      b.ink(INK.bark).lathe([[1.9, 14], [0, 14.6]], 6);
    });
  }
  site.scatter(12, [-240, 1840, 300, 2700], { radius: 24, height: 45, avoid: ['soil', 'path', 'straw', 'sand'], verge: 60 }, (x, y) => olive(land, x, y, random));
}

/** Straw bales, two high, where a farm track runs up to the circuit. */
function balesAlong(site: Site, line: readonly EdgePoint[]) {
  const { land, random } = site;
  let i = 0;
  for (const p of spaced(line, 18.5)) {
    const angle = Math.atan2(p.ny, p.nx) + SOUTH + (random() - 0.5) * 0.1;
    const ink = mixRgb(rgb(INK.straw), rgb(INK.mustard), 0.25 + random() * 0.3);
    for (let k = 0; k < 1 + (i % 2); k++) {
      const [x, y, z] = [p.x + Math.cos(angle) * 9 * k, p.y + Math.sin(angle) * 9 * k, k * 8];
      land.loose('box', { x, y, z, angle, half: [8.75, 5], height: 8 }, () => land.at(x, y, z, angle).ink(ink).box(0, 0, 0, 17.5, 10, 8, mixRgb(ink, rgb(INK.sand), 0.45)));
    }
    i++;
  }
}

function vineyard(site: Site) {
  const { land, random, plan, paint, signs } = site;
  const lean = 0.16;
  // Room for the hut, for a cart, and where the mildew got in
  const open: readonly (readonly [number, number, number])[] = [[1010, 2950, 78], [735, 3052, 58], [1262, 2896, 50], [1480, 3218, 66], [1590, 3130, 34]];
  for (let x = 540; x < 1760; x += 33) {
    // Follow each row down the field and keep the parts that are on tilled earth
    let from: Pair | null = null, last: Pair = [x, 2790];
    for (let y = 2790; y <= 3450; y += 12) {
      const px = x + (y - 2790) * lean;
      const inside = plan.inside('soil', px, y) && plan.edge('soil', px, y) > 7 && open.every(([ox, oy, r]) => Math.hypot(px - ox, (y - oy) * 0.9) > r);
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
  cart(land, 722, 3060, -0.35, 'grapes', random);
  cart(land, 1494, 3230, 2.6, 'grapes', random, false);
  for (const [x, y, facing, pose] of [[746, 3024, 1, 'peers'], [702, 3034, 2.4, 'proud'], [1258, 2884, 2.6, 'points'], [1274, 2908, -0.4, 'stands'], [1462, 3196, 0.6, 'peers'], [1532, 3200, 2.4, 'waves']] as const) {
    person(land, x, y, 0, facing, random, pose, { hat: random() < 0.6 ? 'straw' : 'scarf' });
    basket(land, x + 9, y + 5);
  }
  boardRow(site, 700, 1150, 2262, true);
  for (const x of [1130, 1210, 1262]) bush(land, x, 2752 + random() * 14, random, 0.7, INK.cream);
}

/** Boats hauled out behind Turn 7. */
function boatyard(site: Site) {
  const { land, random } = site;
  boards(site, outside(7, 417, 120, 250), 40, true);
  // s runs down the road from Turn 7 to Turn 8, d out from the middle of it towards the water
  const at = (s: number, d: number): Pair => [1500 + (s + d) * Math.SQRT1_2, 2500 + (s - d) * Math.SQRT1_2];
  const [hx, hy] = at(353, 364);
  house(land, hx, hy, Math.PI / 4, random, { length: 118, width: 62, floors: 1, wall: INK.teal, roof: 'gable', shutter: INK.cream });
  site.claim(hx, hy, 80);
  const door = at(353, 316);
  glow(site, door[0], door[1], 130, 0.7);
  tackle(land, ...at(316, 312), random, ['boxes', 'rope', 'pots']);
  boatAshore(land, ...at(398, 306), Math.PI / 4 + 0.12, random);
  for (const s of [52, 98, 146, 196, 470, 520, 572, 618]) {
    const [x, y] = at(s + random() * 8, 466);
    boatAshore(land, x, y, -Math.PI / 4 + (random() - 0.5) * 0.3, random);
    site.claim(x, y, 28);
  }
  jetty(land, ...at(353, 500), -Math.PI / 4, 96);
  gozzo(land, ...at(320, 552), -Math.PI / 4 + 0.06, random, { paint: 6 });
  rowingBoat(land, ...at(383, 560), -Math.PI / 4 - 0.08, random, { paint: 2 });
  streetLamp(site, ...at(272, 330));
  streetLamp(site, ...at(434, 330));
  yacht(land, 2470, 2560, 1.0, random, { sailing: true, hull: INK.teal });
}

/** Down the coast road from Turn 8, with nothing but air on the left. */
function corniche(site: Site) {
  const { land, random } = site;
  boards(site, outside(8, 434, 260, 60), 40, true);
  armco(land, spacedLine([[2282, 3290], [2278, 3480], [2286, 3656]]));
  keep(site, 2282, 3290, 2282, 3656, 12);
  crowd(site, 2289, 3330, 2289, 3630, WEST, 17, 12, true);
  site.scatter(34, [2230, 3240, 2440, 3720], { radius: 14, height: 14, verge: 34 }, (x, y) => (random() < 0.5 ? agave(land, x, y, random, 1 + random() * 0.4) : bush(land, x, y, random, 0.8, random() < 0.6 ? INK.coral : undefined)));
  // The path ends where they swim from
  jetty(land, 2400, 3692, EAST, 78, 16);
  rowingBoat(land, 2442, 3714, 0.1, random, { paint: 3 });
  person(land, 2466, 3692, 6, EAST, random, 'sits', { hat: 'straw', dress: false }, 5);
  person(land, 2438, 3688, 6, -0.6, random, 'proud', { hat: null, dress: false });
  site.claim(2412, 3692, 26);
  yacht(land, 2520, 3420, 1.9, random, { sailing: true, hull: INK.cream });
  yacht(land, 2590, 3640, 1.7, random, { sailing: true, hull: INK.vermilion, size: 0.85 });
  // Cypresses on the inside: their shadows lie across the road like the rungs of a ladder
  for (let y = 3226; y < 3600; y += 78) { cypress(land, 1771, y, random, 0.84 + random() * 0.1); site.claim(1771, y, 14); }
  // Turn 9, the last hard stop, with the sea on two sides
  boards(site, outside(9, 434, 200, 0), 140);
  floodlights(site, outside(9, 427, 140, 160), 330, 70);
  flagsAlong(site, outside(9, 430, 0, 220), 92, 420);
  crowdAlong(site, outside(9, 436, 0, 230), 470, 900, 36, 12);
  for (const x of [1802, 1920, 2018]) { shade(land, x, 4456, random, [INK.vermilion, INK.cream], 1.1, { sun: true }); site.claim(x, 4456, 20); }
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
  land.fixed({ x: 1580, y: 3718, angle: 0, half: [18, 18], height: 5 });
  pool.ink(INK.cream, SURFACE.stone).lathe([[21, 0], [21, 5], [17, 5], [17, 2]], 18, [0.6, 1, 1, 0.5]);
  pool.ink(INK.turquoise).lathe([[17, 2.6], [0, 2.7]], 18);
  pool.ink(INK.cream, SURFACE.stone).lathe([[3, 2], [2, 11], [7, 13], [0, 14]], 10);
  for (const k of [-1, 1]) {
    hedge(land, 1580 + k * 34, 3744, 1580 + k * 130, 3744, random);
    for (let i = 0; i < 4; i++) pottedLemon(land, 1580 + k * (44 + i * 26), 3702, random);
  }
  // The avenue
  for (let x = 1236; x <= 1450; x += 31) for (const y of [3540, 3596]) { cypress(land, x, y, random, 0.95); site.claim(x, y, 14); }
  site.grid([480, 3570, 1196, 3738], [44, 42], 0, 5, { radius: 17, height: 32, only: 'garden', verge: 58 }, (x, y) => lemon(land, x, y, random));
  boardRow(site, 480, 1220, 3764, true);
}

function beach(site: Site) {
  const { land, random } = site;
  const inks: readonly (readonly [string, string])[] = [[INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.navy, INK.cream]];
  for (let x = 380; x <= 1640; x += 90) palm(land, x + (random() - 0.5) * 14, 4281, random, 0.7);
  bulbs(site, 346, 1646, 4249, 20, 30, 0.75);
  onlookers(land, 360, 4262, 1640, 4262, NORTH, 60, random, 10);
  beachCabins(land, 640, 4302, 0, 8);
  beachCabins(land, 1290, 4302, 0, 9);
  jetty(land, 965, 4346, SOUTH, 150, 20);
  gozzo(land, 931, 4428, SOUTH + 0.07, random, { paint: 4, awning: [INK.coral, INK.cream] });
  rowingBoat(land, 999, 4408, SOUTH - 0.05, random, { paint: 1 });
  rowingBoat(land, 1002, 4468, NORTH + 0.12, random, { paint: 3 });
  for (let row = 0; row < 2; row++) {
    for (let x = 366 + row * 17; x < 1640; x += 35) {
      const y = 4318 + row * 27;
      if ((Math.abs(x - 640) < 90 || Math.abs(x - 1290) < 98) && row === 0) continue;
      if (Math.abs(x - 965) < 26 || !site.plan.inside('sand', x, y)) continue;
      // Each bathing station has its own colours
      const [a, b] = inks[Math.floor((x - 366) / 320) % inks.length];
      if (random() < 0.86) shade(land, x, y, random, [a, b], 0.74, { sun: true });
      if (random() < 0.75) sunbather(land, x + 13, y + 9, 1.2 + random() * 0.7, random);
    }
  }
  yacht(land, 1420, 4560, 0.2, random, { sailing: true, hull: INK.cream });
  yacht(land, 520, 4600, 2.9, random, { sailing: true, hull: INK.navy });
  flagsAlong(site, outside(10, 426, 200, 60), 88, 0);
  crowdAlong(site, outside(10, 432, 190, 40), 0, 460, 30, 10);
}

/** Olives between the beach and Turn 11. */
function groves(site: Site) {
  const { land, random } = site;
  const off = ['path', 'garden', 'straw', 'sand', 'soil'] as const;
  // The bottom wall follows the road, the terraces climb away from it
  wall(site, [[148, 3754], [240, 3748], [350, 3752], [446, 3746]]);
  terraces(site, [-700, 2720, 440, 3700], 0.42, 168, { radius: 10, height: 10, avoid: off, verge: 44 });
  site.grid([-700, 2700, 440, 3742], [84, 84], 0.42, 40, { radius: 22, height: 52, avoid: off, verge: 40 }, (x, y) => {
    if (random() > 0.13) olive(land, x, y, random, 1.05);
  });
  site.scatter(26, [-560, 2960, 400, 3750], { radius: 11, height: 10, verge: 26 }, (x, y) => rock(land, x, y, random, 0.7));
}

/** The point: the lighthouse, and the wall outside Turn 11. */
function point(site: Site) {
  const { land, random } = site;
  const beacon = lighthouse(land, -800, 3800, random, 186);
  site.claim(-800, 3800, 60);
  site.claim(-734, 3814, 56);
  glow(site, -734, 3850, 110, 0.7);
  wall(site, [[-694, 3926], [-640, 3984], [-556, 4060]]);
  railFence(land, [[-656, 3744], [-500, 3900]]);
  crowd(site, -658, 3752, -510, 3900, -Math.PI / 4, 14, 14, true);
  picnic(land, -596, 3936, random);
  glow(site, -596, 3936, 76, 0.7);
  site.claim(-596, 3936, 30);
  site.scatter(40, [-1420, 3300, -300, 4300], { radius: 15, height: 14, verge: 60 }, (x, y) => (random() < 0.55 ? agave(land, x, y, random, 1.1) : bush(land, x, y, random, 0.9)));
  return beacon;
}

/** The fast run north along the cliffs. */
function westCliffs(site: Site) {
  const { land, random, signs, paint } = site;
  // The name of the place in the grass, to be read on the way past
  paint.word(signs.paintApice, -688, 2430, 560, NORTH, INK.cream, 0.16);
  armco(land, spacedLine([[-1236, 1420], [-1236, 2000], [-1236, 2520]]));
  keep(site, -1236, 1420, -1236, 2520, 12);
  crowd(site, -1243, 1690, -1243, 2210, EAST, 28, 14, true);
  pines(site, 60, [-1420, 1330, -1290, 2640], { verge: 84 }, 0.86);
  site.scatter(60, [-1420, 1300, -1216, 2760], { radius: 16, height: 12 }, (x, y) => (random() < 0.4 ? agave(land, x, y, random) : bush(land, x, y, random, 0.8, random() < 0.35 ? INK.coral : undefined)));
  yacht(land, -1530, 1500, -1.4, random, { sailing: true, hull: INK.cream });
  yacht(land, -1560, 2060, -1.7, random, { sailing: true, hull: INK.teal, size: 0.9 });
  yacht(land, -1545, 2680, -1.5, random, { sailing: true, hull: INK.vermilion });
  // Landward: wheat as far as an old wall, with a gap for the farm track, and olives beyond it
  stooks(site, [-780, 1290, -320, 1970], -0.2, 46);
  wall(site, [[-752, 1998], [-690, 2012], [-624, 2006], [-568, 2012]]);
  wall(site, [[-440, 2008], [-380, 1992], [-318, 1960]]);
  site.scatter(30, [-660, 2020, -300, 2960], { radius: 26, height: 48, avoid: ['path', 'straw'], verge: 70 }, (x, y) => {
    if (x < -620 && y < 2740) return;
    olive(land, x, y, random, 1.1);
  });
}

/** Turn 12 and the climb through the pines. */
function pineWood(site: Site) {
  const { land, random } = site;
  boards(site, outside(12, 428, 60, 260), 30);
  floodlights(site, outside(12, 419, 100, 200), 330, 160);
  // The farm track comes out here, but only the breakdown van gets through
  barrier(land, -743, 1103, 0.943 - SOUTH);
  vehicle(land, -704, 1157, 0.943 + Math.PI, 'furgone', random, INK.mustard);
  person(land, -716, 1100, 0, -2.6, random, 'watches', { dress: false, shirt: INK.cream, trousers: INK.cream, hat: 'cap', hatInk: INK.vermilion });
  site.claim(-722, 1130, 52);
  // Those who came the night before have the best places
  const tents: readonly Pair[] = [[-764, 284], [-706, 230], [-642, 164]];
  for (const [x, y] of tents) { tent(land, x, y, 0.4, random); site.claim(x, y, 40); }
  glow(site, -706, 230, 80, 0.7);
  railFence(land, [[-664, 278], [-444, 58]]);
  crowd(site, -668, 270, -452, 54, Math.PI / 4, 34, 24, true);
  pines(site, 190, [-1500, -420, -400, 780], { verge: 126 });
  site.scatter(60, [-1300, -200, -300, 760], { radius: 24, height: 12, verge: 34 }, (x, y) => bush(land, x, y, random, 0.8));
  stooks(site, [-720, 420, -40, 1100], 0.78, 60);
  site.scatter(16, [-560, 560, 240, 1500], { radius: 26, height: 48, avoid: ['straw', 'path', 'paved', 'sand'], verge: 70 }, (x, y) => olive(land, x, y, random));
}

/** The old town above the last corner. */
function town(site: Site) {
  const { land, random } = site;
  boards(site, outside(13, 402, 170, 40), 30);
  floodlights(site, outside(13, 397, 140, 170), 330, 120);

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
  for (const x of [312, 352, 392]) shade(land, x, -286, random, shops[1], 0.95);
  onlookers(land, 292, -273, 416, -273, SOUTH, 9, random, 3);
  for (const x of [-196, 60, 160, 262]) streetLamp(site, x, x < 0 ? -398 : -436);
  // The street in front: pots by the doors, and people out for a stroll
  for (const [x, y] of [[-404, -262], [-372, -296], [-228, -414], [-158, -438], [-126, -448], [-40, -466], [46, -474], [106, -474], [150, -486], [204, -486]]) pot(land, x, y, random);
  onlookers(land, -330, -300, -230, -372, -Math.PI / 4, 5, random, 20);
  onlookers(land, -150, -420, 20, -446, SOUTH, 6, random, 10);
  for (const [x, y] of [[98, -404], [140, -384], [200, -396], [250, -380]]) { shade(land, x, y, random, shops[(x >> 4) % 3], 1); onlookers(land, x - 16, y + 12, x + 16, y + 12, random() * 6, 4, random, 14); }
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
        const size = 0.7 + random() * 1.1;
        if (plan.inside('sand', x, y) || plan.inside('paved', x, y) || plan.edge('land', x, y) > 24) continue;
        if (site.isTaken(x, y, 14 * size) || plan.edge('path', x, y) < 10 * size) continue;
        rock(land, x, y, random, size);
      }
    }
  };
  place([[2540, -260], [2520, 40], [2500, 330], [2505, 580], [2450, 760], [2394, 900], [2376, 1040], [2400, 1170], [2480, 1300], [2500, 1560], [2480, 1780]], 22);
  place([[1430, 2070], [1560, 2060], [1700, 2086], [1830, 2158], [1960, 2248], [2070, 2350], [2200, 2470], [2330, 2620], [2430, 2790], [2478, 2960], [2486, 3130], [2430, 3330], [2388, 3480], [2384, 3620], [2440, 3780], [2510, 3960], [2486, 4180], [2370, 4370], [2200, 4470], [2010, 4500], [1820, 4478]], 22);
  place([[250, 4446], [60, 4484], [-130, 4456], [-290, 4366], [-420, 4236], [-560, 4096], [-660, 4006], [-760, 3970], [-890, 3934], [-968, 3830], [-952, 3706], [-1010, 3604], [-1120, 3510], [-1250, 3408], [-1380, 3290], [-1456, 3130], [-1472, 2950], [-1446, 2760], [-1400, 2600], [-1384, 2400], [-1410, 2200], [-1378, 2000], [-1396, 1800], [-1370, 1600], [-1404, 1400], [-1456, 1220], [-1478, 1000], [-1546, 800], [-1660, 640]], 20);
}
