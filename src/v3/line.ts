// The quick way round: the line a good driver takes, found by letting a loop
// of spring steel relax inside the track until it bends as little as it can.
// Wide in, clip the apex, wide out. Used to wear rubber into the road.
import { HALF_TRACK_WIDTH, trackPoints } from '../track';

export type RacingPoint = {
  x: number;
  y: number;
  /** 0 on a straight to 1 where the tyres work hardest. */
  load: number;
};

const STEP = 24;
/** How close to the edge the line may run before its bends are rounded off, which brings it closer. */
const MARGIN = 56;

/** The same loop drawn with `count` points, each as far from the next. */
function evenly(loop: { x: number; y: number }[], count: number) {
  const lengths = loop.map((p, i) => Math.hypot(loop[(i + 1) % loop.length].x - p.x, loop[(i + 1) % loop.length].y - p.y));
  const step = lengths.reduce((sum, l) => sum + l, 0) / count;
  let i = 0, before = 0;
  return Array.from({ length: count }, (_, k) => {
    while (i < loop.length - 1 && before + lengths[i] < k * step) before += lengths[i++];
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const t = lengths[i] ? (k * step - before) / lengths[i] : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

export function racingLine(): RacingPoint[] {
  const centre: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < trackPoints.length; i++) {
    const a = trackPoints[i], b = trackPoints[i + 1];
    const n = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / STEP);
    for (let k = 0; k < n; k++) centre.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  const n = centre.length;
  let line = centre.map((p) => ({ ...p }));
  const reach = HALF_TRACK_WIDTH - MARGIN;
  const nearest = (p: { x: number; y: number }) => {
    let best = Infinity, x = 0, y = 0;
    for (let i = 0; i + 1 < trackPoints.length; i++) {
      const a = trackPoints[i], b = trackPoints[i + 1];
      const ex = b.x - a.x, ey = b.y - a.y;
      const t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey)));
      const d = Math.hypot(p.x - a.x - ex * t, p.y - a.y - ey * t);
      if (d < best) { best = d; x = a.x + ex * t; y = a.y + ey * t; }
    }
    return { x, y, d: best };
  };
  // Settles the long sweeps first, then tidies up close
  const spans = [...Array(90).fill(14), ...Array(90).fill(9), ...Array(90).fill(5), ...Array(60).fill(2)] as number[];
  for (const span of spans) {
    for (let i = 0; i < n; i++) {
      const p = line[i];
      const [a2, a, b, b2] = [line[(i + n * 2 - span * 2) % n], line[(i + n - span) % n], line[(i + span) % n], line[(i + span * 2) % n]];
      p.x += ((4 * (a.x + b.x) - a2.x - b2.x) / 6 - p.x) * 0.5;
      p.y += ((4 * (a.y + b.y) - a2.y - b2.y) / 6 - p.y) * 0.5;
      const c = nearest(p);
      if (c.d > reach) {
        p.x = c.x + ((p.x - c.x) * reach) / c.d;
        p.y = c.y + ((p.y - c.y) * reach) / c.d;
      }
    }
  }
  // No car turns on a point: rounds off each bend, and spaces the points evenly again
  for (let pass = 0; pass < 22; pass++) {
    line = line.map((p, i) => {
      const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
      return { x: (a.x + p.x * 2 + b.x) / 4, y: (a.y + p.y * 2 + b.y) / 4 };
    });
  }
  line = evenly(line, n);
  const bend = line.map((p, i) => {
    const a = line[(i + n - 5) % n], b = line[(i + 5) % n];
    const turn = Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  });
  return line.map((p, i) => {
    // Braking starts well before the bend itself
    let load = bend[i] * 0.9;
    for (let k = 1; k < 16; k++) load = Math.max(load, bend[(i + k) % n] * (1 - k / 22));
    return { ...p, load: Math.min(1, load * 2.4) };
  });
}
