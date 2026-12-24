// Two aircraft, cut from flat faces like paper models: the flying boat of the
// line that calls at Capo Apice, and the red racer that stands next to the grid.
// In the axes of the aircraft x runs to the nose, y to its right and z up.
import { INK } from './look';
import { SURFACE, type MeshBuilder, type Surface } from './mesh';

export type Point = readonly [number, number, number];
export type Facet = { points: readonly Point[]; ink: string; surface: Surface };

const middle = (points: readonly Point[]): Point => [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length) as unknown as Point;
/** Which way a face looks: up, when its corners turn from x towards y. */
export function facing([a, b, c]: readonly Point[]): Point {
  const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

class Airframe {
  readonly facets: Facet[] = [];
  private color: string = INK.cream;
  private surface: Surface = SURFACE.plain;

  ink(color: string, surface: Surface = SURFACE.plain) {
    this.color = color;
    this.surface = surface;
    return this;
  }

  /** One face, turned so that it looks away from the `heart` of what it covers. By default that is far below. */
  face(points: readonly Point[], heart: Point = [0, 0, -9999]) {
    const n = facing(points), m = middle(points);
    const out = (m[0] - heart[0]) * n[0] + (m[1] - heart[1]) * n[1] + (m[2] - heart[2]) * n[2] >= 0;
    this.facets.push({ points: out ? points : [...points].reverse(), ink: this.color, surface: this.surface });
    return this;
  }

  /** Something thin that shows from both sides. */
  sheet(points: readonly Point[]) {
    for (const side of [points, [...points].reverse()]) this.facets.push({ points: side, ink: this.color, surface: this.surface });
    return this;
  }

  /** A skin stretched from rib to rib. Every rib has as many points as the next, and there is one ink for each strip between them. */
  skin(ribs: readonly (readonly Point[])[], inks: readonly string[], heart?: Point) {
    for (let k = 0; k + 1 < ribs.length; k++) for (let m = 0; m < inks.length; m++) {
      this.ink(inks[m]).face([ribs[k][m], ribs[k][m + 1], ribs[k + 1][m + 1], ribs[k + 1][m]], heart ?? middle([...ribs[k], ...ribs[k + 1]]));
    }
    return this;
  }

  /** A wing: for each station out along it, how far forward it starts, where it ends, and its height. `tips` is the ink of the bays beyond `from`. */
  wing(stations: readonly (readonly [y: number, front: number, back: number, z: number])[], thick: number, ink: string, tips: string, from: number) {
    const ribs = stations.map(([y, a, b, z]): Point[] => [[a, y, z - thick * 0.5], [a - (a - b) * 0.14, y, z + thick * 0.55], [a - (a - b) * 0.42, y, z + thick * 0.8], [b, y, z - thick * 0.2]]);
    for (let k = 0; k + 1 < ribs.length; k++) {
      const color = Math.abs(stations[k][0] + stations[k + 1][0]) / 2 > from ? tips : ink;
      this.skin([ribs[k], ribs[k + 1]], [color, color, color], [stations[k][2], (stations[k][0] + stations[k + 1][0]) / 2, -99]);
    }
    return this;
  }

  /** A flat board with an edge, by its outline seen from above. */
  slab(outline: readonly (readonly [number, number])[], low: number, high: number) {
    const heart = middle(outline.map(([x, y]): Point => [x, y, low]));
    this.face(outline.map(([x, y]): Point => [x, y, high]));
    outline.forEach(([x, y], i) => {
      const [u, v] = outline[(i + 1) % outline.length];
      this.face([[x, y, low], [u, v, low], [u, v, high], [x, y, high]], heart);
    });
    return this;
  }

  /** A head, a wheel hub, a spinner: a low dome. */
  knob(x: number, y: number, z: number, radius: number, height: number) {
    const rim = Array.from({ length: 6 }, (_, i): Point => [x + Math.cos((i * Math.PI) / 3) * radius, y + Math.sin((i * Math.PI) / 3) * radius, z]);
    const crown = rim.map(([px, py]): Point => [x + (px - x) * 0.62, y + (py - y) * 0.62, z + height]);
    rim.forEach((p, i) => this.face([p, rim[(i + 1) % 6], crown[(i + 1) % 6], crown[i]], [x, y, z]));
    return this.face(crown);
  }
}

/** Letters as strokes, each from one point to another in shares of the height of a capital, for a brush a sixth of that wide. */
const STROKES: Record<string, readonly (readonly [number, number, number, number])[]> = {
  I: [[0.12, 0, 0.12, 1]],
  '-': [[0, 0.5, 0.4, 0.5]],
  A: [[0.02, 0, 0.42, 1], [0.42, 1, 0.82, 0], [0.18, 0.3, 0.66, 0.3]],
  P: [[0.08, 0, 0.08, 1], [0.08, 0.92, 0.6, 0.92], [0.6, 0.94, 0.6, 0.44], [0.08, 0.46, 0.6, 0.46]],
  E: [[0.08, 0, 0.08, 1], [0.08, 0.92, 0.62, 0.92], [0.08, 0.5, 0.54, 0.5], [0.08, 0.08, 0.62, 0.08]],
  X: [[0.04, 0, 0.76, 1], [0.76, 0, 0.04, 1]],
  7: [[0.02, 0.92, 0.64, 0.92], [0.6, 0.94, 0.2, 0]],
};

/** A letter lying on a wing, its head towards the nose. `lift` is the height of the wing under it. */
function letter(frame: Airframe, char: string, x: number, y: number, cap: number, lift: (x: number) => number) {
  const brush = cap * 0.085;
  const on = (u: number, v: number): Point => [x + v * cap, y + u * cap, lift(x + v * cap)];
  for (const [u0, v0, u1, v1] of STROKES[char]) {
    // Upright strokes end level with the line, level ones end square
    const upright = Math.abs(v1 - v0) > 0.3, [du, dv] = upright ? [brush / cap, 0] : [0, brush / cap];
    frame.face([on(u0 - du, v0 - dv), on(u0 + du, v0 + dv), on(u1 + du, v1 + dv), on(u1 - du, v1 - dv)]);
  }
}

/** Somebody at the controls: a leather cap, and a scarf behind it. */
function pilot(frame: Airframe, x: number, y: number, z: number, scarf: string) {
  frame.ink('#d99a74').knob(x, y, z, 2.5, 2.4).ink(INK.bark).knob(x - 0.5, y, z + 1.7, 2.6, 2);
  frame.ink(scarf, SURFACE.cloth).sheet([[x - 2, y - 1.2, z + 0.8], [x - 2, y + 1.2, z + 0.8], [x - 9, y + 2.8, z + 2.6], [x - 9.5, y + 0.4, z + 2.8]]);
  frame.sheet([[x - 9, y + 2.8, z + 2.6], [x - 9.5, y + 0.4, z + 2.8], [x - 15, y - 0.8, z + 2], [x - 14.6, y + 1.8, z + 1.8]]);
}

/** Height of the shaft the propellers of the flying boat turn on. */
export const SHAFT = 46;
/** Half its wingspan. */
export const SPAN = 126;

/** Two engines back to back over one broad wing, a hull like a boat, and fins at the waterline to keep it level. The blades come last. */
export function flyingBoat(): { facets: Facet[]; blades: Facet[] } {
  const f = new Airframe();
  const hull = ([[93, 1.5, 3, 5, 7], [84, 8, -2, 8, 12], [66, 13.5, -6, 11, 15.5], [36, 16, -8, 12, 17], [-4, 15.5, -8, 12, 17], [-44, 10, -2, 12, 17], [-78, 5, 6, 13, 18], [-106, 2.4, 12, 16, 19]] as const)
    .map(([x, w, keel, side, deck]): Point[] => [[x, -w, keel], [x, -w, side], [x, -w * 0.45, deck], [x, w * 0.45, deck], [x, w, side], [x, w, keel]]);
  f.skin(hull, [INK.vermilion, INK.vermilion, INK.cream, INK.vermilion, INK.vermilion]).face(hull[7], hull[6][0]);
  for (const s of [-1, 1]) f.ink(INK.cream).slab([[33, 14 * s], [30, 36 * s], [24, 42 * s], [-6, 42 * s], [-13, 35 * s], [-13, 12 * s]], 1.5, 5.5);

  // The cockpit is open to the sky
  f.ink(INK.rubber).face([[62, -7.5, 16.6], [62, 7.5, 16.6], [47, 7.5, 17.4], [47, -7.5, 17.4]]);
  f.ink(INK.turquoise).sheet([[63, -7, 15.6], [63, 7, 15.6], [60.5, 6, 21.5], [60.5, -6, 21.5]]);
  pilot(f, 54, -3.6, 18, INK.mustard);
  pilot(f, 54, 3.6, 18, INK.cream);

  const z = 32;
  const half = [[9, 34, -18, z], [40, 34, -18, z], [94, 33, -18, z], [108, 30, -16, z], [120, 22, -9, z], [SPAN, 12, 1, z]] as const;
  f.wing([...[...half].reverse().map(([y, a, b, h]) => [-y, a, b, h] as const), ...half], 5, INK.cream, INK.vermilion, 100);
  // Its name, for whoever looks down on it
  f.ink(INK.navy);
  [...'I-A'].forEach((char, i) => letter(f, char, -13.5, [-82, -62, -40][i], 21, (x) => z + 4.4 - (12 - x) * 0.168));
  [...'PEX'].forEach((char, i) => letter(f, char, -13.5, [23, 47, 70][i], 21, (x) => z + 4.4 - (12 - x) * 0.168));

  const pod = ([[47, 2.4], [41, 6.4], [22, 7.6], [-10, 7.2], [-27, 5], [-32, 2.2]] as const)
    .map(([x, r]): Point[] => [[x, -r, SHAFT - r], [x, -r, SHAFT + r * 0.3], [x, -r * 0.5, SHAFT + r], [x, r * 0.5, SHAFT + r], [x, r, SHAFT + r * 0.3], [x, r, SHAFT - r]]);
  f.skin(pod.slice(0, 2), Array(5).fill(INK.mustard)).skin(pod.slice(1), [INK.navy, INK.navy, INK.teal, INK.navy, INK.navy]).face(pod[5], pod[4][0]);

  const tail = [[0, -80, -109, 36], [32, -84, -108, 36], [42, -92, -103, 36]] as const;
  f.wing([...[...tail].reverse().slice(0, 2).map(([y, a, b, h]) => [-y, a, b, h] as const), ...tail], 3, INK.cream, INK.vermilion, 34);
  f.ink(INK.vermilion).sheet([[-76, 0, 18], [-90, 0, 46], [-100, 0, 52], [-100, 0, 18]]);
  for (const [k, ink] of [INK.teal, INK.cream, INK.vermilion].entries()) f.ink(ink).sheet([[-100 - k * 5, 0, 18], [-100 - k * 5, 0, 52 - k * 2.4], [-105 - k * 5, 0, 49.6 - k * 2.4], [-105 - k * 5, 0, 18]]);
  // Lit at night
  for (const [x, y, h] of [[13, SPAN, z], [13, -SPAN, z], [-115, 0, 48]]) f.ink(INK.paper, SURFACE.lamp).knob(x, y, h, 2.6, 2.2);

  const blades = new Airframe().ink(INK.rubber);
  for (const [x, way] of [[48, 1], [-33, -1]]) for (const side of [-1, 1]) {
    blades.sheet([[x - 1.6 * way, side * 2, SHAFT - 1.8], [x + 1.6 * way, side * 2, SHAFT + 1.8], [x + 1.1 * way, side * 24, SHAFT + 1.4], [x - 1.1 * way, side * 24, SHAFT - 1.4]]);
  }
  return { facets: f.facets, blades: blades.facets };
}

/** Half the length and half the span of the racer on its trolley. */
export const RACER = [43, 54] as const;

/** A racing seaplane on the trolley it is wheeled out on: all engine in front, two floats, and paint as red as your car's. */
function racer(): Facet[] {
  const f = new Airframe();
  // The trolley
  for (const y of [-17, 17]) {
    f.ink(INK.bark).slab([[26, y - 3], [26, y + 3], [-22, y + 3], [-22, y - 3]], 3, 6);
    for (const x of [18, -15]) f.ink(INK.rubber).slab([[x + 4, y * 1.42 - 1.6], [x + 4, y * 1.42 + 1.6], [x - 4, y * 1.42 + 1.6], [x - 4, y * 1.42 - 1.6]], 0, 7.6);
  }
  for (const x of [18, -15]) f.ink(INK.bark).slab([[x + 1.4, -24], [x + 1.4, 24], [x - 1.4, 24], [x - 1.4, -24]], 3.4, 5.2);
  // Two floats
  for (const y of [-17, 17]) {
    const ribs = ([[40, 0.8, 11, 12.5], [34, 3.6, 8, 13.5], [18, 5, 6.5, 14.5], [-8, 4.6, 6.5, 14], [-28, 2.8, 9, 13], [-34, 0.8, 11, 12.5]] as const)
      .map(([x, w, low, top]): Point[] => [[x, y - w, low], [x, y - w * 0.8, top - 1.4], [x, y, top], [x, y + w * 0.8, top - 1.4], [x, y + w, low]]);
    f.skin(ribs, [INK.vermilion, INK.cream, INK.cream, INK.vermilion]);
    for (const x of [16, -6]) f.ink(INK.navy).sheet([[x + 1.2, y, 14], [x - 1.2, y, 14], [x - 1.2, y * 0.3, 21], [x + 1.2, y * 0.3, 21]]);
  }
  const half = [[4, 18, -8, 23], [20, 18, -8, 23.4], [42, 15, -6, 24], [50, 11, -3, 24.2], [54, 6, 1, 24.2]] as const;
  f.wing([...[...half].reverse().map(([y, a, b, h]) => [-y, a, b, h] as const), ...half], 3, INK.vermilion, INK.cream, 41);
  const body = ([[43, 1.6], [39, 4.4], [28, 6.2], [8, 6.4], [-12, 5.4], [-30, 3], [-43, 1.4]] as const)
    .map(([x, r]): Point[] => [[x, -r, 25 - r * 0.6], [x, -r * 0.9, 25 + r * 0.45], [x, 0, 25 + r], [x, r * 0.9, 25 + r * 0.45], [x, r, 25 - r * 0.6]]);
  f.skin(body.slice(0, 2), Array(4).fill(INK.navy)).skin(body.slice(1), [INK.vermilion, INK.coral, INK.vermilion, INK.vermilion]);
  // Exhausts, windscreen, an empty seat
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) f.ink(INK.rubber).slab([[33 - k * 5, s * 5.2], [33 - k * 5, s * 7.4], [30.4 - k * 5, s * 7.4], [30.4 - k * 5, s * 5.2]], 27, 29);
  f.ink(INK.rubber).face([[-1, -3.6, 31.4], [-1, 3.6, 31.4], [-11, 3, 31], [-11, -3, 31]]);
  f.ink(INK.turquoise).sheet([[1, -3.4, 30.4], [1, 3.4, 30.4], [-1.4, 2.6, 35], [-1.4, -2.6, 35]]);
  f.ink(INK.vermilion).knob(-14, 0, 29.6, 3, 4);
  const tail = [[0, -29, -42, 27], [13, -31, -41, 27.4], [18, -34, -39, 27.4]] as const;
  f.wing([...[...tail].reverse().slice(0, 2).map(([y, a, b, h]) => [-y, a, b, h] as const), ...tail], 1.8, INK.vermilion, INK.cream, 14);
  f.ink(INK.vermilion).sheet([[-27, 0, 27], [-36, 0, 41], [-38, 0, 42], [-38, 0, 26]]);
  for (const [k, ink] of [INK.teal, INK.cream, INK.vermilion].entries()) f.ink(ink).sheet([[-38 - k * 2.6, 0, 25], [-38 - k * 2.6, 0, 42 - k], [-40.6 - k * 2.6, 0, 41 - k], [-40.6 - k * 2.6, 0, 25]]);
  // Its number, on both wings
  for (const y of [-31, 31]) {
    f.ink(INK.cream).face(Array.from({ length: 10 }, (_, i): Point => [4 + Math.cos((i * Math.PI) / 5) * 8.6, y + Math.sin((i * Math.PI) / 5) * 8.6, 27]));
    f.ink(INK.navy);
    letter(f, '7', -1.2, y - 3.4, 10.6, () => 27.5);
  }
  f.ink(INK.bark).sheet([[44, -1.4, 23], [44, 1.6, 26], [44, 15, 41], [44, 12, 41]]).sheet([[44, 1.4, 27], [44, -1.6, 24], [44, -15, 9], [44, -12, 9]]).ink(INK.cream).knob(43, 0, 23.4, 2.4, 3.2);
  return f.facets;
}

/** The racer, put together where the builder stands. */
export function parkRacer(b: MeshBuilder) {
  for (const { points, ink, surface } of racer()) b.ink(ink, surface).face(points);
}
