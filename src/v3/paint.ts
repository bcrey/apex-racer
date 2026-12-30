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
  vec4 fine = crayon(vWorld.xy * uGrainScale);
  float grain = fine.r - 0.5;
  float patchy = texture(uGrain, vWorld.xy * 0.0052 + 0.21).g;
  float left = smoothstep(-0.10, 0.10, fine.r * 0.55 + patchy * 0.6 - vInk.w);
  float cover = mask * left;
  if (cover < 0.02) discard;
  float sun = moonlit(smoothstep(0.30, 0.70, sunlight(vWorld, 0.9) + grain * 0.5));
  vec3 color = printGround(vInk.rgb, sun) + vInk.rgb * lampsOnGround(vWorld, sun);
  outColor = vec4(hazed(color, vWorld), cover);
}
`;

/**
 * A change of tone in what lies underneath: its texture, its shadows and its light stay as they are.
 * With a place of its own to look up (u above zero), it is brushed that way.
 */
const TINT = `
${PRECISION}
${LIGHTING}
uniform float uGrainScale;
in vec3 vWorld;
in vec2 vUv;
flat in vec4 vInk;
out vec4 outColor;
void main() {
  float fine = crayon(vWorld.xy * uGrainScale).r;
  float left = smoothstep(-0.10, 0.10, fine * 0.55 + texture(uGrain, vWorld.xy * 0.0052 + 0.21).g * 0.6 - vInk.w);
  if (vUv.x > 0.0) left *= mix(0.45, 1.0, smoothstep(0.40, 0.46, mix(texture(uGrain, vUv * vec2(0.0021, 0.0136)).b, fine, 0.35)));
  outColor = vec4(mix(vec3(1.0), vInk.rgb, left * (1.0 - hazeAt(vWorld.xy))) * 0.5, 1.0);
}
`;

export type PaintRect = { u0: number; v0: number; u1: number; v1: number };

/** Collects painted shapes, then draws them all at once. */
export class Paint {
  private readonly points: number[] = [];
  private readonly tints: number[] = [];
  private readonly program: Program;
  private readonly tintProgram: Program;
  private vao: WebGLVertexArrayObject | null = null;
  private count = 0;
  private tintCount = 0;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'paint', VERTEX, FRAGMENT);
    this.tintProgram = new Program(gl, 'tint', VERTEX, TINT);
  }

  get allPrograms() { return [this.program, this.tintProgram]; }

  /** Makes a four-cornered patch of whatever lies there lighter or darker: 1 leaves it alone. */
  tint(corners: readonly (readonly [number, number])[], [r, g, b]: Rgb, wear = 0) {
    const at = corners.map(([x, y]) => [x, y, -1, -1, r, g, b, wear]);
    for (const i of [0, 1, 2, 0, 2, 3]) this.tints.push(...at[i]);
    return this;
  }

  /** The same for a spot with an outline cut by hand, brushed along `angle`. It has to be open to its middle on all sides. */
  mend(outline: readonly (readonly [number, number])[], [r, g, b]: Rgb, angle: number, wear = 0) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const point = (x: number, y: number) => [x, y, 9000 + x * c + y * s, 9000 + y * c - x * s, r, g, b, wear];
    const middle = [0, 1].map((k) => outline.reduce((sum, p) => sum + p[k], 0) / outline.length);
    outline.forEach(([x, y], i) => this.tints.push(...point(middle[0], middle[1]), ...point(x, y), ...point(...outline[(i + 1) % outline.length])));
    return this;
  }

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
      this.tintCount = this.tints.length / 8;
      if (this.count + this.tintCount === 0) return;
      const buffer = createBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([...this.tints, ...this.points]), gl.STATIC_DRAW);
      this.vao = createVertexArray(gl, [{
        buffer, stride: 32, attributes: [{ location: 0, size: 4, type: gl.FLOAT, offset: 0 }, { location: 1, size: 4, type: gl.FLOAT, offset: 16 }],
      }]);
    }
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    gl.depthMask(false);
    if (this.tintCount > 0) {
      setUniforms(this.tintProgram.use());
      this.tintProgram.f('uGrainScale', grainScale);
      gl.blendFunc(gl.DST_COLOR, gl.SRC_COLOR);
      gl.drawArrays(gl.TRIANGLES, 0, this.tintCount);
    }
    setUniforms(this.program.use());
    this.program.i('uSigns', 3).f('uGrainScale', grainScale);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, this.tintCount, this.count);
    gl.depthMask(true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
