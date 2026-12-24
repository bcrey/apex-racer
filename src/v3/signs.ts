// Everything written or painted beside the track: sponsor boards, the gantry,
// garage numbers, flags, and the words rolled onto the tarmac. All of it is
// drawn here, in flat inks and our own lettering, on one sheet.
//
// The companies are invented. They are the kind a small seaside circuit would
// have had: tyres by a bear, brakes by a tortoise, headlamps by an owl.
import { INK } from './look';
import { APICE } from './type/apice';

type Ctx = CanvasRenderingContext2D;
type Ink = string;

const { cream, navy, vermilion, mustard, coral, teal, turquoise, deep, pine, rubber } = INK;

// -------------------------------------------------------------- signwriting

type Lettering = {
  /** Height of the capitals. */
  cap: number;
  ink: Ink;
  align?: 'left' | 'center' | 'right';
  /** Extra space between letters. */
  track?: number;
  /** Space the letters out, or squeeze them up, to fill exactly this width. */
  fill?: number;
};

/** Where each letter starts, kerning included, and the width of the whole word. */
export function setWord(c: Ctx, word: string, { cap, track = 0, fill }: Lettering) {
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  // Measured large, because some browsers round the widths of small type
  c.font = `700 1000px ${APICE}, sans-serif`;
  const measure = (text: string) => (c.measureText(text).width * cap) / 700;
  const starts = [...word].map((char, i) => measure(word.slice(0, i + 1)) - measure(char));
  const natural = measure(word);
  c.font = `700 ${cap / 0.7}px ${APICE}, sans-serif`;
  const gap = fill === undefined ? track : (fill - natural) / (word.length - 1);
  return { starts: starts.map((x, i) => x + gap * i), width: natural + gap * (word.length - 1) };
}

/** Writes a word with its baseline at y. Returns its left edge and width. */
export function letter(c: Ctx, word: string, x: number, y: number, style: Lettering) {
  const { starts, width } = setWord(c, word, style);
  const left = style.align === 'center' ? x - width / 2 : style.align === 'right' ? x - width : x;
  c.fillStyle = style.ink;
  [...word].forEach((char, i) => c.fillText(char, left + starts[i], y));
  return { left, width, starts };
}

function shape(c: Ctx, ink: Ink, draw: (c: Ctx) => void) {
  c.fillStyle = ink;
  c.beginPath();
  draw(c);
  c.fill();
}
function line(c: Ctx, ink: Ink, width: number, draw: (c: Ctx) => void, cap: CanvasLineCap = 'round') {
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.lineCap = cap;
  c.lineJoin = 'round';
  c.beginPath();
  draw(c);
  c.stroke();
}
const dot = (c: Ctx, ink: Ink, x: number, y: number, rx: number, ry = rx) =>
  shape(c, ink, (p) => p.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2));

/** Draws something of its own with the origin moved to (x, y). */
function place(c: Ctx, x: number, y: number, scale: number, draw: (c: Ctx) => void, turn = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(scale, scale);
  draw(c);
  c.restore();
}

/** A row of little waves, each `step` wide. */
function waves(p: Ctx, x: number, y: number, count: number, step: number, dip: number) {
  p.moveTo(x, y);
  for (let i = 0; i < count; i++) p.quadraticCurveTo(x + step * (i + 0.5), y + dip, x + step * (i + 1), y);
}

function chequer(c: Ctx, x: number, y: number, columns: number, rows: number, size: number) {
  shape(c, cream, (p) => p.rect(x, y, columns * size, rows * size));
  shape(c, navy, (p) => {
    for (let row = 0; row < rows; row++) {
      for (let column = row % 2; column < columns; column += 2) p.rect(x + column * size, y + row * size, size, size);
    }
  });
}

// ------------------------------------------------------------- trademarks
// Each is about 100 units across, centred on the origin.

/** The Orso bear looks out through one of his tyres. */
function bear(c: Ctx, dark: Ink, ground: Ink) {
  dot(c, dark, 0, 0, 62);
  dot(c, ground, 0, 0, 41);
  // Tread blocks cut into the shoulder of the tyre
  line(c, ground, 3.4, (p) => {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      p.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      p.lineTo(Math.cos(a + 0.09) * 64, Math.sin(a + 0.09) * 64);
    }
  }, 'butt');
  for (const s of [-1, 1]) {
    dot(c, dark, s * 20, -19, 11);
    dot(c, ground, s * 20.5, -19, 5);
  }
  dot(c, dark, 0, 5, 28, 26);
  dot(c, cream, 0, 15, 13, 10.5);
  dot(c, dark, 0, 10.5, 5.6, 3.8);
  line(c, dark, 2.4, (p) => { p.moveTo(0, 13); p.lineTo(0, 18.5); p.moveTo(-5, 20); p.quadraticCurveTo(0, 22.5, 5, 20); });
  for (const s of [-1, 1]) dot(c, cream, s * 11, -2, 3);
}

export function swallow(c: Ctx, body: Ink, throat: Ink) {
  shape(c, body, (p) => {
    p.moveTo(52, -15);
    p.quadraticCurveTo(41, -27, 25, -22);
    p.bezierCurveTo(8, -36, -16, -47, -44, -50);
    p.bezierCurveTo(-24, -37, -13, -23, -7, -8);
    p.bezierCurveTo(-22, -5, -44, -5, -72, -8);
    p.bezierCurveTo(-54, 1, -42, 7, -32, 14);
    p.bezierCurveTo(-40, 21, -50, 31, -60, 46);
    p.bezierCurveTo(-42, 31, -25, 22, -8, 17);
    p.bezierCurveTo(-7, 31, -12, 45, -24, 60);
    p.bezierCurveTo(4, 46, 21, 26, 29, 1);
    p.quadraticCurveTo(37, -7, 52, -15);
  });
  shape(c, throat, (p) => {
    p.moveTo(42, -16);
    p.quadraticCurveTo(29, -14, 22, 2);
    p.quadraticCurveTo(31, 0, 42, -12);
  });
  dot(c, cream, 33, -18.5, 2.2);
}

/** The Lido sun, half of it over the horizon. */
function lowSun(c: Ctx, ink: Ink) {
  shape(c, ink, (p) => p.arc(0, 14, 30, Math.PI, 0));
  line(c, ink, 6, (p) => {
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      p.moveTo(Math.cos(a) * 38, 11 + Math.sin(a) * 38);
      p.lineTo(Math.cos(a) * 56, 11 + Math.sin(a) * 56);
    }
  }, 'butt');
}

function sunglasses(c: Ctx, frame: Ink, glint: Ink) {
  for (const s of [-1, 1]) {
    dot(c, frame, s * 29, 3, 25, 24);
    line(c, frame, 9, (p) => { p.moveTo(s * 48, -9); p.lineTo(s * 59, -11); }, 'butt');
  }
  line(c, frame, 7, (p) => { p.moveTo(-8, 0); p.quadraticCurveTo(0, -9, 8, 0); });
  line(c, glint, 5, (p) => {
    for (const x of [-29, 29]) { p.moveTo(x - 13, 8); p.lineTo(x + 3, -12); p.moveTo(x - 4, 12); p.lineTo(x + 8, -3); }
  }, 'butt');
}

/** The Civetta owl. Her eyes are the headlamps. */
function owl(c: Ctx, feathers: Ink, ground: Ink, lamp: Ink) {
  shape(c, feathers, (p) => {
    p.moveTo(-40, -50);
    p.quadraticCurveTo(-24, -36, 0, -35);
    p.quadraticCurveTo(24, -36, 40, -50);
    p.bezierCurveTo(48, -20, 46, 24, 30, 50);
    p.lineTo(-30, 50);
    p.bezierCurveTo(-46, 24, -48, -20, -40, -50);
  });
  for (const s of [-1, 1]) {
    dot(c, cream, s * 19.5, -10, 20);
    dot(c, lamp, s * 19.5, -10, 14.5);
    dot(c, ground, s * 17, -10, 7);
  }
  shape(c, lamp, (p) => { p.moveTo(-6, 6); p.lineTo(6, 6); p.lineTo(0, 20); });
  line(c, ground, 3.6, (p) => {
    for (const [x, y] of [[-14, 28], [0, 28], [14, 28], [-7, 39], [7, 39]]) { p.moveTo(x - 5, y); p.lineTo(x, y + 5); p.lineTo(x + 5, y); }
  });
}

/** Half a brake disc, walking. */
function tortoise(c: Ctx, shell: Ink, skin: Ink, ground: Ink) {
  shape(c, skin, (p) => {
    p.roundRect(-36, 16, 17, 21, 5);
    p.roundRect(10, 16, 17, 21, 5);
    p.moveTo(30, 18);
    p.bezierCurveTo(40, 16, 38, -8, 50, -10);
    p.bezierCurveTo(64, -12, 68, 4, 56, 8);
    p.bezierCurveTo(48, 10, 48, 24, 32, 25);
    p.moveTo(-44, 14);
    p.lineTo(-60, 24);
    p.lineTo(-40, 24);
  });
  dot(c, ground, 54, -3, 2.4);
  shape(c, shell, (p) => { p.arc(-4, 18, 42, Math.PI, 0); p.roundRect(-50, 14, 92, 9, 4.5); });
  shape(c, ground, (p) => p.arc(-4, 14, 13, Math.PI, 0));
  shape(c, skin, (p) => p.arc(-4, 14, 7, Math.PI, 0));
  line(c, ground, 3.4, (p) => {
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + ((i + 0.5) / 7) * Math.PI;
      p.moveTo(-4 + Math.cos(a) * 19, 16 + Math.sin(a) * 19);
      p.lineTo(-4 + Math.cos(a + 0.16) * 35, 16 + Math.sin(a + 0.16) * 35);
    }
  });
}

/** An eel from x0 to x1, swimming right. */
function eel(c: Ctx, ink: Ink, eye: Ink, x0: number, x1: number, y: number, swing: number, waves: number, thick: number) {
  const steps = 90;
  const spine = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const phase = t * waves * Math.PI * 2;
    return { x: x0 + (x1 - x0) * t, y: y + Math.sin(phase) * swing, slope: (Math.cos(phase) * swing * waves * Math.PI * 2) / (x1 - x0), t };
  });
  shape(c, ink, (p) => {
    const edge = (side: number) => spine.map((s) => {
      const half = (thick / 2) * Math.min(1, s.t * 2.6) * (s.t > 0.95 ? Math.sqrt(1 - ((s.t - 0.95) / 0.05) ** 2 * 0.98) : 1);
      const l = Math.hypot(1, s.slope);
      return [s.x + (s.slope / l) * half * side, s.y - (1 / l) * half * side];
    });
    [...edge(1), ...edge(-1).reverse()].forEach(([px, py], i) => (i ? p.lineTo(px, py) : p.moveTo(px, py)));
  });
  const head = spine[Math.round(steps * 0.965)];
  dot(c, eye, head.x, head.y - thick * 0.12, thick * 0.13);
}

/** Arms that stay under the line of writing. The right side can leave one out to use elsewhere. */
function octopusArms(c: Ctx, ink: Ink, width: number, busy: boolean) {
  line(c, ink, width, (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(s * 7, 20); p.bezierCurveTo(s * 7, 52, s * 24, 56, s * 23, 43);
      p.moveTo(s * 13, 18); p.bezierCurveTo(s * 18, 48, s * 44, 60, s * 50, 46); p.bezierCurveTo(s * 53, 38, s * 41, 36, s * 41, 45);
      if (busy && s > 0) continue;
      p.moveTo(s * 18, 16); p.bezierCurveTo(s * 24, 40, s * 60, 44, s * 78, 34);
    }
  });
}

/** Coffee with weather in it, and a small boat having a bad time. */
function stormInACup(c: Ctx, cup: Ink, wave: Ink, sail: Ink) {
  line(c, cup, 7, (p) => p.ellipse(35, 12, 14, 12, 0, -1.4, 1.7));
  shape(c, wave, (p) => {
    p.moveTo(-36, 2);
    p.bezierCurveTo(-34, -22, -14, -36, 6, -32);
    p.bezierCurveTo(18, -30, 24, -20, 18, -13);
    p.bezierCurveTo(14, -21, 4, -21, 1, -12);
    p.bezierCurveTo(-1, -4, 10, -2, 34, 2);
  });
  shape(c, cup, (p) => {
    p.moveTo(-40, 0);
    p.lineTo(36, 0);
    p.bezierCurveTo(36, 24, 22, 38, 6, 38);
    p.lineTo(-10, 38);
    p.bezierCurveTo(-26, 38, -40, 24, -40, 0);
  });
  shape(c, cup, (p) => p.roundRect(-44, 41, 84, 6, 3));
  place(c, -19, -33, 1, (b) => {
    shape(b, cup, (p) => { p.moveTo(-15, 0); p.lineTo(15, 0); p.lineTo(9, 8); p.lineTo(-10, 8); });
    shape(b, sail, (p) => { p.moveTo(-1.5, -3); p.lineTo(-1.5, -27); p.lineTo(-13, -3); p.moveTo(2, -3); p.lineTo(2, -23); p.lineTo(13, -3); });
  }, -0.42);
}

function snail(c: Ctx, body: Ink, shell: Ink, ground: Ink) {
  shape(c, body, (p) => {
    p.moveTo(-60, 40);
    p.bezierCurveTo(-40, 26, 6, 32, 24, 24);
    p.bezierCurveTo(34, 18, 28, -4, 42, -8);
    p.bezierCurveTo(56, -11, 62, 4, 56, 16);
    p.bezierCurveTo(50, 30, 46, 40, 34, 40);
  });
  line(c, body, 4, (p) => { p.moveTo(44, -4); p.lineTo(38, -25); p.moveTo(52, -5); p.lineTo(57, -25); });
  dot(c, body, 38, -26, 4);
  dot(c, body, 57.5, -26, 4);
  dot(c, shell, -10, -3, 35);
  // The spiral is drawn the way a compass does it: half circles, each smaller
  line(c, ground, 5, (p) => {
    let x = -10, r = 26, side = 1;
    p.moveTo(x + r, -3);
    for (let i = 0; i < 5; i++) {
      p.arc(x, -3, r, side > 0 ? 0 : Math.PI, side > 0 ? Math.PI : Math.PI * 2);
      const next = r * 0.72;
      x += side > 0 ? -(r - next) : r - next;
      r = next;
      side = -side;
    }
  });
}

const spanner = (c: Ctx, ink: Ink, ground: Ink) => {
  line(c, ink, 9, (p) => { p.moveTo(-34, 0); p.lineTo(34, 0); }, 'butt');
  dot(c, ink, -40, 0, 13);
  dot(c, ink, 40, 0, 11);
  dot(c, ground, 40, 0, 5);
  shape(c, ground, (p) => { p.moveTo(-56, -6); p.lineTo(-39, -5); p.lineTo(-39, 5); p.lineTo(-56, 6); });
};

// ------------------------------------------------------------------ boards
// Every sign is laid out on a sheet 100 units tall and as wide as it needs.

/** Letters that grow along the line, as if a lamp were throwing them. */
function growingWord(c: Ctx, word: string, x0: number, x1: number, middle: number, from: number, to: number, ink: Ink) {
  const letters = [...word].map((char, i) => {
    const cap = from + ((to - from) * i) / (word.length - 1);
    return { char, cap, width: setWord(c, char, { cap, ink }).width };
  });
  const gap = (x1 - x0 - letters.reduce((sum, l) => sum + l.width, 0)) / (word.length - 1);
  let x = x0;
  for (const { char, cap, width } of letters) {
    letter(c, char, x, middle + cap / 2, { cap, ink });
    x += width + gap;
  }
}

/** POLPO, with the octopus standing in for its first O. */
function polpo(c: Ctx, x: number, y: number, cap: number, busy: boolean) {
  const word = letter(c, 'P', x, y, { cap, ink: navy });
  const radius = cap * 0.515;
  const middle = word.left + word.width + radius;
  letter(c, 'LPO', middle + radius + cap * 0.06, y, { cap, ink: navy });
  place(c, middle, y - cap / 2, radius / 27, (o) => {
    octopusArms(o, vermilion, 6.6, busy);
    dot(o, vermilion, 0, 0, 27, 27.5);
    for (const s of [-1, 1]) {
      dot(o, cream, s * 10, 2, 7);
      dot(o, navy, s * 9, 3.6, 3.2);
    }
  });
  return middle;
}

type Layout = (c: Ctx) => void;
type Sponsor = { ground: Ink; board: Layout; hoarding: Layout };

/** In an order that keeps neighbours apart in colour. */
const COMPANIES = {
  orso: {
    ground: mustard,
    board(c) {
      place(c, 58, 52, 1, (m) => bear(m, navy, mustard), -0.12);
      letter(c, 'GOMME', 132, 34, { cap: 17, ink: navy, fill: 95 });
      for (const y of [46, 60, 74]) shape(c, vermilion, (p) => p.rect(133, y, 93, 7));
      letter(c, 'ORSO', 488, 83, { cap: 66, ink: navy, align: 'right' });
    },
    hoarding(c) {
      place(c, 46, 52, 0.84, (m) => bear(m, navy, mustard), -0.12);
      letter(c, 'GOMME', 106, 38, { cap: 17, ink: vermilion, fill: 132 });
      letter(c, 'ORSO', 104, 84, { cap: 36, ink: navy, fill: 136 });
    },
  },
  civetta: {
    ground: navy,
    board(c) {
      shape(c, mustard, (p) => { p.moveTo(60, 32); p.lineTo(500, -10); p.lineTo(500, 110); p.lineTo(60, 66); });
      place(c, 56, 57, 1, (m) => owl(m, teal, navy, mustard));
      letter(c, 'FARI', 111, 19, { cap: 12, ink: cream, track: 2 });
      growingWord(c, 'CIVETTA', 118, 489, 49.5, 34, 77, navy);
    },
    hoarding(c) {
      shape(c, mustard, (p) => { p.moveTo(40, 38); p.lineTo(250, 20); p.lineTo(250, 92); p.lineTo(40, 66); });
      place(c, 45, 57, 0.86, (m) => owl(m, teal, navy, mustard));
      letter(c, 'FARI', 92, 19, { cap: 12, ink: cream, track: 2 });
      growingWord(c, 'CIVETTA', 91, 243, 54, 16, 33, navy);
    },
  },
  rondine: {
    ground: vermilion,
    board(c) {
      letter(c, 'BITTER', 17, 28, { cap: 16, ink: cream, track: 3 });
      letter(c, 'RONDINE', 14, 87, { cap: 50, ink: cream });
      place(c, 414, 51, 1.12, (m) => swallow(m, navy, coral), -0.1);
    },
    hoarding(c) {
      place(c, 56, 22, 0.5, (m) => swallow(m, navy, coral), -0.35);
      letter(c, 'BITTER', 231, 37, { cap: 20, ink: cream, align: 'right', track: 3 });
      letter(c, 'RONDINE', 125, 92, { cap: 34, ink: cream, align: 'center', fill: 212 });
    },
  },
  soletto: {
    ground: cream,
    board(c) {
      place(c, 92, 49, 1.42, (m) => sunglasses(m, navy, turquoise), -0.08);
      letter(c, 'SOLETTO', 192, 65, { cap: 48, ink: vermilion, fill: 292 });
      letter(c, 'OCCHIALI DA SOLE', 194, 87, { cap: 12, ink: navy, fill: 287 });
    },
    hoarding(c) {
      place(c, 125, 28, 0.94, (m) => sunglasses(m, navy, turquoise), -0.06);
      letter(c, 'SOLETTO', 125, 92, { cap: 30, ink: vermilion, align: 'center', fill: 206 });
    },
  },
  lido: {
    ground: teal,
    board(c) {
      place(c, 275, 52, 0.98, (m) => {
        lowSun(m, mustard);
        line(m, cream, 5, (p) => { waves(p, -57, 21, 6, 19, 10); waves(p, -47.5, 32, 5, 19, 10); waves(p, -38, 43, 4, 19, 10); });
      });
      letter(c, 'RADIO', 15, 71, { cap: 42, ink: cream });
      letter(c, 'LIDO', 486, 71, { cap: 42, ink: cream, align: 'right' });
    },
    hoarding(c) {
      // The name is the horizon here
      place(c, 125, 37, 0.75, (m) => lowSun(m, mustard));
      letter(c, 'RADIO LIDO', 125, 79, { cap: 26, ink: cream, align: 'center', fill: 218 });
      line(c, cream, 4.6, (p) => waves(p, -7, 88, 12, 22, 9));
    },
  },
  polpo: {
    ground: coral,
    board(c) {
      const head = polpo(c, 17, 62, 50, true);
      // The longest arm reaches past the name to get some work done
      const arm = (draw: (p: Ctx) => void) => line(c, vermilion, 7, draw);
      arm((p) => { p.moveTo(head + 16, 54); p.bezierCurveTo(head + 30, 92, head + 110, 72, head + 190, 80); p.bezierCurveTo(330, 90, 352, 98, 378, 84); });
      letter(c, 'OFFICINE', 484, 38, { cap: 24, ink: cream, align: 'right', fill: 196 });
      place(c, 418, 66, 1.12, (m) => spanner(m, navy, coral), Math.PI - 0.12);
      arm((p) => { p.moveTo(378, 84); p.bezierCurveTo(396, 76, 396, 62, 404, 54); p.quadraticCurveTo(411, 48, 417, 55); });
    },
    hoarding(c) {
      polpo(c, 22, 55, 46, true);
      letter(c, 'OFFICINE', 236, 91, { cap: 14, ink: cream, align: 'right', fill: 98 });
    },
  },
  anguilla: {
    ground: deep,
    board(c) {
      letter(c, 'OLIO', 18, 31, { cap: 17, ink: mustard, track: 3 });
      const swim = () => eel(c, mustard, navy, 12, 494, 58, 22, 3.25, 16);
      swim();
      const { left, starts, width } = letter(c, 'ANGUILLA', 84, 84, { cap: 52, ink: cream, fill: 368 });
      // The eel passes behind every other letter
      c.save();
      c.beginPath();
      starts.forEach((x, i) => { if (i % 2) c.rect(left + x - 1, 0, (starts[i + 1] ?? width) - x, 100); });
      c.clip();
      swim();
      c.restore();
    },
    hoarding(c) {
      letter(c, 'OLIO', 15, 25, { cap: 14, ink: mustard, track: 2 });
      eel(c, mustard, navy, 74, 238, 27, 11, 2.25, 13);
      letter(c, 'ANGUILLA', 125, 89, { cap: 32, ink: cream, align: 'center', fill: 222 });
    },
  },
  tartaruga: {
    ground: turquoise,
    board(c) {
      letter(c, 'FRENI', 17, 30, { cap: 17, ink: cream, track: 3 });
      letter(c, 'TARTARUGA', 14, 85, { cap: 41, ink: navy });
      place(c, 423, 51, 1.02, (m) => tortoise(m, vermilion, navy, turquoise));
    },
    hoarding(c) {
      letter(c, 'FRENI', 14, 30, { cap: 17, ink: cream, track: 2 });
      place(c, 170, 30, 0.78, (m) => tortoise(m, vermilion, navy, turquoise));
      letter(c, 'TARTARUGA', 125, 91, { cap: 27, ink: navy, align: 'center', fill: 222 });
    },
  },
  burrasca: {
    ground: rubber,
    board(c) {
      place(c, 68, 55.5, 0.88, (m) => stormInACup(m, cream, turquoise, vermilion));
      letter(c, 'CAFFÈ', 137, 32, { cap: 17, ink: coral, track: 3 });
      letter(c, 'BURRASCA', 134, 87, { cap: 46, ink: cream, fill: 350 });
    },
    hoarding(c) {
      place(c, 194, 33, 0.5, (m) => stormInACup(m, cream, turquoise, vermilion));
      letter(c, 'CAFFÈ', 16, 50, { cap: 26, ink: coral });
      letter(c, 'BURRASCA', 125, 91, { cap: 29, ink: cream, align: 'center', fill: 220 });
    },
  },
  lumaca: {
    ground: pine,
    board(c) {
      shape(c, cream, (p) => p.rect(0, 89, 380, 5));
      letter(c, 'TRASPORTI', 18, 25, { cap: 14, ink: mustard, track: 3 });
      letter(c, 'LUMACA', 16, 82, { cap: 48, ink: cream, fill: 294 });
      place(c, 420, 52, 1.05, (m) => snail(m, cream, mustard, pine));
    },
    hoarding(c) {
      letter(c, 'TRASPORTI', 14, 26, { cap: 12, ink: mustard, track: 1 });
      letter(c, 'LUMACA', 125, 92, { cap: 37, ink: cream, align: 'center', fill: 220 });
      shape(c, cream, (p) => p.rect(0, 45, 175, 3));
      place(c, 200, 25, 0.575, (m) => snail(m, cream, mustard, pine));
    },
  },
} satisfies Record<string, Sponsor>;

export type SponsorId = keyof typeof COMPANIES;
export const SPONSORS = Object.keys(COMPANIES) as SponsorId[];

// ----------------------------------------------------- the circuit's own signs

/** The start gantry: the circuit's name between two chequered ends. */
function gantry(c: Ctx) {
  shape(c, vermilion, (p) => p.rect(0, 0, 1100, 100));
  for (const x of [0, 950]) chequer(c, x, 0, 6, 4, 25);
  letter(c, 'CAPO APICE', 550, 82, { cap: 64, ink: cream, align: 'center', fill: 710 });
}

function finishBanner(c: Ctx) {
  shape(c, cream, (p) => p.rect(0, 0, 600, 100));
  for (const y of [0, 80]) chequer(c, 0, y, 60, 2, 10);
  letter(c, 'ARRIVO', 300, 73, { cap: 46, ink: vermilion, align: 'center', fill: 360 });
}

/** Along the grandstand roof: "sea stand". */
function grandstand(c: Ctx) {
  shape(c, navy, (p) => p.rect(0, 0, 800, 100));
  letter(c, 'TRIBUNA MARE', 400, 77, { cap: 54, ink: cream, align: 'center', fill: 560 });
  for (const x of [56, 744]) {
    line(c, turquoise, 7, (p) => {
      for (const y of [30, 50, 70]) {
        p.moveTo(x - 36, y);
        for (let i = 0; i < 3; i++) p.quadraticCurveTo(x - 24 + i * 24, y + (i % 2 ? -14 : 14), x - 12 + i * 24, y);
      }
    });
  }
}

function garageNumber(c: Ctx, n: number) {
  const [ground, ink] = [[vermilion, cream], [teal, cream], [mustard, navy], [navy, cream], [coral, navy]][(n - 1) % 5];
  shape(c, ground, (p) => p.rect(0, 0, 100, 100));
  letter(c, String(n), 50, 82, { cap: 64, ink, align: 'center', track: n > 9 ? -6 : 0 });
}

function marshalPost(c: Ctx, n: number) {
  shape(c, mustard, (p) => p.rect(0, 0, 100, 100));
  letter(c, String(n), 50, 80, { cap: 60, ink: navy, align: 'center', track: n > 9 ? -6 : 0 });
}

/** How far it still is to a slow corner. The last one shouts. */
function countdown(c: Ctx, n: number) {
  const [ground, ink] = [[vermilion, cream], [mustard, navy], [cream, navy]][n - 1];
  shape(c, ground, (p) => p.rect(0, 0, 100, 100));
  letter(c, String(n), 50, 87, { cap: 74, ink, align: 'center' });
}

/** A bed sheet somebody painted at home and brought along. The letters wander. */
const bedSheet = (words: string, width: number, ground: Ink, ink: Ink): Layout => (c) => {
  shape(c, ground, (p) => p.rect(0, 0, width, 100));
  const { starts } = setWord(c, words, { cap: 60, ink, fill: width - 60 });
  [...words].forEach((char, i) => place(c, 28 + starts[i], 79 + Math.sin(i * 2.3) * 5, 1 + Math.sin(i * 5.1) * 0.08, (l) => letter(l, char, 0, 0, { cap: 60, ink }), Math.sin(i * 1.7) * 0.07));
};

const flags = {
  /** The driving club: an apex, clipped. */
  flagApice(c) {
    shape(c, cream, (p) => p.rect(0, 0, 150, 100));
    shape(c, vermilion, (p) => {
      p.moveTo(8, 100); p.lineTo(62, 0); p.lineTo(94, 0); p.lineTo(148, 100); p.lineTo(108, 100); p.lineTo(78, 40); p.lineTo(48, 100);
    });
    dot(c, navy, 78, 82, 13);
  },
  flagChequer(c) { chequer(c, 0, 0, 6, 4, 25); },
  flagMare(c) {
    shape(c, teal, (p) => p.rect(0, 0, 150, 100));
    line(c, cream, 9, (p) => {
      for (const y of [28, 52, 76]) waves(p, -10, y, 5, 34, 20);
    });
  },
  flagSole(c) {
    shape(c, mustard, (p) => p.rect(0, 0, 150, 100));
    shape(c, vermilion, (p) => p.arc(75, 100, 44, Math.PI, 0));
    line(c, vermilion, 9, (p) => {
      for (let i = 1; i < 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        p.moveTo(75 + Math.cos(a) * 56, 100 + Math.sin(a) * 56);
        p.lineTo(75 + Math.cos(a) * 82, 100 + Math.sin(a) * 82);
      }
    }, 'butt');
  },
} satisfies Record<string, Layout>;

/** A disc for a race number, on nothing. */
function roundel(c: Ctx) {
  dot(c, cream, 50, 50, 48);
  line(c, navy, 3, (p) => p.arc(50, 50, 42.5, 0, Math.PI * 2));
}

// ------------------------------------------------------- paint on the ground
// White on nothing. The ground shader picks the colour and wears the edges.

const WHITE = '#fff';
/** Capitals cut to the sheet: their tops and bottoms touch its edges. */
const painted = (word: string, track = 0): Layout => (c) => { letter(c, word, 2, 97.5, { cap: 95, ink: WHITE, track }); };

const arrows = {
  /** Straight on. */
  paintArrow(c) {
    shape(c, WHITE, (p) => {
      p.moveTo(50, 2); p.lineTo(88, 48); p.lineTo(62, 48); p.lineTo(62, 98); p.lineTo(38, 98); p.lineTo(38, 48); p.lineTo(12, 48);
    });
  },
  /** Bends right; flip it for a left-hander. */
  paintTurn(c) {
    line(c, WHITE, 23, (p) => { p.moveTo(26, 98); p.lineTo(26, 72); p.arc(60, 72, 34, Math.PI, Math.PI * 1.5); p.lineTo(66, 38); }, 'butt');
    shape(c, WHITE, (p) => { p.moveTo(62, 4); p.lineTo(98, 38); p.lineTo(62, 72); });
  },
  /** Three chevrons pointing up. */
  paintChevrons(c) {
    for (const y of [4, 36, 68]) {
      shape(c, WHITE, (p) => { p.moveTo(6, y + 28); p.lineTo(50, y); p.lineTo(94, y + 28); p.lineTo(72, y + 28); p.lineTo(50, y + 14); p.lineTo(28, y + 28); });
    }
  },
} satisfies Record<string, Layout>;

const WORDS = { paintApice: 'CAPO APICE', paintOrso: 'ORSO', paintRondine: 'RONDINE', paintLido: 'LIDO' } as const;

// -------------------------------------------------------------------- sheet

type BoxId = `box${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}`;
type PostId = `post${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14}`;
export type SignId =
  | SponsorId | `${SponsorId}Hoarding`
  | 'gantry' | 'arrivo' | 'tribuna' | 'roundel' | 'ciaoMamma' | 'daiGas' | BoxId | PostId | `count${1 | 2 | 3}`
  | keyof typeof flags | keyof typeof arrows | keyof typeof WORDS;

/** Where a sign is on the sheet (v0 is its top edge), and its width over its height. */
export type Sign = { u0: number; v0: number; u1: number; v1: number; aspect: number };
export type SignSheet = { canvas: HTMLCanvasElement; signs: Record<SignId, Sign> };

const SHEET = 2048;
/** Each sign's edge is repeated this far out, so smaller mip levels do not mix neighbours. */
const GUTTER = 8;

type Entry = { id: SignId; aspect: number; pixels: number; open?: boolean; draw: Layout };

function listSigns(measure: Ctx): Entry[] {
  const numbered = (prefix: 'box' | 'post' | 'count', count: number, pixels: number, draw: (c: Ctx, n: number) => void) =>
    Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i + 1}` as SignId, aspect: 1, pixels, draw: (c: Ctx) => draw(c, i + 1) }));
  const onGround = (company: Sponsor, width: number, layout: Layout): Layout => (c) => {
    shape(c, company.ground, (p) => p.rect(0, 0, width, 100));
    layout(c);
  };
  return [
    { id: 'gantry', aspect: 11, pixels: 184, draw: gantry },
    { id: 'tribuna', aspect: 8, pixels: 148, draw: grandstand },
    { id: 'arrivo', aspect: 6, pixels: 128, draw: finishBanner },
    { id: 'ciaoMamma', aspect: 6.6, pixels: 96, draw: bedSheet('CIAO MAMMA', 660, cream, vermilion) },
    { id: 'daiGas', aspect: 4.6, pixels: 96, draw: bedSheet('DAI GAS!', 460, mustard, navy) },
    ...SPONSORS.flatMap((id): Entry[] => [
      { id, aspect: 5, pixels: 160, draw: onGround(COMPANIES[id], 500, COMPANIES[id].board) },
      { id: `${id}Hoarding`, aspect: 2.5, pixels: 152, draw: onGround(COMPANIES[id], 250, COMPANIES[id].hoarding) },
    ]),
    ...(Object.keys(WORDS) as (keyof typeof WORDS)[]).map((id): Entry => ({
      id, aspect: (setWord(measure, WORDS[id], { cap: 95, ink: WHITE }).width + 4) / 100, pixels: 128, open: true, draw: painted(WORDS[id]),
    })),
    ...(Object.keys(arrows) as (keyof typeof arrows)[]).map((id): Entry => ({ id, aspect: 1, pixels: 128, open: true, draw: arrows[id] })),
    { id: 'roundel', aspect: 1, pixels: 128, open: true, draw: roundel },
    ...(Object.keys(flags) as (keyof typeof flags)[]).map((id): Entry => ({ id, aspect: 1.5, pixels: 96, draw: flags[id] })),
    ...numbered('box', 10, 96, garageNumber),
    ...numbered('post', 14, 64, marshalPost),
    ...numbered('count', 3, 112, countdown),
  ];
}

/** Repeats the outermost pixels of a rectangle into the gutter around it. */
function bleed(c: Ctx, x: number, y: number, w: number, h: number) {
  const from = c.canvas;
  c.imageSmoothingEnabled = false;
  c.drawImage(from, x, y, w, 1, x, y - GUTTER, w, GUTTER);
  c.drawImage(from, x, y + h - 1, w, 1, x, y + h, w, GUTTER);
  c.drawImage(from, x, y - GUTTER, 1, h + GUTTER * 2, x - GUTTER, y - GUTTER, GUTTER, h + GUTTER * 2);
  c.drawImage(from, x + w - 1, y - GUTTER, 1, h + GUTTER * 2, x + w, y - GUTTER, GUTTER, h + GUTTER * 2);
}

/** Paints the whole sheet. Call once `loadApice()` has settled, or the lettering falls back. */
export function paintSigns(): SignSheet {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET;
  canvas.height = SHEET;
  const c = canvas.getContext('2d')!;
  const signs = {} as Record<SignId, Sign>;

  // Tallest first, left to right, a new row when one is full
  const entries = listSigns(c).sort((a, b) => b.pixels - a.pixels || b.aspect - a.aspect);
  let row = { y: 0, height: 0 };
  const rows: { y: number; height: number; x: number }[] = [];
  for (const { id, aspect, pixels, open, draw } of entries) {
    const w = Math.round(aspect * pixels);
    const full = [w + GUTTER * 2, pixels + GUTTER * 2];
    let spot = rows.find((r) => r.height >= full[1] && r.x + full[0] <= SHEET);
    if (!spot) {
      row = { y: row.y + row.height, height: full[1] };
      spot = { ...row, x: 0 };
      rows.push(spot);
      if (row.y + row.height > SHEET) throw new Error(`No room left on the sign sheet for "${id}"`);
    }
    const x = spot.x + GUTTER, y = spot.y + GUTTER;
    spot.x += full[0];
    c.save();
    c.beginPath();
    c.rect(x, y, w, pixels);
    c.clip();
    c.translate(x, y);
    c.scale(pixels / 100, pixels / 100);
    draw(c);
    c.restore();
    if (!open) bleed(c, x, y, w, pixels);
    signs[id] = { u0: x / SHEET, v0: y / SHEET, u1: (x + w) / SHEET, v1: (y + pixels) / SHEET, aspect: w / pixels };
  }
  return { canvas, signs };
}
