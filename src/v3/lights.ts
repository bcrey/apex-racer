// Lamps, headlights and glows. Everything that shines is added up in one
// picture of the ground around the camera, which every surface then reads, so
// a hundred lamps cost the same as one. Walls, tyres and tree trunks cut the
// headlight beams: a second picture remembers where solid things stand.
import { createBuffer, createColorTarget, createVertexArray, disposeTarget, Program, type GL, type Target } from './gl';
import type { Rect } from './camera';
import type { StaticMesh } from './mesh';
import { PRECISION } from './shaders';

export type Light = {
  x: number;
  y: number;
  /** How far it reaches. */
  reach: number;
  /** Height off the ground: high lamps give wide even pools, low ones tight glows. */
  height: number;
  color: readonly [number, number, number];
  /** For a beam: which way it points and how wide it opens, in radians. */
  angle?: number;
  spread?: number;
  /** Walls stop this one. */
  blocked?: boolean;
};

const FLOATS = 10;
const MOST = 160;
/** World units per texel of the picture of solid things. */
const BLOCK_TEXEL = 5;
/** Things between these heights stop a headlight. */
const BEAM_LOW = 4;
const BEAM_HIGH = 26;

const VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aPlace;    // x, y, reach, height
layout(location = 1) in vec3 aColor;
layout(location = 2) in vec3 aBeam;     // angle, spread (0 for all round), blocked
uniform vec4 uLightRect;
out vec2 vAt;                           // from the lamp, in world units
flat out vec4 vPlace;
flat out vec3 vColor;
flat out vec3 vBeam;
void main() {
  vPlace = aPlace;
  vColor = aColor;
  vBeam = aBeam;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  if (aBeam.y > 0.0) {
    // Only as big as the cone needs
    float wide = min(1.0, tan(min(1.4, aBeam.y * 1.25)));
    vec2 q = vec2((c.x * 0.5 + 0.5) * aPlace.z, c.y * wide * aPlace.z);
    vAt = vec2(q.x * cos(aBeam.x) - q.y * sin(aBeam.x), q.x * sin(aBeam.x) + q.y * cos(aBeam.x));
  } else {
    vAt = c * aPlace.z;
  }
  gl_Position = vec4((aPlace.xy + vAt - uLightRect.xy) * uLightRect.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;
const FRAGMENT = `
${PRECISION}
uniform sampler2D uBlock;
uniform sampler2D uGrain;
uniform vec4 uBlockRect;
in vec2 vAt;
flat in vec4 vPlace;
flat in vec3 vColor;
flat in vec3 vBeam;
out vec4 outColor;
void main() {
  float r = length(vAt);
  float h = max(4.0, vPlace.w);
  float light;
  if (vBeam.y > 0.0) {
    vec2 dir = vec2(cos(vBeam.x), sin(vBeam.x));
    float side = atan(dir.x * vAt.y - dir.y * vAt.x, dot(dir, vAt)) / vBeam.y;
    // Laid down with a dry brush, in strokes that run the way the light does
    float brush = texture(uGrain, vec2(r * 0.0011, side * 0.17 + 0.37)).b - 0.5;
    float drag = smoothstep(30.0, 260.0, r);
    float off = abs(side) + brush * 0.17 * drag;
    float cone = 1.0 - smoothstep(0.66, 0.98, off);
    float heart = 1.0 - smoothstep(0.0, 0.75, off);
    float far = r * (1.0 + brush * 0.36 * drag);
    float window = 1.0 - pow(min(1.0, far / vPlace.z), 4.0);
    light = cone * (0.62 + 0.55 * heart) * window * window / (1.0 + pow(far / (vPlace.z * 0.36), 1.7));
    // A lamp on a tower leaves the ground at its foot dark, and so do the headlights of a car in the air
    float foot = h > 40.0 ? h : max(0.0, h - 7.0) * 1.21;
    if (foot > 0.0) light *= smoothstep(foot * 0.8, foot * 3.2, r);
  } else {
    float far = r * (1.0 + (texture(uGrain, (vPlace.xy + vAt) * vec2(0.0013, 0.0052)).b - 0.5) * 0.34);
    float window = 1.0 - pow(min(1.0, r / vPlace.z), 4.0);
    light = window * window * pow(h * h / (h * h + far * far), 1.25);
  }
  if (light < 0.002) discard;
  if (vBeam.z > 0.5) {
    // Walk from the lamp to here and see whether something solid is in the way
    vec2 to = vPlace.xy + vAt;
    // The sharp grain: a blurred one is the same everywhere, and the steps show as teeth
    float jitter = textureLod(uGrain, to * 0.031, 0.0).a;
    float open = 1.0;
    for (int i = 0; i < 40; i++) {
      float t = (float(i) + jitter) / 40.0;
      vec2 at = mix(vPlace.xy, to, t * 0.985);
      open = min(open, 1.0 - texture(uBlock, (at - uBlockRect.xy) * uBlockRect.zw).r * smoothstep(6.0, 16.0, r * t));
    }
    light *= open;
  }
  outColor = vec4(vColor * light, light * step(vPlace.w, 14.0) * max(vColor.r, max(vColor.g, vColor.b)));
}
`;

const BLOCK_VERTEX = `
${PRECISION}
layout(location = 0) in vec3 aPosition;
uniform vec4 uBlockRect;
out float vHeight;
void main() {
  vHeight = aPosition.z;
  gl_Position = vec4((aPosition.xy - uBlockRect.xy) * uBlockRect.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;
const BLOCK_FRAGMENT = `
precision mediump float;
in float vHeight;
out vec4 outColor;
void main() {
  if (vHeight < ${BEAM_LOW.toFixed(1)} || vHeight > ${BEAM_HIGH.toFixed(1)}) discard;
  outColor = vec4(1.0);
}
`;

export class Lights {
  private readonly program: Program;
  private readonly data = new Float32Array(MOST * FLOATS);
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly target: Target;
  private block: Target | null = null;
  private plan: Program | null = null;
  private readonly blockRect = new Float32Array([0, 0, 1, 1]);
  /** Min corner and 1 / size of the lit picture, for the shaders. */
  readonly rect = new Float32Array([0, 0, 1, 1]);
  /** False when nothing shines: surfaces then skip the lookup. */
  on = false;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'lights', VERTEX, FRAGMENT);
    this.buffer = createBuffer(gl, gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    this.vao = createVertexArray(gl, [{
      buffer: this.buffer,
      stride: FLOATS * 4,
      attributes: [
        { location: 0, size: 4, type: gl.FLOAT, offset: 0, divisor: 1 },
        { location: 1, size: 3, type: gl.FLOAT, offset: 16, divisor: 1 },
        { location: 2, size: 3, type: gl.FLOAT, offset: 28, divisor: 1 },
      ],
    }]);
    this.target = createColorTarget(gl, 512, 512, true);
  }

  get allPrograms() { return [this.program]; }
  get texture() { return this.target.texture; }

  /** Draws the plan of everything solid at bumper height, or only the part of it where something has `changed`. */
  survey(patches: StaticMesh[], map: Rect, changed: Rect = map) {
    const { gl } = this;
    const width = Math.ceil((map.right - map.left) / BLOCK_TEXEL), height = Math.ceil((map.bottom - map.top) / BLOCK_TEXEL);
    const plan = (this.plan ??= new Program(gl, 'plan', BLOCK_VERTEX, BLOCK_FRAGMENT));
    if (this.block?.width !== width || this.block.height !== height) {
      disposeTarget(gl, this.block);
      this.block = createColorTarget(gl, width, height);
    }
    this.blockRect.set([map.left, map.top, 1 / (map.right - map.left), 1 / (map.bottom - map.top)]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.block.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor((changed.left - map.left) / BLOCK_TEXEL), Math.floor((changed.top - map.top) / BLOCK_TEXEL), Math.ceil((changed.right - changed.left) / BLOCK_TEXEL) + 1, Math.ceil((changed.bottom - changed.top) / BLOCK_TEXEL) + 1);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    plan.use().f4('uBlockRect', this.blockRect);
    for (const { vao, casting, box } of patches) {
      if (box.right < changed.left || box.left > changed.right || box.bottom < changed.top || box.top > changed.bottom) continue;
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, casting, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Adds up every light that touches `seen`. Leaves its own framebuffer bound. */
  gather(lights: readonly Light[], seen: Rect) {
    const { gl, data } = this;
    let n = 0;
    for (const l of lights) {
      if (n >= MOST) break;
      if (l.x + l.reach < seen.left || l.x - l.reach > seen.right || l.y + l.reach < seen.top || l.y - l.reach > seen.bottom) continue;
      data.set([l.x, l.y, l.reach, l.height, l.color[0], l.color[1], l.color[2], l.angle ?? 0, l.spread ?? 0, l.blocked && this.block ? 1 : 0], n * FLOATS);
      n++;
    }
    this.on = n > 0;
    if (!this.on) return;

    // Laid over what can be seen, in whole texels so the pools of light stand still
    const size = Math.ceil((Math.max(seen.right - seen.left, seen.bottom - seen.top) + 40) / 64) * 64;
    const texel = size / this.target.width;
    const x = Math.floor(((seen.left + seen.right) / 2 - size / 2) / texel) * texel;
    const y = Math.floor(((seen.top + seen.bottom) / 2 - size / 2) / texel) * texel;
    this.rect.set([x, y, 1 / size, 1 / size]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.framebuffer);
    gl.viewport(0, 0, this.target.width, this.target.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS);
    gl.bindVertexArray(this.vao);
    this.program.use().i('uGrain', 0).i('uBlock', 4).f4('uBlockRect', this.blockRect).f4('uLightRect', this.rect);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.block?.texture ?? null);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }
}
