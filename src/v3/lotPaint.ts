// Who painted what on the seaplane station, worked out one cell of the lot at a
// time. The great pictures come first, then the runways, then what the crews
// with the jumps need: an arrow up to each kicker and a pair of bars to come
// down on. Everything keeps clear of the jumps and of everything before it, and
// all of it comes from the cell's number, so the lot is the same on every visit.
import { rampsInRect, STUNT_CELL, type Ramp } from '../stuntPark';
import { getGridSlotPosition } from '../track';
import { Brush, type Mark } from './brush';
import { Gallery, GRID_AREA, STAGE } from './landmarks';
import { areaOf, chance, disc, fieldAt, groundAt, note, RUNWAY, RUNWAYS, runwayGap, touching, type Area } from './lotPlan';
import type { Stencils } from './stencils';
import { crewOf } from './stuntProps';
import { backwards, Taxiways, type Leg } from './taxiway';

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
  private readonly taxiways: Taxiways;
  private readonly runUps = new Map<string, RunUp>();
  /** The field round which every line is known. */
  private scouted = '';

  constructor(private readonly stencils: Stencils) {
    this.gallery = new Gallery(stencils);
    this.taxiways = new Taxiways(this.gallery, (ramp) => this.runUp(ramp));
  }

  /** Everything painted, or left by a tyre, in one cell. */
  paint(i: number, j: number): Mark[] {
    const [x0, y0] = [i * STUNT_CELL, j * STUNT_CELL];
    const [cx, cy] = [x0 + STUNT_CELL / 2, y0 + STUNT_CELL / 2];
    const inside = (x: number, y: number) => Math.floor(x / STUNT_CELL) === i && Math.floor(y / STUNT_CELL) === j;
    const ramps = rampsInRect(x0 - STUNT_CELL, y0 - STUNT_CELL, x0 + STUNT_CELL * 1.5, y0 + STUNT_CELL * 1.5);
    const cell: Area = { x: cx, y: cy, angle: 0, long: STUNT_CELL / 2, wide: STUNT_CELL / 2 };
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
    const routes = linksRound(cx, cy).flatMap((link) => this.taxiways.at(...link) ?? []);
    for (const { legs, from, to } of routes) {
      this.taxi(marks, legs, cell, inside);
      const inTheWay = () => [...taken, ...routes.flatMap((other) => (other.legs === legs ? [] : other.legs.map(beside)))];
      this.signpost(marks, legs, to.name, inside, inTheWay);
      this.signpost(marks, backwards(legs), from.name, inside, inTheWay);
    }
    for (const ramp of ramps) if (inside(ramp.x, ramp.y)) this.crew(marks, ramp);
    if (inside(GRID.x, GRID.y)) this.grid(marks);
    return marks;
  }

  /** Works out one more thing that cells round here will ask for: a job for a frame with nothing else to do. False once all is known. */
  scout(x: number, y: number) {
    const [i, j] = fieldAt(x, y), here = `${i},${j}`;
    if (here === this.scouted) return false;
    const field = within(5).find(([di, dj]) => !this.gallery.knows(i + di, j + dj));
    if (field) {
      this.gallery.at(i + field[0], j + field[1]);
      return true;
    }
    for (const [di, dj] of within(3)) for (const down of [false, true]) {
      if (this.taxiways.knows(i + di, j + dj, down)) continue;
      this.taxiways.at(i + di, j + dj, down);
      return true;
    }
    this.scouted = here;
    return false;
  }

  /** Tells which ground round here nobody has painted and nobody comes down on. `own` is what whoever asks may stand right next to. */
  clearing(x: number, y: number, reach: number, own: readonly Area[]): (area: Area) => boolean {
    const far = reach + 800, here = disc(x, y, reach);
    const taken = [
      GRID_AREA,
      ...rampsInRect(x - far, y - far, x + far, y + far).flatMap((ramp) => (ramp.kind === 'kicker' ? [areaOf(ramp), flightOf(ramp)] : [areaOf(ramp)])),
      ...this.gallery.around(x, y, reach).flatMap((picture) => picture.keep.filter((area) => !own.includes(area))),
      ...linksRound(x, y).flatMap((link) => this.taxiways.at(...link)?.legs.map(beside) ?? []),
    ].filter((area) => touching(area, here));
    return (area) => runwayGap(area.x, area.y) > area.long + 24 && !taken.some((t) => touching(area, t, 12));
  }

  /** Room for an arrow and a landing: only where they are whole, and nobody was there before. */
  private runUp(ramp: Ramp): RunUp {
    const known = this.runUps.get(ramp.id);
    if (known) return known;
    const runUp: RunUp = { approach: null, landing: null };
    if (ramp.kind === 'kicker') {
      const around = rampsInRect(ramp.x - STUNT_CELL * 2, ramp.y - STUNT_CELL * 2, ramp.x + STUNT_CELL * 2, ramp.y + STUNT_CELL * 2);
      const first = around.filter((other) => other.kind === 'kicker' && other.id !== ramp.id && senior(other, ramp));
      const taken = [...around.filter((other) => other.id !== ramp.id).map(areaOf), GRID_AREA, ...this.gallery.around(ramp.x, ramp.y, STUNT_CELL * 1.6).flatMap((p) => p.keep)];
      const open = (area: Area, others: Area[]) => !straddles(area) && taken.every((t) => !touching(area, t, 18)) && others.every((o) => !touching(area, o, 18));
      const approach = approachOf(ramp), landing = landingOf(ramp);
      if (open(approach, first.map(approachOf))) runUp.approach = approach;
      if (open(landing, [...around.filter((other) => other.kind === 'kicker').map(approachOf), ...first.map(landingOf)])) runUp.landing = landing;
    }
    return note(this.runUps, ramp.id, runUp, 4000);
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
        for (let n = 0; n < 2; n++) b.put('skid', LANDING.far + 12 - n * 24, side * 10.5 + (n - 0.5) * 24, LANDING.long - 14, 2.8, 'rubber', { turn: (n - 0.5) * 0.05, wear: 0.4, b: chance(Math.round(ramp.x), Math.round(ramp.y), n + side) });
      }
    }
    marks.push(...b.marks);
  }

  /** One line, as far as it runs through this cell. It stops at a bar before a runway and goes on behind it. */
  private taxi(marks: Mark[], legs: readonly Leg[], cell: Area, inside: Inside) {
    for (const leg of legs) {
      if (!touching(beside(leg), cell)) continue;
      const { x, y, angle, length } = leg;
      const b = new Brush(this.stencils, x, y, angle, 0.18);
      const spot = (u: number) => [x + u * Math.cos(angle), y + u * Math.sin(angle)] as const;
      const piece = (from: number, to: number) => { if (to > from && inside(...spot((from + to) / 2))) b.put('line', (from + to) / 2, 0, (to - from) / 2 + 1, 6.4, 'mustard', { a: 1.9 }); };
      const steps = Math.ceil(length / 20);
      let run: number | null = null;
      for (let k = 0; k <= steps; k++) {
        const u = Math.min(length, k * 20), open = runwayGap(...spot(u)) > 24;
        if (open && run === null) {
          run = u;
          if (k > 0 && inside(...spot(u))) b.bar(u, 0, 2.6, 30, 'mustard').bar(u - 9, 0, 2.6, 30, 'mustard');
        }
        if (run === null || (open && k < steps && u - run < 240)) continue;
        piece(run, u);
        if (!open && inside(...spot(u))) b.bar(u, 0, 2.6, 30, 'mustard').bar(u + 9, 0, 2.6, 30, 'mustard');
        run = open ? u : null;
      }
      marks.push(...b.marks);
    }
  }

  /** Beside the first long straight of a line: the name of whatever it leads to. */
  private signpost(marks: Mark[], legs: readonly Leg[], name: string, inside: Inside, inTheWay: () => Area[]) {
    const cap = 36, width = new Brush(this.stencils, 0, 0).measure(name, cap), long = width / 2 + 32;
    const leg = legs.slice(0, 9).find((l) => l.length > long * 2 + 100);
    if (!leg) return;
    // Upright for whoever reads it, and on the free side of the line
    const { angle } = leg, back = Math.cos(angle) < -0.01, turn = back ? angle + Math.PI : angle, way = back ? -1 : 1;
    const spots = [-1, 1].map((side) => {
      const [u, v] = [long + 90, side * way * 44];
      return { x: leg.x + u * Math.cos(angle) - v * Math.sin(angle), y: leg.y + u * Math.sin(angle) + v * Math.cos(angle), angle: turn, long, wide: cap / 2 + 3 };
    });
    if (!spots.some((spot) => inside(spot.x, spot.y))) return;
    const taken = inTheWay();
    const spot = spots.find((area) => !straddles(area) && runwayGap(area.x, area.y) > 0 && taken.every((t) => !touching(area, t, 12)));
    if (!spot || !inside(spot.x, spot.y)) return;
    const ink = groundAt(spot.x, spot.y).deep ? 'cream' : 'navy';
    marks.push(...new Brush(this.stencils, spot.x, spot.y, turn, 0.12).word(name, -way * 22, 0, cap, ink).piece('head', way * (width / 2 + 2), 0, 0.2, 'vermilion', { turn: back ? Math.PI : 0 }).marks);
  }

  /** Ten boxes and a line, on the first runway anyone here ever drove down, and beside them what this place is. */
  private grid(marks: Mark[]) {
    const b = new Brush(this.stencils, 0, 0, 0, 0.16);
    for (let slot = 0; slot < 10; slot++) {
      const { x, y } = getGridSlotPosition(slot);
      b.bar(x + 36, y, 2.4, 24, 'cream');
      for (const side of [-1, 1]) b.bar(x + 21, y + side * 24, 17, 2.2, 'cream');
      b.word(String(slot + 1), x - 46, y, 20, 'cream', { turn: Math.PI / 2 });
    }
    b.put('chequer', GRID.x + 61, 0, 16, 128, 'cream', { a: 16 });
    const apron = new Brush(this.stencils, STAGE.x, STAGE.y, 0, 0.1).word('IDROSCALO', 0, 100, 54, 'navy');
    for (const [u, v, size] of [[-66, -36, 30], [-182, 20, 24]]) apron.put('oil', u, v, size, size, 'rubber', { a: chance(u, v, 65), wear: 0.3 });
    marks.push(...b.marks, ...apron.marks);
  }

  /** Runway markings, as they still are: keys, a number, bars to touch down on, a broken line down the middle. */
  private runways(marks: Mark[], [x0, y0]: [number, number], inside: Inside, taken: readonly Area[]) {
    for (const [set, { angle, at, pitch, start, period, pad, names }] of RUNWAYS.entries()) {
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
        return runwayGap(x, y, set) > long + 10 && near.every((t) => !touching({ x, y, angle, long, wide }, t, 16));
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
/** The way up to a ramp, over it, and down again. */
const flightOf = (ramp: Ramp): Area => ahead(ramp, 215, 565, 120);
const ahead = (ramp: Ramp, u: number, long: number, wide: number): Area => ({ x: ramp.x + Math.cos(ramp.angle) * u, y: ramp.y + Math.sin(ramp.angle) * u, angle: ramp.angle, long, wide });

type Inside = (x: number, y: number) => boolean;

/** The ground a line takes up, with the names that may stand next to it. */
const beside = ({ x, y, angle, length }: Leg): Area => ({ x: x + (length / 2) * Math.cos(angle), y: y + (length / 2) * Math.sin(angle), angle, long: length / 2, wide: 58 });

/** The fields nearby, nearest first. */
const AROUND = Array.from({ length: 121 }, (_, k) => [(k % 11) - 5, Math.floor(k / 11) - 5] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
const within = (reach: number) => AROUND.filter(([i, j]) => Math.max(Math.abs(i), Math.abs(j)) <= reach);

/** Every line that may pass this way: the field it starts from, and whether it goes down the page. */
function linksRound(x: number, y: number) {
  const [i, j] = fieldAt(x, y), links: [number, number, boolean][] = [];
  for (let near = -1; near <= 1; near++) for (let along = -2; along <= 1; along++) links.push([i + along, j + near, false], [i + near, j + along, true]);
  return links;
}

/** Which of two crews was here first. */
const senior = (a: Ramp, b: Ramp) => seniority(a) > seniority(b);
const seniority = (ramp: Ramp) => chance(Math.round(ramp.x * 8), Math.round(ramp.y * 8), 51);
