// The ground of the seaplane station: concrete poured in strips before anyone
// here was born, patched, tarred and driven on ever since, with weeds in the
// joints. It has no edge, so nothing about it is stored: the shader works out
// each slab from its number. The paint on top comes from lotPaint.ts.
import type { Rect } from './camera';
import type { CarPose } from './car';
import { createBuffer, createVertexArray, Program, type GL } from './gl';
import { INK, rgb } from './look';
import { LANE_PITCH, MARKS, SKEW, type Mark } from './lotPaint';
import { LIGHTING, PRECISION } from './shaders';
import type { StencilSheet } from './stencils';

const color = (name: keyof typeof INK) => `vec3(${rgb(INK[name]).map((v) => v.toFixed(4)).join(', ')})`;

/** Cars off the ground whose shadows are softened. */
const MOST_FLYING = 4;

/** What the slabs and the paint on them have in common. */
const LOT = `
${PRECISION}
${LIGHTING}
uniform float uGrainScale;
uniform mat4 uCamera;
uniform sampler2D uSmoke;
uniform float uSmokeOn;
uniform vec4 uFlying[${MOST_FLYING}];   // x, y, height, angle
uniform int uFlyingCount;

const vec2 SLAB = vec2(196.0, 172.0);
const vec2 SKEW = vec2(${Math.cos(SKEW).toFixed(6)}, ${Math.sin(SKEW).toFixed(6)});

/** Second ink over the first, covering this share of the area. */
float stamp(float cover, float g) { return smoothstep(-0.07, 0.07, cover - g); }
vec2 turned(vec2 p, float a) { return vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }

/** The same 0..1 for the same numbers, here and in lotPaint.ts. */
float chance(ivec2 c, int salt) {
  uint h = (uint(c.x) * 374761393u) ^ (uint(c.y) * 668265263u) ^ (uint(salt + 1) * 1442695041u);
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return float(h >> 8) / 16777216.0;
}
/** Smooth noise, for things that change slowly from slab to slab. */
float drift(vec2 at, int salt) {
  ivec2 i = ivec2(floor(at));
  vec2 f = fract(at);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i, salt), chance(i + ivec2(1, 0), salt), f.x), mix(chance(i + ivec2(0, 1), salt), chance(i + ivec2(1, 1), salt), f.x), f.y);
}

struct Slab {
  ivec2 id;
  vec2 at;      // from its middle, along the strip and across
  vec2 side;    // towards the nearest joint
  float edge;   // how far that is
};
float jog(float k, float row) { return (chance(ivec2(int(k), int(row)), 11) - 0.5) * 0.40; }

Slab slabAt(vec2 p) {
  vec2 q = vec2(dot(p, SKEW), dot(p, vec2(-SKEW.y, SKEW.x)));
  float row = floor(q.y / SLAB.y);
  float across = q.y - (row + 0.5) * SLAB.y;
  float t = q.x / SLAB.x + chance(ivec2(int(row), 0), 12);
  float k = floor(t);
  float a = k + jog(k, row), b = k + 1.0 + jog(k + 1.0, row);
  if (t < a) { k -= 1.0; b = a; a = k + jog(k, row); }
  else if (t > b) { k += 1.0; a = b; b = k + 1.0 + jog(k + 1.0, row); }
  Slab s;
  s.id = ivec2(int(k), int(row));
  s.at = vec2((t - (a + b) * 0.5) * SLAB.x, across);
  float ends = min(t - a, b - t) * SLAB.x, sides = SLAB.y * 0.5 - abs(across);
  s.edge = min(ends, sides);
  s.side = ends < sides ? vec2(sign(s.at.x), 0.0) : vec2(0.0, sign(s.at.y));
  return s;
}

/** Tar in the joints, wider where they have been opened up and filled again. */
float jointAt(Slab s, float grain, float patchy) {
  float wide = 0.9 + 1.7 * smoothstep(0.66, 0.90, patchy);
  float line = smoothstep(wide + 0.6, wide - 0.4, s.edge + grain * 1.3);
  if (chance(s.id, 5) < 0.12) {
    // Frost, or a lorry
    float a = chance(s.id, 6) * 3.14159;
    float crack = abs(dot(s.at, vec2(cos(a), sin(a))) + (patchy - 0.5) * 21.0 + (chance(s.id, 9) - 0.5) * 70.0);
    line = max(line, smoothstep(1.2, 0.4, crack + grain * 1.3) * 0.9);
  }
  return line;
}

/** How far outside the nearest strip of tarmac: negative on it. */
float laneEdge(float at, int axis, out float middle) {
  float k = floor((at - 420.0) / ${LANE_PITCH.toFixed(1)} + 0.5);
  ivec2 key = ivec2(int(k), axis);
  middle = at - ((k + (chance(key, 7) - 0.5) * 0.42) * ${LANE_PITCH.toFixed(1)} + 420.0);
  return abs(middle) - (112.0 + chance(key, 8) * 34.0);
}

/**
 * Sun on the ground. A car in the air throws a shadow that loses its edge and
 * shrinks to its dark middle the higher it goes; everything else stays sharp.
 */
float daylight(vec3 p, float grain, float patchy) {
  float soft = 0.0;
  float under = 1.0;
  for (int i = 0; i < uFlyingCount; i++) {
    vec4 car = uFlying[i];
    float wide = car.z * 0.062;
    float d = distance(p.xy, car.xy - uShear * car.z);
    soft = max(soft, wide * smoothstep(58.0 + wide * 2.0, 34.0 + wide, d));
    // The gap between the floor and the ground, while there hardly is one
    vec2 q = turned(p.xy - car.xy, -car.w) / vec2(27.0, 15.0);
    under = min(under, 1.0 - 0.75 * smoothstep(1.25 + car.z * 0.012, 0.55, length(q) + grain * 0.35) * smoothstep(64.0, 6.0, car.z));
  }
  float sun;
  if (soft < 0.4) {
    sun = smoothstep(0.30, 0.70, sunlight(p, 0.9) + grain * 0.5);
  } else {
    vec3 at = vec3((p.xy - uShadowRect.xy) * uShadowRect.zw, 1.0 - (p.z + 1.1 + 32.0) / 512.0);
    float s = 0.0;
    for (int i = 0; i < 14; i++) {
      float r = sqrt((float(i) + 0.5) / 14.0), a = float(i) * 2.39996;
      s += texture(uShadowMap, at + vec3(vec2(cos(a), sin(a)) * r * (soft + 0.6) * uShadowRect.zw, 0.0));
    }
    s /= 14.0;
    float edge = 0.18 + min(0.16, soft * 0.012);
    sun = smoothstep(0.42 - edge, 0.42 + edge, s + grain * (0.5 + min(0.5, soft * 0.05)));
  }
  if (uSmokeOn > 0.0) {
    // Smoke hanging between here and the sun: low dust lies on its own shadow, tall smoke throws it further
    float thick = 0.0;
    for (int i = 0; i < 3; i++) {
      float h = 4.0 + float(i * i) * 9.0;
      vec4 c = uCamera * vec4(p.xy + uShear * h, h, 1.0);
      vec4 s = texture(uSmoke, c.xy / c.w * 0.5 + 0.5);
      float tall = s.b / max(s.r + s.g, 0.01) * 64.0;
      thick = max(thick, (s.r + s.g * 0.75) * smoothstep(1.2, 0.6, abs(log2((tall + 4.0) / (h + 4.0)))));
    }
    sun *= 1.0 - 0.8 * smoothstep(0.30, 0.62, thick + grain * 0.36 + (patchy - 0.5) * 0.3);
  }
  return sun * under;
}
`;

const GROUND_VERTEX = `
${PRECISION}
uniform mat4 uCamera;
uniform vec4 uRect;
out vec3 vWorld;
void main() {
  vWorld = vec3(mix(uRect.xy, uRect.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1)), 0.0);
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const GROUND_FRAGMENT = `
${LOT}
in vec3 vWorld;
out vec4 outColor;

vec3 tarmac(vec2 along, float grain, vec4 fine, float blotch) {
  float drag = texture(uGrain, along * vec2(0.0016, 0.0105)).b;
  return mix(${color('road')}, ${color('roadWorn')}, stamp(0.16 + 0.34 * smoothstep(0.35, 0.8, blotch), mix(drag, fine.r, 0.35)) * 0.6);
}

void main() {
  vec2 p = vWorld.xy;
  vec4 fine = texture(uGrain, p * uGrainScale);
  float grain = fine.r - 0.5;
  // Two sheets of blotches at odds with each other, so neither shows its repeat
  float blotch = mix(texture(uGrain, turned(p, 0.6) * 0.00083).g, texture(uGrain, turned(p, -0.9) * 0.00131).g, 0.5);
  float patchy = texture(uGrain, turned(p, 0.25) * 0.0041 + 0.37).g;
  // Nobody ever poured a dead straight edge
  Slab s = slabAt(p + (texture(uGrain, p * 0.0023).rg - 0.5) * 2.4);

  // Each slab was mixed on its own day
  float tone = chance(s.id, 2);
  vec3 ink = mix(${color('concrete')}, ${color('road')}, 0.20);
  if (tone < 0.24) ink = mix(ink, ${color('paper')}, 0.55);
  else if (tone < 0.38) ink = mix(ink, ${color('gravel')}, 0.30);
  else if (tone < 0.56) ink = mix(ink, ${color('road')}, 0.34);
  ink *= 0.975 + 0.05 * chance(s.id, 4);
  // Brushed while it was wet
  float brushed = texture(uGrain, (chance(s.id, 13) < 0.5 ? s.at.yx : s.at) * vec2(0.0036, 0.0098) + chance(s.id, 14)).b;
  ink = mix(ink, mix(${color('road')}, ${color('concrete')}, 0.35), stamp(0.12 + 0.34 * smoothstep(0.40, 0.66, blotch), mix(brushed, fine.r, 0.35)) * 0.55);
  // Sand off the beach, lying where the wind leaves it
  ink = mix(ink, ${color('sand')}, stamp(0.80 * smoothstep(0.31, 0.20, blotch), mix(texture(uGrain, turned(p, 0.42) * vec2(0.0042, 0.0105)).b, fine.r, 0.3)) * 0.62);

  // Slabs that were dug up and came back as tarmac
  float patchwork = drift(vec2(s.id) * vec2(0.37, 0.41), 3) + (chance(s.id, 15) - 0.5) * 0.16;
  float tarred = step(0.70, patchwork);
  ink = mix(ink, tarmac(s.at, grain, fine, blotch) * (0.96 + 0.07 * tone), tarred);

  // Light catches the edge that faces it
  vec2 out2 = vec2(dot(s.side, vec2(SKEW.x, -SKEW.y)), dot(s.side, vec2(SKEW.y, SKEW.x)));
  float lip = smoothstep(4.6, 3.2, s.edge + grain * 2.0) * (1.0 - tarred);
  ink = mix(ink, dot(out2, uSun.xy) > 0.0 ? ${color('paper')} : ${color('roadWorn')}, lip * 0.42);
  float joint = jointAt(s, grain, patchy);
  ink = mix(ink, ${color('roadWorn')} * 0.72, joint * 0.86);

  // The yellow lines the flying boats were towed along, older than anything on top
  vec2 q = vec2(dot(p, SKEW), dot(p, vec2(-SKEW.y, SKEW.x)));
  float row = floor(q.y / SLAB.y);
  float guide = chance(ivec2(int(row), 0), 21) < 0.13 ? abs(q.y - (row + 0.5) * SLAB.y) : 1e3;
  float column = floor(q.x / 236.0);
  if (chance(ivec2(int(column), 1), 21) < 0.10) guide = min(guide, abs(q.x - (column + 0.5) * 236.0));
  if (guide < 8.0 && tarred < 0.5) {
    float left = smoothstep(-0.09, 0.09, 0.74 - mix(fine.r, texture(uGrain, p * 0.0075 + 0.61).g, 0.55)) * (1.0 - joint);
    ink = mix(ink, ${color('navy')}, smoothstep(5.4, 4.6, guide + grain) * left * 0.55);
    ink = mix(ink, ${color('mustard')}, smoothstep(3.5, 2.7, guide + grain) * left);
  }

  // Strips of tarmac laid across it all when the lorries came
  float mx, my;
  float dx = laneEdge(p.y, 0, mx), dy = laneEdge(p.x, 1, my);
  float laneOut = min(dx, dy);
  float onLane = smoothstep(0.5, -0.5, laneOut + grain * 0.8);
  if (onLane > 0.0) {
    bool along = dx < dy;
    vec3 tar = tarmac(along ? p : p.yx, grain, fine, blotch);
    float left = smoothstep(-0.09, 0.09, 0.80 - mix(fine.r, patchy, 0.5));
    float both = step(max(dx, dy), 0.0);
    float edge = smoothstep(0.6, -0.6, abs(laneOut + 10.0) - 2.4) * (1.0 - both);
    float dash = smoothstep(0.6, -0.6, abs(along ? mx : my) - 2.6) * step(fract((along ? p.x : p.y) / 156.0), 0.52) * (1.0 - both);
    tar = mix(tar, ${color('cream')}, edge * left);
    tar = mix(tar, ${color('mustard')}, dash * left);
    ink = mix(ink, tar, onLane);
    joint *= 1.0 - onLane;
  } else {
    ink *= mix(vec3(1.0), vec3(0.76, 0.70, 0.80), smoothstep(2.6, 1.0, laneOut + grain * 2.0));
  }

  // Weeds, where the joints have been left alone longest
  float wild = smoothstep(0.56, 0.74, mix(texture(uGrain, turned(p, 1.9) * 0.00071).g, patchy, 0.34));
  float tuft = texture(uGrain, p * 0.017 + 0.11).g;
  float root = min(s.edge, abs(laneOut) < 9.0 ? abs(laneOut) : 1e3);
  float reach = wild * 26.0 * smoothstep(0.34, 1.0, tuft) * tuft;
  if (root < reach) {
    float blades = texture(uGrain, turned(p, 1.1) * vec2(0.014, 0.040)).b;
    float weed = stamp(smoothstep(reach, reach * 0.35, root) * 0.92, mix(blades, fine.r, 0.25)) * (1.0 - onLane);
    ink = mix(ink, mix(${color('scrub')}, ${color('meadow')}, stamp(0.55, texture(uGrain, p * 0.031).g)), weed);
    ivec2 seed = ivec2(floor(p / 9.0));
    vec2 bloom = (vec2(seed) + 0.25 + 0.5 * vec2(chance(seed, 24), chance(seed, 25))) * 9.0;
    if (chance(seed, 23) < 0.05) ink = mix(ink, chance(seed, 26) < 0.6 ? ${color('vermilion')} : ${color('cream')}, smoothstep(2.0, 1.4, distance(p, bloom)) * step(0.4, weed));
  }

  float sun = daylight(vWorld, grain, patchy);
  vec3 color = printInk(ink * (1.0 + grain * 0.045), vec3(0.0, 0.0, 1.0), sun, grain, 1.0);
  color += ink * lampsOnGround(vWorld, sun);
  outColor = vec4(color, 1.0);
}
`;

const MARK_VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aPlace;   // x, y, angle, kind
layout(location = 1) in vec4 aSize;    // half length, half width, a, b
layout(location = 2) in vec4 aInk;     // w: wear
layout(location = 3) in vec4 aUv;
uniform mat4 uCamera;
uniform float uNight;
out vec3 vWorld;
out vec2 vAt;
out vec2 vUv;
flat out vec4 vSize;
flat out vec4 vInk;
flat out int vKind;
void main() {
  vKind = int(aPlace.w + 0.5);
  vSize = aSize;
  vInk = aInk;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float room = vKind == ${MARKS.lamp} ? uNight * 44.0 : vKind == ${MARKS.chevrons} ? aSize.y * 0.62 : 0.0;
  vAt = c * (aSize.xy + room + 1.5);
  vUv = mix(aUv.xy, aUv.zw, vAt / aSize.xy * 0.5 + 0.5);
  vWorld = vec3(aPlace.xy + vec2(vAt.x * cos(aPlace.z) - vAt.y * sin(aPlace.z), vAt.x * sin(aPlace.z) + vAt.y * cos(aPlace.z)), 0.0);
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const MARK_FRAGMENT = `
${LOT}
uniform sampler2D uStencils;
in vec3 vWorld;
in vec2 vAt;
in vec2 vUv;
flat in vec4 vSize;
flat in vec4 vInk;
flat in int vKind;
out vec4 outColor;

void main() {
  vec2 p = vWorld.xy;
  vec4 fine = texture(uGrain, p * uGrainScale);
  float grain = fine.r - 0.5;
  float patchy = texture(uGrain, turned(p, 0.25) * 0.0041 + 0.37).g;
  float soft = max(0.4, fwidth(vAt.x) + fwidth(vAt.y));
  vec2 out2 = abs(vAt) - vSize.xy;
  float inside = smoothstep(soft, -soft, (max(out2.x, out2.y) + grain * 0.9) * 2.0);
  float r = length(vAt);
  float cover = 0.0;
  bool rubbed = false;

  if (vKind == ${MARKS.bar}) cover = inside;
  else if (vKind == ${MARKS.stencil}) {
    float mask = texture(uStencils, vUv).r;
    float w = clamp(fwidth(mask) * 0.8, 0.05, 0.5);
    cover = smoothstep(0.5 - w, 0.5 + w, mask + grain * 0.14);
  } else if (vKind == ${MARKS.ring}) {
    cover = smoothstep(soft, -soft, (abs(r - vSize.x + vSize.z * 0.5) - vSize.z * 0.5 + grain * 0.9) * 2.0);
  } else if (vKind == ${MARKS.hatch}) {
    float t = abs(fract((vAt.x + vAt.y * 0.9) / vSize.z) - 0.5) * vSize.z;
    cover = inside * smoothstep(soft, -soft, (vSize.z * 0.25 - t + grain * 0.9) * -2.0);
  } else if (vKind == ${MARKS.dashes}) {
    cover = inside * step(fract((vAt.x + vSize.x) / vSize.z), vSize.w);
  } else if (vKind == ${MARKS.chevrons}) {
    float t = (vAt.x + abs(vAt.y) * 0.62 + vSize.x) / vSize.z;
    float n = floor(t);
    float bar = (abs(fract(t) - vSize.w * 0.5) - vSize.w * 0.5) * vSize.z;
    cover = smoothstep(soft, -soft, (max(bar, out2.y) + grain * 0.9) * 2.0) * step(0.0, n) * step(n + 0.5, floor(vSize.x * 2.0 / vSize.z));
  } else if (vKind == ${MARKS.oil}) {
    float d = length(vAt / vSize.xy) + (texture(uGrain, p * 0.013 + vSize.z).g - 0.5) * 0.62;
    cover = stamp(smoothstep(0.86, 0.30, d) * 0.9 + 0.35 * smoothstep(0.86, 0.80, d), mix(fine.r, patchy, 0.2)) * 0.62;
    rubbed = true;
  } else if (vKind == ${MARKS.skid}) {
    vec2 lane = vAt;
    float half2 = vSize.y;
    float fade = smoothstep(1.0, 0.35, abs(vAt.x) / vSize.x);
    if (vSize.z > 0.0) {
      float a = atan(vAt.y, vAt.x) + 3.14159;
      lane = vec2(a * vSize.x, r - vSize.x + vSize.z);
      half2 = vSize.z * 0.5;
      fade = smoothstep(0.0, 1.2, a) * smoothstep(6.2, 4.4, a);
    }
    float streak = texture(uGrain, (lane + vSize.w * 700.0) * vec2(0.0045, 0.058)).b;
    cover = smoothstep(half2, half2 * 0.72, abs(lane.y) + grain) * stamp(fade * 0.80, mix(streak, fine.r, 0.35)) * 0.62;
    rubbed = true;
  } else {
    // Lamps: a dull glass eye by day, a warm bead with a halo at night
    float eye = smoothstep(4.0, 3.2, r + grain * 0.5), collar = smoothstep(5.6, 4.8, r + grain * 0.5);
    vec3 dull = printInk(mix(${color('navy')}, vInk.rgb * 0.9, eye), vec3(0.0, 0.0, 1.0), daylight(vWorld, grain, patchy), grain, 1.0);
    vec3 warm = vInk.rgb * vec3(1.15, 1.02, 0.9);
    float glow = exp(-r * 0.082) * 3.2;
    glow = (floor(glow) + smoothstep(0.25, 0.75, fract(glow) + grain * 0.7)) / 3.2;
    vec3 lit = mix(warm * glow * 0.62 * smoothstep(48.0, 30.0, r), mix(warm, vec3(1.0, 0.94, 0.78), 0.6) * 1.1, eye);
    outColor = vec4(mix(dull * collar, lit, uNight), mix(collar, eye, uNight));
    return;
  }
  if (cover < 0.01) discard;

  // Worn off in flakes, first of all along the joints
  Slab s = slabAt(p + (texture(uGrain, p * 0.0023).rg - 0.5) * 2.4);
  float joint = jointAt(s, grain, patchy);
  if (rubbed) cover *= 1.0 - vInk.w * 0.5;
  else cover *= smoothstep(-0.09, 0.09, 1.02 - vInk.w - mix(fine.r, texture(uGrain, p * 0.0075 + 0.61).g, 0.55) * 0.9) * (1.0 - joint * 0.9);
  vec3 ink = vInk.rgb * (1.0 + grain * 0.05);
  float sun = daylight(vWorld, grain, patchy);
  vec3 color = printInk(ink, vec3(0.0, 0.0, 1.0), sun, grain, 1.0) + ink * lampsOnGround(vWorld, sun);
  outColor = vec4(color * cover, cover);
}
`;

const FLOATS = 16;

export type PaintedCell = { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };

export class Lot {
  private readonly ground: Program;
  private readonly marks: Program;
  private readonly flying = new Float32Array(MOST_FLYING * 4);
  private flyingCount = 0;

  constructor(private readonly gl: GL, private readonly sheet: StencilSheet) {
    this.ground = new Program(gl, 'lot', GROUND_VERTEX, GROUND_FRAGMENT);
    this.marks = new Program(gl, 'lot paint', MARK_VERTEX, MARK_FRAGMENT);
  }

  get allPrograms() { return [this.ground, this.marks]; }

  /** Loads one cell's paint onto the GPU. */
  upload(marks: readonly Mark[]): PaintedCell {
    const { gl } = this;
    const data = new Float32Array(marks.length * FLOATS);
    marks.forEach((m, i) => {
      const { u0 = 0, v0 = 0, u1 = 0, v1 = 0 } = m.stencil ?? {};
      data.set([m.x, m.y, m.angle, MARKS[m.kind], m.long, m.wide, m.a ?? 0, m.b ?? 0, m.ink[0], m.ink[1], m.ink[2], m.wear, u0, v0, u1, v1], i * FLOATS);
    });
    const buffer = createBuffer(gl, gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const vao = createVertexArray(gl, [{
      buffer, stride: FLOATS * 4,
      attributes: [0, 1, 2, 3].map((location) => ({ location, size: 4, type: gl.FLOAT, offset: location * 16, divisor: 1 })),
    }]);
    return { vao, buffer, count: marks.length };
  }

  discard({ vao, buffer }: PaintedCell) {
    this.gl.deleteVertexArray(vao);
    this.gl.deleteBuffer(buffer);
  }

  /** Notes which cars are off the ground this frame. */
  watch(cars: readonly CarPose[]) {
    this.flyingCount = 0;
    for (const car of cars) {
      if (car.z < 1.5 || car.ghost || this.flyingCount >= MOST_FLYING) continue;
      this.flying.set([car.x, car.y, car.z, car.angle], 4 * this.flyingCount++);
    }
  }

  /** Expects an empty vertex array to be bound. */
  draw(seen: Rect, cells: Iterable<PaintedCell>, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.sheet.texture);
    if (smoke) {
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, smoke);
    }
    const ready = (program: Program) => {
      setUniforms(program.use());
      program.i('uSmoke', 6).f('uSmokeOn', smoke ? 1 : 0).f('uGrainScale', grainScale).i('uFlyingCount', this.flyingCount);
      gl.uniform4fv(program.location('uFlying[0]'), this.flying);
    };
    ready(this.ground);
    this.ground.f4('uRect', [seen.left, seen.top, seen.right, seen.bottom]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    ready(this.marks);
    this.marks.i('uStencils', 4);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    for (const { vao, count } of cells) {
      if (count === 0) continue;
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
