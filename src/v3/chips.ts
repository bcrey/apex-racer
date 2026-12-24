// Small solid things that fly: clods of turf, gravel, sparks, paper confetti,
// and the flame from the exhaust. Each is one flat card tumbling through the
// scene, so it is lit, hidden and shaded like everything else.
import { createBuffer, createVertexArray, Program, type GL } from './gl';
import { INK, rgb, type Rgb } from './look';
import { LIGHTING, PRECISION } from './shaders';

const MOST = 640;
const FLOATS = 11;

const VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aAt;       // x, y, z, size
layout(location = 1) in vec4 aTurn;     // turn, tumble, stretch, glow
layout(location = 2) in vec3 aInk;
uniform mat4 uCamera;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vAt;
flat out vec3 vInk;
flat out float vGlow;
flat out float vStretch;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 q = vAt * vec2(aTurn.z, 1.0) * aAt.w;
  float ct = cos(aTurn.y), st = sin(aTurn.y), c = cos(aTurn.x), s = sin(aTurn.x);
  vec3 p = vec3(q.x, q.y * ct, q.y * st);
  vNormal = vec3(st * s, -st * c, ct);
  vWorld = aAt.xyz + vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
  vInk = aInk;
  vGlow = aTurn.w;
  vStretch = aTurn.z;
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;
const FRAGMENT = `
${PRECISION}
${LIGHTING}
in vec3 vWorld;
in vec3 vNormal;
in vec2 vAt;
flat in vec3 vInk;
flat in float vGlow;
flat in float vStretch;
out vec4 outColor;
void main() {
  // Sparks taper to a point behind them
  if (vGlow > 0.0 && abs(vAt.y) > 0.15 + 0.85 * smoothstep(-1.0, 0.7, vAt.x) * (1.0 - smoothstep(0.75, 1.0, vAt.x) * 0.6)) discard;
  float grain = texture(uGrain, vWorld.xy * 0.04).r - 0.5;
  // Water: a drop, or a dab of a dry brush
  if (vGlow < 0.0 && dot(vAt, vAt) + (texture(uGrain, vWorld.xy * 0.13).r - 0.5) * min(1.6, vStretch * 0.35) > 0.9) discard;
  vec3 n = normalize(vNormal);
  if (dot(n, uEye - vWorld) < 0.0) n = -n;
  vec3 color = printInk(vInk, n, moonlit(sunlight(vWorld, 0.5)), grain, 1.0) + vInk * lamps(vWorld, n);
  outColor = vec4(mix(color, vInk, max(vGlow, 0.0)), 1.0);
}
`;

type Chip = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  size: number; stretch: number; turn: number; tumble: number; spin: number; roll: number;
  ink: Rgb;
  /** How much it shines by itself, as sparks do. Below 0 it is water: round, not cut from paper. */
  glow: number; age: number; life: number; heavy: number; drag: number; bounce: number;
};

export type ChipSeed = Partial<Omit<Chip, 'ink' | 'age'>> & { x: number; y: number; ink: Rgb };

export class Chips {
  private readonly chips: Chip[] = [];
  private readonly data = new Float32Array(MOST * FLOATS);
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly program: Program;
  private next = 0;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'chips', VERTEX, FRAGMENT);
    this.buffer = createBuffer(gl, gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    this.vao = createVertexArray(gl, [{
      buffer: this.buffer,
      stride: FLOATS * 4,
      attributes: [
        { location: 0, size: 4, type: gl.FLOAT, offset: 0, divisor: 1 },
        { location: 1, size: 4, type: gl.FLOAT, offset: 16, divisor: 1 },
        { location: 2, size: 3, type: gl.FLOAT, offset: 32, divisor: 1 },
      ],
    }]);
  }

  get allPrograms() { return [this.program]; }

  clear() { this.chips.length = 0; }

  add(seed: ChipSeed) {
    const chip: Chip = {
      z: 1, vx: 0, vy: 0, vz: 0, size: 1.4, stretch: 1, turn: Math.random() * 6.28, tumble: Math.random() * 6.28,
      spin: (Math.random() - 0.5) * 0.5, roll: (Math.random() - 0.5) * 0.6, glow: 0, age: 0, life: 60, heavy: 0.22, drag: 0.985, bounce: 0.3,
      ...seed,
    };
    if (this.chips.length < MOST) this.chips.push(chip);
    else this.chips[this.next = (this.next + 1) % MOST] = chip;
  }

  step() {
    let kept = 0;
    for (const c of this.chips) {
      c.age++;
      if (c.age > c.life) continue;
      c.vx *= c.drag;
      c.vy *= c.drag;
      c.vz = c.vz * c.drag - c.heavy;
      c.x += c.vx;
      c.y += c.vy;
      c.z += c.vz;
      c.turn += c.spin;
      c.tumble += c.roll;
      if (c.z < 0.4 && c.vz < 0) {
        c.z = 0.4;
        c.vz *= -c.bounce;
        c.vx *= 0.6;
        c.vy *= 0.6;
        c.spin *= 0.5;
        c.roll *= 0.4;
        if (Math.abs(c.vz) < 0.25) {
          c.vz = 0;
          c.tumble = Math.round(c.tumble / Math.PI) * Math.PI;
          c.roll = 0;
        }
      }
      this.chips[kept++] = c;
    }
    this.chips.length = kept;
  }

  draw(alpha: number, setUniforms: (program: Program) => void) {
    const { gl, data } = this;
    const n = this.chips.length;
    if (n === 0) return;
    const back = 1 - alpha;
    this.chips.forEach((c, i) => {
      const left = 1 - (c.age - back) / c.life;
      const size = c.size * Math.min(1, left * 4);
      const along = c.glow > 0 ? Math.atan2(c.vy, c.vx) : c.turn - c.spin * back;
      data.set([c.x - c.vx * back, c.y - c.vy * back, c.z - c.vz * back, size, along, c.glow > 0 ? 0.5 : c.tumble - c.roll * back, c.stretch, c.glow, c.ink[0], c.ink[1], c.ink[2]], i * FLOATS);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS);
    gl.bindVertexArray(this.vao);
    setUniforms(this.program.use());
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  }
}

const TURF = [INK.grass, INK.meadow, INK.scrub, INK.bark, INK.earth].map(rgb);
const STONES = [INK.sand, INK.gravel, INK.concrete, INK.earth].map(rgb);
const PAPER = [INK.vermilion, INK.cream, INK.mustard, INK.teal, INK.coral, INK.navy].map(rgb);
const LEAVES = [INK.pine, INK.scrub, INK.pineDark, INK.meadow].map(rgb);
const DEBRIS = {
  tyre: [INK.rubber, INK.rubber, INK.vermilion, INK.cream], box: [INK.sand, INK.bark, INK.earth], pole: [INK.cream, INK.sand],
  panel: [INK.cream, INK.sand, INK.bark, INK.navy], heavy: [INK.cream, INK.concrete, INK.navy, INK.mustard],
};
const pick = <T>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)];

export const chipInk = {
  turf: () => pick(TURF),
  stone: () => pick(STONES),
  paper: () => pick(PAPER),
  leaf: () => pick(LEAVES),
  debris: (of: keyof typeof DEBRIS) => rgb(pick(DEBRIS[of])),
  spark: (): Rgb => (Math.random() < 0.5 ? [1, 0.86, 0.45] : [1, 0.62, 0.25]),
};
