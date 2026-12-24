// Shade that no shadow map knows about. At night lamps put the moon's shadows
// out, and without a dark patch where it meets the ground a car would float.
// In the air the patch stays on the ground below, where the car will come down.
// Lamps also shine through roofs, so what lies under one is darkened here.
import { AXLE_FRONT, AXLE_REAR, bodyMatrix, TRACK_REAR, type CarPose } from './car';
import { Program, type GL } from './gl';
import type { Fixture } from './loose';
import { PRECISION } from './shaders';

const VERTEX = `
${PRECISION}
uniform mat4 uCamera;
uniform mat3 uTurn;
uniform vec3 uAt;
uniform vec2 uHalf;
out vec2 vAt;
out vec2 vGround;
void main() {
  vAt = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * (uHalf + 28.0);
  vec3 world = uAt + uTurn * vec3(vAt, 0.0);
  vGround = world.xy;
  gl_Position = uCamera * vec4(world, 1.0);
}
`;

// Printed over the ground as a multiply, like tyre marks: a solid patch, and a thinner tone where it runs out
const FRAGMENT = `
${PRECISION}
uniform sampler2D uGrain;
uniform vec2 uHalf;
uniform vec2 uFall;     // how far the moon draws it out, along and across
uniform float uDark;
uniform bool uCar;      // the outline of a car from above, or a plain box
in vec2 vAt;
in vec2 vGround;
out vec4 outColor;
float box(vec2 p, vec2 size, float round_) {
  vec2 q = abs(p) - size + round_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round_;
}
float gap(vec2 p) {
  if (!uCar) return box(p, uHalf, 8.0);
  float wings = min(box(p - vec2(14.0, 0.0), vec2(8.8, 12.8), 6.0), box(p + vec2(13.4, 0.0), vec2(9.8, 13.6), 6.0));
  return min(min(box(p, vec2(23.8, 9.6), 5.0), wings), box(p + vec2(21.9, 0.0), vec2(2.8, 11.8), 0.6));
}
void main() {
  float d = min(gap(vAt), min(gap(vAt - uFall * 0.5), gap(vAt - uFall)));
  float grain = texture(uGrain, vGround * 0.013).r - 0.5;
  float dark = max(smoothstep(0.8, -0.8, d - 0.6 + grain * 3.0), 0.40 * smoothstep(1.0, -1.0, d - 4.4 + grain * 7.0));
  outColor = vec4(mix(vec3(1.0), vec3(0.35, 0.30, 0.48), dark * uDark), 1.0);
}
`;

const CAR = [25, 14.2] as const;
/** Height of the part of the car that this is the shadow of. */
const LOW = 10;
/** Wheels further apart in height than this do not stand on the same slope. */
const STEP = 18;

/** How the ground right below a car lies. */
function bed({ x, y, angle }: CarPose, ground: (x: number, y: number) => number) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const at = (ahead: number, aside: number) => ground(x + ahead * cos - aside * sin, y + ahead * sin + aside * cos);
  const slope = (a: number, b: number, far: number) => (Math.abs(a - b) > STEP ? 0 : Math.atan((a - b) / far));
  return { pitch: slope(at(AXLE_FRONT, 0), at(AXLE_REAR, 0), AXLE_FRONT - AXLE_REAR), roll: -slope(at(0, TRACK_REAR), at(0, -TRACK_REAR), 2 * TRACK_REAR) };
}

export class Contact {
  private readonly program: Program;

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'contact', VERTEX, FRAGMENT);
  }

  get allPrograms() { return [this.program]; }

  /**
   * Expects the ground to be drawn already, and an empty vertex array. `shear` is how far a shadow slides per unit of
   * height, towards the light. `roofs` are what the picture has been torn open over, and `tear` is how far, up to 1.
   */
  draw(
    poses: readonly CarPose[], roofs: readonly Fixture[], tear: number, ground: (x: number, y: number) => number,
    night: number, shear: readonly [number, number], setUniforms: (program: Program) => void,
  ) {
    if (night < 0.02) return;
    const { gl, program } = this;
    setUniforms(program.use());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-2, -2);
    gl.depthMask(false);
    const patch = (turn: Float32Array, at: ArrayLike<number>, half: readonly [number, number], fall: readonly [number, number], dark: number) => {
      gl.uniformMatrix3fv(program.location('uTurn'), false, turn);
      program.f3('uAt', at).f2('uHalf', ...half).f2('uFall', ...fall).f('uDark', dark).i('uCar', half === CAR ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    for (const roof of roofs) {
      // Looking in at a slant, the eye falls on the ground a little north of the walls as well
      const past = roof.height * -0.6;
      patch(bodyMatrix(roof.angle, 0, 0), [roof.x, roof.y, roof.z ?? 0], roof.half, [past * Math.sin(roof.angle), past * Math.cos(roof.angle)], night * tear);
    }
    for (const pose of poses) {
      if (pose.ghost) continue;
      const { x, y, z, angle, aloft = 0 } = pose, lie = aloft ? bed(pose, ground) : pose.lie;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      patch(
        bodyMatrix(angle, lie.pitch, lie.roll), [x, y, z - aloft], CAR,
        [-(shear[0] * cos + shear[1] * sin) * LOW, (shear[0] * sin - shear[1] * cos) * LOW], night,
      );
    }
    gl.depthMask(true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.BLEND);
  }
}
