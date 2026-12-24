// Shapes that follow the circuit: its corners, and lines drawn at a fixed
// distance from the middle of the road. All of it is worked out from
// trackPoints, so the kerbs start exactly where the physics takes the grip away.
import { HALF_TRACK_WIDTH, trackPoints, type Point } from '../track';

export type Corner = {
  /** 1 for the first corner after the line. */
  number: number;
  x: number;
  y: number;
  /** Direction of travel into and out of the corner. */
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  /** Change of direction in radians, positive to the right. */
  turn: number;
};

const NAMES_FROM = 1;

export const CORNERS: Corner[] = (() => {
  const loop = trackPoints.slice(0, -1);
  const corners: Corner[] = [];
  loop.forEach((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length];
    const after = loop[(i + 1) % loop.length];
    const a = Math.hypot(p.x - before.x, p.y - before.y);
    const b = Math.hypot(after.x - p.x, after.y - p.y);
    const inX = (p.x - before.x) / a, inY = (p.y - before.y) / a;
    const outX = (after.x - p.x) / b, outY = (after.y - p.y) / b;
    const turn = Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY);
    if (Math.abs(turn) > 1e-6) corners.push({ number: 0, x: p.x, y: p.y, inX, inY, outX, outY, turn });
  });
  // The first waypoint is the last corner of the lap
  corners.push(corners.shift()!);
  corners.forEach((corner, i) => { corner.number = NAMES_FROM + i; });
  return corners;
})();

/** `nx, ny` points away from the road; `s` is the distance along the line. */
export type EdgePoint = Point & { nx: number; ny: number; s: number };

/**
 * A line that follows a corner at `distance` from the middle of the road,
 * starting `before` units ahead of the bend and ending `after` units past it.
 * Lines for the same corner and side have matching points whatever their
 * distance, so two of them can be joined into a strip.
 */
export function alongCorner(corner: Corner, side: 'inside' | 'outside', distance: number, before: number, after: number, step = 12): EdgePoint[] {
  const hand = Math.sign(corner.turn) * (side === 'inside' ? 1 : -1);
  // Unit vectors pointing off the road, before and after the bend
  const n0 = { x: -corner.inY * hand, y: corner.inX * hand };
  const n1 = { x: -corner.outY * hand, y: corner.outX * hand };
  const points: EdgePoint[] = [];
  const add = (x: number, y: number, nx: number, ny: number) => points.push({ x, y, nx, ny, s: 0 });
  const steps0 = Math.max(1, Math.ceil(before / step));
  const steps1 = Math.max(1, Math.ceil(after / step));

  if (side === 'inside') {
    // Two straight edges meeting at a point, as the physics sees it
    const half = Math.cos(corner.turn / 2);
    const mx = n0.x + n1.x, my = n0.y + n1.y;
    const l = Math.hypot(mx, my);
    const apex = { x: corner.x + (mx / l) * (distance / half), y: corner.y + (my / l) * (distance / half) };
    for (let i = 0; i < steps0; i++) {
      const t = before * (1 - i / steps0);
      add(apex.x - corner.inX * t, apex.y - corner.inY * t, n0.x, n0.y);
    }
    add(apex.x, apex.y, mx / l, my / l);
    for (let i = 1; i <= steps1; i++) {
      const t = (after * i) / steps1;
      add(apex.x + corner.outX * t, apex.y + corner.outY * t, n1.x, n1.y);
    }
  } else {
    for (let i = 0; i < steps0; i++) {
      const t = before * (1 - i / steps0);
      add(corner.x + n0.x * distance - corner.inX * t, corner.y + n0.y * distance - corner.inY * t, n0.x, n0.y);
    }
    const from = Math.atan2(n0.y, n0.x);
    const arcSteps = Math.max(2, Math.ceil((Math.abs(corner.turn) * (HALF_TRACK_WIDTH + 20)) / step));
    for (let i = 0; i <= arcSteps; i++) {
      const a = from + (corner.turn * i) / arcSteps;
      add(corner.x + Math.cos(a) * distance, corner.y + Math.sin(a) * distance, Math.cos(a), Math.sin(a));
    }
    for (let i = 1; i <= steps1; i++) {
      const t = (after * i) / steps1;
      add(corner.x + n1.x * distance + corner.outX * t, corner.y + n1.y * distance + corner.outY * t, n1.x, n1.y);
    }
  }
  for (let i = 1; i < points.length; i++) {
    points[i].s = points[i - 1].s + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return points;
}

/** Rounds a list of control points into a smooth closed (or open) line. */
export function smoothLine(control: readonly (readonly [number, number])[], closed: boolean, perSpan = 6): Point[] {
  const n = control.length;
  const at = (i: number) => (closed ? control[((i % n) + n) % n] : control[Math.min(n - 1, Math.max(0, i))]);
  const out: Point[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < perSpan; k++) {
      const t = k / perSpan, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  if (!closed) out.push({ x: control[n - 1][0], y: control[n - 1][1] });
  return out;
}

/** Every `gap` units along a line. */
export function* spaced(line: readonly EdgePoint[], gap: number, from = 0, to = Infinity): Generator<EdgePoint> {
  let i = 0;
  const end = Math.min(to, line[line.length - 1].s);
  for (let s = from; s <= end; s += gap) {
    while (i < line.length - 2 && line[i + 1].s < s) i++;
    const a = line[i], b = line[i + 1];
    const t = (s - a.s) / (b.s - a.s || 1);
    const nx = a.nx + (b.nx - a.nx) * t, ny = a.ny + (b.ny - a.ny) * t;
    const l = Math.hypot(nx, ny);
    yield { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, nx: nx / l, ny: ny / l, s };
  }
}
