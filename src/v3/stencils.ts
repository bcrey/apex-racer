// Everything painted flat on the old seaplane station: the names, the numbers,
// the wind rose, the outline a flying boat was parked on. One sheet of masks,
// white where the paint goes; the ink is chosen where it is used.
import type { GL } from './gl';
import { letter, setWord, swallow } from './signs';

type Ctx = CanvasRenderingContext2D;

const WORDS = {
  idroscalo: 'IDROSCALO', capo: 'CAPO APICE', circo: 'CIRCO VOLANTE', volare: 'VOLARE', coraggio: 'CORAGGIO',
  decollo: 'DECOLLO', piano: 'PIANO', ciao: 'CIAO', salto: 'SALTO',
} as const;
export type Word = keyof typeof WORDS;
type Picture = 'rose' | 'plane' | 'swallow' | 'manhole' | 'drain' | 'arrow' | 'ring' | 'sun';
export type StencilId = Word | Picture | `n${number}`;

/** Where a stencil is on the sheet, 0 to 1. `aspect` is width over height. */
export type Stencil = { u0: number; v0: number; u1: number; v1: number; aspect: number };
export type StencilSheet = { texture: WebGLTexture; stencils: Record<StencilId, Stencil> };

const WHITE = '#ffffff', BLACK = '#000000';
const WIDTH = 2048, HEIGHT = 1536, GUTTER = 10;
const TURN = Math.PI * 2;

const fill = (c: Ctx, ink: string, draw: (c: Ctx) => void, rule: CanvasFillRule = 'nonzero') => {
  c.fillStyle = ink;
  c.beginPath();
  draw(c);
  c.fill(rule);
};
const stroke = (c: Ctx, ink: string, width: number, draw: (c: Ctx) => void) => {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.beginPath();
  draw(c);
  c.stroke();
};
const at = (angle: number, r: number): [number, number] => [Math.sin(angle) * r, -Math.cos(angle) * r];

/** The winds, clockwise from the north, as every Italian harbour has them. */
const WINDS = ['T', 'G', 'L', 'S', 'O', 'L', 'P', 'M'];

function rose(c: Ctx) {
  stroke(c, WHITE, 9, (p) => p.arc(0, 0, 494, 0, TURN));
  stroke(c, WHITE, 5, (p) => p.arc(0, 0, 376, 0, TURN));
  for (let i = 0; i < 72; i++) {
    if (i % 9 === 0) continue;
    stroke(c, WHITE, i % 3 === 0 ? 7 : 4, (p) => { p.moveTo(...at((i / 72) * TURN, 376)); p.lineTo(...at((i / 72) * TURN, i % 3 === 0 ? 420 : 400)); });
  }
  WINDS.forEach((wind, i) => {
    c.save();
    c.rotate((i / 8) * TURN);
    letter(c, wind, 0, -404, { cap: 62, ink: WHITE, align: 'center' });
    c.restore();
  });
  // Points drawn the old way: one half solid, the other only outlined
  const point = (angle: number, long: number, waist: number) => {
    const tip = at(angle, long), left = at(angle - TURN / 16, waist), right = at(angle + TURN / 16, waist);
    fill(c, BLACK, (p) => { p.moveTo(0, 0); p.lineTo(...left); p.lineTo(...tip); p.lineTo(...right); });
    fill(c, WHITE, (p) => { p.moveTo(0, 0); p.lineTo(...tip); p.lineTo(...right); });
    stroke(c, WHITE, 6, (p) => { p.moveTo(0, 0); p.lineTo(...left); p.lineTo(...tip); p.closePath(); });
  };
  c.lineJoin = 'miter';
  for (let i = 0; i < 8; i++) point(((i + 0.5) / 8) * TURN, 210, 92);
  for (let i = 1; i < 8; i += 2) point((i / 8) * TURN, 290, 104);
  for (let i = 0; i < 8; i += 2) point((i / 8) * TURN, 366, 112);
  fill(c, BLACK, (p) => p.arc(0, 0, 34, 0, TURN));
  stroke(c, WHITE, 9, (p) => p.arc(0, 0, 34, 0, TURN));
}

/** The flying boat's stand: her plan view, nose north, registration on the wing. */
function plane(c: Ctx) {
  const both = (draw: (side: number) => void) => { draw(-1); draw(1); };
  // Wing, tail and hull
  fill(c, WHITE, (p) => {
    p.moveTo(-480, -118); p.quadraticCurveTo(-500, -60, -470, 4); p.lineTo(-60, 34); p.lineTo(60, 34); p.lineTo(470, 4); p.quadraticCurveTo(500, -60, 480, -118);
    p.lineTo(60, -150); p.lineTo(-60, -150);
  });
  fill(c, WHITE, (p) => { p.moveTo(-176, 352); p.quadraticCurveTo(-188, 392, -168, 420); p.lineTo(168, 420); p.quadraticCurveTo(188, 392, 176, 352); p.lineTo(0, 334); });
  fill(c, WHITE, (p) => {
    p.moveTo(0, -470);
    p.bezierCurveTo(44, -440, 62, -330, 62, -210);
    p.bezierCurveTo(62, 20, 40, 230, 14, 480);
    p.lineTo(-14, 480);
    p.bezierCurveTo(-40, 230, -62, 20, -62, -210);
    p.bezierCurveTo(-62, -330, -44, -440, 0, -470);
  });
  both((s) => {
    // Engines, propellers, wing floats
    fill(c, WHITE, (p) => p.roundRect(s * 150 - 27, -214, 54, 190, 24));
    stroke(c, WHITE, 11, (p) => { p.moveTo(s * 150 - 74, -226); p.lineTo(s * 150 + 74, -226); });
    fill(c, WHITE, (p) => p.ellipse(s * 392, -60, 25, 98, 0, 0, TURN));
    stroke(c, BLACK, 7, (p) => p.roundRect(s * 150 - 27, -214, 54, 190, 24));
    stroke(c, BLACK, 7, (p) => p.ellipse(s * 392, -60, 25, 98, 0, 0, TURN));
  });
  stroke(c, BLACK, 7, (p) => { p.moveTo(-62, -148); p.lineTo(-62, 30); p.moveTo(62, -148); p.lineTo(62, 30); });
  // Cockpit glass and the registration
  fill(c, BLACK, (p) => { p.moveTo(-34, -262); p.quadraticCurveTo(0, -300, 34, -262); p.lineTo(28, -226); p.lineTo(-28, -226); });
  letter(c, 'I-A', -272, -32, { cap: 62, ink: BLACK, align: 'center' });
  letter(c, 'PEX', 272, -32, { cap: 62, ink: BLACK, align: 'center' });
}

function manhole(c: Ctx) {
  fill(c, WHITE, (p) => p.arc(0, 0, 480, 0, TURN));
  stroke(c, BLACK, 34, (p) => p.arc(0, 0, 400, 0, TURN));
  c.save();
  c.beginPath();
  c.arc(0, 0, 350, 0, TURN);
  c.clip();
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
    if ((x + y) % 2 === 0) fill(c, BLACK, (p) => p.rect(x * 74 - 27, y * 74 - 27, 54, 54));
  }
  c.restore();
}

function drain(c: Ctx) {
  stroke(c, WHITE, 60, (p) => p.rect(-1960, -440, 3920, 880));
  for (let i = -9; i <= 9; i++) fill(c, WHITE, (p) => p.roundRect(i * 200 - 58, -330, 116, 660, 50));
}

const arrow = (c: Ctx) => fill(c, WHITE, (p) => {
  p.moveTo(490, 0); p.lineTo(130, -300); p.lineTo(130, -110); p.lineTo(-490, -110); p.lineTo(-490, 110); p.lineTo(130, 110); p.lineTo(130, 300);
});

/** An iron ring in a round plate, to tie a flying boat down to. */
function ring(c: Ctx) {
  fill(c, WHITE, (p) => p.arc(0, 0, 330, 0, TURN));
  stroke(c, BLACK, 46, (p) => p.arc(120, 0, 200, 0, TURN));
  for (let i = 0; i < 4; i++) fill(c, BLACK, (p) => { const [x, y] = at((i / 4 + 0.125) * TURN, 262); p.arc(x, y, 30, 0, TURN); });
}

function sun(c: Ctx) {
  fill(c, WHITE, (p) => p.arc(0, 0, 214, 0, TURN));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TURN, long = i % 2 ? 400 : 490;
    fill(c, WHITE, (p) => { p.moveTo(...at(a - 0.115, 256)); p.lineTo(...at(a, long)); p.lineTo(...at(a + 0.115, 256)); });
  }
}

type Entry = { id: StencilId; width: number; height: number; draw: (c: Ctx) => void };

/** Paints the sheet and hands it to the GPU as a single channel. */
export function cutStencils(gl: GL): StencilSheet {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d')!;
  c.fillStyle = BLACK;
  c.fillRect(0, 0, WIDTH, HEIGHT);

  const picture = (id: Picture, width: number, height: number, draw: (c: Ctx) => void, space = 1000): Entry => ({
    id, width, height, draw: (into) => { into.translate(width / 2, height / 2); into.scale(height / space, height / space); draw(into); },
  });
  const word = (id: StencilId, text: string, cap: number): Entry => {
    const style = { cap, ink: WHITE };
    // Round letters stand a little proud of the line
    return { id, width: Math.ceil(setWord(c, text, style).width) + 4, height: Math.round(cap * 1.05), draw: (into) => { letter(into, text, 2, cap * 1.025, style); } };
  };
  const entries: Entry[] = [
    picture('rose', 560, 560, rose), picture('plane', 560, 560, plane), picture('sun', 220, 220, sun),
    picture('swallow', 330, 290, (into) => { into.translate(10, -5); swallow(into, WHITE, BLACK); }, 130),
    picture('manhole', 128, 128, manhole), picture('ring', 96, 96, ring), picture('arrow', 200, 128, arrow), picture('drain', 420, 96, drain),
    ...(Object.keys(WORDS) as Word[]).map((id) => word(id, WORDS[id], id === 'circo' ? 128 : 136)),
    ...Array.from({ length: 10 }, (_, i) => word(`n${i}`, String(i), 136)),
  ];
  const stencils = {} as StencilSheet['stencils'];
  const rows: { x: number; y: number; height: number }[] = [];
  let bottom = 0;
  for (const { id, width, height, draw } of entries.sort((a, b) => b.height - a.height || b.width - a.width)) {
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
    draw(c);
    c.restore();
    stencils[id] = { u0: x / WIDTH, v0: y / HEIGHT, u1: (x + width) / WIDTH, v1: (y + height) / HEIGHT, aspect: width / height };
  }

  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return { texture, stencils };
}
