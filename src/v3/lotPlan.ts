// The plan of the seaplane station, before anyone opens a tin of paint. The lot
// has no edge, so the plan is a rule and not a map: runways cross it at fixed
// pitches, and between them lie fields of four by four cells. Each field was
// poured in its own concrete and handed to one painter, who works round a jump
// that stands there, or in the largest gap between them.
import { rampsInRect, STUNT_CELL, type Ramp } from '../stuntPark';
import { INK, mixRgb, rgb, type Rgb } from './look';

export const FIELD = STUNT_CELL * 4;
/** The corner of field 0,0, which has the starting grid in its middle. */
export const CORNER = { x: -STUNT_CELL, y: -STUNT_CELL * 2 };
export const fieldAt = (x: number, y: number): [number, number] => [Math.floor((x - CORNER.x) / FIELD), Math.floor((y - CORNER.y) / FIELD)];

type Ground = {
  base: Rgb;
  /** The second ink, dragged over the first. */
  over: Rgb;
  /** Which way the strips were poured, and the length and width of a slab. No width: hexagons that far across. */
  angle: number;
  long: number;
  wide: number;
  /** Too dark or too loud for coloured paint. */
  deep?: boolean;
};
const ink = (name: keyof typeof INK) => rgb(INK[name]);
const degrees = (a: number) => (a * Math.PI) / 180;
const pale = mixRgb(ink('concrete'), ink('paper'), 0.5), cool = mixRgb(ink('stain'), ink('concrete'), 0.42);
const pink = mixRgb(ink('concrete'), ink('rose'), 0.5), baked = mixRgb(ink('clay'), ink('rose'), 0.42), dark = mixRgb(ink('road'), ink('joint'), 0.25);

/** The pictures, in the order they are dealt, each with the ground that sets it off. */
const DECK = {
  name: { base: pale, over: ink('sand'), angle: 0, long: 372, wide: 155 },
  octopus: { base: cool, over: ink('concrete'), angle: 0, long: 118, wide: 0 },
  racer: { base: pale, over: ink('concrete'), angle: degrees(-14), long: 310, wide: 155 },
  sun: { base: dark, over: ink('roadWorn'), angle: degrees(24), long: 620, wide: 155, deep: true },
  rose: { base: pink, over: ink('concrete'), angle: degrees(-30), long: 248, wide: 124 },
  target: { base: cool, over: ink('stain'), angle: degrees(90), long: 372, wide: 155 },
  snail: { base: baked, over: ink('earth'), angle: degrees(45), long: 124, wide: 62, deep: true },
  circus: { base: cool, over: ink('rose'), angle: degrees(30), long: 146, wide: 0 },
  swallow: { base: pale, over: ink('rose'), angle: degrees(45), long: 310, wide: 155 },
  tortoise: { base: pink, over: ink('sand'), angle: degrees(90), long: 310, wide: 124 },
} satisfies Record<string, Ground>;
export type Card = keyof typeof DECK;
export const CARDS = Object.keys(DECK) as Card[];
export const GROUNDS: readonly Ground[] = Object.values(DECK);

/**
 * Which picture a field gets. Dealt a knight's move apart, so that the same one
 * is always more than three fields away, whichever way you drive.
 */
const deal = (i: number, j: number) => (((i + 3 * j) % 10) + 10) % 10;
export const cardAt = (i: number, j: number) => CARDS[deal(i, j)];
export const groundAt = (x: number, y: number) => GROUNDS[deal(...fieldAt(x, y))];

/** The same 0..1 for the same numbers, here and in the shader. */
export function chance(i: number, j: number, salt: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}

// --- Pieces of ground

/** A turned box by its half sizes or, when `round`, a disc of radius `long`. */
export type Area = { x: number; y: number; angle: number; long: number; wide: number; round?: boolean };
export const disc = (x: number, y: number, radius: number): Area => ({ x, y, angle: 0, long: radius, wide: radius, round: true });
export const areaOf = (ramp: Ramp): Area =>
  (ramp.kind === 'bump' ? disc(ramp.x, ramp.y, ramp.halfWidth) : { x: ramp.x, y: ramp.y, angle: ramp.angle, long: ramp.halfLength, wide: ramp.halfWidth });

/** How far a point is outside an area: 0 anywhere in it. */
export function gapTo(a: Area, x: number, y: number) {
  const dx = x - a.x, dy = y - a.y;
  if (a.round) return Math.max(0, Math.hypot(dx, dy) - a.long);
  const c = Math.cos(a.angle), s = Math.sin(a.angle);
  return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - a.long), Math.max(0, Math.abs(dy * c - dx * s) - a.wide));
}

/** Do two areas come within `gap` of each other? */
export function touching(a: Area, b: Area, gap = 0): boolean {
  if (b.round) return gapTo(a, b.x, b.y) < b.long + gap;
  if (a.round) return gapTo(b, a.x, a.y) < a.long + gap;
  const dx = b.x - a.x, dy = b.y - a.y;
  const turn = b.angle - a.angle, tc = Math.abs(Math.cos(turn)), ts = Math.abs(Math.sin(turn));
  for (const [one, other] of [[a, b], [b, a]]) {
    const c = Math.cos(one.angle), s = Math.sin(one.angle);
    if (Math.abs(dx * c + dy * s) > one.long + gap + other.long * tc + other.wide * ts) return false;
    if (Math.abs(dy * c - dx * s) > one.wide + gap + other.long * ts + other.wide * tc) return false;
  }
  return true;
}

// --- Runways

/** Half the width of the tarmac. */
export const RUNWAY = 160;

/**
 * Two sets of parallel runways. `at` is where the first lies, measured across,
 * and `pitch` how far to the next. Along its length each is cut into runways
 * proper, one every `period` from `start` on, with a `pad` of open tarmac before it.
 */
export const RUNWAYS = [
  { angle: 0, at: 0, pitch: FIELD * 4, start: 1650, period: FIELD * 5, pad: 1750, names: ['09', '27'] },
  { angle: degrees(60), at: -5580 * Math.sin(degrees(60)), pitch: FIELD * 5 * Math.sin(degrees(60)), start: -1900, period: (FIELD * 4) / Math.sin(degrees(60)), pad: 1400, names: ['15', '33'] },
] as const;

/** How far a point is from the nearest edge of a runway: negative on the tarmac. */
export function runwayGap(x: number, y: number) {
  let gap = Infinity;
  for (const { angle, at, pitch } of RUNWAYS) {
    const across = y * Math.cos(angle) - x * Math.sin(angle) - at;
    gap = Math.min(gap, Math.abs(across - Math.round(across / pitch) * pitch) - RUNWAY);
  }
  return gap;
}

/** The jumps in and just round a field. */
export function rampsRound(i: number, j: number, reach = STUNT_CELL) {
  const left = CORNER.x + i * FIELD, top = CORNER.y + j * FIELD;
  return rampsInRect(left - reach, top - reach, left + FIELD + reach, top + FIELD + reach);
}
