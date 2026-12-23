// Tyre smoke and dust. Puffs are added up in a small off-screen picture, and
// that picture is then printed over the scene as one cloud: a cream lit side, a
// lilac shaded side and a grainy cut edge, instead of a pile of soft dots.
import type { Camera } from './camera';
import { canRenderHalfFloat, createBuffer, createColorTarget, createVertexArray, disposeTarget, Program, type GL, type Target } from './gl';
import { LIGHTING, PRECISION } from './shaders';

const MOST = 520;
const FLOATS = 7;
/** Height the smoke picture counts in, in world units. */
const TALL = 64;

const PUFF_VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aPuff;    // x, y, height, radius
layout(location = 1) in vec3 aBody;    // density, dust share, freshness
uniform mat4 uCamera;
uniform vec2 uSquash;                  // screen units per world unit at w = 1
out vec2 vAt;
flat out vec4 vOut;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 at = uCamera * vec4(aPuff.xyz, 1.0);
  at.xy += vAt * aPuff.w * uSquash;
  gl_Position = at;
  vOut = vec4(aBody.x * (1.0 - aBody.y), aBody.x * aBody.y, aBody.x * aPuff.z / ${TALL.toFixed(1)}, aBody.x * aBody.z);
}
`;
const PUFF_FRAGMENT = `
${PRECISION}
in vec2 vAt;
flat in vec4 vOut;
out vec4 outColor;
void main() {
  float r = dot(vAt, vAt);
  if (r > 1.0) discard;
  float soft = (1.0 - r) * (1.0 - r);
  outColor = vOut * soft;
}
`;

const PRINT_VERTEX = `
${PRECISION}
uniform vec4 uBounds;   // part of the screen with smoke in it, 0..1
out vec2 vUv;
void main() {
  vUv = mix(uBounds.xy, uBounds.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}
`;
const PRINT_FRAGMENT = `
${PRECISION}
${LIGHTING}
uniform sampler2D uSmoke;
uniform mat4 uCamera;
uniform mat3 uToGround;     // screen to ground plane
uniform vec2 uTowardSun;    // short step towards the sun, in smoke picture coordinates
uniform float uGrainScale;
uniform vec3 uKeep;         // the car nothing may hide: x, y, how much to thin the smoke
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 s = texture(uSmoke, vUv);
  float thick = s.r + s.g;
  if (thick < 0.035) discard;
  float height = s.b / thick * ${TALL.toFixed(1)};

  // Where this bit of smoke hangs in the world
  vec3 g = uToGround * vec3(vUv * 2.0 - 1.0, 1.0);
  vec2 ground = g.xy / g.z;
  vec3 at = vec3(mix(ground, uEye.xy, height / uEye.z), height);
  vec4 clip = uCamera * vec4(at, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);

  // Grain drifts along with the wind, so the edges do not crawl over the smoke
  vec2 drift = at.xy - vec2(uTime * 14.0, uTime * 3.0);
  float grain = texture(uGrain, drift * uGrainScale * 0.7).r - 0.5;
  float billow = texture(uGrain, drift * 0.0062).g - 0.5;
  thick += (billow * 0.34 + grain * 0.20) * smoothstep(0.0, 0.5, thick) * smoothstep(2.4, 0.6, thick);

  float body = smoothstep(0.30, 0.38, thick);
  // A thin veil round the outside, printed as loose dots
  float veil = smoothstep(0.02, -0.02, texture(uGrain, drift * uGrainScale).a - smoothstep(0.08, 0.40, thick) * 0.42);
  float cover = max(body * 0.92, veil * 0.50);
  vec2 toCar = at.xy - uKeep.xy;
  cover *= 1.0 - uKeep.z * smoothstep(34.0, 12.0, length(toCar));
  if (cover < 0.01) discard;

  // Smoke between here and the sun puts this side in the shade
  vec4 near = texture(uSmoke, vUv + uTowardSun);
  vec4 far = texture(uSmoke, vUv + uTowardSun * 2.6);
  float ahead = (near.r + near.g) * 0.6 + (far.r + far.g) * 0.4;
  float light = 0.62 + (thick - ahead) * 0.55 - ahead * 0.10 + grain * 0.34 + billow * 0.30;
  float sun = sunlight(at, 2.0);
  light = light * (0.45 + 0.55 * sun) - (1.0 - sun) * 0.12;

  float dusty = s.g / (s.r + s.g);
  vec3 lit = mix(vec3(0.985, 0.945, 0.865), vec3(0.93, 0.79, 0.56), dusty);
  vec3 mid = mix(vec3(0.865, 0.785, 0.800), vec3(0.80, 0.62, 0.47), dusty);
  vec3 deep = mix(vec3(0.665, 0.585, 0.720), vec3(0.60, 0.44, 0.45), dusty);
  vec3 ink = mix(deep, mid, smoothstep(0.30, 0.38, light));
  ink = mix(ink, lit, smoothstep(0.54, 0.63, light));
  vec3 color = ink * mix(vec3(1.0), uInkLit * 1.05, uNight);
  color += ink * lamps(vec3(at.xy, min(at.z, 6.0)), vec3(0.0)) * 0.9;
  outColor = vec4(color, cover);
}
`;

/** 0 smoke, 1 dust. */
type Puff = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; from: number; to: number; dense: number; dust: number; swirl: number };

export type PuffSeed = { x: number; y: number; z?: number; vx: number; vy: number; size?: number; dense: number; dust?: number; life?: number; rise?: number; /** Part of a step to wait before appearing. */ late?: number };

/** The breeze, in world units per step. Flags and leaves lean the same way. */
export const WIND = { x: 0.30, y: 0.06 };

export class Smoke {
  private readonly puffs: Puff[] = [];
  private readonly data = new Float32Array(MOST * FLOATS);
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly puffProgram: Program;
  private readonly printProgram: Program;
  private target: Target | null = null;
  private readonly half: boolean;
  private count = 0;
  private readonly bounds = [0, 0, 1, 1];
  private next = 0;

  constructor(private readonly gl: GL) {
    this.half = canRenderHalfFloat(gl);
    this.buffer = createBuffer(gl, gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    this.vao = createVertexArray(gl, [{
      buffer: this.buffer,
      stride: FLOATS * 4,
      attributes: [
        { location: 0, size: 4, type: gl.FLOAT, offset: 0, divisor: 1 },
        { location: 1, size: 3, type: gl.FLOAT, offset: 16, divisor: 1 },
      ],
    }]);
    this.puffProgram = new Program(gl, 'puffs', PUFF_VERTEX, PUFF_FRAGMENT);
    this.printProgram = new Program(gl, 'smoke', PRINT_VERTEX, PRINT_FRAGMENT);
  }

  get allPrograms() { return [this.puffProgram, this.printProgram]; }

  /** The smoke picture, for the ground to find its shadow in. Null when the air is clear. */
  get texture() { return this.count > 0 ? this.target?.texture ?? null : null; }

  clear() {
    this.puffs.length = 0;
  }

  puff({ x, y, z = 2, vx, vy, size = 1, dense, dust = 0, life = 1, rise = 0.16, late = 0 }: PuffSeed) {
    const puff: Puff = {
      x, y, z, vx, vy, vz: rise * (0.7 + Math.random() * 0.6), age: -late, life: (92 + Math.random() * 78) * life,
      from: (7 + Math.random() * 4) * size, to: (34 + Math.random() * 24) * size, dense, dust, swirl: (Math.random() - 0.5) * 0.05,
    };
    if (this.puffs.length < MOST) this.puffs.push(puff);
    else this.puffs[this.next = (this.next + 1) % MOST] = puff;
  }

  /** One physics step. */
  step() {
    let kept = 0;
    for (const p of this.puffs) {
      p.age++;
      if (p.age > p.life) continue;
      // The tyre throws it, the air stops it, the breeze takes it
      const c = Math.cos(p.swirl), s = Math.sin(p.swirl);
      const rx = p.vx - WIND.x, ry = p.vy - WIND.y;
      p.vx = WIND.x + (rx * c - ry * s) * 0.935;
      p.vy = WIND.y + (rx * s + ry * c) * 0.935;
      p.vz *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
      this.puffs[kept++] = p;
    }
    this.puffs.length = kept;
  }

  /** Draws the puffs into the small picture. Call before the main pass; `alpha` is the share of the step to show. */
  gather(camera: Camera, alpha: number, setUniforms: (program: Program) => void) {
    const { gl, data } = this;
    let n = 0;
    let left = 1, bottom = 1, right = 0, top = 0;
    for (const p of this.puffs) {
      const age = p.age - 1 + alpha;
      if (age < 0) continue;
      const t = age / p.life;
      const back = 1 - alpha;
      const x = p.x - p.vx * back, y = p.y - p.vy * back, z = p.z - p.vz * back;
      // Grows fast at first, then slowly; thins as it spreads
      const radius = p.from + (p.to - p.from) * (1 - (1 - t) ** 2.4);
      const at = camera.project(x, y, z);
      const reach = radius * at.scale + 4;
      const u = at.x / camera.width, v = 1 - at.y / camera.height;
      const ru = reach / camera.width, rv = reach / camera.height;
      if (u + ru < 0 || u - ru > 1 || v + rv < 0 || v - rv > 1) continue;
      left = Math.min(left, u - ru);
      right = Math.max(right, u + ru);
      bottom = Math.min(bottom, v - rv);
      top = Math.max(top, v + rv);
      // Blooms a moment after it leaves the tyre, rather than popping up beside it
      const bloom = Math.min(1, (age + 1) / 9);
      const fade = bloom * bloom * (3 - 2 * bloom) * (1 - t) ** 1.2;
      data.set([x, y, z, radius, p.dense * fade, p.dust, Math.max(0, 1 - age / 40)], n * FLOATS);
      n++;
    }
    this.count = n;
    if (n === 0) return;
    this.bounds[0] = Math.max(0, left);
    this.bounds[1] = Math.max(0, bottom);
    this.bounds[2] = Math.min(1, right);
    this.bounds[3] = Math.min(1, top);

    const width = Math.max(64, Math.round(camera.width * 0.42)), height = Math.max(64, Math.round(camera.height * 0.42));
    if (!this.target || this.target.width !== width || this.target.height !== height) {
      disposeTarget(gl, this.target);
      this.target = createColorTarget(gl, width, height, true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    setUniforms(this.puffProgram.use());
    const focal = camera.matrix[0] === 0 ? 1 : camera.focal;
    this.puffProgram.f2('uSquash', focal * (camera.height / camera.width), focal);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }

  /** Prints the cloud over the scene, in depth order with it. */
  draw(camera: Camera, sun: readonly number[], grainScale: number, keep: ArrayLike<number>, setUniforms: (program: Program) => void) {
    const { gl } = this;
    if (this.count === 0 || !this.target) return;
    setUniforms(this.printProgram.use());
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.target.texture);
    // Step far enough towards the sun to see round a puff
    const reach = 13 * camera.scale;
    const flat = Math.hypot(sun[0], sun[1]) || 1;
    this.printProgram.i('uSmoke', 4).f4('uBounds', this.bounds).f('uGrainScale', grainScale).f3('uKeep', keep)
      .f2('uTowardSun', (sun[0] / flat) * reach / camera.width, (-sun[1] / flat) * reach / camera.height);
    gl.uniformMatrix3fv(this.printProgram.location('uToGround'), false, camera.toGround);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  get usesHalfFloat() { return this.half; }
}
