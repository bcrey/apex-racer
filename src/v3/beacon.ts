// Light that shows in the air at night, drawn as flat blades from a lamp to
// where they come down: the two that the lighthouse sends over the headland,
// and the headlights of a car that has left the ground.
import { Program, type GL } from './gl';
import type { Light } from './lights';
import { PRECISION } from './shaders';

export type Blade = {
  /** The lamp, and the way it points. */
  x: number; y: number; z: number; angle: number;
  /** How far off the blade comes down, and how high the ground is there. */
  lands: number; foot: number;
  /** Half its width at the lamp, and how much that grows with every unit out. */
  root: number; widen: number;
  /** What it adds to the air right at the lamp. */
  color: readonly [number, number, number];
};

const PARTS = 10;

const VERTEX = `
${PRECISION}
uniform mat4 uCamera;
uniform vec4 uLamp;         // x, y, z, and the way it points
uniform vec4 uBlade;        // lands, foot, root, widen
out vec2 vOut;              // from the middle of the blade's root, along it and across it
void main() {
  float t = float(gl_VertexID >> 1) / ${PARTS.toFixed(1)}, r = t * uBlade.x;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec2 d = vec2(cos(uLamp.w), sin(uLamp.w));
  vOut = vec2(r, side * (uBlade.z + r * uBlade.w));
  vec2 p = uLamp.xy + d * vOut.x + vec2(-d.y, d.x) * vOut.y;
  gl_Position = uCamera * vec4(p, mix(uLamp.z, uBlade.y, t), 1.0);
}
`;

const FRAGMENT = `
${PRECISION}
uniform sampler2D uGrain;
uniform vec4 uBlade;
uniform float uNight;
uniform vec3 uColor;
in vec2 vOut;
out vec4 outColor;
void main() {
  // The same dry brush as the headlights
  float side = vOut.y / (uBlade.z + vOut.x * uBlade.w);
  float brush = texture(uGrain, vec2(vOut.x * 0.0010, side * 0.09 + 0.63)).b - 0.5;
  float edge = 1.0 - smoothstep(0.66, 0.98, abs(side) + brush * 0.20);
  float along = vOut.x / uBlade.x * (1.0 + brush * 0.55);
  float tone = edge * (1.0 - smoothstep(0.02, 0.98, along)) * (0.72 + 0.28 * (1.0 - abs(side))) * 4.0;
  tone = (floor(tone) + smoothstep(0.34, 0.66, fract(tone))) / 4.0;
  if (tone < 0.004) discard;
  // It brightens the air more than it hides what is behind it
  outColor = vec4(uColor, uColor.r * 0.52) * tone * uNight;
}
`;

export class Blades {
  private readonly program: Program;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'blades', VERTEX, FRAGMENT);
  }

  get allPrograms() { return [this.program]; }

  /** Expects an empty vertex array to be bound. */
  draw(blades: readonly Blade[], setUniforms: (program: Program) => void) {
    if (blades.length === 0) return;
    const { gl } = this;
    setUniforms(this.program.use());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const { x, y, z, angle, lands, foot, root, widen, color } of blades) {
      this.program.f4('uLamp', [x, y, z, angle]).f4('uBlade', [lands, foot, root, widen]).f3('uColor', color);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (PARTS + 1) * 2);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

/** Seconds for one turn of the lighthouse's lamp. */
const TURN = 9;
const REACH = 1300;
/** Half the width of a blade, in radians. */
const SPREAD = 0.13;
/** Where the middle of a blade meets the ground. */
const LANDS = 880;

/** The lighthouse. */
export class Beacon {
  lamp = { x: 0, y: 0, height: 0 };

  private turns(time: number) {
    const turn = ((time / TURN) % 1) * Math.PI * 2;
    return [turn, turn + Math.PI];
  }

  /** What the blades light up on the ground, from where they come down to it. */
  lights(time: number, night: number): Light[] {
    const { x, y } = this.lamp;
    const color = [0.62 * night, 0.60 * night, 0.46 * night] as const;
    return this.turns(time).map((angle) => ({ x, y, reach: REACH, height: 150, color, angle, spread: SPREAD }));
  }

  blades(time: number): Blade[] {
    const { x, y, height } = this.lamp;
    return this.turns(time).map((angle) => ({ x, y, z: height, angle, lands: LANDS, foot: 0, root: 3, widen: Math.tan(SPREAD), color: [0.50, 0.44, 0.31] }));
  }
}
