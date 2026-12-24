// The map of Capo Apice, issued as a postage stamp: the headland, the sea, the
// circuit and the line, and whoever is out on it. The land comes from the same
// plan the world is built from, so the two always agree.
import { HALF_TRACK_WIDTH, START_FINISH_X, START_FINISH_Y, trackPoints, type Point } from '../../track';
import { capoGround } from '../capo';
import type { Layer } from '../ground';
import { INK, liveryFor } from '../look';
import { APICE } from '../type/apice';

type Ctx = CanvasRenderingContext2D;

/** The stamp as printed, 150 wide, and the room its shadow takes. */
const WIDTH = 150;
const SHADOW = { x: 6, y: 4 };
const PICTURE = { left: 8, top: 8, width: 134, height: 149 };
/** Narrower than this on screen, in CSS pixels, it goes without its line of type, which nobody could read. */
const SMALL = 84;
/** The part of the world in the picture. The circuit nearly fills it. */
const VIEW = { left: -1690, top: -450, scale: PICTURE.height / 4900 };
const TEETH = 7.5;

const LAND: Partial<Record<Layer, string>> = {
  sand: INK.sand, straw: INK.straw, soil: INK.earth, garden: INK.meadow, wood: INK.scrub, paved: INK.concrete,
};

const toX = (x: number) => PICTURE.left + (x - VIEW.left) * VIEW.scale;
const toY = (y: number) => PICTURE.top + (y - VIEW.top) * VIEW.scale;

function outline(c: Ctx, points: readonly Point[], close = true) {
  c.beginPath();
  points.forEach((p, i) => (i ? c.lineTo(toX(p.x), toY(p.y)) : c.moveTo(toX(p.x), toY(p.y))));
  if (close) c.closePath();
}

/** The paper, with the bites a sheet of stamps leaves along each edge. */
function stampShape(c: Ctx, height: number) {
  c.beginPath();
  c.rect(0, 0, WIDTH, height);
  const across = Math.round(WIDTH / TEETH), down = Math.round(height / TEETH);
  const bite = (x: number, y: number) => { c.moveTo(x + 2.5, y); c.arc(x, y, 2.5, 0, Math.PI * 2, true); };
  for (let i = 0; i <= across; i++) { bite((i / across) * WIDTH, 0); bite((i / across) * WIDTH, height); }
  for (let i = 1; i < down; i++) { bite(0, (i / down) * height); bite(WIDTH, (i / down) * height); }
}

function paintStamp(line: readonly Point[], width: number, dpr: number, night: boolean) {
  const canvas = document.createElement('canvas');
  const small = width < SMALL, height = small ? 165 : 182;
  const scale = (width * dpr) / (WIDTH + SHADOW.x);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round((height + SHADOW.y) * scale);
  const c = canvas.getContext('2d')!;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.lineJoin = 'round';
  c.lineCap = 'round';

  c.fillStyle = 'rgba(14, 0, 92, 0.5)';
  c.save();
  c.translate(5, 3.4);
  stampShape(c, height);
  c.fill('evenodd');
  c.restore();
  // The shadow must not show through the bites
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.rect(0, 0, WIDTH, height);
  c.fill();
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = INK.cream;
  c.save();
  stampShape(c, height);
  c.clip('evenodd');
  c.fillRect(0, 0, WIDTH, height);
  c.restore();

  c.save();
  c.beginPath();
  c.rect(PICTURE.left, PICTURE.top, PICTURE.width, PICTURE.height);
  c.clip();
  c.fillStyle = INK.sea;
  c.fillRect(0, 0, WIDTH, height);
  const shapes = capoGround();
  const coast = shapes.filter((shape) => shape.layer === 'land');
  for (const [ink, wide] of [[INK.turquoise, 9], [INK.cream, 2.6]] as const) {
    c.strokeStyle = ink;
    c.lineWidth = wide;
    for (const { points } of coast) { outline(c, points); c.stroke(); }
  }
  c.fillStyle = INK.grass;
  for (const { points } of coast) { outline(c, points); c.fill(); }
  for (const { layer, points, width: stroke } of shapes) {
    const ink = LAND[layer];
    if (!ink || stroke) continue;
    c.fillStyle = ink;
    outline(c, points);
    c.fill();
  }
  if (night) {
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = '#56609c';
    c.fillRect(0, 0, WIDTH, height);
    c.globalCompositeOperation = 'source-over';
  }

  // The circuit, cased in navy the way a road atlas does it
  outline(c, trackPoints);
  c.strokeStyle = INK.navy;
  c.lineWidth = HALF_TRACK_WIDTH * 2 * VIEW.scale + 2.6;
  c.stroke();
  c.strokeStyle = night ? '#f3d38c' : INK.cream;
  c.lineWidth = HALF_TRACK_WIDTH * 2 * VIEW.scale - 0.6;
  c.stroke();
  outline(c, line);
  c.strokeStyle = INK.coral;
  c.lineWidth = 0.9;
  c.stroke();

  // Start and finish: a chequered bar across the road
  const x = toX(START_FINISH_X), y = toY(START_FINISH_Y), half = HALF_TRACK_WIDTH * VIEW.scale + 1.2, square = (half * 2) / 6;
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 2; k++) {
      c.fillStyle = (i + k) % 2 ? INK.cream : INK.navy;
      c.fillRect(x + (k - 1) * square, y - half + i * square, square, square);
    }
  }
  c.restore();
  if (small) return canvas;

  c.fillStyle = INK.navy;
  c.textBaseline = 'alphabetic';
  c.font = `700 13px ${APICE}, sans-serif`;
  c.textAlign = 'left';
  c.fillText('CAPO APICE', PICTURE.left, 171.5);
  c.fillStyle = INK.vermilion;
  c.textAlign = 'right';
  c.fillText('L.56', PICTURE.left + PICTURE.width, 171.5);
  return canvas;
}

export type OnMap = { x: number; y: number; color: string };
type Stamp = { ctx: Ctx; width: number; dpr: number; night: boolean; base: HTMLCanvasElement };
const stamps = new WeakMap<HTMLCanvasElement, Stamp>();

/** Draws the map with everyone on it. `line` is the quick way round. */
export function drawMap(canvas: HTMLCanvasElement, line: readonly Point[], you: OnMap & { angle: number }, others: Iterable<OnMap>, ghost: Point | null, night: boolean) {
  const width = canvas.clientWidth;
  if (width === 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  let stamp = stamps.get(canvas);
  if (!stamp || stamp.width !== width || stamp.dpr !== dpr || stamp.night !== night) {
    const ctx = stamp?.ctx ?? canvas.getContext('2d');
    if (!ctx) return;
    const base = paintStamp(line, width, dpr, night);
    canvas.width = base.width;
    canvas.height = base.height;
    stamp = { ctx, width, dpr, night, base };
    stamps.set(canvas, stamp);
  }
  const { ctx: c, base } = stamp;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.drawImage(base, 0, 0);
  const scale = (width * dpr) / (WIDTH + SHADOW.x);
  c.setTransform(scale, 0, 0, scale, 0, 0);
  // Markers keep their size on a small screen
  const k = Math.max(1, 122 / width);

  if (ghost) {
    c.strokeStyle = INK.navy;
    c.lineWidth = 1.5 * k;
    c.fillStyle = INK.cream;
    c.beginPath();
    c.arc(toX(ghost.x), toY(ghost.y), 3.4 * k, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  for (const other of others) {
    c.fillStyle = INK.navy;
    c.beginPath();
    c.arc(toX(other.x), toY(other.y), 4.6 * k, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = liveryFor(other.color).body;
    c.beginPath();
    c.arc(toX(other.x), toY(other.y), 3.1 * k, 0, Math.PI * 2);
    c.fill();
  }
  c.translate(toX(you.x), toY(you.y));
  c.rotate(you.angle);
  c.scale(k, k);
  c.beginPath();
  c.moveTo(8.5, 0);
  c.lineTo(-5.5, -6);
  c.lineTo(-3, 0);
  c.lineTo(-5.5, 6);
  c.closePath();
  c.lineJoin = 'round';
  c.lineWidth = 3.4;
  c.strokeStyle = INK.navy;
  c.stroke();
  c.fillStyle = liveryFor(you.color).body;
  c.fill();
}
