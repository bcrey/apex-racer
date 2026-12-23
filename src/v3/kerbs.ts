// Where the kerbs are and how high. The same runs are used to draw them and to
// lift the wheels that ride over them.
import { HALF_TRACK_WIDTH } from '../track';
import { alongCorner, CORNERS, type EdgePoint } from './course';

/** Cross-section: distance beyond the tarmac edge, and height. */
export const KERB_PROFILE = [[0, 0.05], [2.2, 0.85], [11.5, 2.3], [15, 2.1], [15.6, 0]] as const;
export const KERB_WIDTH = 15;
/** Length of one painted block. */
export const KERB_BLOCK = 21;

export type KerbRun = {
  /** The run at any distance from the middle of the road. */
  lineAt: (distance: number) => EdgePoint[];
  middle: EdgePoint[];
  box: { left: number; right: number; top: number; bottom: number };
};

export const KERBS: KerbRun[] = CORNERS.flatMap((c) => {
  const sharp = Math.abs(c.turn) > 1;
  const lines = [
    (d: number) => alongCorner(c, 'inside', d, sharp ? 190 : 150, sharp ? 200 : 165),
    (d: number) => alongCorner(c, 'outside', d, 40, sharp ? 230 : 190),
  ];
  return lines.map((lineAt) => {
    const middle = lineAt(HALF_TRACK_WIDTH + KERB_WIDTH / 2);
    const xs = middle.map((p) => p.x), ys = middle.map((p) => p.y);
    return { lineAt, middle, box: { left: Math.min(...xs) - 14, right: Math.max(...xs) + 14, top: Math.min(...ys) - 14, bottom: Math.max(...ys) + 14 } };
  });
});

/** Height of the kerb at a point that is `off` units from the middle of the road, or 0. */
export function kerbHeight(x: number, y: number, off: number) {
  const across = off - HALF_TRACK_WIDTH;
  if (across <= 0 || across >= KERB_PROFILE[KERB_PROFILE.length - 1][0]) return 0;
  for (const { middle, box } of KERBS) {
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    const near = middle.find((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < 150);
    if (!near) continue;
    let i = 1;
    while (KERB_PROFILE[i][0] < across) i++;
    const [d0, h0] = KERB_PROFILE[i - 1], [d1, h1] = KERB_PROFILE[i];
    // A little proud at each joint, which is what makes them buzz
    return h0 + ((h1 - h0) * (across - d0)) / (d1 - d0) + 0.35 * Math.max(0, Math.sin((near.s / KERB_BLOCK) * Math.PI * 2));
  }
  return 0;
}
