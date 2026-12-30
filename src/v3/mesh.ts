// Builds the solid things around the circuit out of simple shapes. Everything
// static ends up in a grid of big vertex buffers, one per patch of land, so a
// frame only has to draw the few patches in view.
import { createBuffer, createVertexArray, type GL } from './gl';
import { rgb, type Rgb } from './look';
import { looseProp, type Fixture, type LooseKind, type LooseProp, type LooseShape } from './loose';
import { createRandom } from './textures';

/** What the scenery shader does with a surface beyond printing its ink. */
export const SURFACE = {
  plain: 0,
  /** Dabbed on in three greens, with ragged edges, moving in the breeze. v is 1 where no light gets through. */
  leaves: 1,
  /** Flags and awnings. */
  cloth: 2,
  /** Colour comes from the sign atlas. */
  sign: 3,
  /** Dark by day, lit from inside at night. */
  window: 4,
  /** A lamp: pale by day, bright at night. */
  lamp: 5,
  /** People: they shift about, and jump up when there is something to cheer. u is somebody's own rhythm, v how much of a gesture a point makes. */
  crowd: 6,
  /** Rough stone or plaster: more grain than usual. */
  stone: 7,
  /** Roof tiles in rows. u runs along the ridge and v down the slope, both in `TILE_SPAN` units. */
  tiles: 8,
  /** Rides the swell: boats and buoys. u picks a phase, v is how far from the keel. */
  afloat: 9,
  /** Crosses the map in a straight line, again and again. u is the heading, v how far out on a wing. */
  flying: 10,
  /** Painted blocks that get driven over. u runs along, v from the tarmac to the back, and what openness lacks is rubber. */
  kerb: 11,
  /** A start lamp. Openness times 4 is the count at which it comes on, and past the point how near the middle of the glass. */
  signal: 12,
  /** A parasol against the sun, folded for the night. u is the way out from its pole, v how far out, in `PARASOL_SPAN` units. */
  parasol: 13,
  /** Planed boards: the crayon stays off them, and each is one flat tone. */
  timber: 14,
} as const;
export type Surface = (typeof SURFACE)[keyof typeof SURFACE];

/** World units covered by a texture coordinate of 1 on tiled roofs. */
export const TILE_SPAN = 400;
export const PARASOL_SPAN = 64;

/** Bytes per vertex: position, normal and openness, ink and surface, atlas coordinates. */
export const STRIDE = 24;

export function meshArray(gl: GL, vertices: WebGLBuffer, indices: WebGLBuffer) {
  return createVertexArray(gl, [{
    buffer: vertices,
    stride: STRIDE,
    attributes: [
      { location: 0, size: 3, type: gl.FLOAT, offset: 0 },
      { location: 1, size: 4, type: gl.BYTE, normalized: true, offset: 12 },
      { location: 2, size: 4, type: gl.UNSIGNED_BYTE, offset: 16 },
      { location: 3, size: 2, type: gl.UNSIGNED_SHORT, normalized: true, offset: 20 },
    ],
  }], indices);
}

/** A round shape with 42 points, reused for leaves, rocks and heads. */
const DIAMOND = {
  points: [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  faces: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 5], [2, 1, 5], [3, 2, 5], [0, 3, 5]],
};
const SPHERE = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map(([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; });
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const coarse = { points: points.slice(), faces };
  const middle = new Map<string, number>();
  const split = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let id = middle.get(key);
    if (id === undefined) {
      const p = [0, 1, 2].map((k) => points[a][k] + points[b][k]);
      const l = Math.hypot(p[0], p[1], p[2]);
      id = points.push(p.map((v) => v / l)) - 1;
      middle.set(key, id);
    }
    return id;
  };
  faces = faces.flatMap(([a, b, c]) => {
    const [d, e, f] = [split(a, b), split(b, c), split(c, a)];
    return [[a, d, f], [b, e, d], [c, f, e], [d, e, f]];
  });
  return { coarse, fine: { points, faces } };
})();

export type BlobOptions = {
  /** 0 for a perfect ellipsoid; 0.2 for a lump of leaves or rock. */
  rough?: number;
  seed?: number;
  /** Bend the shading towards this shared shape, so many blobs read as one crown. */
  crown?: { x: number; y: number; z: number; mix: number };
  /** How dark the underside gets, 0 to 1. */
  under?: number;
  coarse?: boolean;
  /** Just six points, for heads and flowers. */
  tiny?: boolean;
  /** Turned round z. */
  turn?: number;
};

export class MeshBuilder {
  private buffer = new ArrayBuffer(STRIDE * 1024);
  private f32 = new Float32Array(this.buffer);
  private i8 = new Int8Array(this.buffer);
  private u8 = new Uint8Array(this.buffer);
  private u16 = new Uint16Array(this.buffer);
  private index = new Uint32Array(4096);
  /** Triangles that throw no shadow: kept apart, and put last. */
  private quiet: number[] = [];
  private silent = false;
  vertexCount = 0;
  indexCount = 0;
  private color: Rgb = [1, 1, 1];
  private surface: Surface = SURFACE.plain;
  private at = { x: 0, y: 0, z: 0, cos: 1, sin: 0, scale: 1 };
  private motion = [0, 0];
  /** What stands here for good. */
  readonly fixed: Fixture[] = [];
  private readonly things: { thing: ReturnType<typeof looseProp>; casting: [number, number]; quiet: [number, number] }[] = [];

  /** Set while something is built that may come to rest on its head, so its boxes need an underside. */
  private tumbles = false;

  /** Everything `build` draws is one thing, standing where `shape` says, that a car can knock over. */
  loose(kind: LooseKind, shape: LooseShape, build: () => void) {
    const [from, quietFrom] = [this.indexCount, this.quiet.length];
    this.tumbles = kind === 'box';
    build();
    this.tumbles = false;
    this.things.push({ thing: looseProp(kind, shape), casting: [from, this.indexCount], quiet: [quietFrom, this.quiet.length] });
  }

  /** Moves the origin for whatever is built next. `angle` turns it round z. */
  place(x: number, y: number, z = 0, angle = 0, scale = 1) {
    this.at = { x, y, z, cos: Math.cos(angle), sin: Math.sin(angle), scale };
    return this;
  }

  ink(color: string | Rgb, surface: Surface = SURFACE.plain) {
    this.color = typeof color === 'string' ? rgb(color) : color;
    this.surface = surface;
    return this;
  }

  /** Whether what is built next throws a shadow. Signs and windows never do: the wall behind them does. */
  casting(on: boolean) {
    this.silent = !on;
    return this;
  }

  /** Sets the animation controls for whatever is built next, for surfaces that move. */
  moving(u: number, v: number) {
    this.motion = [u, v];
    return this;
  }

  /** Leaves too close together for the sun to get through: what `build` draws throws a whole shadow. */
  dense(build: () => void) {
    this.moving(0, 1);
    build();
    this.moving(0, 0);
  }

  /** `open` is how much sky the point sees; `u, v` are atlas coordinates or animation controls, 0 to 1. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, open = 1, u = this.motion[0], v = this.motion[1]) {
    if ((this.vertexCount + 1) * STRIDE > this.buffer.byteLength) this.growVertices();
    const { at } = this;
    const i = this.vertexCount * (STRIDE / 4);
    this.f32[i] = at.x + (x * at.cos - y * at.sin) * at.scale;
    this.f32[i + 1] = at.y + (x * at.sin + y * at.cos) * at.scale;
    this.f32[i + 2] = at.z + z * at.scale;
    const l = 127 / (Math.hypot(nx, ny, nz) || 1);
    const b = this.vertexCount * STRIDE;
    this.i8[b + 12] = (nx * at.cos - ny * at.sin) * l;
    this.i8[b + 13] = (nx * at.sin + ny * at.cos) * l;
    this.i8[b + 14] = nz * l;
    this.i8[b + 15] = Math.max(0, Math.min(1, open)) * 127;
    for (let k = 0; k < 3; k++) this.u8[b + 16 + k] = Math.min(255, this.color[k] * 255);
    this.u8[b + 19] = this.surface;
    this.u16[b / 2 + 10] = u * 65535;
    this.u16[b / 2 + 11] = v * 65535;
    return this.vertexCount++;
  }

  triangle(a: number, b: number, c: number) {
    if (this.silent || this.surface === SURFACE.sign || this.surface === SURFACE.window) {
      this.quiet.push(a, b, c);
      return;
    }
    if (this.indexCount + 3 > this.index.length) {
      const next = new Uint32Array(this.index.length * 2);
      next.set(this.index);
      this.index = next;
    }
    this.index[this.indexCount++] = a;
    this.index[this.indexCount++] = b;
    this.index[this.indexCount++] = c;
  }

  private growVertices() {
    const next = new ArrayBuffer(this.buffer.byteLength * 2);
    new Uint8Array(next).set(this.u8);
    this.buffer = next;
    this.f32 = new Float32Array(next);
    this.i8 = new Int8Array(next);
    this.u8 = new Uint8Array(next);
    this.u16 = new Uint16Array(next);
  }

  /** A flat face. Its front is where the corners turn from x towards y (the right-hand rule). */
  face(points: readonly (readonly number[])[], open: number | readonly number[] = 1, uv?: readonly (readonly number[])[]) {
    // Where two corners meet in a point, the next one says which way it faces
    let n = [0, 0, 0];
    for (let i = 2; i < points.length && Math.hypot(...n) < 1e-6; i++) {
      const [a, b, c] = [points[0], points[i - 1], points[i]];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    }
    const ids = points.map((p, i) => this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], typeof open === 'number' ? open : open[i], uv?.[i][0], uv?.[i][1]));
    for (let i = 2; i < ids.length; i++) this.triangle(ids[0], ids[i - 1], ids[i]);
  }

  /** A box standing on `z`, centred on x and y. The underside is left out unless it can end up on top. */
  box(x: number, y: number, z: number, length: number, width: number, height: number, top?: string | Rgb) {
    const [x0, x1, y0, y1, z1] = [x - length / 2, x + length / 2, y - width / 2, y + width / 2, z + height];
    const low = z <= 0.5 ? 0.45 : 0.9;
    const side = this.color;
    this.face([[x1, y1, z], [x0, y1, z], [x0, y1, z1], [x1, y1, z1]], [low, low, 1, 1]);
    this.face([[x0, y0, z], [x1, y0, z], [x1, y0, z1], [x0, y0, z1]], [low, low, 1, 1]);
    this.face([[x1, y0, z], [x1, y1, z], [x1, y1, z1], [x1, y0, z1]], [low, low, 1, 1]);
    this.face([[x0, y1, z], [x0, y0, z], [x0, y0, z1], [x0, y1, z1]], [low, low, 1, 1]);
    if (this.tumbles) this.face([[x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]], 0.5);
    if (top) this.color = typeof top === 'string' ? rgb(top) : top;
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
    this.color = side;
  }

  /** A shape turned on a lathe: pairs of radius and height, listed from the bottom up. */
  lathe(profile: readonly (readonly [number, number])[], segments = 12, open: number | readonly number[] = 1, x = 0, y = 0) {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, z0] = profile[i], [r1, z1] = profile[i + 1];
      const nr = z1 - z0, nz = r0 - r1;
      const o0 = typeof open === 'number' ? open : open[i];
      const o1 = typeof open === 'number' ? open : open[i + 1];
      let last: [number, number] | null = null;
      for (let s = 0; s <= segments; s++) {
        const a = (s / segments) * Math.PI * 2;
        const c = Math.cos(a), d = Math.sin(a);
        const now: [number, number] = [
          this.vertex(x + c * r0, y + d * r0, z0, c * nr, d * nr, nz, o0),
          this.vertex(x + c * r1, y + d * r1, z1, c * nr, d * nr, nz, o1),
        ];
        if (last) {
          this.triangle(last[0], now[0], now[1]);
          if (r1 > 0) this.triangle(last[0], now[1], last[1]);
        }
        last = now;
      }
    }
  }

  /** A lump: leaves, rock, a head. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, options: BlobOptions = {}) {
    const { rough = 0, seed = 1, crown, under = 0.55, coarse = false, tiny = false, turn = 0 } = options;
    const shape = tiny ? DIAMOND : coarse ? SPHERE.coarse : SPHERE.fine;
    const random = createRandom(seed * 7919 + 13);
    const phase = [random() * 6.28, random() * 6.28, random() * 6.28];
    const ct = Math.cos(turn), st = Math.sin(turn);
    const first = this.vertexCount;
    for (const [px, py, pz] of shape.points) {
      const wave = Math.sin(px * 3.1 + phase[0]) * Math.sin(py * 3.7 + phase[1]) + Math.sin(pz * 4.3 + phase[2]) * 0.6 + (random() - 0.5) * 0.9;
      const k = 1 + rough * wave;
      const lx = px * rx * k, ly = py * ry * k;
      const vx = lx * ct - ly * st, vy = lx * st + ly * ct, vz = pz * rz * k;
      let nx = px / rx, ny = py / ry, nz = pz / rz;
      [nx, ny] = [nx * ct - ny * st, nx * st + ny * ct];
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      if (crown) {
        const cx = x + vx - crown.x, cy = y + vy - crown.y, cz = z + vz - crown.z;
        const cl = Math.hypot(cx, cy, cz) || 1;
        nx = nx * (1 - crown.mix) + (cx / cl) * crown.mix;
        ny = ny * (1 - crown.mix) + (cy / cl) * crown.mix;
        nz = nz * (1 - crown.mix) + (cz / cl) * crown.mix;
      }
      this.vertex(x + vx, y + vy, z + vz, nx, ny, nz, 1 - under * Math.max(0, 0.35 - pz * 0.8));
    }
    for (const [a, b, c] of shape.faces) this.triangle(first + a, first + b, first + c);
  }

  /** Visits every point built so far, for checks. */
  each(visit: (x: number, y: number, z: number) => void) {
    for (let i = 0; i < this.vertexCount; i++) {
      const o = i * (STRIDE / 4);
      visit(this.f32[o], this.f32[o + 1], this.f32[o + 2]);
    }
  }

  /** Loads the finished mesh onto the GPU. */
  upload(gl: GL): StaticMesh {
    const vertices = createBuffer(gl, gl.ARRAY_BUFFER, this.u8.subarray(0, this.vertexCount * STRIDE), gl.STATIC_DRAW);
    const order = new Uint32Array(this.indexCount + this.quiet.length);
    order.set(this.index.subarray(0, this.indexCount));
    order.set(this.quiet, this.indexCount);
    const indices = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    const vao = meshArray(gl, vertices, indices);
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, height: 0 };
    for (let i = 0; i < this.vertexCount; i++) {
      const o = i * (STRIDE / 4);
      box.left = Math.min(box.left, this.f32[o]);
      box.right = Math.max(box.right, this.f32[o]);
      box.top = Math.min(box.top, this.f32[o + 1]);
      box.bottom = Math.max(box.bottom, this.f32[o + 1]);
      box.height = Math.max(box.height, this.f32[o + 2]);
    }
    const loose = this.things.map(({ thing, casting, quiet }): LooseProp => {
      const [solid, flat] = [order.subarray(casting[0], casting[1]), order.subarray(this.indexCount + quiet[0], this.indexCount + quiet[1])];
      const own = new Uint32Array(solid.length + flat.length);
      own.set(solid);
      own.set(flat, solid.length);
      return { ...thing, order: own, casting: solid.length, castingAt: casting[0], quietAt: this.indexCount + quiet[0] };
    });
    return { vao, count: order.length, casting: this.indexCount, box, buffers: [vertices, indices], loose, fixed: this.fixed };
  }
}

export type StaticMesh = {
  vao: WebGLVertexArrayObject;
  count: number;
  /** How many of those, from the start, throw shadows. */
  casting: number;
  box: { left: number; top: number; right: number; bottom: number; height: number };
  buffers: WebGLBuffer[];
  /** What a car can knock over here, and what it cannot. */
  loose?: LooseProp[];
  fixed?: Fixture[];
};

const PATCH = 640;
const ROAMING = 'roaming';

/** Sorts what gets built into patches of land. */
export class Scenery {
  private readonly patches = new Map<string, MeshBuilder>();

  /** Set while one loose thing is being built: all of it goes into the patch where it stands. */
  private held: MeshBuilder | null = null;

  private patch(x: number, y: number) {
    const key = `${Math.floor(x / PATCH)},${Math.floor(y / PATCH)}`;
    let patch = this.patches.get(key);
    if (!patch) this.patches.set(key, patch = new MeshBuilder());
    return patch;
  }

  /** The builder for the patch of land at x, y, with its origin moved there. */
  at(x: number, y: number, z = 0, angle = 0, scale = 1) {
    return (this.held ?? this.patch(x, y)).place(x, y, z, angle, scale);
  }

  /** Everything `build` puts up is one thing, standing where `shape` says, that a car can knock over. */
  loose(kind: LooseKind, shape: LooseShape, build: () => void) {
    // A thing within a thing goes wherever the outer one goes
    if (this.held) return build();
    const patch = this.held = this.patch(shape.x, shape.y);
    patch.loose(kind, shape, build);
    this.held = null;
  }

  /** Something that no car can move covers this much ground. */
  fixed(fixture: Fixture) {
    this.patch(fixture.x, fixture.y).fixed.push(fixture);
  }

  /** The builder for things that move about too far to belong to any one patch. */
  roaming() {
    let patch = this.patches.get(ROAMING);
    if (!patch) this.patches.set(ROAMING, patch = new MeshBuilder());
    return patch;
  }

  /** Visits every point that stays put. */
  each(visit: (x: number, y: number, z: number) => void) {
    for (const [key, patch] of this.patches) if (key !== ROAMING) patch.each(visit);
  }

  upload(gl: GL) {
    return [...this.patches].filter(([, patch]) => patch.vertexCount > 0).map(([key, patch]) => {
      const mesh = patch.upload(gl);
      if (key === ROAMING) Object.assign(mesh.box, { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity });
      return mesh;
    });
  }
}
