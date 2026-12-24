// The kerbs: where they are, how they are shaped, and how they are built. Each
// one is a row of ribs running back from the edge of the tarmac. The same ribs
// draw it and lift the wheels that ride over it.
import { HALF_TRACK_WIDTH } from '../track';
import { CORNERS, type Corner } from './course';
import { INK } from './look';
import { SURFACE, type Scenery } from './mesh';
import type { Paint } from './paint';

/** Length of one painted block. */
export const KERB_BLOCK = 21;
/** Width of an ordinary stretch; the apex swells to nearly twice that. */
export const KERB_WIDTH = 15;
const CREST = 2.3;
/** Cross-section: share of the width, and share of the height. A rolled lip, a gentle climb, a drop at the back. */
const PROFILE = [[0, 0.03], [0.14, 0.38], [0.74, 1], [0.96, 0.92], [1, 0]] as const;
/** World units covered by a texture coordinate of 1 along a kerb. */
export const KERB_SPAN = 2048;

/** One slice across a kerb. */
export type Rib = {
  /** Distance along the edge of the tarmac. */
  s: number;
  /** A point on that edge, and the way off the road from there. */
  x: number;
  y: number;
  nx: number;
  ny: number;
  width: number;
  /** Height of the crest. */
  tall: number;
  /** How much rubber has been ground into it, 0 to 1. */
  worn: number;
  /** The painted block that starts here. */
  block: number;
};

export type KerbRun = { ribs: Rib[]; inside: boolean; box: { left: number; right: number; top: number; bottom: number } };

const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
const isSharp = (c: Corner) => Math.abs(c.turn) > 1;
/** Direction off the road, before and after a corner, on its inner side. */
const inward = (c: Corner) => {
  const hand = Math.sign(c.turn);
  return [{ x: -c.inY * hand, y: c.inX * hand }, { x: -c.outY * hand, y: c.outX * hand }] as const;
};

/** Cuts a length into blocks of about the usual size: an odd or even number of them if the colours have to come out right. */
function blocks(length: number, parity?: 0 | 1) {
  let count = Math.max(1, Math.round(length / KERB_BLOCK));
  if (parity !== undefined && count % 2 !== parity) count = count * KERB_BLOCK > length ? Math.max(1, count - 1) : count + 1;
  return count;
}

/** Ribs from block edges, with enough in between to follow a curve. */
function ribbed(edges: { from: number; to: number; block: number }[], at: (s: number) => Omit<Rib, 's' | 'block'>, total: number): Rib[] {
  const ribs: Rib[] = [];
  for (const { from, to, block } of edges) {
    const parts = Math.max(1, Math.ceil((to - from) / 5.5));
    for (let i = 0; i < parts; i++) {
      const s = from + ((to - from) * i) / parts;
      ribs.push({ s, block, ...at(s) });
    }
  }
  ribs.push({ s: total, block: ribs[ribs.length - 1].block, ...at(total) });
  return ribs;
}

/** Both ends thin out and sink into the ground. */
const ending = (s: number, total: number) => {
  const d = Math.min(s, total - s);
  return { width: 0.22 + 0.78 * smooth(d / 84), tall: smooth((d + 5) / 56) };
};

/** Kerbs on the inside of one corner, or of several that follow so closely that they share one. */
function insideRun(corners: Corner[]): KerbRun {
  const [first, last] = [corners[0], corners[corners.length - 1]];
  const [before, after] = [isSharp(first) ? 215 : 175, isSharp(last) ? 235 : 195];
  const apexes = corners.map((c) => {
    const [a, b] = inward(c);
    const l = Math.hypot(a.x + b.x, a.y + b.y);
    const out = HALF_TRACK_WIDTH / Math.cos(c.turn / 2);
    return { c, x: c.x + ((a.x + b.x) / l) * out, y: c.y + ((a.y + b.y) / l) * out, s: 0 };
  });
  apexes[0].s = before;
  for (let i = 1; i < apexes.length; i++) apexes[i].s = apexes[i - 1].s + Math.hypot(apexes[i].x - apexes[i - 1].x, apexes[i].y - apexes[i - 1].y);
  const total = apexes[apexes.length - 1].s + after;

  // One red block sits on each apex, and the rest are counted out from there
  const edges: { from: number; to: number; block: number }[] = [];
  let from = 0, block = 0;
  const fill = (to: number, parity?: 0 | 1) => {
    const count = blocks(to - from, parity);
    if (edges.length === 0) block = (count + 1) % 2;
    const size = (to - from) / count;
    for (let i = 0; i < count; i++) edges.push({ from: from + i * size, to: from + (i + 1) * size, block: block++ });
    from = to;
  };
  apexes.forEach(({ c, s }, i) => {
    const half = isSharp(c) ? 19 : 15;
    fill(s - half, i ? 1 : undefined);
    edges.push({ from: s - half, to: s + half, block: block++ });
    from = s + half;
  });
  fill(total);

  const at = (s: number): Omit<Rib, 's' | 'block'> => {
    let i = 0;
    while (i + 1 < apexes.length && s > (apexes[i].s + apexes[i + 1].s) / 2) i++;
    const { c, x, y, s: apex } = apexes[i];
    const t = s - apex;
    const [dx, dy] = t < 0 ? [c.inX, c.inY] : [c.outX, c.outY];
    // The ribs lean over towards the apex and fan round it, so the back is one long curve
    const turning = isSharp(c) ? 62 : 38;
    const [a] = inward(c);
    const angle = Math.atan2(a.y, a.x) + c.turn * smooth((t + turning) / (turning * 2));
    const swell = 1 - smooth(Math.abs(t) / (isSharp(c) ? 118 : 96));
    const end = ending(s, total);
    return {
      x: x + dx * t, y: y + dy * t, nx: Math.cos(angle), ny: Math.sin(angle),
      width: (KERB_WIDTH + (isSharp(c) ? 20 : 12) * swell) * end.width, tall: CREST * end.tall, worn: 0.12 + 0.50 * (1 - smooth(Math.abs(t + 14) / 120)),
    };
  };
  return finish(ribbed(edges, at, total), true);
}

/** Kerbs on the outside of a corner, where the car drifts out to on the way to the next straight. */
function outsideRun(c: Corner): KerbRun {
  const [before, after] = [60, isSharp(c) ? 300 : 250];
  const [a] = inward(c);
  const start = Math.atan2(-a.y, -a.x);
  const arc = HALF_TRACK_WIDTH * Math.abs(c.turn);
  const total = before + arc + after;
  const count = blocks(total);
  const edges = Array.from({ length: count }, (_, i) => ({ from: (total * i) / count, to: (total * (i + 1)) / count, block: i }));
  return finish(ribbed(edges, (s) => {
    const angle = start + c.turn * Math.min(1, Math.max(0, (s - before) / arc));
    const [nx, ny] = [Math.cos(angle), Math.sin(angle)];
    const [dx, dy] = s < before ? [c.inX * (s - before), c.inY * (s - before)] : [c.outX * Math.max(0, s - before - arc), c.outY * Math.max(0, s - before - arc)];
    const end = ending(s, total);
    return {
      x: c.x + nx * HALF_TRACK_WIDTH + dx, y: c.y + ny * HALF_TRACK_WIDTH + dy, nx, ny,
      width: KERB_WIDTH * end.width, tall: CREST * end.tall, worn: 0.08 + 0.38 * smooth((s - before - arc * 0.5) / 110) * smooth((total - s) / 130),
    };
  }, total), false);
}

function finish(ribs: Rib[], inside: boolean): KerbRun {
  const xs = ribs.flatMap((r) => [r.x, r.x + r.nx * r.width]), ys = ribs.flatMap((r) => [r.y, r.y + r.ny * r.width]);
  return { ribs, inside, box: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) } };
}

export const KERBS: KerbRun[] = (() => {
  // Two bends the same way with hardly a straight between them get one long kerb
  const groups: Corner[][] = [];
  for (const c of CORNERS) {
    const group = groups[groups.length - 1], last = group?.[group.length - 1];
    if (last && Math.sign(last.turn) === Math.sign(c.turn) && Math.hypot(c.x - last.x, c.y - last.y) < 640) group.push(c);
    else groups.push([c]);
  }
  return [...groups.map(insideRun), ...CORNERS.map(outsideRun)];
})();

const heightAcross = (q: number) => {
  let i = 1;
  while (i < PROFILE.length - 1 && PROFILE[i][0] < q) i++;
  const [q0, h0] = PROFILE[i - 1], [q1, h1] = PROFILE[i];
  return h0 + ((h1 - h0) * (q - q0)) / (q1 - q0);
};

/** Height of the kerb at a point that is `off` units from the middle of the road, or 0. */
export function kerbHeight(x: number, y: number, off: number) {
  if (off <= HALF_TRACK_WIDTH || off > HALF_TRACK_WIDTH + KERB_WIDTH * 2.4) return 0;
  for (const { ribs, box } of KERBS) {
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    for (let i = 0; i + 1 < ribs.length; i++) {
      const a = ribs[i], b = ribs[i + 1];
      const sideA = a.nx * (y - a.y) - a.ny * (x - a.x), sideB = b.nx * (y - b.y) - b.ny * (x - b.x);
      if (sideA * sideB > 0 || sideA === sideB) continue;
      const t = sideA / (sideA - sideB);
      const mix = (p: number, q: number) => p + (q - p) * t;
      const across = ((x - mix(a.x, b.x)) * mix(a.nx, b.nx) + (y - mix(a.y, b.y)) * mix(a.ny, b.ny)) / mix(a.width, b.width);
      if (across < 0 || across > 1) continue;
      // A little proud at each joint, which is what makes them buzz
      const buzz = 0.35 * Math.max(0, Math.sin((mix(a.s, b.s) / KERB_BLOCK) * Math.PI * 2));
      return mix(a.tall, b.tall) * heightAcross(across) + buzz * Math.min(1, mix(a.tall, b.tall));
    }
  }
  return 0;
}

/** Builds one: painted blocks with the stripes running right through, and bare earth behind the apex where cars have cut the corner. */
export function kerb(land: Scenery, paint: Paint, { ribs, inside }: KerbRun) {
  const middle = ribs[Math.floor(ribs.length / 2)];
  const b = land.at(middle.x, middle.y).place(0, 0);
  // Which way round the row runs decides which side faces up
  const up = (ribs[1].x - ribs[0].x) * ribs[0].ny - (ribs[1].y - ribs[0].y) * ribs[0].nx > 0;
  for (let i = 0; i + 1 < ribs.length; i++) {
    const pair = [ribs[i], ribs[i + 1]];
    b.ink(ribs[i].block % 2 ? INK.vermilion : INK.cream, SURFACE.kerb);
    for (let k = 0; k + 1 < PROFILE.length; k++) {
      const point = (r: Rib, [q, h]: readonly [number, number]) => [r.x + r.nx * r.width * q, r.y + r.ny * r.width * q, r.tall * h];
      const corners = [[pair[0], PROFILE[k]], [pair[1], PROFILE[k]], [pair[1], PROFILE[k + 1]], [pair[0], PROFILE[k + 1]]] as [Rib, readonly [number, number]][];
      if (!up) corners.reverse();
      b.face(corners.map(([r, p]) => point(r, p)), corners.map(([r]) => 1 - r.worn), corners.map(([r, p]) => [r.s / KERB_SPAN, p[0]]));
    }
    if (!inside) continue;
    const bare = pair.map((r) => 15 * smooth((r.worn - 0.24) / 0.36));
    if (Math.max(...bare) < 0.5) continue;
    const back = (r: Rib, by: number) => [r.x + r.nx * (r.width + by), r.y + r.ny * (r.width + by)] as const;
    paint.shape([back(pair[0], -1), back(pair[1], -1), back(pair[1], bare[1]), back(pair[0], bare[0])], INK.earth, 0.46);
  }
}
