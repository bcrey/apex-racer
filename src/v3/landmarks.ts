// The pictures on the seaplane station, one to a field, each as long as a
// hangar: painted for people who look down on it. Most are finished by the
// flying circus. Their bumps are the head of an octopus, the shell of a snail,
// the face of the sun, and one kicker is the wing of a racing seaplane.
import type { Ramp } from '../stuntPark';
import { getGridSlotPosition } from '../track';
import { Brush, type Mark } from './brush';
import { areaOf, CORNER, cardAt, chance, disc, fence, FIELD, fieldAt, gapTo, note, rampsRound, runwayGap, touching, type Area, type Card } from './lotPlan';
import type { Stencils } from './stencils';

/** Where a picture went, and how far everything else stays away from its middle. */
type Site = { x: number; y: number; room: number; angle: number; ramp?: Ramp };
export type Landmark = {
  card: Card;
  /** What the signs to it say. */
  name: string;
  /** The jump it is built round. */
  ramp?: Ramp;
  x: number;
  y: number;
  /** Ground that nobody else may paint on. */
  keep: Area[];
  marks: Mark[];
};

/** All the ground a picture covers, with the jump it is painted round. */
export const groundOf = ({ keep, ramp }: Landmark): readonly Area[] => (ramp ? [...keep, areaOf(ramp)] : keep);

const GRID = getGridSlotPosition(0);
/** The start: ten boxes on the runway, and the station's own sign ahead of them. */
export const GRID_AREA: Area = { x: GRID.x - 194, y: 0, angle: 0, long: 300, wide: 128 };
const SIGN = { x: GRID.x + 480, y: 0 };
/** The apron beside the grid, which is the first thing anyone sees. */
export const STAGE: Area = { x: GRID.x, y: -328, angle: 0, long: 236, wide: 126 };

/** Sites picked by hand for the fields everyone sees first: a jump, or a spot between them. */
const CHOSEN: Record<string, string | readonly [number, number]> = {
  '1,0': '5,-2', '0,1': '0,2', '0,-1': '0,-3', '-1,0': '-3,0', '-1,-1': '-4,-4', '1,1': [3280, 3220], '1,-1': [4000, -1580],
};

/** The ways an arrow to another port may point, all of them readable from the south. */
const HEADINGS = [0, 0.42, -0.42, 0.84, -0.84, Math.PI, Math.PI + 0.42, Math.PI - 0.42];
const PORTS = [['GENOVA', 120, -28], ['ROMA', 430, 48], ['NAPOLI', 620, 40], ['BASTIA', 190, 75], ['TUNISI', 830, 100], ['NIZZA', 64, 168], ['MARSIGLIA', 225, 190], ['TORINO', 130, 262]] as const;

/** One field as its painter finds it. */
class Survey {
  readonly ramps: Ramp[];
  private readonly taken: { ramp: Ramp; area: Area; gap: ReturnType<typeof fence> }[];

  constructor(readonly i: number, readonly j: number) {
    this.ramps = rampsRound(i, j);
    this.taken = this.ramps.map((ramp) => ({ ramp, area: areaOf(ramp), gap: fence(areaOf(ramp)) }));
  }

  inside(x: number, y: number) {
    const u = x - CORNER.x - this.i * FIELD, v = y - CORNER.y - this.j * FIELD;
    return u >= 0 && u < FIELD && v >= 0 && v < FIELD;
  }

  /** How far it is from here to the nearest jump, runway or grid box. */
  room(x: number, y: number, except?: Ramp) {
    let room = Math.min(runwayGap(x, y), gapTo(GRID_AREA, x, y));
    for (const { ramp, gap } of this.taken) if (ramp !== except) room = Math.min(room, gap(x, y));
    return room;
  }

  /** Is this ground free of jumps and runways? */
  free(area: Area, gap: number, except?: Ramp) {
    if (this.taken.some((t) => t.ramp !== except && touching(area, t.area, gap))) return false;
    const [c, s] = [Math.cos(area.angle), Math.sin(area.angle)];
    const steps = Math.ceil(area.long / 75);
    for (let k = -steps; k <= steps; k++) for (const side of [-1, 0, 1]) {
      const [u, v] = [(area.long * k) / steps, area.wide * side];
      if (runwayGap(area.x + u * c - v * s, area.y + u * s + v * c) < gap) return false;
    }
    return true;
  }

  private chosen() { return CHOSEN[`${this.i},${this.j}`]; }

  /** The bump with the most open ground round it, and with room for `body` where the picture is longer than it is wide. */
  bump(least: number, body?: (ramp: Ramp) => Area): Site | null {
    const pick = this.chosen();
    let best: Site | null = null;
    for (const ramp of this.ramps) {
      if (ramp.kind !== 'bump' || !this.inside(ramp.x, ramp.y)) continue;
      const room = this.room(ramp.x, ramp.y, ramp);
      if (ramp.id === pick) return { x: ramp.x, y: ramp.y, room, angle: 0, ramp };
      if (room >= least && room > (best?.room ?? 0) && (!body || this.free(body(ramp), 14, ramp))) best = { x: ramp.x, y: ramp.y, room, angle: 0, ramp };
    }
    return best;
  }

  /** Open ground with at least this much room round it, the roomiest first. */
  private spots(least: number): Site[] {
    const pick = this.chosen();
    if (pick && typeof pick !== 'string') return [{ x: pick[0], y: pick[1], room: this.room(...pick), angle: 0 }];
    const step = 103, found: Site[] = [];
    for (let v = step / 2; v < FIELD; v += step) for (let u = step / 2; u < FIELD; u += step) {
      const [x, y] = [CORNER.x + this.i * FIELD + u, CORNER.y + this.j * FIELD + v];
      const room = this.room(x, y);
      if (room > least) found.push({ x, y, room, angle: 0 });
    }
    return found.sort((a, b) => b.room - a.room);
  }

  /** The middle of the widest gap between the jumps. */
  gap(least: number): Site | null {
    const best = this.spots(least - 50).slice(0, 6).map((site) => {
      for (let reach = 52; reach > 8; reach /= 2) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [x, y] = [site.x + dx * reach, site.y + dy * reach];
        const room = this.room(x, y);
        if (room > site.room && this.inside(x, y)) site = { x, y, room, angle: 0 };
      }
      return site;
    }).sort((a, b) => b.room - a.room)[0];
    return best && best.room >= least ? best : null;
  }

  /** The largest of these sizes at which a box fits into the field, turned one of these ways. */
  fit(long: number, wide: number, sizes: readonly number[], angles: readonly number[]): (Area & { size: number }) | null {
    const spots = this.spots(wide * sizes[sizes.length - 1]);
    for (const size of sizes) for (const { x, y, room } of spots) {
      if (room < wide * size) break;
      for (const angle of angles) {
        const area = { x, y, angle, long: long * size, wide: wide * size };
        const [c, s] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
        const [w, h] = [area.long * c + area.wide * s + 24, area.long * s + area.wide * c + 24];
        if (this.inside(x - w, y - h) && this.inside(x + w, y + h) && this.free(area, 18)) return { ...area, size };
      }
    }
    return null;
  }
}

type Picture = Omit<Landmark, 'card' | 'name'> & { name?: string };
type Painter = (field: Survey, stencils: Stencils) => Picture | null;

const NAMES: Record<Card, string> = {
  name: 'CAPO APICE', octopus: 'POLPO', racer: 'IDROCORSA', sun: 'SOLE', rose: 'ROSA DEI VENTI', target: 'BERSAGLIO', snail: 'LUMACA', circus: 'CIRCO', swallow: 'RONDINE', tortoise: 'TARTARUGA',
};

const PAINTERS: Record<Card, Painter> = {
  /** At the start, the station's own sign. Everywhere else, the way to another port. */
  name(field, stencils) {
    if (field.i === 0 && field.j === 0) return stationSign(stencils);
    const first = Math.floor(chance(field.i, field.j, 63) * HEADINGS.length);
    const area = field.fit(480, 118, [1.3, 1.15, 1, 0.86], [...HEADINGS.slice(first), ...HEADINGS.slice(0, first)]);
    return area && portArrow(area, area.size, stencils);
  },

  octopus(field, stencils) {
    const site = field.bump(300);
    if (!site?.ramp) return null;
    const R = site.ramp.halfWidth;
    const b = new Brush(stencils, site.x, site.y);
    const keep: Area[] = [disc(site.x, site.y, R + 70)];
    for (let k = 0; k < 8; k++) {
      const turn = ((k + 0.5) / 8) * Math.PI * 2 + (chance(k, field.i * 31 + field.j, 61) - 0.5) * 0.16;
      const flip = chance(k, field.i * 31 + field.j, 62) < 0.5;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      // As long as the jumps around it allow
      for (const scale of [1.6, 1.42, 1.26, 1.1, 0.95, 0.8]) {
        const id = scale > 1.2 && (k * 3 + field.i) % 8 < 5 ? 'reach' : 'arm';
        const [, top, right, bottom] = stencils.piece(id).box;
        const mid = ((top + bottom) / 2) * scale * (flip ? -1 : 1), out = R + 4 + (right / 2) * scale;
        const area: Area = { x: site.x + out * c - mid * s, y: site.y + out * s + mid * c, angle: turn, long: (right / 2) * scale, wide: ((bottom - top) / 2) * scale };
        if (scale > 0.8 && !field.free(area, 18, site.ramp)) continue;
        if (!field.free(area, 4, site.ramp)) break;
        b.piece(id, (R + 4) * c, (R + 4) * s, scale, 'vermilion', { turn, flip });
        keep.push(area);
        break;
      }
    }
    return { ...site, keep, marks: b.marks };
  },

  sun(field, stencils) {
    const site = field.bump(290);
    if (!site?.ramp) return null;
    const R = site.ramp.halfWidth, reach = Math.min(site.room - 24, R * 3.6);
    const b = new Brush(stencils, site.x, site.y);
    b.ring(R + 26, 9, 'mustard');
    const from = R + 42;
    for (let k = 0; k < 12; k++) {
      const turn = (k / 12) * Math.PI * 2 - Math.PI / 2;
      b.piece('ray', from * Math.cos(turn), from * Math.sin(turn), (reach - from) / 100, 'mustard', { turn, stretch: [1, 0.86 * (from / (reach - from))] });
      const next = turn + Math.PI / 12, long = (reach - from) * 0.84;
      b.piece('flame', from * Math.cos(next), from * Math.sin(next), long / 100, 'vermilion', { turn: next, stretch: [1, 0.8 * (from / long)] });
    }
    return { ...site, keep: [disc(site.x, site.y, reach)], marks: b.marks };
  },

  rose(field, stencils) {
    const site = field.gap(280);
    if (!site) return null;
    const r = Math.min(site.room - 22, 520);
    const b = new Brush(stencils, site.x, site.y);
    b.ring(r, r * 0.028, 'navy').ring(r * 0.86, r * 0.012, 'navy');
    b.ring(r * 0.845, r * 0.05, 'navy', { b: 72, c: 0.13 });
    for (let k = 0; k < 12; k++) b.round(String(k * 3 || 36).padStart(2, '0'), r * 0.91, (k / 12) * Math.PI * 2, r * 0.074, k ? 'navy' : 'vermilion');
    // Each point has a light and a dark side, as they were drawn when they were cut in wood
    const point = (turn: number, long: number, wide: number, dark: 'navy' | 'vermilion' | 'teal') => {
      b.piece('point', 0, 0, long / 100, dark, { turn, stretch: [wide, 1] });
      b.piece('point', 0, 0, long / 100, 'cream', { turn, stretch: [-wide, 1] });
    };
    for (let k = 0; k < 8; k++) point(((k + 0.5) / 8) * Math.PI * 2, r * 0.44, 0.55, 'teal');
    for (let k = 1; k < 8; k += 2) point((k / 8) * Math.PI * 2, r * 0.6, 0.72, 'navy');
    for (let k = 0; k < 8; k += 2) point((k / 8) * Math.PI * 2, r * 0.77, 0.82, k ? 'navy' : 'vermilion');
    b.disc(0, 0, r * 0.075, 'cream').ring(r * 0.075, r * 0.02, 'navy').disc(0, 0, r * 0.026, 'vermilion');
    return { ...site, keep: [disc(site.x, site.y, r)], marks: b.marks };
  },

  /** For the landing contest: it lies where one of the kickers sets you down. */
  target(field, stencils) {
    let best: { x: number; y: number; r: number; way: Area; ramp: Ramp } | null = null;
    for (const ramp of field.ramps) {
      if (ramp.kind !== 'kicker' || !field.inside(ramp.x, ramp.y)) continue;
      const [c, s] = [Math.cos(ramp.angle), Math.sin(ramp.angle)];
      for (let far = 520; far <= 940; far += 60) {
        const [x, y] = [ramp.x + c * far, ramp.y + s * far];
        if (!field.inside(x, y)) continue;
        const r = Math.min(field.room(x, y) - 20, 340);
        if (r <= (best?.r ?? 190)) continue;
        const [from, to] = [ramp.halfLength + 26, far - r - 22], middle = (from + to) / 2;
        const way: Area = { x: ramp.x + c * middle, y: ramp.y + s * middle, angle: ramp.angle, long: (to - from) / 2, wide: 8 };
        if (field.free(way, 14, ramp)) best = { x, y, r, way, ramp };
      }
    }
    if (!best) return null;
    const { x, y, r, way } = best;
    const b = new Brush(stencils, x, y);
    for (const [k, ink] of (['vermilion', 'cream', 'vermilion', 'cream', 'navy'] as const).entries()) b.ring(r * (1 - k * 0.21), k < 4 ? r * 0.21 : r * 0.16, ink);
    for (const [k, points] of ['10', '25', '50'].entries()) for (const side of [-1, 1]) b.word(points, 0, side * r * (0.895 - k * 0.21), r * 0.12, k % 2 ? 'vermilion' : 'cream');
    b.word('100', 0, 0, r * 0.1, 'cream');
    // The flight, as the judges drew it
    const flight = new Brush(stencils, way.x, way.y, way.angle).put('dashes', 0, 0, way.long, way.wide, 'vermilion', { a: 58, b: 0.6 });
    return { x, y, keep: [disc(x, y, r), way], marks: [...b.marks, ...flight.marks] };
  },

  snail(field, stencils) {
    const site = field.bump(280, ({ x, y, halfWidth: R }) => ({ x, y: y + R * 0.04, angle: 0, long: R * 2.62, wide: R * 1.36 }));
    if (!site?.ramp) return null;
    const s = site.ramp.halfWidth / 100;
    const b = new Brush(stencils, site.x, site.y);
    b.piece('snail', 0, 0, s, 'cream');
    const word = field.free({ x: site.x, y: site.y + 196 * s, angle: 0, long: 250 * s, wide: 48 * s }, 16);
    if (word) b.word('LUMACA', 0, 196 * s, 84 * s, 'cream');
    return { ...site, keep: [{ x: site.x, y: site.y + (word ? 60 : 4) * s, angle: 0, long: 262 * s, wide: (word ? 190 : 136) * s }], marks: b.marks };
  },

  circus(field, stencils) {
    const site = field.bump(330);
    if (!site?.ramp) return null;
    const r = Math.min(site.room - 18, 460), R = site.ramp.halfWidth;
    const b = new Brush(stencils, site.x, site.y);
    b.ring(r, r * 0.1, 'cream').ring(r, r * 0.1, 'vermilion', { b: 28, c: 0.5 });
    b.ring(r * 0.885, r * 0.3, 'navy');
    b.round('CIRCO VOLANTE', r * 0.735, 0, r * 0.17, 'mustard', r * 0.012);
    for (const k of [-2, -1, 0, 1, 2]) {
      const a = Math.PI + k * 0.4;
      b.piece('star', Math.sin(a) * r * 0.735, -Math.cos(a) * r * 0.735, r * 0.00092, 'cream', { turn: a });
    }
    b.ring(r * 0.57, r * 0.57 - R - 22, 'straw', { wear: 0.42 });
    return { ...site, keep: [disc(site.x, site.y, r)], marks: b.marks };
  },

  swallow(field, stencils) {
    const area = field.fit(420, 272, [1.2, 1.1, 1, 0.92, 0.83, 0.74], [0]);
    if (!area) return null;
    const { x, y, long, wide, size } = area;
    const b = new Brush(stencils, x, y);
    b.bar(0, 0, long, wide, 'vermilion');
    for (const side of [-1, 1]) {
      b.bar(0, side * (wide - 16 * size), long - 13 * size, 3 * size, 'cream');
      b.bar(side * (long - 16 * size), 0, 3 * size, wide - 19 * size, 'cream');
    }
    b.piece('swallow', 88 * size, -76 * size, 2.85 * size, 'navy', { turn: -0.12 });
    b.word('BITTER', -262 * size, -196 * size, 46 * size, 'cream');
    b.word('RONDINE', 0, 178 * size, 128 * size, 'cream');
    return { x, y, keep: [area], marks: b.marks };
  },

  tortoise(field, stencils) {
    const site = field.bump(250, ({ x, y, halfWidth: R }) => ({ x: x + R * 0.2, y, angle: 0, long: R * 2.06, wide: R * 1.7 }));
    if (!site?.ramp) return null;
    const s = site.ramp.halfWidth / 100;
    const b = new Brush(stencils, site.x, site.y);
    b.piece('tortoise', 0, 0, s, 'navy');
    const keep: Area[] = [{ x: site.x + 20 * s, y: site.y, angle: 0, long: 206 * s, wide: 170 * s }];
    const word: Area = { x: site.x, y: site.y + 222 * s, angle: 0, long: 262 * s, wide: 40 * s };
    if (field.free(word, 16)) {
      b.word('TARTARUGA', 0, 222 * s, 70 * s, 'vermilion');
      keep.push(word);
    }
    // Going flat out
    const wake: Area = { x: site.x - 262 * s, y: site.y, angle: 0, long: 70 * s, wide: 92 * s };
    if (field.free(wake, 16)) {
      for (const [v, u, long] of [[-78, -250, 54], [0, -272, 62], [78, -244, 50]]) b.bar(u * s, v * s, long * s, 7 * s, 'cream');
      keep.push(wake);
    }
    return { ...site, keep, marks: b.marks };
  },

  racer(field, stencils) {
    let best: { ramp: Ramp; room: number; keep: Area[] } | null = null;
    for (const ramp of field.ramps) {
      if (ramp.kind !== 'kicker' || !field.inside(ramp.x, ramp.y)) continue;
      const along = (u: number, long: number): Area => ({ x: ramp.x + Math.cos(ramp.angle) * u, y: ramp.y + Math.sin(ramp.angle) * u, angle: ramp.angle, long, wide: 158 });
      const keep = [along(-244, 156), along(176, 90)];
      if (!keep.every((area) => field.free(area, 18, ramp))) continue;
      const room = field.room(ramp.x, ramp.y, ramp);
      if (room > (best?.room ?? 0)) best = { ramp, room, keep };
    }
    if (!best) return null;
    const { ramp, keep } = best;
    return { x: ramp.x, y: ramp.y, ramp, keep, marks: new Brush(stencils, ramp.x, ramp.y, ramp.angle).piece('racer', 0, 0, 1, 'vermilion').marks };
  },
};

/** A disc with the station's name across it, as every airfield had one so that pilots knew where they were. */
function stationSign(stencils: Stencils): Picture {
  const { x, y } = SIGN, r = 306;
  const b = new Brush(stencils, x, y, 0, 0.1);
  b.disc(0, 0, r, 'cream').ring(r, 44, 'navy');
  b.ring(r - 14, 16, 'cream', { b: 36, c: 0.16 });
  for (let k = 0; k < 8; k++) {
    const turn = (k / 8) * Math.PI * 2, long = k % 2 ? 176 : 244, wide = k % 2 ? 0.7 : 0.86;
    b.piece('point', 0, 0, long / 100, k ? 'teal' : 'vermilion', { turn, stretch: [wide, 1] });
    b.piece('point', 0, 0, long / 100, k ? 'turquoise' : 'coral', { turn, stretch: [-wide, 1] });
  }
  b.bar(0, 0, 392, 74, 'cream').bar(0, 0, 384, 66, 'vermilion');
  b.word('CAPO APICE', 0, 0, 92, 'cream');
  return { x, y, keep: [disc(x, y, r), { x, y, angle: 0, long: 392, wide: 74 }, STAGE], marks: b.marks };
}

/** An arrow as long as a hangar, with the name of the port it points to and how far that is. */
function portArrow(area: Area, size: number, stencils: Stencils): Picture {
  const heading = ((area.angle * 180) / Math.PI + 360) % 360;
  const off = (bearing: number) => Math.abs(((bearing - heading + 540) % 360) - 180);
  const [port, far] = PORTS.reduce((a, b) => (off(b[2]) < off(a[2]) ? b : a));
  const b = new Brush(stencils, area.x, area.y, area.angle, 0.14);
  const head = 118 * size, tail = -area.long, neck = area.long - 132 * size;
  b.bar((tail + neck) / 2, 0, (neck - tail) / 2, 70 * size, 'vermilion');
  b.piece('head', neck, 0, head / 100, 'vermilion', { stretch: [1.02, 1] });
  // Upright for whoever reads it, whichever way it points
  const back = Math.cos(area.angle) < 0, side = back ? -1 : 1;
  const km = `${far} KM`, fit = Math.min(size, (neck - tail) / (b.measure(port, 88) + b.measure(km, 50) + 90));
  const cap = 88 * fit, small = 50 * fit, name = b.measure(port, cap), tally = b.measure(km, small);
  const gap = 34 * fit, left = -(name + gap + tally) / 2, middle = (tail + neck) / 2 + 16 * size;
  const turn = back ? Math.PI : 0;
  b.word(port, middle + side * (left + name / 2), 0, cap, 'cream', { turn });
  b.word(km, middle + side * (left + name + gap + tally / 2), side * ((cap - small) / 2), small, 'mustard', { turn });
  return { name: port, x: area.x, y: area.y, keep: [area], marks: b.marks };
}

/** What stands in each field, worked out once. */
export class Gallery {
  private readonly sketches = new Map<string, Landmark | null>();
  private readonly fields = new Map<string, Landmark | null>();

  constructor(private readonly stencils: Stencils) {}

  /** The picture in a field. Where two would run into each other, one of the painters went home. */
  at(i: number, j: number): Landmark | null {
    const key = `${i},${j}`, known = this.fields.get(key);
    return known === undefined ? note(this.fields, key, this.hang(i, j), NOTES) : known;
  }

  knows(i: number, j: number) { return this.fields.has(`${i},${j}`); }

  private hang(i: number, j: number): Landmark | null {
    const mine = this.sketch(i, j);
    if (!mine) return null;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const other = di || dj ? this.sketch(i + di, j + dj) : null;
      if (other && rank(i + di, j + dj) > rank(i, j) && mine.keep.some((a) => other.keep.some((b) => touching(a, b, 40)))) return null;
    }
    return mine;
  }

  /** Every picture that can reach into this square. */
  around(x: number, y: number, reach: number) {
    const [i0, j0] = fieldAt(x - reach - FAR, y - reach - FAR), [i1, j1] = fieldAt(x + reach + FAR, y + reach + FAR);
    const list: Landmark[] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const landmark = this.at(i, j);
      if (landmark) list.push(landmark);
    }
    return list;
  }

  private sketch(i: number, j: number): Landmark | null {
    const key = `${i},${j}`, known = this.sketches.get(key);
    if (known !== undefined) return known;
    const card = cardAt(i, j), made = PAINTERS[card](new Survey(i, j), this.stencils);
    return note(this.sketches, key, made && { name: NAMES[card], ...made, card }, NOTES);
  }
}

/** How far from its middle a picture can reach. */
export const FAR = 800;
/** Fields remembered: all that the lines round here can touch, twice over. */
const NOTES = 320;
const rank = (i: number, j: number) => (CHOSEN[`${i},${j}`] || (i === 0 && j === 0) ? 2 : chance(i, j, 34));
