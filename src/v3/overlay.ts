// The few things V3 still draws flat, on the 2D canvas over the scene: name
// tags and the paper thrown for a record.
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
