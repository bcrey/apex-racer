// The hero car: mesh, wheels and paint shader. Poses come from carRig.ts.
import { CAR_MESH_BASE64, CAR_MESH_SCALE } from './carMeshData';
import { createBuffer, createVertexArray, Program, textureFromCanvas, type GL } from './gl';
import { paintLivery, SHEET_SCALE, SHEET_SIDE, SHEET_SIZE, SHEET_TAIL, SHEET_TOP } from './livery';
import { liveryFor, rgb } from './look';
import { APICE } from './type/apice';
import { LIGHTING, PRECISION, SHADOW_FLOOR, SHADOW_FRAGMENT, SHADOW_POSITION, SHADOW_RANGE } from './shaders';

// Must match scripts/v3/carShape.mjs
export const AXLE_FRONT = 14.2;
export const AXLE_REAR = -13.4;
export const TRACK_FRONT = 10.95;
export const TRACK_REAR = 11.15;
export const WHEEL_RADIUS = 4.55;

/** Numbers written into the mesh by scripts/v3/build-car.mjs. */
const MATERIAL = { body: 0, wing: 1, trim: 2, mirror: 3, pipe: 4, plate: 5, well: 6 } as const;

export type CarPose = {
  /** Middle of the car on the ground, and its height off it. */
  x: number;
  y: number;
  z: number;
  angle: number;
  /** How the ground under the car is tilted. */
  lie: { pitch: number; roll: number };
  /** Height of each wheel above where it stands on that slope: front left, front right, rear left, rear right. */
  ride: [number, number, number, number];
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
  /**
   * How far it is above whatever is right below it, once it is in the air. Its shadow falls from down there: one shadow,
   * the shape of the car, that shows where it will come down and meets the wheels when it does.
   */
  aloft?: number;
  brake: number;
  lamps: number;
  color: string;
  /** Exhaust flame, 0 to 1. */
  flame: number;
  /** Up to three letters for the roof. */
  initials?: string;
  /** Drawn see-through, at this strength from 0 to 1. */
  ghost?: number;
};

const CAR_TRANSFORM = `
uniform mat3 uBody;     // car space to world, with the lean of the body
uniform vec3 uBodyAt;
`;

/**
 * How far the whole car is under something else's shadow, looked up above its
 * roof. A car in the shade is printed lighter than the ground it stands on, or
 * the darker liveries would sink into it.
 */
const COVER = `
uniform vec2 uShear;
uniform vec4 uShadowRect;
uniform sampler2DShadow uShadowMap;
float cover(vec3 car) {
  float open = 0.0;
  for (int i = 0; i < 5; i++) {
    vec3 p = car + vec3(i == 4 ? vec2(0.0) : vec2((i & 1) * 26 - 13, (i & 2) * 13 - 13), 20.0);
    open += texture(uShadowMap, vec3((p.xy - uShear * p.z - uShadowRect.xy) * uShadowRect.zw, 1.0 - (p.z + 1.1 + ${SHADOW_FLOOR.toFixed(1)}) / ${SHADOW_RANGE.toFixed(1)}));
  }
  return 1.0 - open * 0.2;
}
`;
/** Its own shade is where its shadow falls from. High up only what is taller still can put it in the shade. */
const CARLIGHT = `
uniform float uAloft;
float carlight(vec3 p, float rough) {
  float own = smoothstep(40.0, 10.0, uAloft);
  float sun = own < 1.0 ? sunlight(p, rough) : 1.0;
  return own > 0.0 ? mix(sun, sunlight(p - vec3(0.0, 0.0, uAloft), rough), own) : sun;
}
`;
const LIFT = `color *= mix(vec3(1.0), vec3(1.55, 1.55, 1.2), vCover * (1.0 - sun) * (1.0 - uNight));`;

const BODY_VERTEX = `
${PRECISION}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aOpen;
layout(location = 3) in float aMaterial;
uniform mat4 uCamera;
${CAR_TRANSFORM}
${COVER}
flat out float vCover;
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
  vCover = cover(uBodyAt);
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const sheetUv = (sheet: { x: number; y: number; left: number; top: number }, u: string, v: string, flip: boolean) =>
  `vec2(${sheet.x.toFixed(1)} + (${u} - ${sheet.left.toFixed(1)}) * ${SHEET_SCALE.toFixed(1)}, ${sheet.y.toFixed(1)} + ${
    flip ? `(${sheet.top.toFixed(1)} - ${v})` : `(${v} - ${sheet.top.toFixed(1)})`} * ${SHEET_SCALE.toFixed(1)}) / ${SHEET_SIZE.toFixed(1)}`;

/**
 * Last lines of both car shaders. A ghost is a proof from an engraver's plate:
 * lines running the length of the car, broad in the light and thin in the
 * shade, with the road showing between them. `across` counts car units from one
 * side of the lines to the other.
 */
const ghostInk = (across: string) => `
  if (uGhost > 0.0) {
    float tone = dot(color, vec3(0.35, 0.5, 0.15)) / mix(1.0, 0.42, uNight);
    float q = (${across}) / 2.3;
    float soft = clamp(fwidth(q) * 1.4, 0.02, 1.0);
    float broad = mix(0.10, 0.64, smoothstep(0.12, 0.85, tone + grain * 0.2));
    float line = smoothstep(broad + soft, broad - soft, abs(fract(q) - 0.5) * 2.0);
    // The outline is drawn in full
    line = max(line, 1.0 - smoothstep(0.22, 0.40, abs(dot(n, normalize(uEye - vWorld)))));
    outColor = vec4(mix(CREAM, vec3(0.80, 0.95, 1.0), uNight), uGhost * mix(0.10, 1.45, line));
  } else {
    outColor = vec4(hazed(color, vWorld), 1.0);
  }
`;

const CREAM = 'const vec3 CREAM = vec3(0.985, 0.945, 0.845);';

/**
 * A headlamp: a drop of glass let into the crown of the wing, round in front
 * and drawn out to a point behind, with two lamps in it. The wing turns from
 * top to nose right there, so it is laid on slantwise, from ahead and above.
 * Gives the distance to the edge of the glass, and to the rim of either lamp.
 */
const HEADLAMP = `
vec2 headlamp(vec3 p) {
  const float ROUND = 1.72, POINT = 0.3, LONG = 4.9;
  const float SLOPE = (ROUND - POINT) / LONG;
  vec2 q = vec2(abs(p.y), (p.x - p.z) * 0.7071) - vec2(9.3, 10.9);
  q = vec2(dot(q, vec2(0.963, 0.271)), dot(q, vec2(0.271, -0.963)));
  float lampRim = min(abs(length(q) - 1.12), abs(length(q - vec2(0.0, 2.25)) - 0.68));
  q.x = abs(q.x);
  vec2 side = vec2(sqrt(1.0 - SLOPE * SLOPE), SLOPE);
  float along = dot(q, vec2(-side.y, side.x));
  float edge = along < 0.0 ? length(q) - ROUND : along > side.x * LONG ? length(q - vec2(0.0, LONG)) - POINT : dot(q, side) - ROUND;
  return vec2(edge, lampRim);
}
`;

/** Where the driver's initials go on the roof: corner and size, in car units. */
const NAME_BOX = { x: -6.3, y: -2.6, length: 9.4, height: 5.2 };

const BODY_FRAGMENT = `
${PRECISION}
${LIGHTING}
${CARLIGHT}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in vec3 vLocalNormal;
in float vOpen;
flat in float vCover;
flat in int vMaterial;
uniform sampler2D uSheet1;
uniform sampler2D uSheet2;
uniform sampler2D uName;
uniform vec3 uSkyHigh;
uniform vec3 uSkyLow;
uniform vec3 uPaint;
uniform vec3 uBand;
uniform vec3 uNumber;
uniform float uBrake;
uniform float uLamps;
uniform float uGhost;
out vec4 outColor;

const vec3 BLACK = vec3(0.125, 0.105, 0.165);
${CREAM}
${HEADLAMP}

void main() {
  vec3 n = normalize(vNormal);
  vec3 local = normalize(vLocalNormal);
  vec3 view = normalize(uEye - vWorld);

  // Which drawing covers this part of the body, if any
  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  float name = 0.0;
  if (vMaterial == ${MATERIAL.body}) {
    vec2 top = ${sheetUv(SHEET_TOP, 'vLocal.x', 'vLocal.y', false)};
    vec2 side = ${sheetUv(SHEET_SIDE, 'vLocal.x', 'vLocal.z', true)};
    vec2 tail = ${sheetUv(SHEET_TAIL, 'vLocal.y', 'vLocal.z', true)};
    bool above = local.z > 0.40;
    // The ends start at the corners: the lip of an arch faces forwards too, but belongs to the side
    bool flank = abs(local.y) > abs(local.x) || abs(vLocal.x) < 21.0;
    vec2 uv = above ? top : flank ? side : tail;
    // Gradients of the drawing in use, so its blur does not jump at the joins
    vec2 gx = above ? dFdx(top) : flank ? dFdx(side) : dFdx(tail);
    vec2 gy = above ? dFdy(top) : flank ? dFdy(side) : dFdy(tail);
    m1 = textureGrad(uSheet1, uv, gx, gy).rgb;
    m2 = textureGrad(uSheet2, uv, gx, gy).rgb;
    // Nothing is drawn on the nose, and the side windows are in the cabin, not in the wings that stand in front of it
    if (!above && (flank ? vLocal.z > 8.6 && abs(vLocal.y) > 8.6 : local.x > 0.0)) m1 = m2 = vec3(0.0);
    vec2 lamp = headlamp(vLocal);
    float fine = fwidth(lamp.x);
    if (vLocal.x > 15.0 && local.x + local.z > 0.25) {
      float glass = smoothstep(fine, -fine, lamp.x), rim = smoothstep(0.07 + fine, 0.07 - fine, lamp.y) * min(1.0, 0.24 / fine);
      m1 *= 1.0 - smoothstep(0.32 + fine, 0.32 - fine, lamp.x);
      m1.g = max(m1.g, max(smoothstep(0.32 + fine, 0.32 - fine, lamp.x) * (1.0 - glass), rim * glass));
      m2 = mix(m2, vec3(1.0, 0.0, 0.0), glass * (1.0 - rim));
    }
    vec2 at = (vLocal.xy - vec2(${NAME_BOX.x.toFixed(2)}, ${NAME_BOX.y.toFixed(2)})) / vec2(${NAME_BOX.length.toFixed(2)}, ${NAME_BOX.height.toFixed(2)});
    if (above && vLocal.z > 11.5 && at.x > 0.0 && at.x < 1.0) name = texture(uName, clamp(at, 0.0, 1.0)).a;
  }

  // Paint is smooth: the crayon only shows where one tone meets the next
  float grain = (texture(uGrain, vLocal.xy * 0.052 + vLocal.z * vec2(0.031, 0.023)).r - 0.5) * 0.5;
  float sun = moonlit(smoothstep(0.25, 0.75, carlight(vWorld + n * 0.9, 0.5) + grain * 0.4));

  vec3 base = uPaint;
  float gloss = 1.0;
  if (vMaterial == ${MATERIAL.wing}) base = uBand;
  if (vMaterial == ${MATERIAL.trim}) { base = BLACK; gloss = 0.25; }
  if (vMaterial == ${MATERIAL.pipe}) base = vec3(0.60, 0.53, 0.56);
  base = mix(base, uBand, m1.r);
  base = mix(base, CREAM, m2.b);
  base = mix(base, uNumber, name);
  base = mix(base, BLACK, m1.g);
  gloss *= 1.0 - m1.g * 0.8;

  // What the lacquer shows: sky overhead, a pale band along the horizon, dark land under it
  vec3 mirror = reflect(-view, n);
  float up = mirror.z + (texture(uGrain, (vWorld.xy + mirror.xy * 46.0) * 0.0032).g - 0.5) * 0.12 + grain * 0.05;
  float horizon = smoothstep(0.03, 0.10, up) * (1.0 - smoothstep(0.36, 0.46, up));
  float land = 1.0 - smoothstep(-0.03, 0.04, up);
  vec3 sky = mix(uSkyLow, uSkyHigh, smoothstep(0.30, 0.75, up));
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  float glint = dot(mirror, uSun) + grain * 0.02;

  vec3 color = printInk(base, n, sun, grain, vOpen);
  color = mix(color, color * 0.80 + sky * 0.26, horizon * gloss * (0.55 + 0.45 * sun));
  color *= mix(vec3(1.0), uInkShade * 0.6 + 0.42, land * gloss * 0.75);
  color = mix(color, color + sky * 0.12, smoothstep(0.80, 0.88, up) * gloss * sun);
  // The sun: one hard white stroke along each shoulder, with a paler tone round it
  color = mix(color, color * 0.55 + (uInkLit * 0.5 + 0.12) * vec3(1.0, 0.93, 0.80), smoothstep(0.905, 0.925, glint) * sun * gloss * 0.55);
  color = mix(color, vec3(1.0, 0.985, 0.94) * (uInkLit * 0.55 + 0.45), smoothstep(0.965, 0.976, glint) * sun * gloss);

  // Glass: dark inside, with the sky lying across it in one clean shape
  vec3 glass = mix(vec3(0.075, 0.115, 0.185), sky, 0.16 + 0.44 * rim + 0.30 * smoothstep(0.52, 0.56, up - vLocal.y * 0.018));
  glass = mix(glass, vec3(1.0, 0.985, 0.94) * (uInkLit * 0.6 + 0.4), smoothstep(0.90, 0.915, glint) * sun * 0.9);
  color = mix(color, glass, m1.b * (1.0 - name));

  // Lamps
  vec3 lens = mix(vec3(0.98, 0.93, 0.74) * mix(uInkShade + 0.25, vec3(1.0), sun), vec3(1.0, 0.96, 0.72) * 1.2, uLamps);
  color = mix(color, lens, m2.r);
  float tailLamp = m2.g;
  if (vMaterial == ${MATERIAL.plate}) tailLamp = smoothstep(-1.55, -1.75, vLocal.x + 22.0 + (vLocal.z - 14.4) * 0.35);
  // A bar of light along the back of the wing, where it can be seen from above
  float bar = vMaterial == ${MATERIAL.wing} && vLocal.z > 13.2 ? -21.95 - 0.011 * vLocal.y * vLocal.y - vLocal.x : -9.0;
  tailLamp = max(tailLamp, smoothstep(-0.08, 0.08, bar));
  float burning = clamp(uBrake + uLamps * 0.4, 0.0, 1.0);
  vec3 red = mix(vec3(0.66, 0.09, 0.10) * (0.55 + 0.45 * sun), vec3(1.0, 0.22, 0.12) * 1.25, burning);
  // Hard on the brakes it burns nearly white, with red round the rim
  red = mix(red, vec3(1.0, 0.90, 0.70), smoothstep(0.7, 1.0, uBrake) * smoothstep(0.22, 0.42, bar) * smoothstep(11.0, 10.2, abs(vLocal.y)));
  color = mix(color, red, tailLamp);

  ${LIFT}
  // Moonlight is blue and would turn a yellow car olive: a little warmth keeps each driver's colour
  color += base * vec3(0.26, 0.17, 0.05) * uNight * (1.0 - m1.b) * (0.4 + 0.6 * vOpen) * (0.75 + 0.25 * n.z);
  color += base * lamps(vWorld, n) * (1.0 - m2.r) * (0.55 + 0.45 * vOpen);
  if (vMaterial == ${MATERIAL.well}) color = BLACK * mix(uInkShade + 0.18, vec3(0.75), sun * 0.5) * 0.62;
  ${ghostInk('abs(local.z) > 0.5 ? vLocal.y : vLocal.z')}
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
${COVER}
uniform mat4 uCamera;
flat out float vCover;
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
  vCover = cover(uCarAt);
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const WHEEL_FRAGMENT = `
${PRECISION}
${LIGHTING}
${CARLIGHT}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
flat in int vPart;
flat in float vCover;
flat in float vSpin;
uniform float uBlur;
uniform vec3 uRim;
uniform float uGhost;
out vec4 outColor;
${CREAM}
void main() {
  vec3 n = normalize(vNormal);
  float grain = texture(uGrain, vLocal.xz * 0.05 + vLocal.y * 0.03).r - 0.5;
  float sun = moonlit(carlight(vWorld + n * 0.8, 1.2));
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
    float soft = max(0.03, fwidth(spoke));
    float on = mix(smoothstep(width - soft, width + soft, spoke), 0.62, uBlur);
    on = max(on, 1.0 - smoothstep(0.85, 1.05, r));
    on = max(on, smoothstep(2.55, 2.7, r));
    base = mix(vec3(0.10, 0.09, 0.14), uRim, on);
    base = mix(base, vec3(0.14, 0.12, 0.17), 1.0 - smoothstep(0.32, 0.42, r));
    open = 0.55 + 0.45 * on;
  }
  vec3 color = printInk(base, n, sun, grain, open);
  ${LIFT}
  color += base * lamps(vWorld, n) * 0.8;
  ${ghostInk('vPart == 0 ? vLocal.y * 1.6 : r')}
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
/**
 * The springs only give so far before the floor meets the road, so a lean lifts
 * the light end more than it presses down the heavy one. Rise of the middle of
 * the body per radian: on the brakes, on the gas, and into a corner.
 */
const LIFT_IN_DIVE = 15.5, LIFT_IN_SQUAT = 3.3, LIFT_IN_LEAN = 5.5;
const risen = ({ heave, pitch, roll }: Pick<CarPose, 'heave' | 'pitch' | 'roll'>) => heave + Math.max(-pitch * LIFT_IN_DIVE, pitch * LIFT_IN_SQUAT) + Math.abs(roll) * LIFT_IN_LEAN;
/** How far a wheel goes up into its arch. Pressed harder than that, the tyre gives and spreads flat on the ground. */
const BUMP_STOP = 1.2;
const WHEELS = [[AXLE_FRONT, -TRACK_FRONT], [AXLE_FRONT, TRACK_FRONT], [AXLE_REAR, -TRACK_REAR], [AXLE_REAR, TRACK_REAR]] as const;

/** How far the arch over each wheel is above where it sits when the car stands still. */
export function archHeights(pose: Pick<CarPose, 'heave' | 'pitch' | 'roll'>) {
  const up = risen(pose), nose = Math.sin(pose.pitch), side = Math.sin(pose.roll);
  return WHEELS.map(([x, y]) => up + x * nose - y * side);
}
/** The body also slides on its wheels, as far as the arches allow: units per radian of lean, lengthways and sideways. */
const SURGE = 8, SWAY = 6.5;

export class CarModel {
  private readonly body: WebGLVertexArrayObject;
  private readonly bodyCount: number;
  private readonly wheel: WebGLVertexArrayObject;
  private readonly wheelCount: number;
  private readonly sheets: WebGLTexture[];
  private readonly names = new Map<string, WebGLTexture>();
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

  /** Initials for the roof, drawn once per driver. */
  private nameTexture(initials: string) {
    let texture = this.names.get(initials);
    if (!texture) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      ctx.font = `700 104px ${APICE}, Futura, 'Century Gothic', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#fff';
      ctx.fillText(initials, 128, 102, 244);
      texture = textureFromCanvas(this.gl, canvas, { filter: 'mipmap' });
      this.names.set(initials, texture);
    }
    return texture;
  }

  private placeBody(program: Program, pose: CarPose, lower = 0) {
    const m = bodyMatrix(pose.angle, pose.lie.pitch + pose.pitch, pose.lie.roll + pose.roll);
    const ahead = -pose.pitch * SURGE, aside = pose.roll * SWAY;
    // Lean about the roll centre, not the ground
    const at = [
      pose.x - m[6] * ROLL_CENTRE + m[0] * ahead + m[3] * aside,
      pose.y - m[7] * ROLL_CENTRE + m[1] * ahead + m[4] * aside,
      pose.z - lower + risen(pose) + ROLL_CENTRE - m[8] * ROLL_CENTRE,
    ];
    const s = CAR_MESH_SCALE;
    this.gl.uniformMatrix3fv(program.location('uBody'), false, m.map((v) => v * s));
    program.f3('uBodyAt', at);
  }

  private placeWheels(program: Program, pose: CarPose, lower = 0) {
    const m = bodyMatrix(pose.angle, pose.lie.pitch, pose.lie.roll);
    this.gl.uniformMatrix3fv(program.location('uCar'), false, m);
    program.f3('uCarAt', [pose.x, pose.y, pose.z - lower]);
    const arches = archHeights(pose);
    // Inside and outside wheels turn by slightly different amounts
    const inner = pose.steer * 1.12, outer = pose.steer * 0.9;
    const left = pose.steer < 0 ? inner : outer;
    const right = pose.steer < 0 ? outer : inner;
    this.gl.uniform4fv(program.location('uWheel'), WHEELS.flatMap(([x, y], i) => [x, y, WHEEL_RADIUS + Math.min(pose.ride[i], arches[i] + BUMP_STOP), [left, right, 0, 0][i]]));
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
      this.placeBody(bodyShadow, pose, pose.aloft);
      gl.drawElements(gl.TRIANGLES, this.bodyCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(this.wheel);
    setUniforms(wheelShadow.use());
    for (const pose of poses) {
      if (pose.ghost) continue;
      this.placeWheels(wheelShadow, pose, pose.aloft);
      gl.drawElementsInstanced(gl.TRIANGLES, this.wheelCount, gl.UNSIGNED_SHORT, 0, 4);
    }
  }

  /** Every solid car. Leaves back faces culled. */
  draw(poses: CarPose[], setUniforms: (program: Program) => void) {
    const { gl } = this;
    const solid = poses.filter((pose) => !pose.ghost);
    // The wheels on the left are the right ones mirrored, which turns their faces inside out
    gl.disable(gl.CULL_FACE);
    this.drawWheels(solid, setUniforms);
    gl.enable(gl.CULL_FACE);
    this.drawBodies(solid, setUniforms);
  }

  /** Every see-through car, once the world is drawn. Fills in depth first, so only the outer skin shows. */
  drawGhosts(poses: CarPose[], setUniforms: (program: Program) => void) {
    const { gl } = this;
    const ghosts = poses.filter((pose) => pose.ghost);
    if (ghosts.length === 0) return;
    gl.colorMask(false, false, false, false);
    this.drawWheels(ghosts, setUniforms);
    this.drawBodies(ghosts, setUniforms);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.depthFunc(gl.LEQUAL);
    this.drawWheels(ghosts, setUniforms);
    this.drawBodies(ghosts, setUniforms);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
  }

  private drawWheels(poses: CarPose[], setUniforms: (program: Program) => void) {
    const { gl } = this;
    const { wheel } = this.programs;
    if (poses.length === 0) return;
    gl.bindVertexArray(this.wheel);
    setUniforms(wheel.use());
    for (const pose of poses) {
      this.placeWheels(wheel, pose);
      wheel.f2('uSpin', pose.spinFront, pose.spinRear).f('uBlur', pose.blur).f3('uRim', RIM).f('uGhost', pose.ghost ?? 0).f('uAloft', pose.aloft ?? 0);
      gl.drawElementsInstanced(gl.TRIANGLES, this.wheelCount, gl.UNSIGNED_SHORT, 0, 4);
    }
    gl.bindVertexArray(null);
  }

  private drawBodies(poses: CarPose[], setUniforms: (program: Program) => void) {
    const { gl } = this;
    const { body } = this.programs;
    if (poses.length === 0) return;
    gl.bindVertexArray(this.body);
    setUniforms(body.use());
    this.sheets.forEach((sheet, i) => {
      gl.activeTexture(gl.TEXTURE4 + i);
      gl.bindTexture(gl.TEXTURE_2D, sheet);
    });
    body.i('uSheet1', 4).i('uSheet2', 5).i('uName', 6);
    for (const pose of poses) {
      this.placeBody(body, pose);
      const livery = liveryFor(pose.color), name = this.nameTexture(pose.initials ?? '');
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, name);
      body.f3('uPaint', rgb(livery.body)).f3('uBand', rgb(livery.band)).f3('uNumber', rgb(livery.ink))
        .f('uBrake', pose.brake).f('uLamps', pose.lamps).f('uGhost', pose.ghost ?? 0).f('uAloft', pose.aloft ?? 0);
      gl.drawElements(gl.TRIANGLES, this.bodyCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  }
}

/** Gold magnesium. */
const RIM = rgb('#e9c878');
