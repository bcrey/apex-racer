// The lighthouse at night: two blades of light out of the lamp room, coming
// down over the headland and running on along the ground.
import { Program, type GL } from './gl';
import type { Light } from './lights';
import { PRECISION } from './shaders';

/** Seconds for one turn of the lamp. */
const TURN = 9;
const REACH = 1300;
/** Half the width of a blade, in radians. */
const SPREAD = 0.13;
/** Where the middle of a blade meets the ground. */
const LANDS = 880;
const PARTS = 10;

const VERTEX = `
${PRECISION}
uniform mat4 uCamera;
uniform vec3 uLamp;
uniform float uTurn;
out vec2 vOut;              // from the middle of the blade's root, along it and across it
void main() {
  float r = float(gl_VertexID >> 1) / ${PARTS.toFixed(1)} * ${LANDS.toFixed(1)};
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float a = uTurn + float(gl_InstanceID) * 3.14159265;
  vec2 d = vec2(cos(a), sin(a));
  vOut = vec2(r, side * (3.0 + r * ${Math.tan(SPREAD).toFixed(4)}));
  vec2 p = uLamp.xy + d * vOut.x + vec2(-d.y, d.x) * vOut.y;
  gl_Position = uCamera * vec4(p, uLamp.z * (1.0 - r / ${LANDS.toFixed(1)}), 1.0);
}
`;

const FRAGMENT = `
${PRECISION}
uniform sampler2D uGrain;
uniform float uNight;
in vec2 vOut;
out vec4 outColor;
void main() {
  // The same dry brush as the headlights
  float side = vOut.y / (3.0 + vOut.x * ${Math.tan(SPREAD).toFixed(4)});
  float brush = texture(uGrain, vec2(vOut.x * 0.0010, side * 0.09 + 0.63)).b - 0.5;
  float edge = 1.0 - smoothstep(0.66, 0.98, abs(side) + brush * 0.20);
  float along = vOut.x / ${LANDS.toFixed(1)} * (1.0 + brush * 0.55);
  float tone = edge * (1.0 - smoothstep(0.02, 0.98, along)) * (0.72 + 0.28 * (1.0 - abs(side))) * 4.0;
  tone = (floor(tone) + smoothstep(0.34, 0.66, fract(tone))) / 4.0;
  if (tone < 0.004) discard;
  // It brightens the air more than it hides what is behind it
  outColor = vec4(vec3(0.50, 0.44, 0.31) * tone, 0.26 * tone) * uNight;
}
`;

export class Beacon {
  private readonly program: Program;
  lamp = { x: 0, y: 0, height: 0 };

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'beacon', VERTEX, FRAGMENT);
  }

  get allPrograms() { return [this.program]; }

  private turn(time: number) {
    return ((time / TURN) % 1) * Math.PI * 2;
  }

  /** What the blades light up on the ground, from where they come down to it. */
  lights(time: number, night: number): Light[] {
    const { x, y } = this.lamp;
    const color = [0.62 * night, 0.60 * night, 0.46 * night] as const;
    return [0, Math.PI].map((half) => ({ x, y, reach: REACH, height: 150, color, angle: this.turn(time) + half, spread: SPREAD }));
  }

  /** Expects an empty vertex array to be bound. */
  draw(time: number, setUniforms: (program: Program) => void) {
    const { gl } = this;
    setUniforms(this.program.use());
    this.program.f3('uLamp', [this.lamp.x, this.lamp.y, this.lamp.height]).f('uTurn', this.turn(time));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (PARTS + 1) * 2, 2);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
