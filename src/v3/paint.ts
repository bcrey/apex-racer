// Paint on the ground: the start line, grid boxes, and big words on the grass
// and run-off. Flat shapes laid just above the ground and worn by its grain.
import { createBuffer, createVertexArray, Program, type GL } from './gl';
import { rgb, type Rgb } from './look';
import { LIGHTING, PRECISION } from './shaders';

const VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aAt;     // x, y, u, v
layout(location = 1) in vec4 aInk;    // w: wear, 0 fresh to 1 gone
uniform mat4 uCamera;
out vec3 vWorld;
out vec2 vUv;
flat out vec4 vInk;
void main() {
  vWorld = vec3(aAt.xy, 0.0);
  vUv = aAt.zw;
  vInk = aInk;
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;
const FRAGMENT = `
${PRECISION}
${LIGHTING}
uniform sampler2D uSigns;
uniform float uGrainScale;
in vec3 vWorld;
in vec2 vUv;
flat in vec4 vInk;
out vec4 outColor;
void main() {
  // u below zero marks a plain shape with nothing to look up
  float mask = vUv.x < 0.0 ? 1.0 : smoothstep(0.40, 0.60, texture(uSigns, vUv).a);
  vec4 fine = texture(uGrain, vWorld.xy * uGrainScale);
  float grain = fine.r - 0.5;
  float patchy = texture(uGrain, vWorld.xy * 0.0052 + 0.21).g;
  float left = smoothstep(-0.10, 0.10, fine.r * 0.55 + patchy * 0.6 - vInk.w);
  float cover = mask * left;
  if (cover < 0.02) discard;
  float sun = smoothstep(0.30, 0.70, sunlight(vWorld, 0.9) + grain * 0.5);
  vec3 color = printInk(vInk.rgb, vec3(0.0, 0.0, 1.0), sun, grain, 1.0) + vInk.rgb * lampsOnGround(vWorld, sun);
  outColor = vec4(color, cover);
}
`;

export type PaintRect = { u0: number; v0: number; u1: number; v1: number };

/** Collects painted shapes, then draws them all at once. */
export class Paint {
  private readonly points: number[] = [];
  private readonly program: Program;
  private vao: WebGLVertexArrayObject | null = null;
  private count = 0;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'paint', VERTEX, FRAGMENT);
  }

  get allPrograms() { return [this.program]; }

  /** A plain four-cornered patch. */
  shape(corners: readonly (readonly [number, number])[], ink: string | Rgb, wear = 0.2) {
    const [r, g, b] = typeof ink === 'string' ? rgb(ink) : ink;
    const at = corners.map(([x, y]) => [x, y, -1, -1, r, g, b, wear]);
    for (const i of [0, 1, 2, 0, 2, 3]) this.points.push(...at[i]);
    return this;
  }

  box(x0: number, y0: number, x1: number, y1: number, ink: string, wear = 0.2) {
    return this.shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ink, wear);
  }

  /** A word or arrow from the sign sheet, `width` long, reading along `angle`. */
  word(mask: PaintRect & { aspect: number }, x: number, y: number, width: number, angle: number, ink: string, wear = 0.3, flip = false) {
    const [r, g, b] = rgb(ink);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const w = width / 2, h = width / mask.aspect / 2;
    const [u0, u1] = flip ? [mask.u1, mask.u0] : [mask.u0, mask.u1];
    const at = [[-w, -h, u0, mask.v0], [w, -h, u1, mask.v0], [w, h, u1, mask.v1], [-w, h, u0, mask.v1]]
      .map(([lx, ly, u, v]) => [x + lx * cos - ly * sin, y + lx * sin + ly * cos, u, v, r, g, b, wear]);
    for (const i of [0, 1, 2, 0, 2, 3]) this.points.push(...at[i]);
    return this;
  }

  draw(grainScale: number, setUniforms: (program: Program) => void) {
    const { gl } = this;
    if (!this.vao) {
      this.count = this.points.length / 8;
      if (this.count === 0) return;
      const buffer = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(this.points), gl.STATIC_DRAW);
      this.vao = createVertexArray(gl, [{
        buffer, stride: 32, attributes: [{ location: 0, size: 4, type: gl.FLOAT, offset: 0 }, { location: 1, size: 4, type: gl.FLOAT, offset: 16 }],
      }]);
    }
    setUniforms(this.program.use());
    this.program.i('uSigns', 3).f('uGrainScale', grainScale);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.depthMask(true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
