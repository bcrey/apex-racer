// Things on the lot that move by themselves: gulls that take off in front of a
// car, beach balls that fly when they are hit, a flying boat that comes over,
// and the three colours a flying car draws through the sky. They share one mesh
// that is rewritten as they move, so they are lit, shaded and drawn like
// everything else.
import type { Rect } from './camera';
import type { CarPose } from './car';
import { Flyover } from './flyover';
import { createBuffer, type GL } from './gl';
import type { JumpField } from './jumps';
import type { Light } from './lights';
import { INK, liveryFor, mixRgb, rgb, type Rgb } from './look';
import { meshArray, STRIDE, SURFACE, type StaticMesh } from './mesh';
import { facing, flyingBoat, SHAFT, type Point } from './seaplanes';
import { WIND } from './smoke';
import { rampsInCell, STUNT_CELL } from '../stuntPark';
import { createRandom } from './textures';

const GULLS = 48;
const BALLS = 14;
const FLYERS = 4;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where each kind of thing is in the mesh. The colours come last, because they throw no shadow. */
const KIND = { gull: 0, ball: 1, boat: 2, trail: 3 };

/** The fixed parts of a kind of thing: how many points, how they join up, and their inks. */
type Shape = { points: number; faces: number[]; inks: { color: Rgb; surface: number }[] };

// --- A gull, in its own axes: x to the beak, y to its right, z up

/** x, half width, and the heights of its back, sides and belly, from the face to the tail. */
const HULL = [
  [4.7, 0.40, 0.30, 0.05, -0.25],
  [3.9, 1.00, 0.95, 0.05, -0.75],
  [2.6, 1.00, 0.95, 0.00, -0.95],
  [0.8, 1.70, 1.30, 0.00, -1.35],
  [-2.2, 1.35, 1.00, 0.05, -0.95],
  [-4.8, 1.15, 0.45, 0.30, 0.10],
] as const;
const BEAK = HULL.length * 4;
const WINGS = BEAK + 3;
/** Points per wing: an arm, a hand and a dark tip. */
const WING = 11;
/** A touch larger than life, or they are specks on a phone. */
const GULL_SIZE = 1.45;

const GULL: Shape = (() => {
  const back = mixRgb(rgb(INK.navy), rgb(INK.cream), 0.60);
  const faces: number[] = [];
  const both = (a: number, b: number, c: number) => faces.push(a, b, c, a, c, b);
  for (let k = 0; k + 1 < HULL.length; k++) {
    for (let m = 0; m < 4; m++) {
      const [a, b, c, d] = [k * 4 + m, k * 4 + ((m + 1) % 4), (k + 1) * 4 + ((m + 1) % 4), (k + 1) * 4 + m];
      both(a, b, c);
      both(a, c, d);
    }
  }
  both(BEAK, BEAK + 1, BEAK + 2);
  for (const w of [WINGS, WINGS + WING]) {
    for (const q of [w, w + 4]) { both(q, q + 1, q + 2); both(q, q + 2, q + 3); }
    both(w + 8, w + 9, w + 10);
  }
  const inks = [
    ...Array.from({ length: BEAK }, () => ({ color: rgb(INK.cream), surface: SURFACE.plain })),
    ...Array.from({ length: 3 }, () => ({ color: rgb(INK.mustard), surface: SURFACE.cloth })),
    ...[0, 1].flatMap(() => Array.from({ length: WING }, (_, i) => ({ color: i < 8 ? back : rgb(INK.navy), surface: SURFACE.cloth }))),
  ];
  return { points: WINGS + WING * 2, faces, inks };
})();

// --- A beach ball: six panels between two round caps

const BALL_RADIUS = 11;
const PANELS = [INK.vermilion, INK.cream, INK.teal, INK.cream, INK.mustard, INK.cream];
const BALL_POINTS: Point[] = [];
const BALL: Shape = (() => {
  const faces: number[] = [], inks: Shape['inks'] = [];
  const add = (polar: number, around: number, color: string) => {
    inks.push({ color: rgb(color), surface: SURFACE.plain });
    return BALL_POINTS.push([Math.sin(polar) * Math.cos(around), Math.sin(polar) * Math.sin(around), Math.cos(polar)]) - 1;
  };
  const face = (a: number, b: number, c: number) => {
    const [p, q, r] = [BALL_POINTS[a], BALL_POINTS[b], BALL_POINTS[c]];
    const [u, v] = [[q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]];
    const out = (u[1] * v[2] - u[2] * v[1]) * (p[0] + q[0] + r[0]) + (u[2] * v[0] - u[0] * v[2]) * (p[1] + q[1] + r[1]) + (u[0] * v[1] - u[1] * v[0]) * (p[2] + q[2] + r[2]);
    if (out > 0) faces.push(a, b, c);
    else faces.push(a, c, b);
  };
  const rings = [0.28, 0.72, 1.18, 1.57, 1.96, 2.42, 2.86], sides = 3;
  PANELS.forEach((color, g) => {
    const ids = rings.map((polar) => Array.from({ length: sides + 1 }, (_, s) => add(polar, ((g + s / sides) / PANELS.length) * Math.PI * 2, color)));
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let s = 0; s < sides; s++) {
        face(ids[r][s], ids[r][s + 1], ids[r + 1][s + 1]);
        face(ids[r][s], ids[r + 1][s + 1], ids[r + 1][s]);
      }
    }
  });
  for (const [pole, polar] of [[0, rings[0]], [Math.PI, rings[rings.length - 1]]]) {
    const top = add(pole, 0, INK.navy), n = PANELS.length * sides;
    const rim = Array.from({ length: n }, (_, s) => add(polar, (s / n) * Math.PI * 2, INK.navy));
    rim.forEach((id, s) => face(top, id, rim[(s + 1) % n]));
  }
  return { points: BALL_POINTS.length, faces, inks };
})();

// --- The flying boat, whose shape comes from seaplanes.ts

const { facets, blades } = flyingBoat();
/** Every corner of it, the way its face looks, and whether it turns with the propellers. */
const BOAT_POINTS = [...facets, ...blades].flatMap((facet, i) => facet.points.map((at) => ({ at, look: facing(facet.points), blade: i >= facets.length })));
const BOAT: Shape = (() => {
  const faces: number[] = [], inks: Shape['inks'] = [];
  for (const { points, ink, surface } of [...facets, ...blades]) {
    const first = inks.length;
    for (let i = 0; i < points.length; i++) inks.push({ color: rgb(ink), surface });
    for (let i = 2; i < points.length; i++) faces.push(first, first + i - 1, first + i);
  }
  return { points: BOAT_POINTS.length, faces, inks };
})();

// --- The colours behind a flying car, as an aerobatic team draws them

const LINKS = 40;
const RIBBONS = 3;
/** Steps a stretch of colour hangs in the air. */
const HANG = 40;
/** Length of the point that a stroke begins or ends with. */
const POINT = 70;
const TRAIL: Shape = (() => {
  const faces: number[] = [], inks: Shape['inks'] = [];
  for (const [r, color] of [liveryFor('#22c55e').body, INK.cream, INK.vermilion].entries()) {
    for (let k = 0; k < LINKS; k++) {
      const a = (r * LINKS + k) * 2;
      inks.push({ color: rgb(color), surface: SURFACE.cloth }, { color: rgb(color), surface: SURFACE.cloth });
      if (k + 1 < LINKS) faces.push(a, a + 1, a + 3, a, a + 3, a + 1, a, a + 3, a + 2, a, a + 2, a + 3);
    }
  }
  return { points: LINKS * RIBBONS * 2, faces, inks };
})();

type Gull = {
  slot: number; x: number; y: number; z: number;
  heading: number; aim: number; nod: number; aimNod: number; bank: number;
  /** 0 with folded wings, 1 with them out. */
  spread: number; beat: number; effort: number;
  speed: number; climb: number; turn: number;
  /** Steps until it does something else, or until it has noticed the car. */
  wait: number; mood: 'calm' | 'startled' | 'gone';
};
type Ball = { slot: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; turn: number[]; axis: Point; spin: number; asleep: boolean };
type Link = { x: number; y: number; z: number; sx: number; sy: number; age: number };
/** A point on the smooth curve through a row of links: the car draws a line, not a chain. */
function along(links: readonly Link[], t: number): Link {
  const last = links.length - 1, i = Math.max(0, Math.min(Math.floor(t), last - 1)), f = t - i;
  const a = links[Math.max(0, i - 1)], b = links[i], c = links[Math.min(last, i + 1)], d = links[Math.min(last, i + 2)];
  const bend = (key: keyof Link) => {
    const p = a[key], q = b[key], r = c[key], s = d[key];
    return q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p)));
  };
  return { x: bend('x'), y: bend('y'), z: bend('z'), sx: bend('sx'), sy: bend('sy'), age: mix(b.age, c.age, f) };
}

type Flyer = { x: number; y: number; z: number; vx: number; vy: number; vz: number; up: number; links: Link[]; shown: boolean };

export class LotLife {
  readonly mesh: StaticMesh;
  private readonly bytes: ArrayBuffer;
  private readonly f32: Float32Array;
  private readonly i8: Int8Array;
  private readonly vertices: WebGLBuffer;
  private readonly kinds: { shape: Shape; from: number; count: number; free: number[]; dirty: [number, number] }[];
  private gulls: Gull[] = [];
  private balls: Ball[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly flyover = new Flyover();
  private last: number | null = null;

  constructor(private readonly gl: GL, private readonly field: JumpField) {
    let from = 0;
    this.kinds = ([[GULL, GULLS], [BALL, BALLS], [BOAT, 1], [TRAIL, FLYERS]] as const).map(([shape, count]) => {
      const kind = { shape, from, count, free: Array.from({ length: count }, (_, i) => count - 1 - i), dirty: [Infinity, -Infinity] as [number, number] };
      from += shape.points * count;
      return kind;
    });
    this.bytes = new ArrayBuffer(from * STRIDE);
    this.f32 = new Float32Array(this.bytes);
    this.i8 = new Int8Array(this.bytes);
    const u8 = new Uint8Array(this.bytes);
    const index: number[] = [];
    for (const { shape, from: first, count } of this.kinds) {
      for (let s = 0; s < count; s++) {
        const base = first + s * shape.points;
        for (const f of shape.faces) index.push(base + f);
        shape.inks.forEach(({ color, surface }, i) => {
          const b = (base + i) * STRIDE;
          this.i8[b + 14] = this.i8[b + 15] = 127;
          for (let k = 0; k < 3; k++) u8[b + 16 + k] = color[k] * 255;
          u8[b + 19] = surface;
        });
      }
    }
    this.vertices = createBuffer(gl, gl.ARRAY_BUFFER, new Uint8Array(this.bytes), gl.DYNAMIC_DRAW);
    const indices = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
    this.mesh = {
      vao: meshArray(gl, this.vertices, indices), count: index.length, buffers: [this.vertices, indices],
      // The colours come last. On the ground they would only drown the shadow of the car itself
      casting: index.length - TRAIL.faces.length * FLYERS,
      box: { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity, height: 0 },
    };
  }

  get size() { return { gulls: this.gulls.length, balls: this.balls.length }; }

  /** Puts out what belongs in a cell that was just built. */
  settle(i: number, j: number) {
    const random = createRandom(i * 7919 + j * 104729 + 77);
    const between = (a: number, b: number) => a + (b - a) * random();
    const clear = (x: number, y: number) => [[0, 0], [26, 0], [-26, 0], [0, 26], [0, -26]].every(([dx, dy]) => this.field.height(x + dx, y + dy) === 0);
    const flock = (x: number, y: number, count: number, reach: number) => {
      for (let n = 0; n < count; n++) {
        const a = between(0, Math.PI * 2), r = Math.sqrt(random()) * reach;
        const [gx, gy] = [x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r];
        if (clear(gx, gy)) this.addGull(gx, gy, Math.PI + between(-0.9, 0.9), between(20, 240));
      }
    };
    const ball = (x: number, y: number) => { if (clear(x, y)) this.addBall(x, y, [between(-1, 1), between(-1, 1), between(0.2, 1)], between(0, 6)); };

    // Something to play with in front of the grid
    if (i === Math.floor(1060 / STUNT_CELL) && j === -1) {
      ball(1048, -140);
      flock(1190, -190, 7, 46);
      return;
    }
    if (random() < 0.13) flock((i + between(0.25, 0.75)) * STUNT_CELL, (j + between(0.25, 0.75)) * STUNT_CELL, Math.floor(between(5, 10)), between(38, 62));
    for (const ramp of rampsInCell(i, j)) {
      if (ramp.kind !== 'bump' || random() > 0.55) continue;
      for (let n = random() < 0.35 ? 2 : 1; n > 0; n--) {
        const a = between(0, Math.PI * 2), r = ramp.halfWidth + between(26, 70);
        ball(ramp.x + Math.cos(a) * r, ramp.y + Math.sin(a) * r);
      }
    }
  }

  private addGull(x: number, y: number, heading: number, wait: number) {
    const slot = this.kinds[KIND.gull].free.pop();
    if (slot === undefined) return;
    const gull: Gull = { slot, x, y, z: 0, heading, aim: heading, nod: 0, aimNod: 0, bank: 0, spread: 0, beat: Math.random() * 6, effort: 0, speed: 0, climb: 0, turn: 0, wait, mood: 'calm' };
    this.gulls.push(gull);
    this.writeGull(gull);
  }

  private addBall(x: number, y: number, axis: number[], angle: number) {
    const slot = this.kinds[KIND.ball].free.pop();
    if (slot === undefined) return;
    const l = Math.hypot(...axis) || 1;
    const ball: Ball = { slot, x, y, z: BALL_RADIUS, vx: 0, vy: 0, vz: 0, turn: turned([1, 0, 0, 0, 1, 0, 0, 0, 1], [axis[0] / l, axis[1] / l, axis[2] / l], angle), axis: [0, 0, 1], spin: 0, asleep: true };
    this.balls.push(ball);
    this.writeBall(ball);
  }

  /** Moves everything on to `time`, in seconds, and lets go of what is outside `keep`. */
  move(seen: Rect, keep: Rect, cars: readonly CarPose[], time: number) {
    const steps = this.last === null ? 0 : clamp((time - this.last) * 60, 0, 4);
    this.last = time;
    const inside = (t: { x: number; y: number }) => t.x > keep.left && t.x < keep.right && t.y > keep.top && t.y < keep.bottom;
    this.gulls = this.gulls.filter((g) => inside(g) || this.drop(KIND.gull, g.slot));
    this.balls = this.balls.filter((b) => inside(b) || this.drop(KIND.ball, b.slot));
    if (steps < 0.05) return;

    const solid = cars.filter((car) => !car.ghost).slice(0, FLYERS);
    const thuds: { x: number; y: number; hard: number }[] = [];
    solid.forEach((car, i) => {
      const thud = this.follow(i, car, steps);
      if (thud > 2) thuds.push({ x: car.x, y: car.y, hard: Math.min(1, thud / 12) });
    });
    for (let i = solid.length; i < this.flyers.length; i++) this.follow(i, null, steps);
    this.fly(seen, steps);
    for (const gull of this.gulls) this.moveGull(gull, solid, thuds, steps);
    for (const ball of this.balls) this.moveBall(ball, solid, thuds, steps);
    this.send();
  }

  /** The flying boat looks out for whoever is in the middle of the picture. */
  private fly(seen: Rect, steps: number) {
    const { flyover, flyers } = this, was = flyover.here;
    const [x, y] = [(seen.left + seen.right) / 2, (seen.top + seen.bottom) / 2];
    const far = (f: Flyer) => Math.hypot(f.x - x, f.y - y);
    flyover.move(seen, flyers.length > 0 ? flyers.reduce((a, b) => (far(b) < far(a) ? b : a)) : { x, y, vx: 0, vy: 0 }, steps);
    if (flyover.here) this.writeBoat();
    else if (was) this.drop(KIND.boat, 0);
  }

  /** By night the flying boat feels its way with a lamp. */
  lights(night: number): Light[] {
    const { flyover } = this;
    if (!flyover.here || night < 0.05) return [];
    return [{ ...flyover.beam, reach: 230, height: 90, color: [1.1 * night, 0.96 * night, 0.7 * night] }];
  }

  private writeBoat() {
    const { flyover } = this, { from } = this.kinds[KIND.boat];
    const turn = attitude(flyover.heading, -0.03, flyover.bank);
    BOAT_POINTS.forEach(({ at, look, blade }, i) => {
      const way = at[0] > 0 ? 1 : -1, c = Math.cos(flyover.spin * way), s = Math.sin(flyover.spin * way);
      const spun = ([px, py, pz]: Point): Point => (blade ? [px, py * c - pz * s, py * s + pz * c] : [px, py, pz]);
      const [x, y, z] = spun([at[0], at[1], at[2] - (blade ? SHAFT : 0)]);
      const p = turn([x, y, z + (blade ? SHAFT : 0)]), n = turn(spun(look));
      this.put(from + i, flyover.x + p[0], flyover.y + p[1], flyover.z + p[2], n[0], n[1], n[2]);
    });
    this.touch(KIND.boat, from, from + BOAT_POINTS.length);
  }

  private drop(kind: number, slot: number) {
    const { shape, from, free } = this.kinds[kind];
    const base = from + slot * shape.points;
    for (let i = 0; i < shape.points; i++) this.f32.fill(0, (base + i) * 6, (base + i) * 6 + 3);
    this.touch(kind, base, base + shape.points);
    free.push(slot);
    return false;
  }

  private touch(kind: number, first: number, end: number) {
    const { dirty } = this.kinds[kind];
    dirty[0] = Math.min(dirty[0], first);
    dirty[1] = Math.max(dirty[1], end);
  }

  private send() {
    const { gl } = this;
    let bound = false;
    for (const { dirty } of this.kinds) {
      if (dirty[1] <= dirty[0]) continue;
      if (!bound) gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
      bound = true;
      gl.bufferSubData(gl.ARRAY_BUFFER, dirty[0] * STRIDE, new Uint8Array(this.bytes, dirty[0] * STRIDE, (dirty[1] - dirty[0]) * STRIDE));
      dirty[0] = Infinity;
      dirty[1] = -Infinity;
    }
  }

  private put(v: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    this.f32[v * 6] = x;
    this.f32[v * 6 + 1] = y;
    this.f32[v * 6 + 2] = z;
    const l = 127 / (Math.hypot(nx, ny, nz) || 1), b = v * STRIDE;
    this.i8[b + 12] = nx * l;
    this.i8[b + 13] = ny * l;
    this.i8[b + 14] = nz * l;
  }

  // --- Cars

  /** Keeps up with a car and the colours behind it. Returns how hard it just came down. */
  private follow(i: number, car: CarPose | null, steps: number) {
    const flyer = (this.flyers[i] ??= { x: car?.x ?? 0, y: car?.y ?? 0, z: car?.z ?? 0, vx: 0, vy: 0, vz: 0, up: 0, links: [], shown: false });
    let thud = 0;
    if (car) {
      const moved = Math.hypot(car.x - flyer.x, car.y - flyer.y) < 40 * Math.max(1, steps);
      const up = car.z - this.field.height(car.x, car.y);
      if (!moved) flyer.links.length = 0;
      if (moved && flyer.up > 6 && up <= 2) thud = Math.max(0, -flyer.vz);
      flyer.vx = moved ? (car.x - flyer.x) / steps : 0;
      flyer.vy = moved ? (car.y - flyer.y) / steps : 0;
      flyer.vz = moved ? (car.z - flyer.z) / steps : 0;
      [flyer.x, flyer.y, flyer.z, flyer.up] = [car.x, car.y, car.z, up];
    }
    const drawing = car !== null && flyer.up > 34 && Math.hypot(flyer.vx, flyer.vy) > 5;
    for (const link of flyer.links) {
      link.age += steps;
      link.x += WIND.x * steps;
      link.y += WIND.y * steps;
    }
    while (flyer.links.length > 0 && flyer.links[flyer.links.length - 1].age > HANG) flyer.links.pop();
    let head: Link | null = null;
    if (drawing) {
      const c = Math.cos(car.angle), s = Math.sin(car.angle);
      head = { x: car.x - c * 23, y: car.y - s * 23, z: car.z + 11 - Math.sin(car.lie.pitch) * 23, sx: -s, sy: c, age: 0 };
      const last = flyer.links[0];
      if (!last || Math.hypot(head.x - last.x, head.y - last.y, head.z - last.z) > 12) {
        flyer.links.unshift(head);
        if (flyer.links.length >= LINKS) flyer.links.pop();
      }
    }
    if (flyer.links.length > 0 || flyer.shown) this.writeTrail(i, head && flyer.links[0] !== head ? [head, ...flyer.links] : flyer.links, head !== null);
    flyer.shown = flyer.links.length > 0;
    return thud;
  }

  /** Strokes of a brush: they come to a point where they begin, and at the wing too once they are no longer being drawn. */
  private writeTrail(slot: number, links: readonly Link[], drawing: boolean) {
    const { from, shape } = this.kinds[KIND.trail];
    const base = from + slot * shape.points, last = links.length - 1;
    for (let k = 0; k < LINKS; k++) {
      const link = last < 0 ? null : along(links, (k / (LINKS - 1)) * last);
      const point = (end: Link) => Math.min(1, Math.hypot(link!.x - end.x, link!.y - end.y) / POINT);
      const ends = link ? point(links[last]) * (drawing ? 1 : point(links[0])) : 0;
      for (let r = 0; r < RIBBONS; r++) {
        const v = base + (r * LINKS + k) * 2;
        if (!link) {
          this.put(v, 0, 0, 0, 0, 0, 1);
          this.put(v + 1, 0, 0, 0, 0, 0, 1);
          continue;
        }
        const old = link.age / HANG;
        // Starts thin at the wing, spreads, and tears into shreds at the end
        const shred = 1 - clamp((old - 0.45) / 0.55, 0, 1) * (0.55 + 0.45 * Math.sin(link.x * 0.11 + link.y * 0.13 + r * 2.1));
        const half = (0.9 + Math.min(1, link.age / 7) * 2.5) * Math.max(0, 1 - old ** 2.2) * shred * ends;
        const out = (r - 1) * (10.5 + link.age * 0.10);
        const z = link.z - link.age * 0.12 + Math.sin(link.age * 0.3 + r * 2) * link.age * 0.05;
        this.put(v, link.x + link.sx * (out - half), link.y + link.sy * (out - half), z, 0, 0, 1);
        this.put(v + 1, link.x + link.sx * (out + half), link.y + link.sy * (out + half), z, 0, 0, 1);
      }
    }
    this.touch(KIND.trail, base, base + shape.points);
  }

  // --- Gulls

  private moveGull(g: Gull, cars: readonly CarPose[], thuds: readonly { x: number; y: number; hard: number }[], steps: number) {
    if (g.mood !== 'gone') {
      let near = Infinity, from = 0, startle = false, rush: { way: number; side: number } | null = null;
      cars.forEach((car, i) => {
        const { vx, vy } = this.flyers[i];
        const dx = g.x - car.x, dy = g.y - car.y, d = Math.hypot(dx, dy) || 1;
        const closing = (vx * dx + vy * dy) / d;
        // They let you come closer the slower you are
        if (d < 62 + Math.max(0, closing) * 15) startle = true;
        if (d < near) {
          near = d;
          from = Math.atan2(dy, dx);
          rush = closing > 5 ? { way: Math.atan2(vy, vx), side: vx * dy - vy * dx < 0 ? -1 : 1 } : null;
        }
      });
      if (thuds.some((t) => Math.hypot(g.x - t.x, g.y - t.y) < 420 * t.hard)) startle = true;
      // Nor does any gull stay on the ground when that shadow comes
      if (this.flyover.here && Math.hypot(g.x - this.flyover.shadow.x, g.y - this.flyover.shadow.y) < 150) startle = true;
      if (startle && g.mood === 'calm') {
        g.mood = 'startled';
        g.wait = Math.random() * 5 + near * 0.022;
        // Off to the side when a car comes at them, whichever side is nearer, and otherwise simply away from it
        g.aim = (rush ? rush.way + rush.side * (0.75 + Math.random() * 0.7) : from) + (Math.random() - 0.5) * (rush ? 0.3 : 1.5);
        g.aimNod = 0;
        g.turn = (Math.sin(from * 3 + near) > 0 ? 1 : -1) * (0.004 + Math.random() * 0.012);
      }
      g.wait -= steps;
      if (g.mood === 'startled' && g.wait <= 0) {
        g.mood = 'gone';
        g.climb = 2.1 + Math.random() * 0.9;
        g.speed = 1.6;
        g.beat = 1.2;
      } else if (g.wait <= 0) {
        // Looks round, pecks at something, looks up again
        g.wait = 24 + Math.random() * 190;
        if (g.aimNod > 0) g.aimNod = 0;
        else if (Math.random() < 0.4) { g.aimNod = 0.75; g.wait = 9 + Math.random() * 14; } else g.aim = g.heading + (Math.random() - 0.5) * 1.8;
      }
      const [turn, nod] = [g.aim - g.heading, g.aimNod - g.nod];
      if (g.mood !== 'gone' && Math.abs(turn) < 0.01 && Math.abs(nod) < 0.01 && !this.sweep(g, cars)) return;
      const ease = 1 - 0.8 ** steps;
      g.heading += turn * ease;
      g.nod += nod * ease;
    }
    if (g.mood === 'gone') {
      const wild = clamp(1 - g.z / 120, 0, 1);
      g.spread = Math.min(1, g.spread + steps * 0.16);
      // Works hard to get up, then sails, with a few strokes now and then
      const sailing = g.z > 105 && Math.sin(g.beat * 0.071 + g.slot) > -0.1;
      g.effort += ((sailing ? 0.1 : 0.62 + wild * 0.42) - g.effort) * (1 - 0.9 ** steps);
      g.beat += (sailing ? 0.2 : 0.42 + wild * 0.30) * steps;
      g.speed += (4.6 + (g.slot % 5) * 0.35 - g.speed) * (1 - 0.95 ** steps);
      g.climb += ((g.z < 90 ? 1.9 : g.z < 210 ? 0.7 : 0) - g.climb) * (1 - 0.96 ** steps);
      const away = Math.atan2(Math.sin(g.aim - g.heading), Math.cos(g.aim - g.heading));
      g.aim += g.turn * steps;
      const swing = clamp(away * 0.09, -0.07, 0.07);
      g.heading += swing * steps;
      g.bank += (clamp(swing * 9, -0.6, 0.6) - g.bank) * (1 - 0.85 ** steps);
      g.nod += (-clamp(g.climb * 0.13, 0, 0.35) - g.nod) * (1 - 0.85 ** steps);
      g.x += (Math.cos(g.heading) * g.speed + WIND.x) * steps;
      g.y += (Math.sin(g.heading) * g.speed + WIND.y) * steps;
      g.z += g.climb * steps;
    }
    this.sweep(g, cars);
    this.writeGull(g);
  }

  /** Whoever was too slow is swept aside by the air that a car pushes ahead of it, like water at a bow. */
  private sweep(g: Gull, cars: readonly CarPose[]) {
    let swept = false;
    cars.forEach((car, i) => {
      const over = g.z - car.z;
      if (over > 30 || over < -32) return;
      const { vx, vy } = this.flyers[i], speed = Math.hypot(vx, vy);
      const [c, s] = speed > 4 ? [vx / speed, vy / speed] : [Math.cos(car.angle), Math.sin(car.angle)];
      const dx = g.x - car.x, dy = g.y - car.y, ahead = dx * c + dy * s, aside = dy * c - dx * s;
      const room = ahead < -44 ? 0 : 36 * clamp((130 - ahead) / 90, 0, 1) * clamp((30 - over) / 12, 0, 1) * clamp((over + 32) / 24, 0, 1);
      if (Math.abs(aside) >= room) return;
      const push = (aside < 0 ? -room : room) - aside;
      g.x -= s * push;
      g.y += c * push;
      swept = true;
    });
    return swept;
  }

  private writeGull(g: Gull) {
    const { from, shape } = this.kinds[KIND.gull];
    const base = from + g.slot * shape.points;
    const turn = attitude(g.heading, g.nod, g.bank);
    const stand = 3.4 * (1 - g.spread * 0.4);
    const put = (v: number, p: Point, n: Point) => {
      const q = turn(p), m = turn(n);
      this.put(base + v, g.x + q[0] * GULL_SIZE, g.y + q[1] * GULL_SIZE, Math.max(0.2, g.z + stand + q[2] * GULL_SIZE), m[0], m[1], m[2]);
    };
    // A standing gull carries its head up
    const neck = 1 - g.spread;
    HULL.forEach(([x, w, top, side, belly], k) => {
      const raise = k === 0 ? 1.45 * neck : k === 1 ? 1.4 * neck : k === 2 ? 0.6 * neck : 0;
      const pull = k < 2 ? -0.7 * neck : 0;
      const fan = k === 5 ? 1 + g.spread * 0.8 : 1;
      put(k * 4, [x + pull, 0, top + raise], [0.1, 0, 1]);
      put(k * 4 + 1, [x + pull, w * fan, side + raise], [0, 1, 0.35]);
      put(k * 4 + 2, [x + pull, 0, belly + raise], [0, 0, -1]);
      put(k * 4 + 3, [x + pull, -w * fan, side + raise], [0, -1, 0.35]);
    });
    const face = 4.7 - 0.7 * neck, chin = 1.45 * neck;
    put(BEAK, [face, 0.36, 0.05 + chin], [0, 0, 1]);
    put(BEAK + 1, [face, -0.36, 0.05 + chin], [0, 0, 1]);
    put(BEAK + 2, [face + 1.7, 0, -0.2 + chin], [0, 0, 1]);

    // The hand follows the arm a little late
    const arm = 0.12 + Math.sin(g.beat) * g.effort, hand = 0.02 + Math.sin(g.beat - 0.95) * g.effort * 1.25;
    const reach = [Math.cos(arm) * 5.4, Math.sin(arm) * 5.4, Math.cos(hand) * 6.0, Math.sin(hand) * 6.0];
    for (const [w, side] of [[WINGS, 1], [WINGS + WING, -1]] as const) {
      const at = (folded: Point, x: number, out: number, up: number): Point =>
        [mix(folded[0], x, g.spread), side * mix(folded[1], out, g.spread), mix(folded[2], up, g.spread)];
      // Folded, they lie over its back like a grey coat
      const s0 = at([1.7, 0.15, 1.75], 2.2, 1.0, 1.15), s1 = at([-2.6, 0.1, 1.6], -1.5, 0.9, 1.1);
      const e0 = at([0.9, 1.95, 0.75], 3.0, 1.0 + reach[0], 1.15 + reach[1]), e1 = at([-3.6, 1.35, 0.95], -0.9, 0.9 + reach[0], 1.1 + reach[1]);
      const tip = at([-6.6, 0.25, 1.1], -1.6, 1.0 + reach[0] + reach[2], 1.15 + reach[1] + reach[3]);
      const m0: Point = [mix(e0[0], tip[0], 0.6), mix(e0[1], tip[1], 0.6), mix(e0[2], tip[2], 0.6)];
      const m1: Point = [mix(e1[0], tip[0], 0.6), mix(e1[1], tip[1], 0.6), mix(e1[2], tip[2], 0.6)];
      for (const [first, points] of [[0, [s0, s1, e1, e0]], [4, [e0, e1, m1, m0]], [8, [m0, m1, tip]]] as const) {
        const [a, b, c] = points;
        const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
        const n: Point = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        points.forEach((p, i) => put(w + first + i, p, n[2] < 0 ? [-n[0], -n[1], -n[2]] : n));
      }
    }
    this.touch(KIND.gull, base, base + shape.points);
  }

  // --- Beach balls

  private moveBall(b: Ball, cars: readonly CarPose[], thuds: readonly { x: number; y: number; hard: number }[], steps: number) {
    cars.forEach((car, i) => this.kick(b, car, this.flyers[i]));
    for (const t of thuds) {
      // The ground jumps when a car lands next to it
      const d = Math.hypot(b.x - t.x, b.y - t.y);
      if (b.z < BALL_RADIUS + 1 && d < 230) {
        b.vz += (1 - d / 230) * t.hard * 6;
        b.asleep = false;
      }
    }
    if (b.asleep) return;

    b.vz -= 0.28 * steps;
    const drag = 0.987 ** steps;
    b.vx *= drag;
    b.vy *= drag;
    b.vz *= drag;
    b.x += b.vx * steps;
    b.y += b.vy * steps;
    b.z += b.vz * steps;
    const { field } = this;
    const ground = field.height(b.x, b.y);
    if (b.z - BALL_RADIUS <= ground) {
      const slope = (dx: number, dy: number) => clamp((field.height(b.x + dx, b.y + dy) - field.height(b.x - dx, b.y - dy)) / 10, -1.2, 1.2);
      const [gx, gy] = [slope(5, 0), slope(0, 5)];
      const l = Math.hypot(gx, gy, 1);
      const [nx, ny, nz] = [-gx / l, -gy / l, 1 / l];
      const into = b.vx * nx + b.vy * ny + b.vz * nz;
      if (into < 0) {
        const back = into < -1.1 ? 1.66 : 1;
        b.vx -= back * into * nx;
        b.vy -= back * into * ny;
        b.vz -= back * into * nz;
      }
      b.z = ground + BALL_RADIUS;
      const rub = 0.988 ** steps;
      b.vx *= rub;
      b.vy *= rub;
      const pace = Math.hypot(b.vx, b.vy);
      if (pace > 0.001) b.axis = [-b.vy / pace, b.vx / pace, 0];
      b.spin = pace / BALL_RADIUS;
      if (pace < 0.05 && Math.abs(b.vz) < 0.4 && ground === 0) {
        b.vx = b.vy = b.vz = b.spin = 0;
        b.asleep = true;
      }
    }
    if (b.spin > 0) b.turn = turned(b.turn, b.axis, b.spin * steps);
    this.writeBall(b);
  }

  /** A car into a ball: the ball gets the worst of it. */
  private kick(b: Ball, car: CarPose, { vx, vy, vz }: Flyer) {
    const c = Math.cos(car.angle), s = Math.sin(car.angle);
    const dx = b.x - car.x, dy = b.y - car.y;
    if (dx * dx + dy * dy > 1600) return;
    const [along, across] = [dx * c + dy * s, dy * c - dx * s];
    let [nx, ny, nz] = [along - clamp(along, -23, 25), across - clamp(across, -12, 12), b.z - clamp(b.z, car.z + 1, car.z + 11)];
    let gap = Math.hypot(nx, ny, nz);
    if (gap >= BALL_RADIUS) return;
    if (gap < 0.01) [nx, ny, nz, gap] = [0.6, 0, 0.8, 1];
    [nx, ny, nz] = [(nx * c - ny * s) / gap, (nx * s + ny * c) / gap, nz / gap];
    b.x += nx * (BALL_RADIUS - gap);
    b.y += ny * (BALL_RADIUS - gap);
    b.z = Math.max(BALL_RADIUS, b.z + nz * (BALL_RADIUS - gap));
    const into = (b.vx - vx) * nx + (b.vy - vy) * ny + (b.vz - vz) * nz;
    if (into >= 0) return;
    b.vx -= 1.34 * into * nx;
    b.vy -= 1.34 * into * ny;
    // The nose gets under it
    b.vz += -1.34 * into * nz - into * 0.34;
    b.axis = [-ny, nx, 0];
    b.spin = Math.min(0.5, -into * 0.03);
    b.asleep = false;
  }

  private writeBall(b: Ball) {
    const { from, shape } = this.kinds[KIND.ball];
    const base = from + b.slot * shape.points;
    const t = b.turn;
    BALL_POINTS.forEach(([x, y, z], i) => {
      const [nx, ny, nz] = [t[0] * x + t[1] * y + t[2] * z, t[3] * x + t[4] * y + t[5] * z, t[6] * x + t[7] * y + t[8] * z];
      this.put(base + i, b.x + nx * BALL_RADIUS, b.y + ny * BALL_RADIUS, b.z + nz * BALL_RADIUS, nx, ny, nz);
    });
    this.touch(KIND.ball, base, base + shape.points);
  }
}

/** Turns the axes of something that flies into those of the world: `bank` puts its right side down, `nod` its nose, and then comes the heading. */
function attitude(heading: number, nod: number, bank: number) {
  const [ch, sh, cn, sn, cb, sb] = [Math.cos(heading), Math.sin(heading), Math.cos(nod), Math.sin(nod), Math.cos(bank), Math.sin(bank)];
  return ([x, y, z]: Point): Point => {
    const [ry, rz] = [y * cb + z * sb, z * cb - y * sb];
    const [px, pz] = [x * cn + rz * sn, rz * cn - x * sn];
    return [px * ch - ry * sh, px * sh + ry * ch, pz];
  };
}

/** A rotation matrix, turned further round an axis. */
function turned(m: readonly number[], [x, y, z]: Point, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle), k = 1 - c;
  const r = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
  return [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j]));
}
