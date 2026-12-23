// Who painted what on the seaplane station, worked out one cell of the lot at a
// time. First the crews with the jumps: a run-up to each kicker and a tape
// measure behind some. Then names and pictures wherever there is room. Parking
// bays fill what is left, in rows that carry on from cell to cell. Everything
// comes from the cell's number, so the lot is the same on every visit.
import { STUNT_CELL, type Ramp } from '../stuntPark';
import { GRID_LANE_OFFSET, getGridSlotPosition } from '../track';
import { JumpField, KICKER } from './jumps';
import { INK, rgb, type Rgb } from './look';
import type { Stencil, StencilId, StencilSheet, Word } from './stencils';
import { createRandom } from './textures';

/** How a mark is drawn. The numbers are shared with the shader in lot.ts. */
export const MARKS = {
  /** A plain bar of paint. */
  bar: 0,
  /** Cut from the stencil sheet. */
  stencil: 1,
  /** A ring; `a` is how wide the line is. */
  ring: 2,
  /** Slanted stripes; `a` is their pitch. */
  hatch: 3,
  /** A broken line along its length; `a` is the pitch, `b` the painted share. */
  dashes: 4,
  /** Spilt oil. `a` is a seed. */
  oil: 5,
  /** Rubber: a streak along its length, or with `a` set a ring that wide. `b` is a seed. */
  skid: 6,
  /** A lamp let into the ground: dull by day, lit at night. */
  lamp: 7,
  /** Chevrons marching along its length; `a` is the pitch, `b` the painted share. */
  chevrons: 8,
} as const;
export type MarkKind = keyof typeof MARKS;

export type Mark = {
  kind: MarkKind;
  x: number;
  y: number;
  angle: number;
  /** Half the size along `angle`, and across it. */
  long: number;
  wide: number;
  ink: Rgb;
  /** 0 fresh, 1 all gone. */
  wear: number;
  a?: number;
  b?: number;
  stencil?: Stencil;
};

/** The old slabs lie at an angle to everything painted since. */
export const SKEW = (-14 * Math.PI) / 180;

/** Strips of tarmac laid across the apron, one about every so many units each way. */
export const LANE_PITCH = 2480;

/** The same 0..1 for the same numbers, here and in the shader. */
export function chance(i: number, j: number, salt: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}

/** Middle and half width of the k-th lane. Axis 0 runs along x, axis 1 along y. */
export const lane = (k: number, axis: 0 | 1) => ({
  at: (k + (chance(k, axis, 7) - 0.5) * 0.42) * LANE_PITCH + 420,
  half: 112 + chance(k, axis, 8) * 34,
});

type Box = { x: number; y: number; angle: number; long: number; wide: number };

const ink = {
  cream: rgb(INK.cream), navy: rgb(INK.navy), vermilion: rgb(INK.vermilion), mustard: rgb(INK.mustard), teal: rgb(INK.teal), deep: rgb(INK.deep), rubber: rgb(INK.rubber),
};

/** Do two turned boxes come within `gap` of each other? */
function touching(a: Box, b: Box, gap: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [one, other] of [[a, b], [b, a]]) {
    const c = Math.cos(one.angle), s = Math.sin(one.angle);
    const turn = other.angle - one.angle;
    const tc = Math.abs(Math.cos(turn)), ts = Math.abs(Math.sin(turn));
    if (Math.abs(dx * c + dy * s) > one.long + gap + other.long * tc + other.wide * ts) return false;
    if (Math.abs(-dx * s + dy * c) > one.wide + gap + other.long * ts + other.wide * tc) return false;
  }
  return true;
}

const boxOf = (ramp: Ramp): Box => ({ x: ramp.x, y: ramp.y, angle: ramp.angle, long: ramp.halfLength, wide: ramp.halfWidth });

/** How the approach to a kicker is painted. */
type RunUp = { style: 'carpet' | 'arrow' | 'bare'; length: number; half: number };
function runUp(ramp: Ramp): RunUp {
  const roll = chance(Math.round(ramp.x * 8), Math.round(ramp.y * 8), 31);
  return { style: roll < 0.5 ? 'carpet' : roll < 0.8 ? 'arrow' : 'bare', length: 250, half: 74 };
}

function runUpBox(ramp: Ramp): Box | null {
  const { style, length, half } = runUp(ramp);
  if (ramp.kind !== 'kicker' || style === 'bare') return null;
  const back = ramp.halfLength + length / 2;
  return { x: ramp.x - Math.cos(ramp.angle) * back, y: ramp.y - Math.sin(ramp.angle) * back, angle: ramp.angle, long: length / 2, wide: half };
}

const GRID = getGridSlotPosition(0);
/** The start: ten boxes, the station's name above them and its wind rose ahead. */
const HOME: Box = { x: GRID.x - 170, y: 0, angle: 0, long: 330, wide: GRID_LANE_OFFSET + 40 };
const HOME_ROSE: Box = { x: GRID.x + 470, y: 40, angle: 0, long: 185, wide: 185 };
const HOME_NAME: Box = { x: GRID.x + 20, y: GRID.y - 175, angle: 0, long: 440, wide: 55 };
const homeBoxes = [HOME, HOME_ROSE, HOME_NAME];

type Picture = { box: Box; marks: Mark[] };

export class LotPainter {
  private readonly ideas = new Map<string, Picture | null>();

  constructor(private readonly field: JumpField, private readonly stencils: StencilSheet['stencils']) {}

  /** Everything painted, spilt or worn into one cell. */
  paint(i: number, j: number): Mark[] {
    const marks: Mark[] = [];
    const [x0, y0] = [i * STUNT_CELL, j * STUNT_CELL];
    const random = createRandom(i * 48611 + j * 22189 + 5);
    const ramps = this.field.around(x0 + STUNT_CELL / 2, y0 + STUNT_CELL / 2);
    const here = ramps.filter((r) => Math.floor(r.x / STUNT_CELL) === i && Math.floor(r.y / STUNT_CELL) === j);

    const painted: Box[] = [...homeBoxes];
    for (const ramp of ramps) {
      const box = runUpBox(ramp);
      if (box) painted.push(box);
    }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const picture = this.picture(i + di, j + dj);
      if (picture) painted.push(picture.box);
    }

    this.dirt(marks, x0, y0, random);
    this.bays(marks, i, j, ramps, painted);
    for (const ramp of here) if (ramp.kind === 'kicker') this.approach(marks, ramp, ramps, painted, random);
    marks.push(...(this.picture(i, j)?.marks ?? []));
    if (Math.floor(GRID.x / STUNT_CELL) === i && Math.floor(GRID.y / STUNT_CELL) === j) this.home(marks);
    return marks;
  }

  private stencil(id: StencilId, x: number, y: number, angle: number, height: number, colour: Rgb, wear: number): Mark {
    const stencil = this.stencils[id];
    return { kind: 'stencil', x, y, angle, long: (height * stencil.aspect) / 2, wide: height / 2, ink: colour, wear, stencil };
  }

  /** A number, its digits centred on the point. */
  private number(marks: Mark[], value: number, x: number, y: number, angle: number, height: number, colour: Rgb, wear: number) {
    const digits = [...String(value)].map((d) => this.stencils[`n${d}` as StencilId]);
    const gap = height * 0.09;
    const total = digits.reduce((sum, d) => sum + d.aspect * height, gap * (digits.length - 1));
    let t = -total / 2;
    for (const stencil of digits) {
      const w = stencil.aspect * height;
      marks.push({ kind: 'stencil', x: x + Math.cos(angle) * (t + w / 2), y: y + Math.sin(angle) * (t + w / 2), angle, long: w / 2, wide: height / 2, ink: colour, wear, stencil });
      t += w + gap;
    }
  }

  private home(marks: Mark[]) {
    for (let slot = 0; slot < 10; slot++) {
      const { x, y } = getGridSlotPosition(slot);
      marks.push({ kind: 'bar', x: x + 36, y, angle: 0, long: 2.4, wide: 24, ink: ink.cream, wear: 0.16 });
      for (const side of [-1, 1]) marks.push({ kind: 'bar', x: x + 21, y: y + side * 24, angle: 0, long: 17, wide: 2.2, ink: ink.cream, wear: 0.2 });
      this.number(marks, slot + 1, x - 46, y, Math.PI / 2, 20, ink.cream, 0.24);
    }
    marks.push({ kind: 'hatch', x: GRID.x + 78, y: 0, angle: Math.PI / 2, long: GRID_LANE_OFFSET + 44, wide: 11, ink: ink.vermilion, wear: 0.12, a: 34 });
    for (const side of [-1, 1]) marks.push({ kind: 'bar', x: GRID.x + 78 + side * 14, y: 0, angle: Math.PI / 2, long: GRID_LANE_OFFSET + 44, wide: 1.7, ink: ink.cream, wear: 0.15 });
    marks.push(this.stencil('rose', HOME_ROSE.x, HOME_ROSE.y, 0, 360, ink.deep, 0.24));
    marks.push(this.stencil('idroscalo', HOME_NAME.x, HOME_NAME.y, 0, 104, ink.vermilion, 0.2));
  }

  /** The names and pictures. Where two would overlap, one of them was painted over. */
  private picture(i: number, j: number): Picture | null {
    const mine = this.idea(i, j);
    if (!mine) return null;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      if (di === 0 && dj === 0) continue;
      const other = this.idea(i + di, j + dj);
      if (other && chance(i + di, j + dj, 34) > chance(i, j, 34) && touching(mine.box, other.box, 60)) return null;
    }
    return mine;
  }

  /** What the cell would like to have in it, before looking at its neighbours. */
  private idea(i: number, j: number): Picture | null {
    const key = `${i},${j}`;
    const known = this.ideas.get(key);
    if (known !== undefined) return known;
    if (this.ideas.size > 600) this.ideas.clear();
    const made = this.compose(i, j);
    this.ideas.set(key, made);
    return made;
  }

  private compose(i: number, j: number): Picture | null {
    const [cx, cy] = [(i + 0.5) * STUNT_CELL, (j + 0.5) * STUNT_CELL];
    const ramps = this.field.around(cx, cy);
    const random = createRandom(i * 9173 + j * 60013 + 77);
    const taken: Box[] = [...ramps.map(boxOf), ...homeBoxes];
    for (const ramp of ramps) {
      const box = runUpBox(ramp);
      if (box) taken.push(box);
    }
    const free = (box: Box, gap: number) => taken.every((t) => !touching(box, t, gap));
    const settle = (long: number, wide: number, angles: readonly number[], tries: number): Box | null => {
      for (let n = 0; n < tries; n++) {
        const box = { x: cx + (random() - 0.5) * STUNT_CELL * 0.9, y: cy + (random() - 0.5) * STUNT_CELL * 0.9, angle: angles[n % angles.length], long, wide };
        if (free(box, 26) && !onLane(box)) return box;
      }
      return null;
    };
    const bold = [ink.navy, ink.vermilion, ink.deep, ink.teal] as const;
    const colour = bold[Math.floor(random() * bold.length)];
    const wear = 0.26 + random() * 0.2;

    // A cell the crews left alone is where the big pictures are
    const alone = !ramps.some((r) => Math.floor(r.x / STUNT_CELL) === i && Math.floor(r.y / STUNT_CELL) === j);
    if (alone) {
      const kinds = ['plane', 'rose', 'swallow', 'sun', 'swallow'] as const;
      const id = kinds[Math.floor(random() * kinds.length)];
      const size = id === 'swallow' ? 250 : id === 'sun' ? 260 : 330;
      const angle = id === 'rose' ? 0 : id === 'plane' ? SKEW + (Math.floor(random() * 4) * Math.PI) / 2 : 0;
      const box = settle((size * this.stencils[id].aspect) / 2, size / 2, [angle], 14);
      if (box) {
        const marks = [this.stencil(id, box.x, box.y, angle, size, id === 'plane' ? ink.navy : id === 'sun' ? ink.mustard : colour, id === 'plane' ? 0.42 : wear)];
        return { box, marks };
      }
    }
    if ((i + j) % 2 !== 0) return null;

    // A stand number in a ring, or a word
    if (random() < 0.4) {
      const r = 62 + random() * 22;
      const box = settle(r, r, [0], 16);
      if (!box) return null;
      const marks: Mark[] = [{ kind: 'ring', x: box.x, y: box.y, angle: 0, long: r, wide: r, ink: colour, wear, a: 9 }];
      this.number(marks, 1 + Math.floor(random() * 98), box.x, box.y, 0, r * 0.92, colour, wear);
      return { box, marks };
    }
    const words: readonly Word[] = ['volare', 'ciao', 'capo', 'salto', 'circo', 'piano', 'idroscalo'];
    const id = words[Math.floor(random() * words.length)];
    for (const cap of [96, 74, 54]) {
      const box = settle((cap * this.stencils[id].aspect) / 2, cap / 2, [0, 0, -Math.PI / 2], 14);
      if (box) return { box, marks: [this.stencil(id, box.x, box.y, box.angle, cap, colour, wear)] };
    }
    return null;
  }

  /** What the crews painted round their kicker. */
  private approach(marks: Mark[], ramp: Ramp, ramps: readonly Ramp[], painted: readonly Box[], random: () => number) {
    const c = Math.cos(ramp.angle), s = Math.sin(ramp.angle);
    const others = ramps.filter((r) => r !== ramp).map(boxOf);
    const put = (mark: Omit<Mark, 'x' | 'y' | 'angle'> & { turn?: number }, u: number, v: number) => {
      const box = { x: ramp.x + u * c - v * s, y: ramp.y + u * s + v * c, angle: ramp.angle + (mark.turn ?? 0), long: mark.long, wide: mark.wide };
      if (others.every((o) => !touching(box, o, 4))) marks.push({ ...mark, x: box.x, y: box.y, angle: box.angle });
    };
    const { style, length, half } = runUp(ramp);
    const foot = -ramp.halfLength;
    const first = random() < 0.5 ? ink.vermilion : ink.cream;

    // The line round it: exactly what throws you, plus a hand's width
    for (const side of [-1, 1]) {
      put({ kind: 'bar', long: ramp.halfLength + 13, wide: 2.2, ink: ink.cream, wear: 0.3 }, 0, side * (ramp.halfWidth + 11));
      put({ kind: 'bar', long: 2.2, wide: ramp.halfWidth + 13, ink: ink.cream, wear: 0.3 }, side * (ramp.halfLength + 11), 0);
    }
    if (style === 'carpet') {
      put({ kind: 'chevrons', long: 92, wide: half - 12, ink: first, wear: 0.22, a: 61.5, b: 0.42 }, foot - 114, 0);
      for (const side of [-1, 1]) put({ kind: 'bar', long: length / 2 - 8, wide: 2.6, ink: ink.cream, wear: 0.24 }, foot - length / 2 - 8, side * half);
      const words: readonly Word[] = ['decollo', 'coraggio', 'volare', 'salto'];
      const word = this.stencils[words[Math.floor(random() * words.length)]];
      const cap = Math.min(40, ((half - 12) * 2) / word.aspect);
      put({ kind: 'stencil', turn: Math.PI / 2, long: (cap * word.aspect) / 2, wide: cap / 2, ink: ink.cream, wear: 0.2, stencil: word }, foot - length + 18, 0);
    } else if (style === 'arrow') {
      const arrow = this.stencils.arrow;
      for (const k of [0, 1]) put({ kind: 'stencil', long: 62, wide: 62 / arrow.aspect, ink: first, wear: 0.26, stencil: arrow }, foot - 84 - k * 128, 0);
    }
    // Lamps in the ground, two rows leading up to the timber
    if (style !== 'bare') {
      for (let n = 0; n < 5; n++) for (const side of [-1, 1]) put({ kind: 'lamp', long: 5, wide: 5, ink: n === 0 ? ink.vermilion : ink.mustard, wear: 0 }, foot - 26 - n * 56, side * (half + 13));
    }

    // A tape measure beyond the lip, one line every ten metres
    if (chance(Math.round(ramp.x), Math.round(ramp.y), 33) < 0.42) {
      for (let n = 3; n <= 8; n++) {
        const u = KICKER.lip + n * 114;
        const box: Box = { x: ramp.x + (u + 14) * c, y: ramp.y + (u + 14) * s, angle: ramp.angle, long: 22, wide: 46 };
        if (others.some((o) => touching(box, o, 12)) || painted.some((o) => touching(box, o, 12))) continue;
        put({ kind: 'bar', long: 2.6, wide: n % 5 === 0 ? 66 : 42, ink: ink.cream, wear: 0.2 }, u, 0);
        this.number(marks, n * 10, ramp.x + (u + 20) * c, ramp.y + (u + 20) * s, ramp.angle + Math.PI / 2, 24, ink.cream, 0.2);
      }
    }
    // Where everyone comes down
    for (let n = 0; n < 4; n++) {
      const u = 380 + random() * 560, v = (random() - 0.5) * ramp.halfWidth;
      const lean = (random() - 0.5) * 0.3, long = 44 + random() * 60;
      for (const side of [-1, 1]) {
        put({ kind: 'skid', turn: lean, long, wide: 2.7, ink: ink.rubber, wear: 0.5 + random() * 0.4, a: 0, b: random() }, u - side * 10.5 * Math.sin(lean), v + side * 10.5 * Math.cos(lean));
      }
    }
  }

  /** Rows of parking bays, two deep, that run on through the cells of one district. */
  private bays(marks: Mark[], i: number, j: number, ramps: readonly Ramp[], painted: readonly Box[]) {
    const bj = Math.floor(j / 2);
    const bi = Math.floor((i + Math.floor(chance(bj, 0, 41) * 3)) / 3);
    const kind = chance(bi, bj, 42);
    if (kind > 0.7) return;
    const across = kind < 0.38;
    const pitch = 74, deep = 122;
    const colour = [ink.cream, ink.deep, ink.cream, ink.vermilion, ink.cream][Math.floor(chance(bi, bj, 43) * 5)];
    const wear = 0.12 + chance(bi, bj, 44) * 0.2;
    const spine = ((across ? j : i) + 0.02 + chance(bi, bj, 45) * 0.14) * STUNT_CELL;
    const jumps = ramps.map(boxOf);
    const box = (along: number, off: number, long: number, wide: number): Box =>
      (across ? { x: along, y: spine + off, angle: 0, long, wide } : { x: spine + off, y: along, angle: 0, long: wide, wide: long });
    const start = (across ? i : j) * STUNT_CELL;
    const from = Math.ceil(start / pitch), to = Math.ceil((start + STUNT_CELL) / pitch);
    // Whether a car could be parked here, looking a little past both ends of the cell
    const room = new Map<string, boolean>();
    const fits = (n: number, side: number) => {
      const key = `${n},${side}`;
      let yes = room.get(key);
      if (yes === undefined) {
        const bay = box((n + 0.5) * pitch, (side * deep) / 2, pitch / 2, deep / 2);
        yes = jumps.every((o) => !touching(bay, o, 22)) && painted.every((o) => !touching(bay, o, 14)) && !onLane(bay);
        room.set(key, yes);
      }
      return yes;
    };
    // Never fewer than three together: a row, not a leftover
    const row = (n: number, side: number) => fits(n, side) && ((fits(n - 1, side) && (fits(n - 2, side) || fits(n + 1, side))) || (fits(n + 1, side) && fits(n + 2, side)));
    for (let n = from; n < to; n++) {
      for (const side of [-1, 1]) {
        const bay = row(n, side);
        if (bay || row(n - 1, side)) marks.push({ kind: 'bar', ...box(n * pitch, (side * deep) / 2, 2.3, deep / 2), ink: colour, wear: wear + chance(n, side + 1, 47) * 0.2 });
      }
      if (row(n, -1) || row(n, 1)) marks.push({ kind: 'bar', ...box((n + 0.5) * pitch, 0, pitch / 2, 2.3), ink: colour, wear });
    }
  }

  /** What forty years of flying boats and lorries leave behind. */
  private dirt(marks: Mark[], x0: number, y0: number, random: () => number) {
    const somewhere = () => ({ x: x0 + random() * STUNT_CELL, y: y0 + random() * STUNT_CELL });
    for (let n = 0; n < 3; n++) {
      const r = 8 + random() ** 2 * 34;
      marks.push({ kind: 'oil', ...somewhere(), angle: random() * 6.28, long: r, wide: r * (0.6 + random() * 0.4), ink: ink.rubber, wear: 0.35 + random() * 0.3, a: random() });
    }
    if (random() < 0.34) {
      // Someone could not resist
      const r = 46 + random() * 30, spot = somewhere(), turn = random() * 6.28;
      for (const [dr, dx, dy] of [[0, 0, 0], [21, 0, 0], [6, 17, 9], [27, 17, 9]]) {
        marks.push({ kind: 'skid', x: spot.x + dx, y: spot.y + dy, angle: turn + dx * 0.09, long: r + dr, wide: r + dr, ink: ink.rubber, wear: 0.55 + random() * 0.3, a: 5.4, b: random() });
      }
    }
    const lid = random();
    if (lid < 0.3) marks.push(this.stencil('manhole', ...spot(somewhere()), random() * 6.28, 24, ink.rubber, 0.12));
    else if (lid < 0.45) marks.push(this.stencil('drain', ...spot(somewhere()), SKEW, 17, ink.rubber, 0.12));
    else if (lid < 0.72) marks.push(this.stencil('ring', ...spot(somewhere()), random() * 6.28, 19, ink.rubber, 0.1));
  }
}

const spot = ({ x, y }: { x: number; y: number }) => [x, y] as const;

/** Nothing is painted across the edge of a strip of tarmac. */
function onLane(box: Box) {
  const c = Math.abs(Math.cos(box.angle)), s = Math.abs(Math.sin(box.angle));
  for (const axis of [0, 1] as const) {
    const at = axis === 0 ? box.y : box.x, reach = axis === 0 ? box.long * s + box.wide * c : box.long * c + box.wide * s;
    const near = Math.round((at - 420) / LANE_PITCH);
    for (let k = near - 1; k <= near + 1; k++) {
      const strip = lane(k, axis);
      if (Math.abs(at - strip.at) < strip.half + reach + 14) return true;
    }
  }
  return false;
}
