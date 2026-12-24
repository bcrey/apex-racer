// What the station's painters carry with them: an alphabet, the numbers, and
// the pieces their pictures are made of. One sheet of masks, white where the
// paint goes; size, ink and place are chosen on the ground.
import type { GL } from './gl';
import { letter, setWord, swallow } from './signs';

type Ctx = CanvasRenderingContext2D;

const WHITE = '#ffffff', BLACK = '#000000';
const WIDTH = 2048, HEIGHT = 1536, GUTTER = 10;
const TURN = Math.PI * 2;

const fill = (c: Ctx, ink: string, draw: (c: Ctx) => void) => {
  c.fillStyle = ink;
  c.beginPath();
  draw(c);
  c.fill();
};
const stroke = (c: Ctx, ink: string, width: number, draw: (c: Ctx) => void) => {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.lineJoin = c.lineCap = 'round';
  c.beginPath();
  draw(c);
  c.stroke();
};
const dot = (c: Ctx, ink: string, x: number, y: number, r: number) => fill(c, ink, (p) => p.arc(x, y, r, 0, TURN));

/** One arm of the octopus, from its shoulder at 0,0 to the right. `heading` steers it along its length. */
function arm(c: Ctx, heading: (t: number) => number, side: number) {
  const steps = 200, length = 420;
  const spine: { x: number; y: number; nx: number; ny: number; half: number }[] = [];
  let x = 0, y = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = heading(t);
    spine.push({ x, y, nx: -Math.sin(a), ny: Math.cos(a), half: 21 - 16 * t ** 0.72 });
    x += (Math.cos(a) * length) / steps;
    y += (Math.sin(a) * length) / steps;
  }
  fill(c, WHITE, (p) => {
    for (const s of spine) p.lineTo(s.x - s.nx * s.half, s.y - s.ny * s.half);
    for (const s of [...spine].reverse()) p.lineTo(s.x + s.nx * s.half, s.y + s.ny * s.half);
  });
  dot(c, WHITE, x, y, spine[steps].half);
  // Suckers down the inside
  for (let at = 0.07; at < 0.9;) {
    const s = spine[Math.round(at * steps)];
    dot(c, BLACK, s.x + s.nx * s.half * 0.42 * side, s.y + s.ny * s.half * 0.42 * side, s.half * 0.27);
    at += (s.half * 1.5) / length;
  }
}

/** How far an arm has rolled itself up, once it starts to. */
const curl = (t: number, from: number, turn: number, tight: number) => (t > from ? turn * ((t - from) / (1 - from)) ** tight : 0);

/** Seen from above, half way through a step, with a hole for the shell. */
function tortoise(c: Ctx) {
  const leg = (x: number, y: number, turn: number, long: number, wide: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    fill(c, WHITE, (p) => { p.moveTo(-30, -wide * 0.4); p.bezierCurveTo(10, -wide * 0.62, long * 0.7, -wide * 0.62, long, -wide * 0.4); p.bezierCurveTo(long + 12, -wide * 0.1, long + 12, wide * 0.2, long, wide * 0.44); p.bezierCurveTo(long * 0.6, wide * 0.5, 10, wide * 0.5, -30, wide * 0.5); });
    // Toes
    for (const k of [-0.22, 0.1]) stroke(c, BLACK, 5, (p) => { p.moveTo(long - 15, wide * k); p.lineTo(long + 14, wide * k * 1.15); });
    c.restore();
  };
  leg(62, -84, -0.62, 72, 62);
  leg(66, 80, 1.08, 66, 62);
  leg(-68, -80, -2.18, 60, 56);
  leg(-64, 82, 2.62, 62, 56);
  fill(c, WHITE, (p) => { p.moveTo(-90, -17); p.quadraticCurveTo(-140, -8, -176, 10); p.quadraticCurveTo(-134, 18, -90, 19); });
  fill(c, WHITE, (p) => {
    p.moveTo(84, -31);
    p.bezierCurveTo(118, -26, 128, -38, 158, -37);
    p.bezierCurveTo(196, -35, 218, -17, 220, 1);
    p.bezierCurveTo(218, 20, 196, 37, 158, 38);
    p.bezierCurveTo(128, 39, 118, 27, 84, 32);
  });
  for (const s of [-1, 1]) dot(c, BLACK, 178, s * 20 + 1, 7);
  stroke(c, BLACK, 4, (p) => { p.moveTo(205, -13); p.quadraticCurveTo(211, 1, 205, 14); });
  dot(c, BLACK, 0, 0, 108);
}

/** From the side, at full stretch, with a hole for the shell. */
function snail(c: Ctx) {
  fill(c, WHITE, (p) => {
    p.moveTo(-236, 134);
    p.bezierCurveTo(-186, 112, -146, 98, -104, 78);
    p.lineTo(96, 78);
    p.bezierCurveTo(128, 72, 122, 12, 140, -22);
    p.bezierCurveTo(156, -52, 210, -56, 226, -20);
    p.bezierCurveTo(240, 14, 214, 40, 206, 66);
    p.bezierCurveTo(198, 98, 194, 134, 160, 134);
  });
  stroke(c, WHITE, 13, (p) => { p.moveTo(166, -34); p.quadraticCurveTo(160, -80, 142, -108); p.moveTo(204, -36); p.quadraticCurveTo(216, -78, 236, -100); });
  dot(c, WHITE, 140, -112, 14);
  dot(c, WHITE, 240, -106, 14);
  stroke(c, BLACK, 7, (p) => { p.moveTo(222, 8); p.quadraticCurveTo(204, 18, 190, 8); });
  dot(c, BLACK, 0, 0, 108);
}

/** The racing seaplane of the Schneider years, nose to the right. The kicker is her wing, so she comes in two pieces. */
function racer(c: Ctx) {
  const both = (draw: (side: number) => void) => { draw(-1); draw(1); };
  // Hull and tailplane
  fill(c, WHITE, (p) => { p.moveTo(-90, -29); p.bezierCurveTo(-190, -26, -290, -14, -392, -5); p.lineTo(-392, 5); p.bezierCurveTo(-290, 14, -190, 26, -90, 29); });
  fill(c, WHITE, (p) => { p.moveTo(-292, 0); p.quadraticCurveTo(-306, -92, -340, -110); p.quadraticCurveTo(-374, -112, -372, -76); p.lineTo(-360, 0); p.lineTo(-372, 76); p.quadraticCurveTo(-374, 112, -340, 110); p.quadraticCurveTo(-306, 92, -292, 0); });
  // Two bands round her tail, and the headrest
  for (const x of [-226, -256]) fill(c, BLACK, (p) => p.rect(x - 7, -40, 14, 80));
  fill(c, BLACK, (p) => { p.moveTo(-104, -7); p.quadraticCurveTo(-150, -9, -190, 0); p.quadraticCurveTo(-150, 9, -104, 7); });
  // Nose, spinner, propeller
  fill(c, WHITE, (p) => { p.moveTo(90, -30); p.bezierCurveTo(140, -30, 176, -24, 204, -17); p.lineTo(204, 17); p.bezierCurveTo(176, 24, 140, 30, 90, 30); });
  fill(c, WHITE, (p) => { p.moveTo(222, -14); p.quadraticCurveTo(250, -9, 260, 0); p.quadraticCurveTo(250, 9, 222, 14); });
  fill(c, WHITE, (p) => { p.moveTo(209, 0); p.quadraticCurveTo(202, -60, 211, -102); p.quadraticCurveTo(222, -60, 218, 0); p.quadraticCurveTo(222, 60, 211, 102); p.quadraticCurveTo(202, 60, 209, 0); });
  both((s) => {
    for (const k of [106, 134, 162]) stroke(c, BLACK, 5, (p) => { p.moveTo(k, s * 13); p.lineTo(k + 13, s * 13); });
    // Floats, fore and aft of the wing
    fill(c, WHITE, (p) => { p.moveTo(90, s * 104); p.lineTo(182, s * 107); p.quadraticCurveTo(226, s * 116, 236, s * 127); p.quadraticCurveTo(226, s * 138, 182, s * 147); p.lineTo(90, s * 150); });
    fill(c, WHITE, (p) => { p.moveTo(-90, s * 106); p.quadraticCurveTo(-200, s * 112, -246, s * 127); p.quadraticCurveTo(-200, s * 142, -90, s * 148); });
    stroke(c, BLACK, 5, (p) => { p.moveTo(104, s * 127); p.lineTo(204, s * 127); p.moveTo(-104, s * 127); p.lineTo(-206, s * 127); });
  });
}

type Piece = {
  /** Left, top, right and bottom of what is drawn, in its own units. */
  box: readonly [number, number, number, number];
  /** Pixels to the unit. */
  fine: number;
  draw: (c: Ctx) => void;
};
const star = (c: Ctx) => fill(c, WHITE, (p) => {
  for (let i = 0; i < 10; i++) p.lineTo(Math.sin((i / 10) * TURN) * (i % 2 ? 40 : 100), -Math.cos((i / 10) * TURN) * (i % 2 ? 40 : 100));
});
const PIECES = {
  arm: { box: [0, -24, 250, 92], fine: 2.2, draw: (c) => arm(c, (t) => 0.55 * Math.sin(t * 5) - curl(t, 0.4, 8.6, 1.9), -1) },
  reach: { box: [0, -24, 302, 92], fine: 2.2, draw: (c) => arm(c, (t) => 0.7 * Math.sin(t * 7.4) + curl(t, 0.62, 5, 1.4), 1) },
  tortoise: { box: [-180, -168, 226, 168], fine: 1.35, draw: tortoise },
  snail: { box: [-240, -130, 258, 138], fine: 1.35, draw: snail },
  racer: { box: [-396, -156, 264, 156], fine: 1.1, draw: racer },
  swallow: { box: [-76, -54, 56, 64], fine: 4.2, draw: (c) => { swallow(c, WHITE, BLACK); dot(c, BLACK, 33, -18.5, 2.6); } },
  /** Half a point of a wind rose: its tip up, its shoulder to the right. */
  point: { box: [0, -100, 40, 0], fine: 2.4, draw: (c) => fill(c, WHITE, (p) => { p.moveTo(0, 0); p.lineTo(0, -99); p.lineTo(39, -36); }) },
  ray: { box: [0, -20, 100, 20], fine: 2.4, draw: (c) => fill(c, WHITE, (p) => { p.moveTo(0, -19); p.quadraticCurveTo(46, -9, 99, 0); p.quadraticCurveTo(46, 9, 0, 19); }) },
  flame: { box: [0, -22, 100, 22], fine: 2.4, draw: (c) => fill(c, WHITE, (p) => { p.moveTo(0, -17); p.bezierCurveTo(30, -34, 58, 14, 99, 4); p.bezierCurveTo(60, 34, 28, -8, 0, 17); }) },
  star: { box: [-100, -100, 100, 100], fine: 0.7, draw: star },
  arrow: { box: [-120, -66, 120, 66], fine: 1.4, draw: (c) => fill(c, WHITE, (p) => { p.moveTo(119, 0); p.lineTo(18, -65); p.lineTo(18, -25); p.lineTo(-119, -25); p.lineTo(-119, 25); p.lineTo(18, 25); p.lineTo(18, 65); }) },
  head: { box: [0, -100, 110, 100], fine: 1.4, draw: (c) => fill(c, WHITE, (p) => { p.moveTo(0, -99); p.lineTo(109, 0); p.lineTo(0, 99); }) },
} satisfies Record<string, Piece>;
export type PieceId = keyof typeof PIECES;

const ALPHABET = 'ABCDEFGIKLMNOPRSTUVZ0123456789';
/** Pixels in the height of a capital. */
const CAP = 150;

/** Where a stencil is on the sheet, 0 to 1, and the box it was drawn in. For letters a capital is 1 high. */
export type Stencil = { u0: number; v0: number; u1: number; v1: number; box: readonly [number, number, number, number] };
export type Stencils = {
  piece(id: PieceId): Stencil;
  glyph(char: string): Stencil;
  /** Where each letter of a word starts and how long the word is, for capitals 1 high. */
  set(word: string): { starts: number[]; width: number };
};

/** Paints the sheet, and works out what is where on it. */
export function paintSheet(): { canvas: HTMLCanvasElement; stencils: Stencils } {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d')!;
  c.fillStyle = BLACK;
  c.fillRect(0, 0, WIDTH, HEIGHT);

  const words = new Map<string, { starts: number[]; width: number }>();
  const set = (word: string) => {
    let known = words.get(word);
    if (!known) words.set(word, known = setWord(c, word, { cap: 1, ink: WHITE }));
    return known;
  };
  const drawn = new Map<string, Stencil>();
  const entries: [string, Piece][] = [
    ...Object.entries(PIECES),
    // Round letters stand a little proud of the line, and slanted ones of their own width
    ...[...ALPHABET].map((char): [string, Piece] => [char, { box: [-0.03, -1.04, set(char).width + 0.03, 0.04], fine: CAP, draw: (into) => { letter(into, char, 0, 0, { cap: 1, ink: WHITE }); } }]),
  ];
  const rows: { x: number; y: number; height: number }[] = [];
  let bottom = 0;
  const size = ({ box, fine }: Piece) => [Math.ceil((box[2] - box[0]) * fine), Math.ceil((box[3] - box[1]) * fine)];
  for (const [id, piece] of entries.sort((a, b) => size(b[1])[1] - size(a[1])[1] || size(b[1])[0] - size(a[1])[0])) {
    const [width, height] = size(piece);
    let row = rows.find((r) => r.height >= height + GUTTER * 2 && r.x + width + GUTTER * 2 <= WIDTH);
    if (!row) {
      rows.push(row = { x: 0, y: bottom, height: height + GUTTER * 2 });
      bottom += row.height;
      if (bottom > HEIGHT) throw new Error(`No room left on the stencil sheet for "${id}"`);
    }
    const x = row.x + GUTTER, y = row.y + GUTTER;
    row.x += width + GUTTER * 2;
    c.save();
    c.beginPath();
    c.rect(x, y, width, height);
    c.clip();
    c.translate(x, y);
    c.scale(piece.fine, piece.fine);
    c.translate(-piece.box[0], -piece.box[1]);
    piece.draw(c);
    c.restore();
    drawn.set(id, { u0: x / WIDTH, v0: y / HEIGHT, u1: (x + width) / WIDTH, v1: (y + height) / HEIGHT, box: piece.box });
  }
  return { canvas, stencils: { piece: (id) => drawn.get(id)!, glyph: (char) => drawn.get(char)!, set } };
}

/** The sheet as the GPU reads it: a single channel. */
export function cutStencils(gl: GL): { texture: WebGLTexture; stencils: Stencils } {
  const { canvas, stencils } = paintSheet();
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return { texture, stencils };
}
