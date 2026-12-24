// The shape of Stunt Park's jumps. One formula says how high the surface is at
// any point; the timber is built on it and the wheels roll over it, so a car
// can never sink into a ramp or hover above one.
//
// The physics throws a car up the moment it crosses the edge of a jump. The
// kicker below is as long and as steep as it is because of that: at any speed
// worth jumping at, the arc the physics flies passes a few units over the lip.
import { rampsInRect, STUNT_CELL, type Ramp } from '../stuntPark';

/** A kicker, in its own axes: u runs the way it throws you, v across. */
export const KICKER = {
  /** Where the lip is along u, and its height. */
  lip: 17,
  height: 60,
  /** Behind the lip a bank of slats runs back down, starting a step lower. */
  bank: 46,
  /** Width of the sloping wing down each side. */
  wing: 46,
  /** How much the deck curls up towards the lip: 1 is a plain wedge. */
  curl: 1.25,
} as const;

/** Height of a bump's crown, as a share of its radius. */
export const CROWN = 0.29;
const DOME_CURVE = 2.2;

/** The surface along the middle of a kicker, as it is built. */
export function deckHeight(u: number, halfLength: number) {
  const { lip, height, bank, curl } = KICKER;
  if (u <= -halfLength || u >= halfLength) return 0;
  if (u <= lip) return height * ((u + halfLength) / (lip + halfLength)) ** curl;
  return (bank * (halfLength - u)) / (halfLength - lip);
}

/** Share of the deck's height left this far from a kicker's middle. */
export const wingShare = (v: number, halfWidth: number) => Math.min(1, Math.max(0, (halfWidth - Math.abs(v)) / KICKER.wing));

export const domeHeight = (r: number, radius: number) => (r >= radius ? 0 : CROWN * radius * (1 - (r / radius) ** DOME_CURVE));

/** Height of one jump at a point: what the wheels stand on. */
export function jumpHeight(ramp: Ramp, x: number, y: number) {
  const dx = x - ramp.x, dy = y - ramp.y;
  if (ramp.kind === 'bump') return domeHeight(Math.hypot(dx, dy), ramp.halfWidth);
  const c = Math.cos(ramp.angle), s = Math.sin(ramp.angle);
  const u = dx * c + dy * s, v = dy * c - dx * s;
  const { halfLength, halfWidth } = ramp;
  if (Math.abs(u) >= halfLength || Math.abs(v) >= halfWidth) return 0;
  // Tyres roll over the step behind the lip rather than into it
  const over = u - KICKER.lip;
  const step = over > 0 && over < STEP ? KICKER.height + (deckHeight(KICKER.lip + STEP, halfLength) - KICKER.height) * (over / STEP) : 0;
  return Math.max(step, deckHeight(u, halfLength)) * wingShare(v, halfWidth);
}
const STEP = 11;

/** Finds the ground anywhere in the park. Remembers the jumps around the last few places it was asked about. */
export class JumpField {
  private readonly near = new Map<number, Ramp[]>();

  /** Every jump that can reach the point. */
  around(x: number, y: number) {
    const i = Math.floor(x / STUNT_CELL), j = Math.floor(y / STUNT_CELL);
    const key = i * 100003 + j;
    let ramps = this.near.get(key);
    if (!ramps) {
      const [cx, cy] = [(i + 0.5) * STUNT_CELL, (j + 0.5) * STUNT_CELL];
      ramps = rampsInRect(cx - STUNT_CELL, cy - STUNT_CELL, cx + STUNT_CELL, cy + STUNT_CELL);
      if (this.near.size > 40) this.near.clear();
      this.near.set(key, ramps);
    }
    return ramps;
  }

  height(x: number, y: number) {
    let top = 0;
    for (const ramp of this.around(x, y)) {
      const reach = ramp.kind === 'bump' ? ramp.halfWidth : ramp.halfWidth + ramp.halfLength;
      if (Math.abs(x - ramp.x) < reach && Math.abs(y - ramp.y) < reach) top = Math.max(top, jumpHeight(ramp, x, y));
    }
    return top;
  }
}
