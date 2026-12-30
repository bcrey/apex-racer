// What the tyres leave behind. Marks are ribbons laid on the ground and kept
// for the whole race, so a corner slowly fills up with its own history. The
// circuit starts with a line already worn into it.
import { createBuffer, createVertexArray, Program, type GL } from './gl';
import { INK, mixRgb, rgb } from './look';
import { LIGHTING, PRECISION } from './shaders';
import { createRandom } from './textures';

/** Bytes per corner: x, y, distance along the mark, then side, strength, surface with half the width, a seed, and a stamp. */
const STRIDE = 20;
/** The stamp counts physics steps, and starts over after this many. */
const STEPS = 65536;
const CORNERS_PER_PIECE = 4;

/** What was driven over, and the groove that everyone before you has worn. */
export const MARK = { rubber: 0, grass: 1, sand: 2, groove: 3 } as const;
export type MarkKind = (typeof MARK)[keyof typeof MARK];

const VERTEX = `
${PRECISION}
layout(location = 0) in vec3 aAt;       // x, y, distance along
layout(location = 1) in vec4 aMark;     // side, strength, surface + 4 * half the width, seed
layout(location = 2) in float aStamp;   // the step it was laid in, and the share of it that is that new
uniform mat4 uCamera;
uniform float uNow;
uniform float uBack;                    // how far the car is drawn behind the last step
out float vEnd;
flat out float vLaid;
out vec2 vAt;
out float vAlong;
out float vSide;
out float vStrength;
flat out int vKind;
flat out float vHalf;
flat out float vSeed;
void main() {
  vAt = aAt.xy;
  vAlong = aAt.z;
  vSide = aMark.x / 127.5 - 1.0;
  vStrength = aMark.y / 255.0;
  int packed = int(aMark.z + 0.5);
  vKind = packed & 3;
  vHalf = float(packed >> 2);
  vSeed = aMark.w / 255.0;
  // The car is drawn a little behind the last step, so what that step laid down is not all there yet
  vEnd = float(gl_VertexID & 2) * 0.5;
  vLaid = floor(aStamp) == uNow ? 1.0 - uBack * fract(aStamp) : 2.0;
  gl_Position = uCamera * vec4(aAt.xy, 0.0, 1.0);
}
`;

const ink = (color: readonly number[]) => `vec3(${color.map((v) => v.toFixed(4)).join(', ')})`;

// Printed over the ground as a multiply, like a dark ink over a pale one
const FRAGMENT = `
${PRECISION}
${LIGHTING}
in vec2 vAt;
in float vAlong;
in float vSide;
in float vStrength;
flat in int vKind;
flat in float vHalf;
flat in float vSeed;
in float vEnd;
flat in float vLaid;
uniform float uWorn;    // 1 for the marks of races past, bleached by the sun
out vec4 outColor;
void main() {
  if (vEnd > vLaid) discard;
  float fine = crayon(vAt * 0.011).r;
  if (vKind == ${MARK.groove}) {
    // Long dry-brush streaks that run with the traffic: a wide stain, a darker
    // middle, and the paths of the left and right wheels. All of it heavier in
    // the corners, which is what the strength stands for here
    float across = vSide * vHalf;
    float broad = texture(uGrain, vec2(vAlong * 0.0011, across * 0.0120)).b;
    float close = texture(uGrain, vec2(vAlong * 0.0013 + 0.37, across * 0.0125 + 0.61)).b;
    float track = (abs(across) - 13.0) / 8.0, middle = (across - 3.0) / 36.0;
    vec3 press = mix(vec3(0.40, 0.32, 0.44), vec3(0.60, 0.64, 0.84), vStrength) * max(vec3(0.0), 1.0 - vec3(vSide * vSide, middle * middle, track * track));
    vec3 cover = smoothstep(-0.10, 0.10, press * 1.25 - mix(vec3(broad, close, mix(broad, close, 0.5)), vec3(fine), 0.30));
    outColor = vec4(pow(vec3(0.835, 0.785, 0.875), vec3(dot(cover, vec3(1.0)) * (1.0 - hazeAt(vAt)))), 1.0);
    return;
  }
  float streak = texture(uGrain, vec2(vAlong * 0.0052 + vSeed, vSide * 0.030 + vSeed * 7.0)).b;
  float edge = 1.0 - smoothstep(-0.10, 0.10, abs(vSide) - 0.88 + (fine - 0.5) * 0.3);
  float cover;
  vec3 tint;
  if (vKind == ${MARK.rubber}) {
    // Tread leaves a thin film as wide as the tyre, and over it a dry-brush stroke: solid where pressed hard, streaky where not
    float film = smoothstep(0.03, 0.16, vStrength) * 0.42;
    cover = max(film, smoothstep(-0.10, 0.10, vStrength * 1.25 - mix(streak, fine, 0.38))) * edge;
    tint = mix(${ink(mixRgb(rgb(INK.rubber), [0.52, 0.45, 0.58], 0.6))}, vec3(0.78, 0.73, 0.82), uWorn);
  } else {
    cover = smoothstep(-0.16, 0.16, vStrength * 1.1 - mix(streak, fine, 0.6)) * edge;
    tint = vKind == ${MARK.grass} ? vec3(0.80, 0.66, 0.58) : vec3(0.80, 0.70, 0.68);
  }
  outColor = vec4(mix(vec3(1.0), tint, cover * (1.0 - hazeAt(vAt))), 1.0);
}
`;

type Corner = { x: number; y: number };

/** A buffer of ribbon pieces that starts overwriting its oldest once full. */
class Ribbons {
  private readonly bytes: ArrayBuffer;
  private readonly f32: Float32Array;
  private readonly u8: Uint8Array;
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private next = 0;
  private filled = 0;
  private dirtyFrom = -1;
  private dirtyCount = 0;

  constructor(private readonly gl: GL, private readonly capacity: number, index: WebGLBuffer) {
    this.bytes = new ArrayBuffer(capacity * CORNERS_PER_PIECE * STRIDE);
    this.f32 = new Float32Array(this.bytes);
    this.u8 = new Uint8Array(this.bytes);
    this.buffer = createBuffer(gl, gl.ARRAY_BUFFER, this.bytes.byteLength, gl.DYNAMIC_DRAW);
    this.vao = createVertexArray(gl, [{
      buffer: this.buffer,
      stride: STRIDE,
      attributes: [
        { location: 0, size: 3, type: gl.FLOAT, offset: 0 },
        { location: 1, size: 4, type: gl.UNSIGNED_BYTE, offset: 12 },
        { location: 2, size: 1, type: gl.FLOAT, offset: 16 },
      ],
    }], index);
  }

  clear() {
    this.next = this.filled = this.dirtyCount = 0;
    this.dirtyFrom = -1;
  }

  add(a: Corner, b: Corner, c: Corner, d: Corner, from: number, to: number, s0: number, s1: number, kind: MarkKind, seed: number, half = 0, stamp = -1) {
    const put = (corner: number, p: Corner, along: number, side: number, strength: number) => {
      const at = (this.next * CORNERS_PER_PIECE + corner) * STRIDE;
      this.f32[at / 4] = p.x;
      this.f32[at / 4 + 1] = p.y;
      this.f32[at / 4 + 2] = along;
      this.u8[at + 12] = side;
      this.u8[at + 13] = Math.min(255, Math.max(0, strength * 255));
      this.u8[at + 14] = kind + 4 * Math.min(63, Math.round(half));
      this.u8[at + 15] = seed;
      this.f32[at / 4 + 4] = stamp;
    };
    put(0, a, from, 0, s0);
    put(1, b, from, 255, s0);
    put(2, c, to, 0, s1);
    put(3, d, to, 255, s1);
    if (this.dirtyFrom < 0) this.dirtyFrom = this.next;
    this.dirtyCount++;
    this.next = (this.next + 1) % this.capacity;
    this.filled = Math.min(this.capacity, this.filled + 1);
  }

  draw() {
    const { gl } = this;
    if (!this.filled) return;
    if (this.dirtyCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const piece = CORNERS_PER_PIECE * STRIDE;
      if (this.dirtyCount >= this.capacity) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.u8);
      } else {
        const head = Math.min(this.dirtyCount, this.capacity - this.dirtyFrom);
        gl.bufferSubData(gl.ARRAY_BUFFER, this.dirtyFrom * piece, this.u8, this.dirtyFrom * piece, head * piece);
        if (head < this.dirtyCount) gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.u8, 0, (this.dirtyCount - head) * piece);
      }
      this.dirtyFrom = -1;
      this.dirtyCount = 0;
    }
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.filled * 6, gl.UNSIGNED_INT, 0);
  }
}

/** The end of a mark that is still being drawn, and where the wheel has got to since, how wide it is and how hard it presses. */
type Tip = { x: number; y: number; wheel: { x: number; y: number; half: number; strength: number }; left: Corner; right: Corner; along: number; strength: number; kind: MarkKind; seed: number };

const LAID = 7000;
const WORN = 6000;
/** Marks are drawn in pieces about this long. */
const PIECE = 9;

export class Rubber {
  private readonly program: Program;
  private readonly laid: Ribbons;
  private readonly worn: Ribbons;
  private readonly tips = new Map<string, Tip>();
  private now = 0;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'rubber', VERTEX, FRAGMENT);
    const indices = new Uint32Array(Math.max(LAID, WORN) * 6);
    for (let i = 0; i < indices.length / 6; i++) indices.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
    const index = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    this.laid = new Ribbons(gl, LAID, index);
    this.worn = new Ribbons(gl, WORN, index);
  }

  get allPrograms() { return [this.program]; }

  /** Call at the start of every physics step. */
  step() {
    this.now = (this.now + 1) % STEPS;
  }

  /** Wipes the marks of the last race. */
  clear() {
    this.laid.clear();
    this.tips.clear();
  }

  /**
   * One wheel moved to x, y. A strength of 0 lifts the pen. `half` is half the
   * width of the tread.
   */
  mark(wheel: string, x: number, y: number, strength: number, half: number, kind: MarkKind) {
    const tip = this.tips.get(wheel);
    if (strength <= 0.02) {
      if (tip) this.tips.delete(wheel);
      return;
    }
    if (!tip || tip.kind !== kind) {
      this.tips.set(wheel, { x, y, wheel: { x, y, half, strength }, left: { x, y }, right: { x, y }, along: 0, strength: 0, kind, seed: Math.floor(Math.random() * 255) });
      return;
    }
    const length = Math.hypot(x - tip.x, y - tip.y);
    const fresh = Math.hypot(x - tip.wheel.x, y - tip.wheel.y);
    tip.wheel = { x, y, half, strength };
    if (length < PIECE) return;
    // A jump this long is a car being moved, not driven
    if (length > 120) this.tips.delete(wheel);
    else this.lay(tip, fresh);
  }

  /** For a car that stays where it is: draws every mark right up to its wheel. */
  finish() {
    for (const tip of this.tips.values()) if (Math.hypot(tip.wheel.x - tip.x, tip.wheel.y - tip.y) > 0.5) this.lay(tip, 0);
  }

  /** Draws a mark on to where its wheel is now. The last stretch, this long, is from the latest step. */
  private lay(tip: Tip, fresh: number) {
    const { x, y, half, strength } = tip.wheel;
    const dx = x - tip.x, dy = y - tip.y, length = Math.hypot(dx, dy);
    const nx = (-dy / length) * half, ny = (dx / length) * half;
    if (tip.along === 0) {
      tip.left = { x: tip.x - nx, y: tip.y - ny };
      tip.right = { x: tip.x + nx, y: tip.y + ny };
    }
    const left = { x: x - nx, y: y - ny }, right = { x: x + nx, y: y + ny };
    const along = tip.along + length;
    this.laid.add(tip.left, tip.right, left, right, tip.along, along, tip.strength, strength, tip.kind, tip.seed, 0, this.now + Math.min(0.99, fresh / length));
    Object.assign(tip, { x, y, left, right, along, strength });
  }

  /** Wears a line into the road before anyone arrives: `line` is the way round, `load` how hard the tyres work there. */
  wear(line: readonly { x: number; y: number; load: number }[]) {
    this.worn.clear();
    if (line.length === 0) return;
    const random = createRandom(9);
    const n = line.length;
    const normal = line.map((_, i) => {
      const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
    });
    const at = (i: number, off: number, half: number): [Corner, Corner] => {
      const p = line[i % n], m = normal[i % n];
      return [{ x: p.x + m.x * (off - half), y: p.y + m.y * (off - half) }, { x: p.x + m.x * (off + half), y: p.y + m.y * (off + half) }];
    };
    // The groove, then the tracks of single cars that came in too hot
    const stroke = (from: number, count: number, offset: number, drift: number, half: number, strength: (t: number, load: number) => number, kind: MarkKind = MARK.rubber) => {
      const seed = Math.floor(random() * 255);
      let along = random() * 400;
      let last = 0;
      for (let k = 0; k < count; k++) {
        const o0 = offset + drift * (k / count), o1 = offset + drift * ((k + 1) / count);
        const [a, b] = at(from + k, o0, half), [c, d] = at(from + k + 1, o1, half);
        const now = strength((k + 1) / count, line[(from + k + 1) % n].load);
        const length = Math.hypot(c.x - a.x, c.y - a.y);
        this.worn.add(a, b, c, d, along, along + length, last, now, kind, seed, half);
        along += length;
        last = now;
      }
    };
    stroke(0, n, 0, 0, 62, (_, load) => load, MARK.groove);
    for (let i = 0; i < 60; i++) {
      const from = Math.floor(random() * n);
      if (line[from].load < 0.5) continue;
      const offset = (random() - 0.5) * 110, drift = (random() - 0.35) * 46, half = 2 + random() * 0.8, strength = 0.35 + random() * 0.4;
      const count = 7 + Math.floor(random() * 16);
      for (const pair of [-10.5, 10.5]) stroke(from, count, offset + pair, drift, half, (t) => strength * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * (1 - t ** 5));
    }
  }

  /** Expects the ground to be drawn already. `alpha` is how far between physics steps the frame falls. */
  draw(alpha: number, setUniforms: (program: Program) => void) {
    const { gl } = this;
    setUniforms(this.program.use());
    this.program.f('uNow', this.now).f('uBack', 1 - alpha);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-2, -2);
    gl.depthMask(false);
    this.program.f('uWorn', 1);
    this.worn.draw();
    this.program.f('uWorn', 0);
    this.laid.draw();
    gl.depthMask(true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
