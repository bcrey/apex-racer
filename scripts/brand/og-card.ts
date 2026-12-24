// The share card: V3's own title picture, laid out for a link preview. Most
// apps show it about 500 pixels wide, so there is one name, one car and one line
// of type. Served by the dev server at /scripts/brand/og-card.html.
import { createGraphicsV3 } from '../../src/v3/index';
import { APICE } from '../../src/v3/type/apice';

/** The name, and the space after each letter as a share of the size of the type: as on the title. */
const APEX = [['A', -0.015], ['P', 0.01], ['E', 0.035], ['X', 0]] as const;
const RACER = [['R', 0.05], ['A', 0.05], ['C', 0.035], ['E', 0.025], ['R', 0]] as const;
/** Between the words, where the tower stands. */
const GAP = 0.37;
const SIDE = 34;
/** Milliseconds into the title's life: the smoke stands well, and no gull is in front of the name. */
const MOMENT = 18000;

// The smoke is thrown at random. The same dice every time give the same card
let seed = 7;
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const canvas = document.getElementById('view') as HTMLCanvasElement;
const { clientWidth: width, clientHeight: height } = canvas;
const graphics = await createGraphicsV3(canvas, 'circuit');

const pen = document.createElement('canvas').getContext('2d')!;
pen.font = `700 100px ${APICE}`;
/** Sets a word in type of size 1. */
function word(letters: typeof APEX | typeof RACER, from: number) {
  let x = from;
  const set = letters.map(([text, after]) => {
    const letter = { text, x };
    x += pen.measureText(text).width / 100 + after;
    return letter;
  });
  return { set, end: x };
}
const apex = word(APEX, 0);
const racer = word(RACER, apex.end + GAP);
const size = (width - SIDE * 2) / racer.end;
const foot = 34 + size * 0.7;

graphics.resize(width, height);
graphics.title({
  time: 0, frameMs: MOMENT, still: false, night: false, lights: 0, initials: '', color: '#ef4444',
  marks: {
    tower: { x: SIDE + (apex.end + GAP / 2) * size + 12, top: 12, horizon: 268 },
    car: { x: 660, y: 482, width: 560 },
    puff: 0.7,
    letters: [...apex.set, ...racer.set].map(({ text, x }) => ({ text, x: SIDE + x * size, foot, size })),
    gulls: [{ x: 905, y: foot + 26, span: 44 }, { x: 992, y: foot + 50, span: 26 }],
  },
});
document.title = 'ready';
