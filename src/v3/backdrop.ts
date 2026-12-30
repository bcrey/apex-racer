// The sky, for the title and for a camera that can see the horizon. Printed like the
// rest, in flat inks rubbed into each other with dry crayon, and on the title with
// the name of the game set in it, so that the village stands in front of the letters.
import { Program, textureFromCanvas, type GL } from './gl';
import { INK, rgb } from './look';
import { MIST, PAPER, PRECISION } from './shaders';
import { APICE } from './type/apice';

/** One letter of the name: where its left edge and its foot are, and its size, in CSS pixels. */
export type SetLetter = { text: string; x: number; foot: number; size: number };
/** A gull hanging in the wind: its middle, and how far its wings span, in CSS pixels. */
export type SetGull = { x: number; y: number; span: number };

const GULLS = 3;
/** Room round the letters, and how far their shadow falls: a share of their size. */
const ROOM = 16;
const SHADOW = 0.035;

const VERTEX = `
${PRECISION}
void main() {
  // At the very back, so that only what nothing else has covered is filled in
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 1.0, 1.0);
}
`;

const ink = (name: keyof typeof INK) => `vec3(${rgb(INK[name]).map((v) => v.toFixed(4)).join(', ')})`;

const FRAGMENT = `
${PRECISION}
uniform sampler2D uGrain;
uniform sampler2D uType;     // the letters, and their shadow
uniform vec4 uTypeRect;      // left, top, 1 / size
uniform float uWander;       // how unsteady the hand was that drew them, in CSS pixels
uniform vec2 uSize;          // the picture, in CSS pixels
uniform float uRatio;        // device pixels for each of those
uniform float uHorizon;      // from the top
uniform float uTall;         // how far up from there the inks go, in CSS pixels
uniform float uTurned;       // how far the camera has turned, as CSS pixels to the right
uniform vec4 uGulls[${GULLS}];   // middle, half the span, how high the wings are
uniform float uNight;
out vec4 outColor;
${MIST}
/** Second ink over the first, covering this share of the area. */
float stamp(float cover, float g) { return smoothstep(-0.07, 0.07, cover - g); }

void main() {
  vec2 px = vec2(gl_FragCoord.x / uRatio, uSize.y - gl_FragCoord.y / uRatio);
  float up = (uHorizon - px.y) / uTall;
  px.x += uTurned;
  vec4 fine = texture(uGrain, px * ${PAPER});
  float drag = texture(uGrain, px * vec2(0.00042, 0.0034)).b;
  float g = mix(drag, fine.r, 0.42);

  // Five inks from the horizon up, each dragged a little way into the one below. The change of light goes through a red dusk
  float dusk = uNight * (1.0 - uNight) * 4.0;
  vec3 color = mist();
  vec3 low = mix(mix(${ink('turquoise')}, ${ink('cream')}, 0.50), vec3(0.26, 0.33, 0.58), uNight);
  color = mix(color, mix(low, ${ink('rose')}, dusk * 0.7), stamp(smoothstep(0.02, 0.14, up), g));
  color = mix(color, mix(${ink('turquoise')}, vec3(0.185, 0.255, 0.49), uNight), stamp(smoothstep(0.10, 0.26, up), g));
  color = mix(color, mix(${ink('sea')}, vec3(0.120, 0.175, 0.375), uNight), stamp(smoothstep(0.17, 0.42, up), g));
  color = mix(color, mix(${ink('deep')}, vec3(0.080, 0.115, 0.270), uNight), stamp(smoothstep(0.36, 0.86, up), g));
  if (uNight > 0.5) {
    // Stars: at most one to a square, dabbed on, fewer towards the horizon
    vec2 cell = floor(px / 23.0);
    vec4 dice = texture(uGrain, (cell * vec2(7.0, 13.0) + 0.5) / 256.0);
    vec4 more = texture(uGrain, (cell.yx * vec2(11.0, 5.0) + 97.5) / 256.0);
    float star = smoothstep(0.55, -0.55, length(px / 23.0 - cell - 0.2 - 0.6 * vec2(dice.a, more.a)) * 23.0 - 0.35 - 1.35 * more.r * more.r + (fine.r - 0.5) * 0.9);
    color = mix(color, ${ink('cream')}, star * step(0.60, dice.r + up * 0.13) * smoothstep(0.15, 0.4, up) * (uNight * 2.0 - 1.0) * 0.85);
  }

  vec2 at = (px - uTypeRect.xy) * uTypeRect.zw;
  if (all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) {
    // Drawn on the stone by hand: the edges wander by a hair, and the crayon of the shadow by a little more
    vec2 wander = (vec2(fine.r, texture(uGrain, px.yx * ${PAPER} + 0.37).r) - 0.5) * uWander * uTypeRect.zw;
    float thrown = texture(uType, at + wander * 1.8).g, letter = texture(uType, at + wander).r;
    color = mix(color, mix(mix(${ink('navy')}, ${ink('deep')}, 0.30), vec3(0.045, 0.060, 0.160), uNight), smoothstep(0.3, 0.7, thrown));
    color = mix(color, mix(${ink('cream')}, ${ink('mustard')}, uNight), smoothstep(0.3, 0.7, letter));
  }
  // Gulls, two strokes of the brush each: white, shaded below, with ink on the tips of the wings
  for (int i = 0; i < ${GULLS}; i++) {
    vec4 gull = uGulls[i];
    vec2 q = (px - gull.xy) / max(gull.z, 1.0);
    // They lean into the wind
    q += vec2(q.y, -q.x) * 0.16;
    float out_ = abs(q.x + 0.05);
    if (uNight > 0.35 || gull.z < 1.0 || out_ > 1.05 || abs(q.y) > 0.8) continue;
    float bend = -gull.w * (1.5 * out_ - 1.15 * out_ * out_) + 0.10 * out_ * out_;
    float thick = mix(0.105, 0.030, smoothstep(0.0, 0.95, out_)) * smoothstep(1.02, 0.86, out_);
    float body = length((q - vec2(0.03, 0.02)) * vec2(0.42, 1.0)) - 0.085;
    float wing = abs(q.y - bend) - thick;
    float edge = min(wing, body) * gull.z + (fine.r - 0.5) * 1.1;
    vec3 plume = mix(vec3(1.0, 0.985, 0.94), vec3(0.62, 0.58, 0.74), smoothstep(-0.02, 0.03, body < wing ? q.y - 0.035 : q.y - bend - thick * 0.15));
    plume = mix(plume, ${ink('navy')}, smoothstep(0.76, 0.82, out_ + (fine.r - 0.5) * 0.1));
    color = mix(color, plume, smoothstep(0.55, -0.55, edge));
  }
  outColor = vec4(color, 1.0);
}
`;

export class Backdrop {
  private readonly program: Program;
  private type: WebGLTexture | null = null;
  private readonly rect = [0, 0, 1, 1];
  private wander = 0;
  private readonly flock = new Float32Array(GULLS * 4);

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'backdrop', VERTEX, FRAGMENT);
  }

  get allPrograms() { return [this.program]; }

  /** Sets the name. The letters come already spaced: this only prints them, as sharp as a screen with this `ratio` shows them. */
  set(letters: readonly SetLetter[], ratio: number) {
    const { gl } = this;
    if (this.type) gl.deleteTexture(this.type);
    this.type = null;
    if (letters.length === 0) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const detail = Math.min(3, Math.max(1.5, ratio));
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const { text, x, foot, size } of letters) {
      ctx.font = `700 ${size}px ${APICE}`;
      box.left = Math.min(box.left, x - ROOM);
      box.right = Math.max(box.right, x + ctx.measureText(text).width + size * SHADOW + ROOM);
      box.top = Math.min(box.top, foot - size * 0.8 - ROOM);
      box.bottom = Math.max(box.bottom, foot + size * 0.1 + ROOM);
    }
    canvas.width = Math.ceil((box.right - box.left) * detail);
    canvas.height = Math.ceil((box.bottom - box.top) * detail);
    ctx.globalCompositeOperation = 'lighter';
    // Red for the letters and green for the shadow they throw
    for (const [color, throw_] of [['#0f0', SHADOW], ['#f00', 0]] as const) {
      ctx.fillStyle = color;
      for (const { text, x, foot, size } of letters) {
        ctx.setTransform(detail, 0, 0, detail, -box.left * detail, -box.top * detail);
        ctx.font = `700 ${size}px ${APICE}`;
        ctx.fillText(text, x + throw_ * size, foot + throw_ * size * 0.68);
      }
    }
    this.type = textureFromCanvas(gl, canvas);
    this.wander = Math.min(1.3, letters[0].size * 0.0048);
    this.rect.splice(0, 4, box.left, box.top, detail / canvas.width, detail / canvas.height);
  }

  /** `horizon` is where the land ends, in CSS pixels from the top, and `time` is in seconds. `tall` is how high up the sky is at its deepest, and `turned` how far the camera has turned to the right, both in CSS pixels. Expects an empty vertex array to be bound. */
  draw(width: number, height: number, horizon: number, gulls: readonly SetGull[], time: number, setUniforms: (program: Program) => void, tall = horizon, turned = 0) {
    const { gl } = this;
    this.flock.fill(0);
    gulls.slice(0, GULLS).forEach(({ x, y, span }, i) => {
      // A few beats, then a glide, always giving a little to the wind
      const beat = Math.min(1, Math.max(0, Math.sin(time * 0.8 + i * 2.1) * 1.6 - 0.35));
      const wander = time * 0.17 + i * 1.9;
      this.flock.set([
        x + Math.sin(wander) * span * 0.7, y + Math.sin(wander * 1.7 + 1) * span * 0.16 - beat * Math.sin(time * 7.5 + i) * span * 0.02,
        span / 2, 0.36 + beat * Math.sin(time * 7.5 + i) * 0.42,
      ], i * 4);
    });
    setUniforms(this.program.use());
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.type);
    this.program.i('uType', 4).f4('uTypeRect', this.type ? this.rect : [0, 0, 0, 0]).f2('uSize', width, height)
      .f('uRatio', gl.drawingBufferWidth / width).f('uHorizon', horizon).f('uTall', tall).f('uTurned', turned).f('uWander', this.wander);
    gl.uniform4fv(this.program.location('uGulls'), this.flock);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }
}
