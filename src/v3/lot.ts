// The ground of the seaplane station: field after field of concrete, each poured
// its own way, with drains between them and two sets of runways across it all.
// It has no edge, so nothing about it is stored: the shader works out each slab
// from where it lies, by the rules in lotPlan.ts. The paint on top of it comes
// from lotPaint.ts.
import { MARKS, type Mark } from './brush';
import type { Rect } from './camera';
import type { CarPose } from './car';
import { createBuffer, createVertexArray, Program, type GL } from './gl';
import { INK, rgb } from './look';
import { CORNER, FIELD, GROUNDS, RUNWAY, RUNWAYS } from './lotPlan';
import { LIGHTING, PRECISION } from './shaders';
import { KEEP_CLEAR, SMOKE_TALL } from './smoke';

const vector = (...v: readonly number[]) => `vec${v.length}(${v.map((n) => n.toFixed(5)).join(', ')})`;
const color = (name: keyof typeof INK) => vector(...rgb(INK[name]));
const table = (name: string, rows: readonly (readonly number[])[]) => `const vec${rows[0].length} ${name}[${rows.length}] = vec${rows[0].length}[](${rows.map((row) => vector(...row)).join(', ')});`;

/** Cars off the ground whose shadows are softened. */
const MOST_FLYING = 4;
/** Room for the halo of a lamp at night. */
const HALO = 48;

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
${KEEP_CLEAR}

${table('BASE', GROUNDS.map((g) => g.base))}
${table('OVER', GROUNDS.map((g) => g.over))}
${table('POUR', GROUNDS.map((g) => [Math.cos(g.angle), Math.sin(g.angle), g.long, g.wide]))}   // direction, length and width of a slab
${table('STRIPS', RUNWAYS.map((r) => [Math.cos(r.angle), Math.sin(r.angle), r.at, r.pitch]))}

/** Second ink over the first, covering this share of the area. */
float stamp(float cover, float g) { return smoothstep(-0.07, 0.07, cover - g); }
vec2 turned(vec2 p, float a) { return vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }

/** The same 0..1 for the same numbers, here and in lotPlan.ts. */
float chance(ivec2 c, int salt) {
  uint h = (uint(c.x) * 374761393u) ^ (uint(c.y) * 668265263u) ^ (uint(salt + 1) * 1442695041u);
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return float(h >> 8) / 16777216.0;
}

/** Which field this is, and how far to its border. */
int fieldAt(vec2 p, out float border) {
  vec2 f = (p - ${vector(CORNER.x, CORNER.y)}) / ${FIELD.toFixed(1)};
  vec2 off = 0.5 - abs(fract(f) - 0.5);
  border = min(off.x, off.y) * ${FIELD.toFixed(1)};
  ivec2 id = ivec2(floor(f));
  return ((id.x + 3 * id.y) % 10 + 10) % 10;
}

/** How far outside the nearest runway: negative on it. \`along\` is measured down its length and across it. */
float runwayGap(vec2 p, out vec2 along) {
  float gap = 1e6;
  for (int i = 0; i < ${RUNWAYS.length}; i++) {
    vec4 strip = STRIPS[i];
    float across = dot(p, vec2(-strip.y, strip.x)) - strip.z;
    across -= round(across / strip.w) * strip.w;
    if (abs(across) - ${RUNWAY.toFixed(1)} < gap) {
      gap = abs(across) - ${RUNWAY.toFixed(1)};
      along = vec2(dot(p, strip.xy), across);
    }
  }
  return gap;
}

struct Slab {
  ivec2 id;
  vec2 side;    // towards the nearest joint, as the slab was poured
  float edge;   // how far that is
};
Slab slabAt(vec2 p, vec4 pour) {
  Slab s;
  vec2 q = vec2(dot(p, pour.xy), dot(p, vec2(-pour.y, pour.x)));
  if (pour.w > 0.0) {
    // Strips, each slab starting half way along its neighbour
    float row = floor(q.y / pour.w);
    float t = q.x / pour.z + mod(row, 2.0) * 0.5;
    s.id = ivec2(int(floor(t)), int(row));
    vec2 at = vec2((fract(t) - 0.5) * pour.z, q.y - (row + 0.5) * pour.w);
    vec2 off = pour.zw * 0.5 - abs(at);
    s.edge = min(off.x, off.y);
    s.side = off.x < off.y ? vec2(sign(at.x), 0.0) : vec2(0.0, sign(at.y));
  } else {
    const vec2 HEX = vec2(1.0, 1.7320508);
    q /= pour.z;
    vec4 c = floor(vec4(q, q - vec2(0.5, 1.0)) / HEX.xyxy) + 0.5;
    vec4 h = vec4(q - c.xy * HEX, q - (c.zw + 0.5) * HEX);
    bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
    vec2 at = first ? h.xy : h.zw;
    s.id = first ? ivec2(c.xy * 2.0) : ivec2((c.zw + 0.5) * 2.0);
    float slope = dot(abs(at), HEX * 0.5);
    s.edge = (0.5 - max(slope, abs(at.x))) * pour.z;
    s.side = slope > abs(at.x) ? sign(at) * HEX * 0.5 : vec2(sign(at.x), 0.0);
  }
  return s;
}
/** Nobody ever poured a dead straight edge. */
vec2 wavering(vec2 p) { return p + (texture(uGrain, p * 0.0023).rg - 0.5) * 2.0; }

/** Tar in the joints, wider where they have been opened up and filled again. */
float jointAt(Slab s, float grain, float patchy) {
  float wide = 0.7 + 1.3 * smoothstep(0.66, 0.90, patchy);
  return smoothstep(wide + 0.6, wide - 0.4, s.edge + grain * 1.2);
}

/**
 * Sun on the ground. A car in the air throws a shadow that loses its edge and
 * shrinks to its dark middle the higher it goes; everything else stays sharp.
 * It also darkens the spot right below it, which is where it will come down.
 */
float daylight(vec3 p, float grain, float patchy) {
  float soft = 0.0;
  float under = 1.0;
  for (int i = 0; i < uFlyingCount; i++) {
    vec4 car = uFlying[i];
    float wide = car.z * 0.062;
    float d = distance(p.xy, car.xy - uShear * car.z);
    soft = max(soft, wide * smoothstep(58.0 + wide * 2.0, 34.0 + wide, d));
    // Larger and paler from the top of a jump, dark and the size of the car just before it lands
    float high = smoothstep(2.0, 150.0, car.z), size = 1.0 + 0.4 * high, edge = mix(2.0, 5.0, high);
    vec2 q = abs(turned(p.xy - car.xy, -car.w)) - (vec2(27.0, 15.0) - 8.0) * size;
    float gap = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 8.0 * size;
    under = min(under, 1.0 - mix(0.96, 0.66, high) * smoothstep(edge, -edge, gap + grain * (4.0 + edge)));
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
      float tall = s.b / max(s.r + s.g, 0.01) * ${SMOKE_TALL.toFixed(1)};
      thick = max(thick, (s.r + s.g * 0.75) * smoothstep(1.2, 0.6, abs(log2((tall + 4.0) / (h + 4.0)))) * (1.0 - keepClear(p.xy + uShear * h) / 26.0));
    }
    sun *= 1.0 - 0.8 * smoothstep(0.30, 0.62, thick + grain * 0.36 + (patchy - 0.5) * 0.3);
  }
  // The moon's shadows are thin, but not the one that shows where a car will come down
  return mix(moonlit(sun), sun, smoothstep(0.0, 1.2, soft)) * under;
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

void main() {
  vec2 p = vWorld.xy;
  vec4 fine = texture(uGrain, p * uGrainScale);
  float grain = fine.r - 0.5;
  // Two sheets of blotches at odds with each other, so neither shows its repeat
  float blotch = mix(texture(uGrain, turned(p, 0.6) * 0.00083).g, texture(uGrain, turned(p, -0.9) * 0.00131).g, 0.5);
  float patchy = texture(uGrain, turned(p, 0.25) * 0.0041 + 0.37).g;
  vec2 along;
  float off = runwayGap(p, along);
  float onRunway = smoothstep(0.6, -0.6, off + grain * 0.9);
  vec3 ink;

  if (onRunway < 1.0) {
    float border;
    int field = fieldAt(p, border);
    vec4 pour = POUR[field];
    Slab s = slabAt(wavering(p), pour);
    // The second ink lies in wide drifts, dragged the way the concrete was
    float drag = texture(uGrain, vec2(dot(p, pour.xy), dot(p, vec2(-pour.y, pour.x))) * vec2(0.0019, 0.0098)).b;
    float drift = texture(uGrain, turned(p, 1.1) * 0.00031 + 0.21).g;
    float tone = chance(s.id, 2);
    float cover = smoothstep(0.36, 0.62, mix(drift, blotch, 0.4)) * 0.86 + (tone > 0.88 ? 0.42 : 0.0);
    ink = mix(BASE[field], OVER[field], stamp(cover, mix(drag, fine.r, 0.3)) * 0.8) * (0.975 + 0.05 * tone);

    // Light catches the edge that faces it
    vec2 facing = vec2(dot(s.side, vec2(pour.x, -pour.y)), dot(s.side, pour.yx));
    float lip = smoothstep(4.2, 3.0, s.edge + grain * 2.0);
    ink *= mix(vec3(1.0), dot(facing, uSun.xy) > 0.0 ? vec3(1.06, 1.05, 1.03) : vec3(0.93, 0.90, 0.95), lip);
    ink = mix(ink, BASE[field] * vec3(0.60, 0.54, 0.64), jointAt(s, grain, patchy) * 0.8);

    // An iron drain down every border
    if (border < 13.0) {
      float slats = step(0.45, fract((abs(fract((p.x - ${CORNER.x.toFixed(1)}) / ${FIELD.toFixed(1)}) - 0.5) > abs(fract((p.y - ${CORNER.y.toFixed(1)}) / ${FIELD.toFixed(1)}) - 0.5) ? p.y : p.x) / 11.0));
      ink = mix(${color('concrete')}, ink, smoothstep(12.0, 13.0, border + grain));
      ink = mix(ink, mix(${color('rubber')}, ${color('joint')}, slats * 0.7), smoothstep(6.6, 5.8, border + grain));
    }
    ink *= mix(vec3(1.0), vec3(0.76, 0.70, 0.80), smoothstep(3.2, 1.2, off + grain * 2.0));
  }
  if (onRunway > 0.0) {
    // Rolled in two passes, patched, and black down the middle where everyone comes down
    float drag = texture(uGrain, along * vec2(0.0016, 0.0105)).b;
    float landed = smoothstep(96.0, 30.0, abs(along.y)) * 0.34;
    vec3 tar = mix(${color('road')}, ${color('roadWorn')}, stamp(0.14 + 0.34 * smoothstep(0.35, 0.8, blotch) + landed, mix(drag, fine.r, 0.35)) * 0.72);
    ivec2 patchAt = ivec2(floor(along / vec2(232.0, 80.0)));
    if (chance(patchAt, 15) < 0.07) tar *= vec3(0.90, 0.88, 0.91);
    float seam = min(abs(abs(along.y) - 80.0), abs(fract(along.x / 696.0) - 0.5) * 696.0);
    tar *= mix(vec3(1.0), vec3(0.80, 0.77, 0.83), smoothstep(1.5, 0.6, seam + grain * 1.6) * 0.8);
    ink = mix(ink, tar, onRunway);
  }

  float sun = daylight(vWorld, grain, patchy);
  vec3 color = printGround(ink * (1.0 + grain * 0.045), sun);
  color += ink * lampsOnGround(vWorld, sun);
  outColor = vec4(color, 1.0);
}
`;

const MARK_VERTEX = `
${PRECISION}
layout(location = 0) in vec4 aPlace;   // x, y, angle, kind
layout(location = 1) in vec4 aSize;    // half length, half width, a, b
layout(location = 2) in vec4 aInk;     // w: wear
layout(location = 3) in vec4 aUv;      // on the stencil sheet, or c and d
uniform mat4 uCamera;
uniform float uNight;
out vec3 vWorld;
out vec2 vAt;
out vec2 vUv;
flat out vec4 vSize;
flat out vec2 vMore;
flat out vec4 vInk;
flat out int vKind;
void main() {
  vKind = int(aPlace.w + 0.5);
  vSize = aSize;
  vMore = aUv.xy;
  vInk = aInk;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float room = vKind == ${MARKS.lamp} ? uNight * ${HALO.toFixed(1)} : 0.0;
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
flat in vec2 vMore;   // for anything but a stencil: c and d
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

  if (vKind == ${MARKS.bar} || vKind == ${MARKS.line}) cover = inside;
  else if (vKind == ${MARKS.stencil}) {
    float mask = texture(uStencils, vUv).r;
    float w = clamp(fwidth(mask) * 0.8, 0.05, 0.5);
    cover = smoothstep(0.5 - w, 0.5 + w, mask + grain * 0.14);
  } else if (vKind == ${MARKS.ring}) {
    float off = abs(r - vSize.x + vSize.z * 0.5) - vSize.z * 0.5;
    float round = atan(vAt.y, vAt.x);
    if (vSize.w > 0.0) off = max(off, (abs(fract(round / 6.2831853 * vSize.w + 0.5) - 0.5) - vMore.x * 0.5) * 6.2831853 / vSize.w * r);
    if (vMore.y > 0.0) off = max(off, (abs(round) - vMore.y) * r);
    cover = smoothstep(soft, -soft, (off + grain * 0.9) * 2.0);
  } else if (vKind == ${MARKS.dashes}) {
    cover = inside * step(fract((vAt.x + vSize.x) / vSize.z), vSize.w);
  } else if (vKind == ${MARKS.chequer}) {
    vec2 t = (fract(vAt / vSize.z * 0.5) - 0.5) * vSize.z * 2.0;
    vec2 off = min(abs(t), vSize.z - abs(t));
    cover = inside * smoothstep(0.0, soft, sign(t.x * t.y) * min(off.x, off.y) * 2.0);
  } else if (vKind == ${MARKS.oil}) {
    float d = length(vAt / vSize.xy) + (texture(uGrain, p * 0.013 + vSize.z).g - 0.5) * 0.62;
    cover = stamp(smoothstep(0.86, 0.30, d) * 0.9 + 0.35 * smoothstep(0.86, 0.80, d), mix(fine.r, patchy, 0.2)) * 0.62;
    rubbed = true;
  } else if (vKind == ${MARKS.skid}) {
    float fade = smoothstep(1.0, 0.35, abs(vAt.x) / vSize.x);
    float streak = texture(uGrain, (vAt + vSize.w * 700.0) * vec2(0.0045, 0.058)).b;
    cover = smoothstep(vSize.y, vSize.y * 0.72, abs(vAt.y) + grain) * stamp(fade * 0.80, mix(streak, fine.r, 0.35)) * 0.62;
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

  // Worn off in flakes, first of all along the joints, and none of it holds on the drains.
  // For small letters somebody filled the joint first, or it would strike out the word
  vec2 along;
  float joint = 0.0;
  if (runwayGap(p, along) > 0.0) {
    float border;
    joint = jointAt(slabAt(wavering(p), POUR[fieldAt(p, border)]), grain, patchy) * mix(0.22, 0.9, smoothstep(24.0, 60.0, max(vSize.x, vSize.y)));
    cover *= smoothstep(5.8, 6.6, border + grain);
  }
  if (rubbed) cover *= 1.0 - vInk.w * 0.5;
  else cover *= smoothstep(-0.09, 0.09, 1.02 - vInk.w - mix(fine.r, texture(uGrain, p * 0.0075 + 0.61).g, 0.55) * 0.9) * (1.0 - joint);
  vec3 ink = vInk.rgb;
  if (vKind == ${MARKS.line}) ink = mix(ink, ${color('navy')}, smoothstep(-0.5, 0.5, abs(vAt.y) - vSize.y + vSize.z + grain * 0.8));
  ink *= 1.0 + grain * 0.05;
  float sun = daylight(vWorld, grain, patchy);
  vec3 color = printGround(ink, sun) + ink * lampsOnGround(vWorld, sun);
  outColor = vec4(color * cover, cover);
}
`;

const FLOATS = 16;

/** One cell's paint, and the ground it covers: a picture reaches far beyond the cell it is anchored in. */
export type PaintedCell = { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number; box: Rect };

export class Lot {
  private readonly ground: Program;
  private readonly marks: Program;
  private readonly flying = new Float32Array(MOST_FLYING * 4);
  private flyingCount = 0;

  constructor(private readonly gl: GL, private readonly stencils: WebGLTexture) {
    this.ground = new Program(gl, 'lot', GROUND_VERTEX, GROUND_FRAGMENT);
    this.marks = new Program(gl, 'lot paint', MARK_VERTEX, MARK_FRAGMENT);
  }

  get allPrograms() { return [this.ground, this.marks]; }

  /** Loads one cell's paint onto the GPU. */
  upload(marks: readonly Mark[]): PaintedCell {
    const { gl } = this;
    const data = new Float32Array(marks.length * FLOATS);
    const box: Rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    marks.forEach((m, i) => {
      const reach = Math.hypot(m.long, m.wide) + HALO;
      box.left = Math.min(box.left, m.x - reach);
      box.top = Math.min(box.top, m.y - reach);
      box.right = Math.max(box.right, m.x + reach);
      box.bottom = Math.max(box.bottom, m.y + reach);
      const { u0 = m.c ?? 0, v0 = m.d ?? 0, u1 = 0, v1 = 0 } = m.stencil ?? {};
      data.set([m.x, m.y, m.angle, MARKS[m.kind], m.long, m.wide, m.a ?? 0, m.b ?? 0, m.ink[0], m.ink[1], m.ink[2], m.wear, u0, v0, u1, v1], i * FLOATS);
    });
    const buffer = createBuffer(gl, gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const vao = createVertexArray(gl, [{
      buffer, stride: FLOATS * 4,
      attributes: [0, 1, 2, 3].map((location) => ({ location, size: 4, type: gl.FLOAT, offset: location * 16, divisor: 1 })),
    }]);
    return { vao, buffer, count: marks.length, box };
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
    gl.bindTexture(gl.TEXTURE_2D, this.stencils);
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
    for (const { vao, count, box } of cells) {
      if (box.left > seen.right || box.right < seen.left || box.top > seen.bottom || box.bottom < seen.top) continue;
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
