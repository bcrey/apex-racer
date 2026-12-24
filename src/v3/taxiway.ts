// The mustard line across the lot. It always leads somewhere: from one great
// picture to the next, round the jumps, in long straights and wide bends. Follow
// it and you will have seen everything the station has to show.
import { rampsInRect, type Ramp } from '../stuntPark';
import { GRID_AREA, groundOf, type Gallery, type Landmark } from './landmarks';
import { areaOf, fence, fieldAt, gapTo, note, runwayGap, type Area } from './lotPlan';

/** A straight stretch, from its start on. */
export type Leg = { x: number; y: number; angle: number; length: number };
export type Route = { from: Landmark; to: Landmark; legs: Leg[] };

/** The way is looked for on a grid this fine. It never falls on a drain. */
const STEP = 62;
/** Room the line needs on either side of its middle, and how round its bends are. */
const GAP = 34;
const BEND = 150;
/** How far a line may stray from the two pictures. */
const STRAY = 560;

/** What a step costs: straight on, at a slant, for every turn, and how many times that over a runway or under a picture. */
const STRAIGHT = 10, SLANT = 14, TURN = 22;
const TARMAC = 4, PAINTED = 3;
const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const FAR = 1e9;
/** Places looked at before a search is called off. */
const PATIENCE = 24000;

const snap = (v: number) => Math.floor(v / STEP);
const middle = (k: number) => (k + 0.5) * STEP;

export class Taxiways {
  private readonly routes = new Map<string, Route | null>();
  private cost = new Int32Array(0);
  private before = new Int32Array(0);

  /** `runUp` says what is painted before and behind a kicker. */
  constructor(private readonly gallery: Gallery, private readonly runUp: (ramp: Ramp) => { approach: Area | null; landing: Area | null }) {}

  /** The line from the picture in a field to the one in the next, eastwards or `down` the page. */
  at(i: number, j: number, down: boolean): Route | null {
    const key = `${i},${j},${down}`, known = this.routes.get(key);
    if (known !== undefined) return known;
    const [from, to] = this.ends(i, j, down);
    return note(this.routes, key, from && to && this.find(from, to), 260);
  }

  /** Every line that may come within `reach` of a spot. Finding one takes a while, so those that cannot stray this far are left alone. */
  near(x: number, y: number, reach: number): Route[] {
    const [i, j] = fieldAt(x, y), room = STRAY + STEP * 2 + reach, found: Route[] = [];
    const between = (v: number, a: number, b: number) => v > Math.min(a, b) - room && v < Math.max(a, b) + room;
    for (let side = -1; side <= 1; side++) for (let along = -2; along <= 1; along++) for (const down of [false, true]) {
      const field = [down ? i + side : i + along, down ? j + along : j + side] as const;
      const [from, to] = this.ends(...field, down);
      const route = from && to && between(x, from.x, to.x) && between(y, from.y, to.y) && this.at(...field, down);
      if (route) found.push(route);
    }
    return found;
  }

  private ends(i: number, j: number, down: boolean) { return [this.gallery.at(i, j), this.gallery.at(down ? i : i + 1, down ? j + 1 : j)] as const; }

  knows(i: number, j: number, down: boolean) { return this.routes.has(`${i},${j},${down}`); }

  private find(from: Landmark, to: Landmark): Route | null {
    const [i0, i1] = [snap(Math.min(from.x, to.x) - STRAY), snap(Math.max(from.x, to.x) + STRAY)];
    const [j0, j1] = [snap(Math.min(from.y, to.y) - STRAY), snap(Math.max(from.y, to.y) + STRAY)];
    const [wide, high] = [i1 - i0 + 1, j1 - j0 + 1];
    /** How many times over a step onto each spot is paid for: 0 where there is no way through. */
    const toll = new Uint8Array(wide * high).fill(1);
    const stamp = (area: Area, gap: number, value: number) => {
      const reach = Math.hypot(area.long, area.wide) + gap, away = fence(area);
      for (let j = Math.max(j0, snap(area.y - reach)); j <= Math.min(j1, snap(area.y + reach)); j++) {
        for (let i = Math.max(i0, snap(area.x - reach)); i <= Math.min(i1, snap(area.x + reach)); i++) {
          if (away(middle(i), middle(j)) < gap) toll[(j - j0) * wide + i - i0] = value;
        }
      }
    };
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) if (runwayGap(middle(i + i0), middle(j + j0)) < GAP) toll[j * wide + i] = TARMAC;
    for (const picture of [from, to]) for (const area of groundOf(picture)) stamp(area, GAP, PAINTED);
    const [x, y] = [middle((i0 + i1) / 2), middle((j0 + j1) / 2)];
    for (const picture of this.gallery.around(x, y, (Math.max(wide, high) * STEP) / 2)) {
      if (picture !== from && picture !== to) for (const area of groundOf(picture)) stamp(area, GAP, 0);
    }
    stamp(GRID_AREA, GAP, 0);
    for (const ramp of rampsInRect(middle(i0) - 300, middle(j0) - 300, middle(i1) + 300, middle(j1) + 300)) {
      if (ramp.id === from.ramp?.id || ramp.id === to.ramp?.id) continue;
      const { approach, landing } = this.runUp(ramp);
      stamp(areaOf(ramp), GAP, 0);
      if (approach) stamp(approach, GAP, 0);
      if (landing) stamp(landing, GAP, 0);
    }
    const spots = this.search(toll, wide, high, [snap(from.x) - i0, snap(from.y) - j0], [snap(to.x) - i0, snap(to.y) - j0]);
    if (!spots) return null;
    // Only what lies between the two pictures is painted
    const under = (picture: Landmark, [i, j]: readonly number[]) => groundOf(picture).some((area) => gapTo(area, middle(i + i0), middle(j + j0)) < GAP);
    let start = 0;
    spots.forEach((spot, k) => { if (under(from, spot)) start = k + 1; });
    const end = spots.findIndex((spot, k) => k >= start && under(to, spot));
    const line = spots.slice(start, end < 0 ? undefined : end).map(([i, j]) => [middle(i + i0), middle(j + j0)] as const);
    return line.length > 2 ? { from, to, legs: rounded(line) } : null;
  }

  /** The cheapest way over the grid, turning by an eighth at a time. */
  private search(toll: Uint8Array, wide: number, high: number, [ai, aj]: readonly [number, number], [bi, bj]: readonly [number, number]): (readonly [number, number])[] | null {
    const states = wide * high * 8;
    if (this.cost.length < states) [this.cost, this.before] = [new Int32Array(states), new Int32Array(states)];
    const { cost, before } = this;
    cost.fill(FAR, 0, states);
    const left = (i: number, j: number) => {
      const [dx, dy] = [Math.abs(i - bi), Math.abs(j - bj)];
      return STRAIGHT * Math.max(dx, dy) + (SLANT - STRAIGHT) * Math.min(dx, dy);
    };
    // Costs are small whole numbers, so whatever is next to look at waits in a tray for its cost
    const trays: number[][] = [];
    const offer = (state: number, price: number, last: number, i: number, j: number) => {
      if (price >= cost[state]) return;
      cost[state] = price;
      before[state] = last;
      (trays[price + left(i, j)] ??= []).push(state);
    };
    for (let way = 0; way < 8; way++) offer((aj * wide + ai) * 8 + way, 0, -1, ai, aj);
    let looked = 0;
    for (let price = 0; price < trays.length; price++) {
      const tray = trays[price];
      if (!tray) continue;
      while (tray.length) {
        const state = tray.pop()!, way = state & 7, spot = state >> 3;
        const i = spot % wide, j = (spot - i) / wide;
        if (cost[state] + left(i, j) < price) continue;
        if (i === bi && j === bj) {
          const spots: (readonly [number, number])[] = [];
          for (let s = state; s >= 0; s = before[s]) spots.push([(s >> 3) % wide, Math.floor((s >> 3) / wide)]);
          return spots.reverse();
        }
        if (++looked > PATIENCE) return null;
        for (let turn = -1; turn <= 1; turn++) {
          const next = (way + turn) & 7, [di, dj] = WAYS[next];
          const [ni, nj] = [i + di, j + dj];
          if (ni < 0 || nj < 0 || ni >= wide || nj >= high) continue;
          const fee = toll[nj * wide + ni];
          if (fee > 0) offer((nj * wide + ni) * 8 + next, cost[state] + (next & 1 ? SLANT : STRAIGHT) * fee + (turn ? TURN : 0), state, ni, nj);
        }
      }
    }
    return null;
  }
}

/** The same line, driven the other way. */
export const backwards = (legs: readonly Leg[]): Leg[] =>
  legs.map(({ x, y, angle, length }) => ({ x: x + length * Math.cos(angle), y: y + length * Math.sin(angle), angle: angle + Math.PI, length })).reverse();

/** Joins the dots: straights, with each corner drawn as a round of short chords. */
function rounded(line: readonly (readonly [number, number])[]): Leg[] {
  const corners = line.filter(([x, y], k) => {
    if (k === 0 || k === line.length - 1) return true;
    return line[k + 1][0] - x !== x - line[k - 1][0] || line[k + 1][1] - y !== y - line[k - 1][1];
  });
  const legs: Leg[] = [];
  let [x, y] = corners[0];
  for (let k = 1; k < corners.length; k++) {
    const [px, py] = corners[k - 1], [cx, cy] = corners[k];
    const angle = Math.atan2(cy - py, cx - px);
    if (k === corners.length - 1) {
      legs.push({ x, y, angle, length: Math.hypot(cx - x, cy - y) });
      break;
    }
    const [nx, ny] = corners[k + 1], after = Math.atan2(ny - cy, nx - cx);
    const turn = Math.atan2(Math.sin(after - angle), Math.cos(after - angle));
    const cut = Math.min(BEND * Math.tan(Math.abs(turn) / 2), Math.hypot(cx - px, cy - py) / 2, Math.hypot(nx - cx, ny - cy) / 2);
    const length = Math.hypot(cx - x, cy - y) - cut;
    if (length > 1) legs.push({ x, y, angle, length });
    [x, y] = [cx - cut * Math.cos(angle), cy - cut * Math.sin(angle)];
    const parts = 5, radius = cut / Math.tan(Math.abs(turn) / 2), chord = 2 * radius * Math.sin(Math.abs(turn) / parts / 2);
    for (let p = 0; p < parts; p++) {
      const a = angle + (turn * (p + 0.5)) / parts;
      legs.push({ x, y, angle: a, length: chord });
      x += chord * Math.cos(a);
      y += chord * Math.sin(a);
    }
  }
  return legs;
}
