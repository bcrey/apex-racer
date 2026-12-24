// Who painted what on the seaplane station, worked out one cell of the lot at a
// time. The great pictures come first, then the runways, then what the crews
// with the jumps need: an arrow up to each kicker and a pair of bars to come
// down on. Everything keeps clear of the jumps and of everything before it, and
// all of it comes from the cell's number, so the lot is the same on every visit.
import { rampsInRect, STUNT_CELL, type Ramp } from '../stuntPark';
import { getGridSlotPosition } from '../track';
import { Brush, type Mark } from './brush';
import { Gallery, GRID_AREA } from './landmarks';
import { areaOf, chance, fieldAt, groundAt, RUNWAY, RUNWAYS, runwayGap, touching, type Area } from './lotPlan';
import type { Stencils } from './stencils';
import { crewOf } from './stuntProps';

/** What belongs to one kicker. */
type RunUp = { approach: Area | null; landing: Area | null };

const GRID = getGridSlotPosition(0);
const APPROACH = { long: 118, wide: 66, foot: 40 };
const LANDING = { far: 690, long: 84, wide: 92 };

/** Does an area lie half on the tarmac and half off it, or in two fields? That would look like a mistake. */
function straddles({ x, y, angle, long, wide }: Area) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const spots = [-1, 0, 1].flatMap((k) => [-1, 1].map((m) => [x + k * long * c - m * wide * s, y + k * long * s + m * wide * c] as const));
  const gaps = spots.map((spot) => runwayGap(...spot));
  if (Math.max(...gaps) < -18) return false;
  return Math.min(...gaps) < 14 || new Set(spots.map((spot) => fieldAt(...spot).join())).size > 1;
}

export class LotPainter {
  readonly gallery: Gallery;
  private readonly runUps = new Map<string, RunUp>();

  constructor(private readonly stencils: Stencils) {
    this.gallery = new Gallery(stencils);
  }

  /** Everything painted, or left by a tyre, in one cell. */
  paint(i: number, j: number): Mark[] {
    const [x0, y0] = [i * STUNT_CELL, j * STUNT_CELL];
    const [cx, cy] = [x0 + STUNT_CELL / 2, y0 + STUNT_CELL / 2];
    const inside = (x: number, y: number) => Math.floor(x / STUNT_CELL) === i && Math.floor(y / STUNT_CELL) === j;
    const ramps = rampsInRect(x0 - STUNT_CELL, y0 - STUNT_CELL, x0 + STUNT_CELL * 1.5, y0 + STUNT_CELL * 1.5);
    const marks: Mark[] = [];

    const pictures = this.gallery.around(cx, cy, STUNT_CELL);
    for (const picture of pictures) if (inside(picture.x, picture.y)) marks.push(...picture.marks);

    const taken: Area[] = [...ramps.map(areaOf), GRID_AREA, ...pictures.flatMap((p) => p.keep)];
    for (const ramp of ramps) {
      const { approach, landing } = this.runUp(ramp);
      if (approach) taken.push(approach);
      if (landing) taken.push(landing);
    }
    this.runways(marks, [x0, y0], inside, taken);
    for (const ramp of ramps) if (inside(ramp.x, ramp.y)) this.crew(marks, ramp);
    if (inside(GRID.x, GRID.y)) this.grid(marks);
    return marks;
  }

  /** Room for an arrow and a landing: only where they are whole, and nobody was there before. */
  private runUp(ramp: Ramp): RunUp {
    let known = this.runUps.get(ramp.id);
    if (known) return known;
    known = { approach: null, landing: null };
    if (ramp.kind === 'kicker') {
      const around = rampsInRect(ramp.x - STUNT_CELL * 2, ramp.y - STUNT_CELL * 2, ramp.x + STUNT_CELL * 2, ramp.y + STUNT_CELL * 2);
      const first = around.filter((other) => other.kind === 'kicker' && other.id !== ramp.id && senior(other, ramp));
      const taken = [...around.filter((other) => other.id !== ramp.id).map(areaOf), GRID_AREA, ...this.gallery.around(ramp.x, ramp.y, STUNT_CELL * 1.6).flatMap((p) => p.keep)];
      const open = (area: Area, others: Area[]) => !straddles(area) && taken.every((t) => !touching(area, t, 18)) && others.every((o) => !touching(area, o, 18));
      const approach = approachOf(ramp), landing = landingOf(ramp);
      if (open(approach, first.map(approachOf))) known.approach = approach;
      if (open(landing, [...around.filter((other) => other.kind === 'kicker').map(approachOf), ...first.map(landingOf)])) known.landing = landing;
    }
    if (this.runUps.size > 400) this.runUps.clear();
    this.runUps.set(ramp.id, known);
    return known;
  }

  /** The crew's own marks: which way in, and where they expect you back. */
  private crew(marks: Mark[], ramp: Ramp) {
    const { approach, landing } = this.runUp(ramp);
    const b = new Brush(this.stencils, ramp.x, ramp.y, ramp.angle, 0.14);
    const ink = ({ x, y }: Area) => (runwayGap(x, y) < 0 || groundAt(x, y).deep ? 'cream' : crewOf(ramp).ground);
    if (approach) {
      const at = -ramp.halfLength - APPROACH.foot - APPROACH.long;
      b.piece('arrow', at, 0, APPROACH.long / 120, ink(approach));
      for (let n = 0; n < 4; n++) for (const side of [-1, 1]) b.put('lamp', at + APPROACH.long * (0.86 - n * 0.6), side * (APPROACH.wide + 24), 5, 5, n ? 'mustard' : 'vermilion', { wear: 0 });
    }
    if (landing) {
      for (const side of [-1, 1]) {
        b.bar(LANDING.far, side * 62, LANDING.long, 22, ink(landing));
        for (let n = 0; n < 2; n++) b.put('skid', LANDING.far + 30 - n * 70, side * 10.5 + (n - 0.5) * 24, 74 + n * 20, 2.8, 'rubber', { turn: (n - 0.5) * 0.05, wear: 0.4, b: chance(Math.round(ramp.x), Math.round(ramp.y), n + side) });
      }
    }
    marks.push(...b.marks);
  }

  /** Ten boxes and a line, on the first runway anyone here ever drove down. */
  private grid(marks: Mark[]) {
    const b = new Brush(this.stencils, 0, 0, 0, 0.16);
    for (let slot = 0; slot < 10; slot++) {
      const { x, y } = getGridSlotPosition(slot);
      b.bar(x + 36, y, 2.4, 24, 'cream');
      for (const side of [-1, 1]) b.bar(x + 21, y + side * 24, 17, 2.2, 'cream');
      b.word(String(slot + 1), x - 46, y, 20, 'cream', { turn: Math.PI / 2 });
    }
    b.put('chequer', GRID.x + 61, 0, 16, 128, 'cream', { a: 16 });
    marks.push(...b.marks);
  }

  /** Runway markings, as they still are: keys, a number, bars to touch down on, a broken line down the middle. */
  private runways(marks: Mark[], [x0, y0]: [number, number], inside: (x: number, y: number) => boolean, taken: readonly Area[]) {
    for (const { angle, at, pitch, start, period, pad, names } of RUNWAYS) {
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      // The stretch of this set of runways that can cross the cell
      const corners = [0, 1].flatMap((a) => [0, 1].map((b) => [x0 + a * STUNT_CELL, y0 + b * STUNT_CELL]));
      const along = corners.map(([x, y]) => x * c + y * s), across = corners.map(([x, y]) => y * c - x * s - at);
      const lane = Math.round((Math.min(...across) + Math.max(...across)) / 2 / pitch) * pitch;
      if (Math.min(...across) - lane > RUNWAY + 40 || Math.max(...across) - lane < -RUNWAY - 40) continue;
      const near = taken.filter((t) => Math.abs(t.y * c - t.x * s - at - lane) < RUNWAY + 40 + Math.max(t.long, t.wide));
      const b = new Brush(this.stencils, -(at + lane) * s, (at + lane) * c, angle, 0.2);
      const spot = (u: number, v: number) => [u * c - (v + at + lane) * s, u * s + (v + at + lane) * c] as const;
      const open = (u: number, v: number, long: number, wide: number) => {
        const [x, y] = spot(u, v);
        return near.every((t) => !touching({ x, y, angle, long, wide }, t, 16));
      };
      const mine = (u: number, v: number) => inside(...spot(u, v));
      const [from, to] = [Math.min(...along), Math.max(...along)];

      // Edge lines, in runs that stop short of whatever stands on them; lamps outside them
      for (const side of [-1, 1]) {
        const v = side * (RUNWAY - 12), step = 15.5;
        let run: number | null = null;
        for (let n = Math.floor(from / step); n * step < to + step; n++) {
          const u = n * step, on = mine(u, v) && open(u, v, step / 2, 4);
          if (on && run === null) run = u;
          if (!on && run !== null) { b.bar((run + u - step) / 2, v, (u - run) / 2, 3.4, 'cream'); run = null; }
          if (n % 10 === 0 && mine(u, side * (RUNWAY + 13)) && open(u, side * (RUNWAY + 13), 6, 6)) b.put('lamp', u, side * (RUNWAY + 13), 5, 5, 'cream', { wear: 0 });
        }
      }
      // Each runway by itself, from both ends
      const length = period - pad;
      for (let k = Math.floor((from - start) / period); start + k * period < to + 700; k++) {
        const head = start + k * period;
        for (let u = head + 465; u < head + length - 400; u += 155) if (u > from - 60 && u < to + 60 && mine(u, 0) && open(u, 0, 46, 5)) b.bar(u, 0, 46, 3.6, 'cream');
        for (const [end, turn, name] of [[head, 1, names[0]], [head + length, -1, names[1]]] as const) {
          if (end < from - 1300 || end > to + 1300) continue;
          for (let n = -5; n <= 5; n++) {
            const u = end + turn * 62, v = n * 25;
            if (n !== 0 && mine(u, v) && open(u, v, 62, 7)) b.bar(u, v, 62, 7, 'cream');
          }
          const number = end + turn * 252;
          if (mine(number, 0) && open(number, 0, 74, 100)) b.word(name, number, 0, 132, 'cream', { turn: (turn * Math.PI) / 2 });
          for (const [far, wide] of [[640, 20], [950, 11], [1260, 5]]) for (const side of [-1, 1]) {
            const u = end + turn * far;
            if (mine(u, side * 74) && open(u, side * 74, 62, 34)) for (const v of wide === 20 ? [74] : wide === 11 ? [60, 90] : [54, 74, 94]) b.bar(u, side * v, 62, wide, 'cream');
          }
        }
        // The pad in front of each: keep off, except at the start
        if (k !== 0 || angle !== 0) for (let n = 0; n < 5; n++) for (const side of [-1, 1]) {
          const u = head - 190 - n * 260, v = side * 62;
          if (mine(u, v) && open(u, v, 78, 62)) b.bar(u, v, 88, 7, 'mustard', { turn: side * 0.78 });
        }
      }
      marks.push(...b.marks);
    }
  }
}

const approachOf = (ramp: Ramp): Area => ahead(ramp, -ramp.halfLength - APPROACH.foot - APPROACH.long, APPROACH.long, APPROACH.wide + 34);
const landingOf = (ramp: Ramp): Area => ahead(ramp, LANDING.far, LANDING.long, LANDING.wide);
const ahead = (ramp: Ramp, u: number, long: number, wide: number): Area => ({ x: ramp.x + Math.cos(ramp.angle) * u, y: ramp.y + Math.sin(ramp.angle) * u, angle: ramp.angle, long, wide });

/** Which of two crews was here first. */
const senior = (a: Ramp, b: Ramp) => seniority(a) > seniority(b);
const seniority = (ramp: Ramp) => chance(Math.round(ramp.x * 8), Math.round(ramp.y * 8), 51);
