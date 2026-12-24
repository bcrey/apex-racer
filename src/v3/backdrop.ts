// The sky, for the one picture that shows it: the title. Printed like the
// rest, in flat inks rubbed into each other with dry crayon, and with the name
// of the game set in it, so that the village stands in front of the letters.
import { Program, textureFromCanvas, type GL } from './gl';
import { INK, rgb } from './look';
import { PRECISION } from './shaders';
import { APICE } from './type/apice';

/** One letter of the name: where its left edge and its foot are, and its size, in CSS pixels. */
export type SetLetter = { text: string; x: number; foot: number; size: number };

/** Pixels of the letters' picture for each CSS pixel: coarse, so the crayon has an edge to eat into. */
const DETAIL = 1.25;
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
uniform vec2 uSize;          // the picture, in CSS pixels
uniform float uRatio;        // device pixels for each of those
uniform float uHorizon;      // from the top
uniform float uNight;
out vec4 outColor;

/** Second ink over the first, covering this share of the area. */
float stamp(float cover, float g) { return smoothstep(-0.07, 0.07, cover - g); }

void main() {
  vec2 px = vec2(gl_FragCoord.x / uRatio, uSize.y - gl_FragCoord.y / uRatio);
  float up = (uHorizon - px.y) / uHorizon;
  vec4 fine = texture(uGrain, px * 0.0019);
  float drag = texture(uGrain, px * vec2(0.00042, 0.0034)).b;
  float g = mix(drag, fine.r, 0.42);

  // Five inks from the horizon up, each dragged a little way into the one below. The change of light goes through a red dusk
  float dusk = uNight * (1.0 - uNight) * 4.0;
  vec3 color = mix(mix(${ink('cream')}, ${ink('sand')}, 0.55), vec3(0.42, 0.40, 0.64), uNight);
  color = mix(color, ${ink('coral')}, dusk * 0.8);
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
    vec2 type = texture(uType, at).rg + (fine.r - 0.5) * 0.30;
    color = mix(color, mix(mix(${ink('navy')}, ${ink('deep')}, 0.30), vec3(0.045, 0.060, 0.160), uNight), smoothstep(0.42, 0.58, type.g));
    color = mix(color, mix(${ink('cream')}, ${ink('mustard')}, uNight), smoothstep(0.42, 0.58, type.r));
  }
  outColor = vec4(color, 1.0);
}
`;

export class Backdrop {
  private readonly program: Program;
  private type: WebGLTexture | null = null;
  private readonly rect = [0, 0, 1, 1];

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'backdrop', VERTEX, FRAGMENT);
  }

  /** Sets the name. The letters come already spaced: this only prints them. */
  set(letters: readonly SetLetter[]) {
    const { gl } = this;
    if (this.type) gl.deleteTexture(this.type);
    this.type = null;
    if (letters.length === 0) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const { text, x, foot, size } of letters) {
      ctx.font = `700 ${size}px ${APICE}`;
      box.left = Math.min(box.left, x - ROOM);
      box.right = Math.max(box.right, x + ctx.measureText(text).width + size * SHADOW + ROOM);
      box.top = Math.min(box.top, foot - size * 0.8 - ROOM);
      box.bottom = Math.max(box.bottom, foot + size * 0.1 + ROOM);
    }
    canvas.width = Math.ceil((box.right - box.left) * DETAIL);
    canvas.height = Math.ceil((box.bottom - box.top) * DETAIL);
    ctx.globalCompositeOperation = 'lighter';
    // Red for the letters and green for the shadow they throw
    for (const [color, throw_] of [['#0f0', SHADOW], ['#f00', 0]] as const) {
      ctx.fillStyle = color;
      for (const { text, x, foot, size } of letters) {
        ctx.setTransform(DETAIL, 0, 0, DETAIL, -box.left * DETAIL, -box.top * DETAIL);
        ctx.font = `700 ${size}px ${APICE}`;
        ctx.fillText(text, x + throw_ * size, foot + throw_ * size * 0.68);
      }
    }
    this.type = textureFromCanvas(gl, canvas);
    this.rect.splice(0, 4, box.left, box.top, DETAIL / canvas.width, DETAIL / canvas.height);
  }

  /** `horizon` is where the land ends, in CSS pixels from the top. Expects an empty vertex array to be bound. */
  draw(width: number, height: number, horizon: number, setUniforms: (program: Program) => void) {
    const { gl } = this;
    setUniforms(this.program.use());
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.type);
    this.program.i('uType', 4).f4('uTypeRect', this.type ? this.rect : [0, 0, 0, 0]).f2('uSize', width, height)
      .f('uRatio', gl.drawingBufferWidth / width).f('uHorizon', horizon);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }
}
