// Tyre smoke and dust. Every puff is a round hill. The hills are laid over each
// other in a small off-screen picture that keeps the highest one everywhere,
// and that relief is then printed over the scene as one cloud: three flat
// tones, creases where puffs meet, and a scalloped edge.
import type { Camera } from './camera';
import { createBuffer, createColorTarget, createVertexArray, disposeTarget, Program, type GL, type Target } from './gl';
import { LIGHTING, PAPER, PRECISION } from './shaders';

const MOST = 700;
const FLOATS = 11;
/** Height the smoke picture counts in, in world units: above the ground, and of the relief. */
export const SMOKE_TALL = 64;
/** And how far away, when the horizon is in the picture and it is distance that tells puffs apart. */
export const SMOKE_FAR = 1024;
/** Relief lower than this is clear air. */
const EDGE = 2.4;
/** Pixels of the smoke picture for each CSS pixel of the screen. */
const DETAIL = 0.7;

const PUFF_VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aPuff;    // x, y, height, radius
layout(location = 1) in vec4 aBody;    // density, dust share, relief, seed
layout(location = 2) in vec3 aTrail;   // how far it is still drawn out along the way the tyre went, and how torn it is
uniform mat4 uCamera;
uniform vec2 uSquash;                  // screen units per world unit at w = 1
uniform float uTime;
uniform float uDeep;
out vec2 vAt;
out vec2 vCloth;
flat out vec4 vOut;
flat out float vSeed;
flat out float vTorn;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 at = uCamera * vec4(aPuff.xyz, 1.0);
  vec2 drawn = (uCamera * vec4(aTrail.xy, 0.0, 0.0)).xy / uSquash;
  float far = length(drawn);
  vec2 way = drawn / max(far, 0.001);
  at.xy += (vAt * aPuff.w + way * dot(vAt, way) * far) * uSquash;
  gl_Position = at;
  float where = mix(aPuff.z / ${SMOKE_TALL.toFixed(1)}, at.w / ${SMOKE_FAR.toFixed(1)}, uDeep);
  vOut = vec4(aBody.x * (1.0 - aBody.y), aBody.x * aBody.y, aBody.x * where, aBody.z / ${SMOKE_TALL.toFixed(1)});
  vSeed = aBody.w;
  vTorn = aTrail.z;
  // Holes open in the same places in every puff, so the cloud tears as one
  vCloth = (aPuff.xy + vec2(vAt.x, -vAt.y) * aPuff.w - vec2(uTime * 16.0, uTime * 3.2)) * 0.0046;
}
`;
const PUFF_FRAGMENT = `
${PRECISION}
uniform sampler2D uGrain;
uniform float uUpright;
in vec2 vAt;
in vec2 vCloth;
flat in vec4 vOut;
flat in float vSeed;
flat in float vTorn;
out vec4 outColor;

// Seen from close by a puff is a head of cauliflower: one ball with smaller ones growing out of it
float knobs(vec2 q, float size) {
  float top = size * size * 0.62 - dot(q, q);
  float high = top > 0.0 ? sqrt(top) : 0.0;
  for (int i = 0; i < 7; i++) {
    float turn = vSeed + float(i) * 0.898;
    float odd = fract(sin(vSeed * 91.7 + float(i) * 47.3) * 437.5);
    vec2 d = q - vec2(cos(turn), sin(turn)) * size * (0.44 + 0.22 * odd);
    float knob = size * size * (0.075 + 0.075 * fract(odd * 7.3)) - dot(d, d);
    if (knob > 0.0) high = max(high, sqrt(knob) + size * 0.36);
  }
  return high;
}

void main() {
  // No puff is quite round
  vec2 q = vAt * 1.15 + 0.13 * sin(vAt.yx * vec2(4.3, 4.9) + vSeed * vec2(1.0, 1.7));
  float hill = 1.0 - dot(q, q);
  if (uUpright > 0.0) {
    hill = knobs(vAt, sqrt(1.0 - vTorn));
    if (hill <= 0.0) discard;
    outColor = vec4(vOut.rgb * (0.05 + hill), vOut.a * hill);
    return;
  }
  // An old puff is eaten away from its edge and from holes within, but what is left keeps its shape
  float left = hill - vTorn * (0.1 + 1.6 * texture(uGrain, vCloth).g);
  if (left < 0.0) discard;
  outColor = vec4(vOut.rgb * hill * hill, vOut.a * hill * smoothstep(0.0, mix(0.02, 0.24, vTorn), left));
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
/** Smoke draws back from the car nobody may lose sight of, and so does its shadow. */
export const KEEP_CLEAR = `
uniform vec3 uKeep;         // x, y, and by how much, in units of height
float keepClear(vec2 at) { return uKeep.z * smoothstep(44.0, 14.0, length(at - uKeep.xy)); }
`;

const PRINT_FRAGMENT = `
${PRECISION}
${LIGHTING}
uniform sampler2D uSmoke;
uniform mat4 uCamera;
uniform mat3 uToGround;     // screen to ground plane
uniform vec2 uUnit;         // one world unit, in smoke picture coordinates
uniform float uGrainScale;
uniform float uUpright;     // 1 when the camera looks along the ground: the paper then stands up
uniform float uDeep;        // 1 when the smoke picture tells how far away it is, and not how high
${KEEP_CLEAR}
in vec2 vUv;
out vec4 outColor;

float relief(vec2 uv) { return texture(uSmoke, uv).a * ${SMOKE_TALL.toFixed(1)}; }

void main() {
  vec3 g = uToGround * vec3(vUv * 2.0 - 1.0, 1.0);
  vec2 ground = g.xy / g.z;
  float reach = (uCamera * vec4(ground, 0.0, 1.0)).w;
  vec2 paper = ground;
  if (uDeep > uUpright && (reach < 0.0 || reach > 700.0)) {
    // Towards the horizon the ground runs away, and the paper bends up instead
    vec3 bent = mix(uEye, vec3(ground, 0.0), 700.0 / reach);
    paper = bent.xy + bent.z * vec2(0.71, 0.53);
  }
  // The paper drifts along with the wind, so its grain does not crawl over the smoke
  vec2 drift = mix(paper, vUv * vec2(1.0, -1.0) / uUnit, uUpright) - vec2(uTime * 16.0, uTime * 3.2);
  vec4 fine = texture(uGrain, drift * uGrainScale);
  float grain = fine.r - 0.5;
  // Pushes the outline about, so a row of puffs reads as one torn cloud
  vec2 pull = vec2(texture(uGrain, drift * 0.0050).g, texture(uGrain, drift.yx * 0.0056 + 0.41).g) - 0.5;
  vec2 uv = vUv + pull * 13.0 * mix(1.0, 0.4, uUpright) * uUnit;
  vec4 s = texture(uSmoke, uv);
  float top = s.a * ${SMOKE_TALL.toFixed(1)};
  float thick = max(s.r + s.g, 0.001);
  float height = s.b / thick * ${SMOKE_TALL.toFixed(1)};

  // Where this bit of smoke hangs in the world
  vec3 at = vec3(mix(ground, uEye.xy, height / uEye.z), height);
  if (uDeep > 0.0) at = mix(uEye, vec3(ground, 0.0), s.b / thick * ${SMOKE_FAR.toFixed(1)} / reach);
  vec4 clip = uCamera * vec4(at, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);

  // From close by its outline is cut clean, and its last wisps shrink without breaking up into dots
  float body = top - keepClear(at.xy) + grain * mix(1.3, 0.5, uUpright);
  float soft = mix(0.55, min(0.55, fwidth(body)), uUpright);
  float cover = smoothstep(${EDGE.toFixed(1)} - soft, ${EDGE.toFixed(1)} + soft, body);
  if (cover < 0.02) discard;

  // The slope here, and how much higher the cloud stands on the side of the sun
  vec2 slope = vec2(relief(uv + vec2(2.2 * uUnit.x, 0.0)) - top, top - relief(uv + vec2(0.0, 2.2 * uUnit.y))) / 2.2;
  vec3 n = normalize(vec3(-slope, 1.35));
  // Seen from the side, the sun stands over the smoke and not behind the viewer
  vec3 sunny = mix(uSun, normalize(vec3(uSun.x, -uSun.z, 0.6)), uUpright);
  vec2 way = normalize(sunny.xy) * vec2(1.0, -1.0) * uUnit;
  float climb = length(sunny.xy) / sunny.z;
  float behind = max(relief(uv + way * 11.0) - top - 11.0 / climb, relief(uv + way * 30.0) - top - 30.0 / climb * 0.7);
  float sun = moonlit(sunlight(at + vec3(0.0, 0.0, 2.0), 2.0));
  float light = dot(n, sunny) - smoothstep(-6.0, 9.0, behind) * mix(0.62, 0.30, uUpright) - (1.0 - sun) * 0.42 + grain * 0.13;

  // Dust and smoke are two inks: they meet along a ragged edge and never blend
  float dusty = smoothstep(0.44, 0.56, s.g / thick + grain * 0.35 + pull.x * 0.5);
  vec3 lit = mix(vec3(1.0, 0.956, 0.870), vec3(0.945, 0.800, 0.565), dusty);
  vec3 mid = mix(vec3(0.815, 0.735, 0.805), vec3(0.790, 0.600, 0.455), dusty);
  vec3 deep = mix(vec3(0.555, 0.465, 0.660), vec3(0.610, 0.430, 0.430), dusty);
  vec3 ink = mix(deep, mid, smoothstep(0.03, 0.09, light));
  ink = mix(ink, lit, smoothstep(0.43, 0.49, light));
  vec3 color = ink * mix(vec3(1.0), uInkLit * 1.05, uNight);
  // Close by, a glow lies on it in a few flat steps, with a crayoned edge to each
  color += ink * 0.9 * (uUpright > 0.0 ? lampsIn(at, vec3(0.0), 3.0, grain * 0.22, 0.05) : lamps(vec3(at.xy, min(at.z, 6.0)), vec3(0.0)));
  outColor = vec4(hazed(color, at), cover);
}
`;

type Puff = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; from: number; to: number;
  /** How thick it is, 0 to 1, and how much of it is dust. */
  dense: number; dust: number;
  swirl: number; seed: number; trailX: number; trailY: number;
};

export type PuffSeed = {
  x: number; y: number; z?: number; vx: number; vy: number; size?: number; dense: number; dust?: number; life?: number; rise?: number;
  /** Part of a step to wait before appearing. */
  late?: number;
  /** Half the way the tyre went while making it: puffs start out drawn along it, so there are no gaps at speed. */
  trail?: { x: number; y: number };
};

/** The breeze, in world units per step. Flags and leaves lean the same way. */
export const WIND = { x: 0.30, y: 0.06 };

/** Grows fast at first, then slowly. `t` is the share of its life that is over. */
const radiusAt = ({ from, to }: Puff, t: number) => from + (to - from) * (1 - (1 - Math.max(0, t)) ** 2.4);

export class Smoke {
  private readonly puffs: Puff[] = [];
  private readonly data = new Float32Array(MOST * FLOATS);
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly puffProgram: Program;
  private readonly printProgram: Program;
  private target: Target | null = null;
  private count = 0;
  private readonly bounds = [0, 0, 1, 1];
  private next = 0;
  /** How large puffs are drawn: less than 1 for a picture from close by, where they would hide everything. */
  size = 1;
  /** How high it may climb at a spot, for a picture with something above it that has to be read: from there on it spreads out instead. */
  lid: ((x: number, y: number) => number) | null = null;

  constructor(private readonly gl: GL) {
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
    this.puffProgram = new Program(gl, 'puffs', PUFF_VERTEX, PUFF_FRAGMENT);
    this.printProgram = new Program(gl, 'smoke', PRINT_VERTEX, PRINT_FRAGMENT);
  }

  get allPrograms() { return [this.puffProgram, this.printProgram]; }

  /** The smoke picture, for the ground to find its shadow in. Null when the air is clear. */
  get texture() { return this.count > 0 ? this.target?.texture ?? null : null; }

  clear() {
    this.puffs.length = 0;
  }

  puff({ x, y, z = 2, vx, vy, size = 1, dense, dust = 0, life = 1, rise = 0.16, late = 0, trail }: PuffSeed) {
    const puff: Puff = {
      x, y, z, vx, vy, vz: rise * (0.7 + Math.random() * 0.6), age: -late, life: (92 + Math.random() * 78) * life,
      from: (7 + Math.random() * 4) * size, to: (30 + Math.random() ** 2 * 34) * size, dense, dust, swirl: (Math.random() - 0.5) * 0.05,
      seed: Math.random() * 6.28, trailX: trail?.x ?? 0, trailY: trail?.y ?? 0,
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
      const over = this.lid ? p.z + radiusAt(p, p.age / p.life) * this.size - this.lid(p.x, p.y) : 0;
      if (over > 0) {
        p.vz = Math.min(p.vz, 0);
        p.z -= over * 0.2;
      }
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
      const radius = radiusAt(p, t);
      const drawn = Math.max(0, 1 - age / 22);
      const at = camera.project(x, y, z);
      if (at.scale <= 0) continue;
      const reach = (radius * this.size + Math.hypot(p.trailX, p.trailY) * drawn) * at.scale + 10;
      const u = at.x / camera.width, v = 1 - at.y / camera.height;
      const ru = reach / camera.width, rv = reach / camera.height;
      if (u + ru < 0 || u - ru > 1 || v + rv < 0 || v - rv > 1) continue;
      left = Math.min(left, u - ru);
      right = Math.max(right, u + ru);
      bottom = Math.min(bottom, v - rv);
      top = Math.max(top, v + rv);
      // Already there as it leaves the tyre. It goes by shrinking to flakes, not by turning to glass
      const born = Math.min(1, (age + 2.5) / 5);
      const late = Math.max(0, (t - 0.4) / 0.6);
      const relief = born * (1 - late * late * 0.7) * (2 + radius * 0.85 * Math.sqrt(Math.min(1, p.dense)));
      data.set([x, y, z, radius, p.dense * born * (1 - t) ** 1.2, p.dust, relief, p.seed, p.trailX * drawn, p.trailY * drawn, late], n * FLOATS);
      n++;
    }
    this.count = n;
    if (n === 0) return;
    this.bounds[0] = Math.max(0, left);
    this.bounds[1] = Math.max(0, bottom);
    this.bounds[2] = Math.min(1, right);
    this.bounds[3] = Math.min(1, top);

    const width = Math.max(64, Math.round(camera.width * DETAIL)), height = Math.max(64, Math.round(camera.height * DETAIL));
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
    // Amounts add up, and of the hills the highest one stays
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.blendEquationSeparate(gl.FUNC_ADD, gl.MAX);
    setUniforms(this.puffProgram.use());
    this.puffProgram.f2('uSquash', camera.focal * (camera.height / camera.width) * this.size, camera.focal * this.size).f('uUpright', camera.low ? 1 : 0).f('uDeep', camera.low || camera.sky ? 1 : 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }

  /** Prints the cloud over the scene, in depth order with it. */
  draw(camera: Camera, grainScale: number, setUniforms: (program: Program) => void) {
    const { gl } = this;
    if (this.count === 0 || !this.target) return;
    setUniforms(this.printProgram.use());
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.target.texture);
    this.printProgram.i('uSmoke', 4).f4('uBounds', this.bounds).f('uGrainScale', camera.low ? PAPER * camera.scale * this.size : grainScale).f('uUpright', camera.low ? 1 : 0).f('uDeep', camera.low || camera.sky ? 1 : 0)
      .f2('uUnit', (camera.scale * this.size) / camera.width, (camera.scale * this.size) / camera.height);
    gl.uniformMatrix3fv(this.printProgram.location('uToGround'), false, camera.toGround);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
