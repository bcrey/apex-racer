// The few things V3 still draws flat, on the 2D canvas over the scene: name
// tags, a word for a great drift, and the paper thrown for a record.
import { INK, liveryFor } from './look';
import { APICE } from './type/apice';

export type PaperBit = { x: number; y: number; rotation: number; life: number; size: number; color: string };

const PAPER = [INK.vermilion, INK.mustard, INK.cream, INK.teal, INK.coral, INK.turquoise, INK.navy];

/** A pennant over another driver's car: their initials on paper, underlined in their paint. */
export function drawTag(ctx: CanvasRenderingContext2D, x: number, y: number, initials: string, color: string) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.font = `700 14px ${APICE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const w = Math.max(40, Math.ceil(ctx.measureText(initials).width) + 18);
  const card = (dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + dx, -30 + dy);
    ctx.lineTo(w / 2 + dx, -30 + dy);
    ctx.lineTo(w / 2 + dx, -8 + dy);
    ctx.lineTo(5 + dx, -8 + dy);
    ctx.lineTo(dx, dy);
    ctx.lineTo(-5 + dx, -8 + dy);
    ctx.lineTo(-w / 2 + dx, -8 + dy);
    ctx.closePath();
    ctx.fill();
  };
  ctx.fillStyle = 'rgba(44, 36, 56, 0.45)';
  card(2, 2.5);
  ctx.fillStyle = INK.cream;
  card(0, 0);
  ctx.fillStyle = liveryFor(color).body;
  ctx.fillRect(-w / 2, -11, w, 3);
  ctx.fillStyle = INK.navy;
  ctx.fillText(initials, 0, -15.5);
  ctx.restore();
}

/** How long a word stays beside the car, and how long it takes to be left behind, in ms. */
const SAID = 480, GONE = 420;
/** This much room is left round the middle of the car, in pixels. */
const CLEAR = 34;

export type Shout = {
  text: string;
  /** Since it was shouted, in ms. */
  age: number;
  /** The outside of the bend, and the way the car went out of it, on screen. */
  out: { x: number; y: number };
  way: { x: number; y: number };
};

/** A word for a great drift, lettered like the title: it springs up beside the car and is left behind. False once it is over. */
export function drawShout(ctx: CanvasRenderingContext2D, shout: Shout, car: { x: number; y: number; scale: number }, screen: { width: number; height: number }, night: boolean, still: boolean) {
  const { text, age, out, way } = shout;
  const late = Math.max(0, (age - SAID) / GONE);
  if (late >= 1) return false;
  const size = Math.max(27, Math.min(46, Math.min(screen.width, screen.height) * 0.054));
  ctx.save();
  ctx.font = `700 ${size}px ${APICE}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const half = ctx.measureText(text).width / 2;
  // A car seen from close by takes up more of the screen
  const clear = CLEAR * Math.max(1, car.scale / 2);
  // Next to the car whichever way it points, and never off the edge while it is being read
  const from = clear + Math.abs(out.x) * half + Math.abs(out.y) * size;
  const x = Math.min(screen.width - half - 8, Math.max(half + 8, car.x + out.x * from));
  let y = car.y + out.y * from;
  // No room at that side: then behind it
  if (Math.abs(x - car.x) < half + clear * 0.7 && Math.abs(y - car.y) < clear + size * 0.5) y = car.y - Math.sign(way.y) * (clear + size);
  const left = still ? 0 : late * late * 420;
  ctx.translate(x - way.x * left, y - way.y * left);
  ctx.rotate(-0.085);
  const born = Math.min(1, age / 130);
  const spring = still ? 1 : 0.55 + 0.45 * born + 0.22 * Math.sin(born * Math.PI);
  ctx.scale(spring, spring);
  ctx.globalAlpha = Math.min(1, (1 - late) * 2.5);
  ctx.fillStyle = night ? '#0c1024' : INK.navy;
  const deep = Math.ceil(size * 0.11);
  for (let i = deep; i > 0; i--) ctx.fillText(text, i * 0.9, i);
  ctx.fillStyle = night ? INK.mustard : INK.cream;
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return true;
}

/** Torn paper in the poster's inks, catching the light as it turns over. */
export function drawPaper(ctx: CanvasRenderingContext2D, bits: readonly PaperBit[]) {
  bits.forEach((bit, i) => {
    const flip = Math.cos(bit.rotation * 1.7 + i);
    ctx.save();
    ctx.translate(bit.x, bit.y);
    ctx.rotate(bit.rotation * 0.5 + i);
    ctx.scale(1, Math.max(0.12, Math.abs(flip)));
    ctx.globalAlpha = Math.min(1, bit.life / 12);
    ctx.fillStyle = PAPER[i % PAPER.length];
    ctx.fillRect(-bit.size * 0.55, -bit.size * 0.36, bit.size * 1.1, bit.size * 0.72);
    if (flip < 0) {
      ctx.fillStyle = 'rgba(70, 52, 110, 0.34)';
      ctx.fillRect(-bit.size * 0.55, -bit.size * 0.36, bit.size * 1.1, bit.size * 0.72);
    }
    ctx.restore();
  });
}
