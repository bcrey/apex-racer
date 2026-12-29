// The rev counter: one round instrument on the dashboard, painted the way the
// Italian makers did theirs. Dark face, cream figures, a red sector and a
// tapering needle. The figures stand outside the scale and the speed under the
// boss, so the needle never passes over anything that has to be read. The gear
// sits in the boss itself.
//
// It is drawn on its own small canvas every frame, outside React, straight
// from the engine the driver hears.
import { REDLINE_RPM } from '../drivetrain';
import { INK } from '../look';
import { APICE } from '../type/apice';

/** Full scale, in thousands. */
export const DIAL_TOP = 10;
const START = (135 * Math.PI) / 180;
const SWEEP = (270 * Math.PI) / 180;

/** Where the needle points for these revs: radians, clockwise from three o'clock. */
export function needleAngle(rpm: number) {
  return START + (Math.min(DIAL_TOP * 1000, Math.max(0, rpm)) / (DIAL_TOP * 1000)) * SWEEP;
}

export type Needle = { rpm: number; speed: number };

/**
 * A needle has weight: it swings after the engine and quivers a little when it
 * gets there. Stepped in small fixed slices, so it moves the same at any frame rate.
 */
export function swingNeedle(needle: Needle, rpm: number, ms: number) {
  for (let left = Math.min(ms, 100); left > 0; left -= 4) {
    const dt = Math.min(4, left) / 1000;
    needle.speed += ((rpm - needle.rpm) * 1700 - needle.speed * 52) * dt;
    needle.rpm += needle.speed * dt;
  }
}

type Ctx = CanvasRenderingContext2D;
type Dial = { ctx: Ctx; size: number; dpr: number; night: boolean; face: HTMLCanvasElement; needle: Needle; shown: string };
const dials = new WeakMap<HTMLCanvasElement, Dial>();

/** Room round the case for its shadow, as a share of the canvas. */
const CASE = 0.925;

/** Where things go, on a dial with a radius of 100. A small one has half the figures, larger. */
export function dialPlan(size: number) {
  return size < 140
    ? { every: 2, figures: { at: 73, cap: 19 }, scale: { from: 60, whole: 46, half: 52, quarter: 0 }, needle: 58, boss: 23, gear: 21, speed: { font: 53, foot: 67 }, unit: { font: 14, foot: 82 } }
    : { every: 1, figures: { at: 75, cap: 16 }, scale: { from: 62, whole: 49, half: 53.5, quarter: 57.5 }, needle: 60, boss: 20, gear: 18, speed: { font: 48, foot: 64 }, unit: { font: 10.5, foot: 77 } };
}

function disc(c: Ctx, ink: string, x: number, y: number, r: number) {
  c.fillStyle = ink;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

/** Everything on the dial that does not move, with a unit radius of 100 round the centre. */
function paintFace(size: number, dpr: number, night: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.round(size * dpr);
  const c = canvas.getContext('2d')!;
  const scale = (size * dpr * CASE) / 200;
  c.setTransform(scale, 0, 0, scale, 100 * scale, 100 * scale);
  const { every, figures, scale: ring } = dialPlan(size);

  // The case: a turned ring with the sun on its shoulder, in three flat tones
  disc(c, 'rgba(14, 0, 92, 0.5)', 8, 5.5, 100);
  disc(c, night ? '#5a5f86' : INK.concrete, 0, 0, 100);
  c.save();
  c.beginPath();
  c.arc(0, 0, 100, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = night ? '#343b66' : '#8f7f96';
  c.beginPath();
  c.arc(0, 0, 101, 0, Math.PI * 2);
  c.arc(-8, -5, 97, 0, Math.PI * 2, true);
  c.fill();
  c.fillStyle = night ? '#a9aecb' : INK.cream;
  c.beginPath();
  c.arc(0, 0, 101, 0, Math.PI * 2);
  c.arc(5.5, 3.5, 97.5, 0, Math.PI * 2, true);
  c.fill();
  c.restore();

  disc(c, INK.rubber, 0, 0, 91.5);
  disc(c, night ? '#141b38' : INK.navy, 0, 0, 89);

  // The red sector
  c.strokeStyle = INK.vermilion;
  c.lineWidth = ring.from - ring.half;
  c.beginPath();
  c.arc(0, 0, (ring.from + ring.half) / 2, needleAngle(REDLINE_RPM), START + SWEEP);
  c.stroke();

  const ink = night ? INK.mustard : INK.cream;
  c.strokeStyle = ink;
  const parts = ring.quarter ? 4 : 2;
  for (let i = 0; i <= DIAL_TOP * parts; i++) {
    const a = needleAngle((i / parts) * 1000);
    const whole = i % parts === 0, half = i % (parts / 2) === 0;
    c.lineWidth = whole ? (every > 1 ? 5 : 3.6) : half ? (every > 1 ? 3 : 2.2) : 1.4;
    const to = whole ? ring.whole : half ? ring.half : ring.quarter;
    c.beginPath();
    c.moveTo(Math.cos(a) * ring.from, Math.sin(a) * ring.from);
    c.lineTo(Math.cos(a) * to, Math.sin(a) * to);
    c.stroke();
  }

  c.fillStyle = ink;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  // Nothing and full scale go without a figure, which leaves the foot of the dial to the speed
  c.font = `700 ${figures.cap / 0.7}px ${APICE}, sans-serif`;
  for (let n = every; n < DIAL_TOP; n += every) {
    const a = needleAngle(n * 1000);
    c.fillText(String(n), Math.cos(a) * figures.at, Math.sin(a) * figures.at + figures.cap / 2);
  }
  return canvas;
}

function paintNeedle(c: Ctx, angle: number, reach: number, ink: string, dx = 0, dy = 0) {
  c.save();
  c.translate(dx, dy);
  c.rotate(angle);
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(0, -5.4);
  c.lineTo(reach - 5, -1.7);
  c.lineTo(reach, 0);
  c.lineTo(reach - 5, 1.7);
  c.lineTo(0, 5.4);
  c.closePath();
  c.fill();
  c.restore();
}

/** Draws the instrument. Call it every frame; it only repaints when something on it has moved. */
export function drawDial(canvas: HTMLCanvasElement, engine: { rpm: number; gear: number; reverse?: boolean }, mph: number, night: boolean, ms: number) {
  const size = canvas.clientWidth;
  if (size === 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  let dial = dials.get(canvas);
  if (!dial || dial.size !== size || dial.dpr !== dpr || dial.night !== night) {
    const ctx = dial?.ctx ?? canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = canvas.height = Math.round(size * dpr);
    dial = { ctx, size, dpr, night, face: paintFace(size, dpr, night), needle: dial?.needle ?? { rpm: 0, speed: 0 }, shown: '' };
    dials.set(canvas, dial);
  }
  swingNeedle(dial.needle, engine.rpm, ms);
  const angle = needleAngle(dial.needle.rpm);
  const gear = engine.reverse ? 'R' : engine.gear === 0 ? 'N' : String(engine.gear);
  const shown = `${angle.toFixed(3)} ${gear} ${mph}`;
  if (shown === dial.shown) return;
  dial.shown = shown;

  const { ctx: c, face } = dial;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.drawImage(face, 0, 0);
  const scale = (size * dpr * CASE) / 200;
  c.setTransform(scale, 0, 0, scale, 100 * scale, 100 * scale);
  const { needle, boss, gear: cap, speed, unit } = dialPlan(size);

  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = night ? INK.mustard : INK.cream;
  c.font = `700 ${mph > 99 ? speed.font * 0.8 : speed.font}px ${APICE}, sans-serif`;
  c.fillText(String(mph), 0, speed.foot);
  c.font = `700 ${unit.font}px ${APICE}, sans-serif`;
  c.fillText('MPH', 0, unit.foot);

  paintNeedle(c, angle, needle, 'rgba(8, 6, 34, 0.75)', 4, 2.8);
  paintNeedle(c, angle, needle, INK.vermilion);
  // The boss, wearing the gear like a race number
  disc(c, 'rgba(8, 6, 34, 0.75)', 3, 2, boss);
  disc(c, INK.cream, 0, 0, boss);
  c.strokeStyle = INK.navy;
  c.lineWidth = 1.6;
  c.beginPath();
  c.arc(0, 0, boss - 3, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = INK.navy;
  c.font = `700 ${cap / 0.7}px ${APICE}, sans-serif`;
  c.fillText(gear, 0, cap / 2);
}
