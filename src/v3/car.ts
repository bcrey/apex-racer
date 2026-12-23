// The hero car: mesh, wheels and paint shader. Poses come from carRig.ts.
import { CAR_MESH_BASE64, CAR_MESH_SCALE } from './carMeshData';
import { createBuffer, createVertexArray, Program, textureFromCanvas, type GL } from './gl';
import { paintLivery, SHEET_NOSE, SHEET_SCALE, SHEET_SIDE, SHEET_SIZE, SHEET_TAIL, SHEET_TOP } from './livery';
import { liveryFor, rgb } from './look';
import { LIGHTING, PRECISION, SHADOW_FRAGMENT, SHADOW_POSITION } from './shaders';

// Must match scripts/v3/carShape.mjs
export const AXLE_FRONT = 14.2;
export const AXLE_REAR = -13.4;
export const TRACK_FRONT = 10.95;
export const TRACK_REAR = 11.15;
export const WHEEL_RADIUS = 4.55;

export type CarPose = {
  /** Middle of the car on the ground, and its height off it. */
  x: number;
  y: number;
  z: number;
  angle: number;
  /** Body lean over the wheels: + to the right, + nose up, + away from the ground. */
  roll: number;
  pitch: number;
  heave: number;
  /** Front wheel angle, + to the right. */
  steer: number;
  /** Wheel rotation, front and rear, in radians. */
  spinFront: number;
  spinRear: number;
  /** 0 when the spokes can be made out, 1 when they are a blur. */
  blur: number;
  /** Suspension droop per wheel when the car is off the ground. */
  droop: number;
  brake: number;
  lamps: number;
  color: string;
  /** Exhaust flame, 0 to 1. */
  flame: number;
  ghost?: boolean;
};

const CAR_TRANSFORM = `
uniform mat3 uBody;     // car space to world, with the lean of the body
uniform vec3 uBodyAt;
`;

const BODY_VERTEX = `
${PRECISION}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aOpen;
layout(location = 3) in float aMaterial;
uniform mat4 uCamera;
${CAR_TRANSFORM}
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out vec3 vLocalNormal;
out float vOpen;
flat out int vMaterial;
void main() {
  vLocal = aPosition * ${CAR_MESH_SCALE};
  vLocalNormal = aNormal;
  vWorld = uBody * aPosition + uBodyAt;
  vNormal = uBody * aNormal;
  vOpen = aOpen;
  vMaterial = int(aMaterial + 0.5);
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const sheetUv = (sheet: { x: number; y: number; left: number; top: number }, u: string, v: string, flip: boolean) =>
  `vec2(${sheet.x.toFixed(1)} + (${u} - ${sheet.left.toFixed(1)}) * ${SHEET_SCALE.toFixed(1)}, ${sheet.y.toFixed(1)} + ${
    flip ? `(${sheet.top.toFixed(1)} - ${v})` : `(${v} - ${sheet.top.toFixed(1)})`} * ${SHEET_SCALE.toFixed(1)}) / ${SHEET_SIZE.toFixed(1)}`;

export const CAR_SURFACE = `
uniform vec3 uSkyHigh;
uniform vec3 uSkyLow;

/** What a polished surface shows: sky overhead, a pale horizon, dark land below it. */
vec3 reflection(vec3 r, vec3 p, float grain, out float horizon) {
  float up = r.z + (texture(uGrain, (p.xy + r.xy * 40.0) * 0.0035).g - 0.5) * 0.10 + grain * 0.06;
  horizon = smoothstep(0.02, 0.12, up) * (1.0 - smoothstep(0.38, 0.62, up));
  vec3 land = uInkShade * vec3(0.55, 0.45, 0.50);
  return mix(land, mix(uSkyLow, uSkyHigh, smoothstep(0.35, 0.80, up)), smoothstep(0.0, 0.07, up));
}
`;

const BODY_FRAGMENT = `
${PRECISION}
${LIGHTING}
${CAR_SURFACE}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vLocalNormal;
in float vOpen;
flat in int vMaterial;
uniform sampler2D uSheet1;
uniform sampler2D uSheet2;
uniform vec3 uPaint;
uniform vec3 uBand;
uniform vec3 uNumber;
uniform float uBrake;
uniform float uLamps;
uniform float uGhost;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 local = normalize(vLocalNormal);
  vec3 view = normalize(uEye - vWorld);

  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  if (vMaterial == 0) {
    vec2 top = ${sheetUv(SHEET_TOP, 'vLocal.x', 'vLocal.y', false)};
    vec2 side = ${sheetUv(SHEET_SIDE, 'vLocal.x', 'vLocal.z', true)};
    vec2 nose = ${sheetUv(SHEET_NOSE, 'vLocal.y', 'vLocal.z', true)};
    vec2 tail = ${sheetUv(SHEET_TAIL, 'vLocal.y', 'vLocal.z', true)};
    vec2 uv = local.z > 0.40 ? top : (abs(local.y) > abs(local.x) ? side : (local.x > 0.0 ? nose : tail));
    // Explicit gradients: the choice above jumps, and the mip level must not
    vec2 gx = local.z > 0.40 ? dFdx(top) : dFdx(side) + dFdx(nose);
    vec2 gy = local.z > 0.40 ? dFdy(top) : dFdy(side) + dFdy(nose);
    m1 = textureGrad(uSheet1, uv, gx, gy).rgb;
    m2 = textureGrad(uSheet2, uv, gx, gy).rgb;
  }

  vec2 grainUv = vLocal.xy * 0.030 + vLocal.z * vec2(0.021, 0.017);
  float grain = texture(uGrain, grainUv).r - 0.5;
  float sun = sunlight(vWorld + n * 0.9, 1.4);

  vec3 dark = vec3(0.13, 0.11, 0.17);
  vec3 base = uPaint;
  float gloss = 1.0;
  if (vMaterial == 1) base = uBand;
  if (vMaterial == 2) { base = dark; gloss = 0.25; }
  if (vMaterial == 3) base = uPaint;
  if (vMaterial == 4) { base = vec3(0.62, 0.56, 0.58); gloss = 1.0; }
  if (vMaterial == 5) { base = vec3(0.98, 0.94, 0.84); gloss = 0.6; if (abs(vLocal.y + 3.7) < 0.55) base = uBand * 0.5 + uPaint * 0.5; }
  if (vMaterial == 6) { base = vec3(0.24, 0.24, 0.36); gloss = 0.0; }
  base = mix(base, uBand, m1.r);
  base = mix(base, vec3(0.98, 0.94, 0.84), m2.b);
  base = mix(base, dark, m1.g);
  gloss *= 1.0 - m1.g * 0.75;

  float horizon;
  vec3 mirror = reflect(-view, n);
  vec3 seen = reflection(mirror, vWorld, grain, horizon);
  float edge = pow(1.0 - max(dot(n, view), 0.0), 3.0);

  vec3 color = printInk(base, n, sun, grain, vOpen);
  // Lacquer: the horizon runs along every shoulder, land darkens the flanks
  color = mix(color, color * 0.62 + seen * 0.52, horizon * gloss * (0.34 + 0.4 * edge));
  color = mix(color, color * mix(vec3(1.0), uInkShade + 0.25, 0.75), (1.0 - smoothstep(-0.25, 0.06, mirror.z)) * gloss * 0.6);
  // The sun itself: one hard-edged highlight
  float glint = max(dot(mirror, uSun), 0.0);
  color = mix(color, vec3(1.0, 0.985, 0.93) * (uInkLit * 0.55 + 0.45), smoothstep(0.955, 0.972, glint + grain * 0.02) * sun * gloss * 0.92);

  // Glass: nearly black inside, with the sky lying across it
  vec3 glass = mix(vec3(0.07, 0.11, 0.18), seen, 0.24 + 0.46 * edge + horizon * 0.25);
  glass = mix(glass, vec3(1.0, 0.98, 0.92), smoothstep(0.90, 0.93, glint + grain * 0.03) * sun);
  color = mix(color, glass, m1.b);

  // Lamps
  vec3 lens = mix(vec3(0.96, 0.90, 0.66) * mix(uInkShade + 0.2, vec3(1.0), sun), vec3(1.0, 0.96, 0.72) * 1.25, uLamps);
  color = mix(color, lens, m2.r);
  vec3 tail = mix(vec3(0.62, 0.10, 0.10) * (0.55 + 0.45 * sun), vec3(1.0, 0.26, 0.16) * 1.2, clamp(uBrake + uLamps * 0.45, 0.0, 1.0));
  color = mix(color, tail, m2.g);

  color += base * lamps(vWorld, n) * (1.0 - m2.r) * (0.55 + 0.45 * vOpen);
  outColor = vec4(color, 1.0);
}
`;

const BODY_SHADOW_VERTEX = `
${PRECISION}
layout(location = 0) in vec3 aPosition;
${CAR_TRANSFORM}
${SHADOW_POSITION}
void main() { gl_Position = shadowPosition(uBody * aPosition + uBodyAt); }
`;

const WHEEL_TRANSFORM = `
layout(location = 0) in vec3 aPosition;   // axle along y, outer face at +y
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aPart;
uniform mat3 uCar;
uniform vec3 uCarAt;
uniform vec4 uWheel[4];                   // x, y (signed), z, steer
uniform vec2 uWidth[4];                   // half width scale, radius scale
vec3 turnWheel(vec3 v, float side, float steer) {
  v.y *= side;
  float c = cos(steer), s = sin(steer);
  return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}
vec3 wheelPoint(int i) {
  vec4 w = uWheel[i];
  vec3 p = aPosition * vec3(uWidth[i].y, uWidth[i].x, uWidth[i].y);
  return uCar * (turnWheel(p, sign(w.y), w.w) + w.xyz) + uCarAt;
}
`;

const WHEEL_VERTEX = `
${PRECISION}
${WHEEL_TRANSFORM}
uniform mat4 uCamera;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
flat out int vPart;
flat out float vSpin;
uniform vec2 uSpin;
void main() {
  int i = gl_InstanceID;
  vLocal = aPosition;
  vPart = int(aPart + 0.5);
  vWorld = wheelPoint(i);
  vNormal = uCar * turnWheel(aNormal, sign(uWheel[i].y), uWheel[i].w);
  vSpin = (i < 2 ? uSpin.x : uSpin.y) * sign(uWheel[i].y);
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const WHEEL_FRAGMENT = `
${PRECISION}
${LIGHTING}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
flat in int vPart;
flat in float vSpin;
uniform float uBlur;
uniform vec3 uRim;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float grain = texture(uGrain, vLocal.xz * 0.05 + vLocal.y * 0.03).r - 0.5;
  float sun = sunlight(vWorld + n * 0.8, 1.2);
  float r = length(vLocal.xz);
  float a = atan(vLocal.z, vLocal.x) + vSpin;
  vec3 base = vec3(0.17, 0.145, 0.205);
  float open = 1.0;
  if (vPart == 0) {
    // Tread blocks, smeared out at speed
    float block = sin(a * 26.0) * (1.0 - uBlur);
    base *= 1.0 + 0.16 * step(0.55, block) * step(3.9, r);
    base = mix(base, vec3(0.86, 0.80, 0.70), smoothstep(3.42, 3.5, r) * (1.0 - smoothstep(3.62, 3.7, r)) * step(0.5, vLocal.y) * 0.85);
  } else {
    // Five spokes over a dark barrel; the hub stays solid
    float spoke = cos(a * 5.0);
    float width = mix(0.28, -0.25, smoothstep(0.7, 2.9, r));
    float on = mix(smoothstep(width - 0.12, width + 0.12, spoke), 0.62, uBlur);
    on = max(on, 1.0 - smoothstep(0.85, 1.05, r));
    on = max(on, smoothstep(2.55, 2.7, r));
    base = mix(vec3(0.10, 0.09, 0.14), uRim, on);
    base = mix(base, vec3(0.14, 0.12, 0.17), 1.0 - smoothstep(0.32, 0.42, r));
    open = 0.55 + 0.45 * on;
  }
  vec3 color = printInk(base, n, sun, grain, open);
  color += base * lamps(vWorld, n) * 0.8;
  outColor = vec4(color, 1.0);
}
`;

const WHEEL_SHADOW_VERTEX = `
${PRECISION}
${WHEEL_TRANSFORM}
${SHADOW_POSITION}
void main() { gl_Position = shadowPosition(wheelPoint(gl_InstanceID)); }
`;

/** A tyre and rim turned on a lathe: axle along y, outer face towards +y. */
function buildWheel() {
  const vertices: number[] = [];
  const indices: number[] = [];
  const R = WHEEL_RADIUS;
  const segments = 28;
  // radius, y, part (0 tyre, 1 rim), and whether the edge before it is sharp
  const profile: [number, number, number, boolean][] = [
    [3.0, -1.0, 0, true], [R - 0.75, -1.0, 0, false], [R - 0.12, -0.8, 0, false], [R, -0.45, 0, false], [R, 0.45, 0, false],
    [R - 0.12, 0.8, 0, false], [R - 0.7, 1.02, 0, false], [3.15, 1.0, 0, false],
    [3.15, 1.0, 1, true], [2.85, 0.9, 1, false], [2.6, 0.45, 1, false], [1.1, 0.32, 1, false], [0.75, 0.62, 1, false], [0, 0.68, 1, false],
  ];
  const rings = profile.map(([r, y, part, sharp], i) => {
    const next = profile[i + 1];
    const prev = profile[i - 1];
    const a = !sharp && prev ? prev : [r, y];
    const b = next && !next[3] ? next : [r, y];
    // Normal of the profile curve, turned outwards
    let nr = (b[1] as number) - (a[1] as number);
    let ny = (a[0] as number) - (b[0] as number);
    const l = Math.hypot(nr, ny) || 1;
    nr /= l; ny /= l;
    return { r, y, part, nr, ny, sharp };
  });
  rings.forEach(({ r, y, part, nr, ny }) => {
    for (let s = 0; s <= segments; s++) {
      const t = (s / segments) * Math.PI * 2;
      vertices.push(Math.cos(t) * r, y, Math.sin(t) * r, Math.cos(t) * nr, ny, Math.sin(t) * nr, part);
    }
  });
  const row = segments + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    if (rings[i + 1].sharp) continue;
    for (let s = 0; s < segments; s++) {
      const a = i * row + s;
      indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

function decodeBody() {
  const raw = atob(CAR_MESH_BASE64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const head = new DataView(bytes.buffer);
  const count = head.getUint32(0, true);
  const indexCount = head.getUint32(4, true);
  return {
    vertices: bytes.slice(8, 8 + count * 12),
    indices: new Uint16Array(bytes.slice(8 + count * 12, 8 + count * 12 + indexCount * 2).buffer),
  };
}

/** Heading, then pitch and roll about the car's own axes, as a column-major mat3. */
export function bodyMatrix(angle: number, pitch: number, roll: number) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // Car axes after pitch (nose up) and roll (right side down), before heading
  const x = [cp, 0, sp];
  const y = [sp * sr, cr, -cp * sr];
  const z = [-sp * cr, sr, cp * cr];
  const turn = (v: number[]) => [v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca, v[2]];
  return new Float32Array([...turn(x), ...turn(y), ...turn(z)]);
}

/** Height the body leans about: low down, near the axles. */
const ROLL_CENTRE = 3.2;

export class CarModel {
  private readonly body: WebGLVertexArrayObject;
  private readonly bodyCount: number;
  private readonly wheel: WebGLVertexArrayObject;
  private readonly wheelCount: number;
  private readonly sheets: WebGLTexture[];
  private readonly programs: { body: Program; bodyShadow: Program; wheel: Program; wheelShadow: Program };

  constructor(private readonly gl: GL) {
    const mesh = decodeBody();
    this.bodyCount = mesh.indices.length;
    this.body = createVertexArray(gl, [{
      buffer: createBuffer(gl, gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW),
      stride: 12,
      attributes: [
        { location: 0, size: 3, type: gl.SHORT, offset: 0 },
        { location: 1, size: 3, type: gl.BYTE, normalized: true, offset: 6 },
        { location: 2, size: 1, type: gl.UNSIGNED_BYTE, normalized: true, offset: 9 },
        { location: 3, size: 1, type: gl.UNSIGNED_BYTE, offset: 10 },
      ],
    }], createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW));

    const wheel = buildWheel();
    this.wheelCount = wheel.indices.length;
    this.wheel = createVertexArray(gl, [{
      buffer: createBuffer(gl, gl.ARRAY_BUFFER, wheel.vertices, gl.STATIC_DRAW),
      stride: 28,
      attributes: [
        { location: 0, size: 3, type: gl.FLOAT, offset: 0 },
        { location: 1, size: 3, type: gl.FLOAT, offset: 12 },
        { location: 2, size: 1, type: gl.FLOAT, offset: 24 },
      ],
    }], createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, wheel.indices, gl.STATIC_DRAW));

    this.sheets = paintLivery().map((canvas) => textureFromCanvas(gl, canvas, { filter: 'mipmap' }));
    this.programs = {
      body: new Program(gl, 'car body', BODY_VERTEX, BODY_FRAGMENT),
      bodyShadow: new Program(gl, 'car shadow', BODY_SHADOW_VERTEX, SHADOW_FRAGMENT),
      wheel: new Program(gl, 'wheel', WHEEL_VERTEX, WHEEL_FRAGMENT),
      wheelShadow: new Program(gl, 'wheel shadow', WHEEL_SHADOW_VERTEX, SHADOW_FRAGMENT),
    };
  }

  get allPrograms() { return Object.values(this.programs); }

  private placeBody(program: Program, pose: CarPose) {
    const m = bodyMatrix(pose.angle, pose.pitch, pose.roll);
    // Lean about the roll centre, not the ground
    const at = [
      pose.x - m[6] * ROLL_CENTRE,
      pose.y - m[7] * ROLL_CENTRE,
      pose.z + pose.heave + ROLL_CENTRE - m[8] * ROLL_CENTRE,
    ];
    const s = CAR_MESH_SCALE;
    this.gl.uniformMatrix3fv(program.location('uBody'), false, m.map((v) => v * s));
    program.f3('uBodyAt', at);
  }

  private placeWheels(program: Program, pose: CarPose) {
    const m = bodyMatrix(pose.angle, pose.z > 0 ? pose.pitch : 0, pose.z > 0 ? pose.roll : 0);
    this.gl.uniformMatrix3fv(program.location('uCar'), false, m);
    program.f3('uCarAt', [pose.x, pose.y, pose.z]);
    const z = WHEEL_RADIUS - pose.droop;
    // Inside and outside wheels turn by slightly different amounts
    const inner = pose.steer * 1.12, outer = pose.steer * 0.9;
    const left = pose.steer < 0 ? inner : outer;
    const right = pose.steer < 0 ? outer : inner;
    this.gl.uniform4fv(program.location('uWheel'), [
      AXLE_FRONT, -TRACK_FRONT, z, left,
      AXLE_FRONT, TRACK_FRONT, z, right,
      AXLE_REAR, -TRACK_REAR, z, 0,
      AXLE_REAR, TRACK_REAR, z, 0,
    ]);
    this.gl.uniform2fv(program.location('uWidth'), [1.95, 0.97, 1.95, 0.97, 2.35, 1.02, 2.35, 1.02]);
  }

  /** Depth only, into the shadow map. */
  drawShadow(poses: CarPose[], setUniforms: (program: Program) => void) {
    const { gl } = this;
    const { bodyShadow, wheelShadow } = this.programs;
    gl.bindVertexArray(this.body);
    setUniforms(bodyShadow.use());
    for (const pose of poses) {
      if (pose.ghost) continue;
      this.placeBody(bodyShadow, pose);
      gl.drawElements(gl.TRIANGLES, this.bodyCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(this.wheel);
    setUniforms(wheelShadow.use());
    for (const pose of poses) {
      if (pose.ghost) continue;
      this.placeWheels(wheelShadow, pose);
      gl.drawElementsInstanced(gl.TRIANGLES, this.wheelCount, gl.UNSIGNED_SHORT, 0, 4);
    }
  }

  draw(poses: CarPose[], setUniforms: (program: Program) => void) {
    const { gl } = this;
    const { body, wheel } = this.programs;
    gl.bindVertexArray(this.wheel);
    setUniforms(wheel.use());
    for (const pose of poses) {
      if (pose.ghost) continue;
      this.placeWheels(wheel, pose);
      wheel.f2('uSpin', pose.spinFront, pose.spinRear).f('uBlur', pose.blur).f3('uRim', rgb('#e9c878'));
      gl.drawElementsInstanced(gl.TRIANGLES, this.wheelCount, gl.UNSIGNED_SHORT, 0, 4);
    }

    gl.bindVertexArray(this.body);
    setUniforms(body.use());
    this.sheets.forEach((sheet, i) => {
      gl.activeTexture(gl.TEXTURE4 + i);
      gl.bindTexture(gl.TEXTURE_2D, sheet);
    });
    body.i('uSheet1', 4).i('uSheet2', 5);
    for (const pose of poses) {
      if (pose.ghost) continue;
      this.placeBody(body, pose);
      const livery = liveryFor(pose.color);
      body.f3('uPaint', rgb(livery.body)).f3('uBand', rgb(livery.band)).f3('uNumber', rgb(livery.ink))
        .f('uBrake', pose.brake).f('uLamps', pose.lamps);
      gl.drawElements(gl.TRIANGLES, this.bodyCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  }
}
