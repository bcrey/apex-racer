// The ground: one sheet of paper with sea, sand, grass and tarmac printed on
// it. Shapes come from a map of distances (how far to the shore, to the sand,
// to a path), so every edge stays sharp however close the camera gets. The
// road itself is measured in the shader the same way physics.ts measures it.
import { HALF_TRACK_WIDTH, trackPoints, type Point } from '../track';
import { createColorTarget, canRenderHalfFloat, Program, type GL, type Target } from './gl';
import { INK, rgb } from './look';
import { LIGHTING, PRECISION } from './shaders';
import { KEEP_CLEAR, SMOKE_TALL } from './smoke';
import type { Rect } from './camera';

/** What a patch of ground can be, one channel of the distance map each. */
export const LAYERS = ['land', 'sand', 'path', 'paved', 'wood', 'straw', 'soil', 'garden'] as const;
export type Layer = (typeof LAYERS)[number];

export type GroundShape = {
  layer: Layer;
  points: Point[];
  /** Closed shapes are filled; open ones are drawn as a stroke this wide. */
  width?: number;
};

const FIELD_VERTEX = `
${PRECISION}
uniform vec4 uRegion;   // the patch of map to fill, in 0..1
uniform vec4 uMap;      // world rect of the whole map
out vec2 vWorld;
void main() {
  vec2 c = mix(uRegion.xy, uRegion.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  vWorld = mix(uMap.xy, uMap.zw, c);
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}
`;
const FIELD_FRAGMENT = `
${PRECISION}
uniform highp sampler2D uPoints;
uniform int uCount;
uniform float uWidth;   // 0 for a filled shape
uniform vec2 uCode;     // scale and offset for textures that cannot hold floats
in vec2 vWorld;
out vec4 outColor;
void main() {
  float d = 1e12;
  float side = 1.0;
  int edges = uWidth > 0.0 ? uCount - 1 : uCount;
  vec2 b = texelFetch(uPoints, ivec2(0, 0), 0).xy;
  for (int i = 0; i < edges; i++) {
    vec2 a = b;
    b = texelFetch(uPoints, ivec2((i + 1) % uCount, 0), 0).xy;
    vec2 e = b - a;
    vec2 w = vWorld - a;
    vec2 q = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0);
    d = min(d, dot(q, q));
    bvec3 c = bvec3(vWorld.y >= a.y, vWorld.y < b.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) side = -side;
  }
  d = uWidth > 0.0 ? sqrt(d) - uWidth * 0.5 : side * sqrt(d);
  outColor = vec4(d * uCode.x + uCode.y);
}
`;

/** Every stretch there is: from far enough out, or looking along the road, nearly all of them are in the picture. */
const MAX_ROAD = trackPoints.length - 1;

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

const color = (name: keyof typeof INK) => `vec3(${rgb(INK[name]).map((v) => v.toFixed(4)).join(', ')})`;

const GROUND_FRAGMENT = `
${PRECISION}
${LIGHTING}
uniform sampler2D uFields1;   // land, sand, path, paved
uniform sampler2D uFields2;   // wood, straw, soil, garden
uniform vec4 uFieldRect;      // min corner, 1 / size
uniform vec2 uCode;
uniform vec4 uRoad[${MAX_ROAD}];
uniform int uRoadCount;
uniform vec3 uSkyHigh;
uniform vec3 uSkyLow;
uniform float uGrainScale;
uniform mat4 uCamera;
uniform sampler2D uSmoke;
uniform float uSmokeOn;
${KEEP_CLEAR}
in vec3 vWorld;
out vec4 outColor;

/** Second ink over the first, covering this share of the area. */
float stamp(float cover, float g) { return smoothstep(-0.07, 0.07, cover - g); }

vec2 turned(vec2 p, float a) { return vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }

/** Distance from the middle of the road, with the direction it runs there and the one it takes round the nearest bend. */
float road(vec2 p, out vec2 along, out vec2 round, out float bend) {
  float best = 1e12;
  float second = 1e12;
  along = vec2(1.0, 0.0);
  vec2 other = along;
  for (int i = 0; i < uRoadCount; i++) {
    vec2 e = uRoad[i].zw - uRoad[i].xy;
    vec2 w = p - uRoad[i].xy;
    float t = clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    vec2 q = w - e * t;
    float d = dot(q, q);
    if (d < best) { second = best; other = along; best = d; along = normalize(e); }
    else if (d < second) { second = d; other = normalize(e); }
  }
  round = normalize(along + other + vec2(1e-4));
  // Near a bend, another stretch of road is almost as close
  bend = sqrt(second) - sqrt(best);
  return sqrt(best);
}

/** Distance to the shore from somewhere nearby. */
float landAt(vec2 p) { return (texture(uFields1, (p - uFieldRect.xy) * uFieldRect.zw).r - uCode.y) / uCode.x; }

/** Small stones set in fans that overlap like scales, the way an Italian square is paved. */
vec3 cobbles(vec2 p, float g) {
  const float R = 27.0;
  const float STONE = 4.5;
  float row = floor(p.y / R) + 1.0;
  vec2 q;
  for (int i = 0; i < 2; i++) {
    q = vec2((fract(p.x / (2.0 * R) + 0.5 * mod(row, 2.0)) - 0.5) * 2.0 * R, p.y - row * R);
    if (dot(q, q) < R * R) break;
    row -= 1.0;
  }
  float ring = length(q) / STONE;
  float n = floor(ring);
  float turn = atan(q.x, -q.y) * (n + 0.5) * 0.92 + n * 0.37;
  vec2 stone = vec2(floor(turn), n + row * 7.0);
  float tone = fract(sin(dot(stone, vec2(12.9898, 78.233))) * 43758.5453);
  // Far away the joints would only flicker
  float fine = smoothstep(0.42, 0.16, fwidth(p.x) / STONE);
  float joint = max(smoothstep(0.34, 0.46, abs(fract(ring) - 0.5)), smoothstep(0.36, 0.47, abs(fract(turn) - 0.5))) * fine;
  vec3 ink = mix(${color('concrete')}, ${color('stain')}, 0.30 + 0.55 * step(0.45, tone) + 0.15 * step(0.8, g));
  return mix(ink, ${color('joint')} * 0.88, joint * 0.75);
}

void main() {
  vec2 p = vWorld.xy;
  vec2 at = (p - uFieldRect.xy) * uFieldRect.zw;
  vec4 f1 = (texture(uFields1, at) - uCode.y) / uCode.x;
  vec4 f2 = (texture(uFields2, at) - uCode.y) / uCode.x;

  vec4 fine = crayon(p * uGrainScale);
  float grain = fine.r - 0.5;
  float blotch = texture(uGrain, p * 0.0011).g;
  float patchy = texture(uGrain, p * 0.0041 + 0.37).g;
  float stroke = texture(uGrain, turned(p, 0.42) * vec2(0.0042, 0.0085)).b;
  float rag = grain * 5.0 + (patchy - 0.5) * 16.0;   // how far natural edges wander

  // Grass: two greens, the second dabbed on in strokes, straw where it is dry
  vec3 ink = ${color('grass')};
  ink = mix(ink, ${color('meadow')}, stamp(0.10 + 0.62 * smoothstep(0.42, 0.72, blotch), stroke));
  ink = mix(ink, ${color('straw')}, stamp(0.55 * smoothstep(0.42, 0.16, blotch), stroke) * 0.8);
  // Dry meadow
  float straw = smoothstep(2.0, -2.0, f2.g + rag);
  vec3 dry = mix(${color('straw')}, ${color('sand')}, stamp(0.34, texture(uGrain, turned(p, -0.3) * vec2(0.004, 0.012)).b));
  ink = mix(ink, dry, straw);
  // Ground under the pines: needles and shade
  float wood = smoothstep(3.0, -3.0, f2.r + rag * 1.6);
  ink = mix(ink, mix(${color('scrub')}, ${color('earth')} * 0.92, stamp(0.34, stroke)), wood);
  // Tilled earth
  ink = mix(ink, mix(${color('clay')} * 1.08, ${color('earth')}, stamp(0.5, stroke)), smoothstep(1.5, -1.5, f2.b + rag * 0.4));
  // Kept lawns
  float mown = smoothstep(-0.10, 0.10, sin(turned(p, 0.5).x * 0.105) + grain * 0.5);
  ink = mix(ink, mix(${color('meadow')} * 1.05, mix(${color('meadow')}, ${color('scrub')}, 0.55), mown), smoothstep(1.0, -1.0, f2.a + grain * 1.5));
  // Paths of beaten earth, pale down the middle
  float path = f1.b + rag * 0.45;
  ink = mix(ink, mix(${color('sand')}, ${color('earth')}, stamp(0.24 + smoothstep(-9.0, 0.0, path) * 0.6, fine.g * 0.5 + fine.r * 0.5)), smoothstep(1.2, -1.2, path));

  vec2 along;
  vec2 round;
  float bend;
  float centre = road(p, along, round, bend);
  float edge = centre - ${HALF_TRACK_WIDTH.toFixed(1)};

  // Sand: raked in lines that follow the road next to it, loose further off
  float sand = f1.g + rag * 0.35;
  if (sand < 3.0) {
    float rake = abs(fract(edge / 9.0) - 0.5) * 2.0;
    float raked = smoothstep(260.0, 200.0, edge) * step(f1.r, -30.0);
    vec3 grit = mix(${color('sand')}, ${color('gravel')}, stamp(0.22 + 0.24 * smoothstep(0.4, 0.8, patchy), fine.r));
    grit = mix(grit, ${color('earth')}, smoothstep(0.62, 0.82, rake + grain * 0.5) * 0.55 * raked);
    ink = mix(ink, grit, smoothstep(1.2, -1.2, sand));
  }
  // Concrete, cast in slabs, or cobbles where the paving is somebody's path as well
  float paved = f1.a;
  if (paved < 2.0) {
    vec2 slab = abs(fract(p / 64.0) - 0.5);
    float joint = smoothstep(0.482, 0.492, max(slab.x, slab.y));
    vec3 slabInk = mix(${color('concrete')}, ${color('stain')}, stamp(0.16 + 0.3 * smoothstep(0.45, 0.8, blotch), fine.r) * 0.55);
    slabInk = mix(slabInk, ${color('joint')}, joint * 0.6);
    if (f1.b < 1.0) slabInk = mix(slabInk, cobbles(p, fine.r), smoothstep(0.6, -0.6, f1.b));
    ink = mix(ink, slabInk, smoothstep(0.6, -0.6, paved));
  }

  // One hard edge, not the four faint ones the shadow filter gives
  float sun = smoothstep(0.30, 0.70, sunlight(vWorld, 0.9) + grain * 0.5);
  if (uSmokeOn > 0.0) {
    // Smoke hanging between here and the sun
    vec2 over = p + uShear * 17.0;
    vec4 c = uCamera * vec4(over, 17.0, 1.0);
    vec4 s = texture(uSmoke, c.xy / c.w * 0.5 + 0.5);
    sun *= 1.0 - 0.85 * smoothstep(3.0, 5.0, s.a * ${SMOKE_TALL.toFixed(1)} - keepClear(over) + grain * 2.0 + (patchy - 0.5) * 5.0);
  }
  sun = moonlit(sun);
  vec3 glow = vec3(0.0);

  // Sea. It runs up beaches and rocks in waves, but lies still against a quay: there the land is
  // paved to its very edge, and drops off in a wall that shows its face wherever it looks south
  float quay = smoothstep(5.0, 2.5, abs(f1.a - f1.r));
  float wild = 1.0 - quay;
  float foot = f1.r;
  if (quay > 0.0 && f1.r > -1.0 && f1.r < 40.0) foot = min(foot, landAt(p - vec2(0.0, 9.0)));
  float coast = f1.r + (patchy - 0.5) * 10.0 + grain * 1.5;
  float shore = mix(coast, foot, quay);
  if (shore > -14.0 || f1.r > -1.0) {
    float swell = sin(uTime * 0.7 + patchy * 9.0) * 3.0 * wild;
    float ripple = texture(uGrain, p * vec2(0.0024, 0.0092) + vec2(uTime * 0.004, 0.0)).b;
    float ripple2 = texture(uGrain, p * vec2(0.0031, 0.0117) - vec2(uTime * 0.003, 0.0)).b;
    vec3 water = mix(${color('turquoise')}, ${color('sea')}, stamp(smoothstep(24.0, 100.0, coast + 62.0 * smoothstep(90.0, 0.0, f1.a - f1.r)), mix(ripple, fine.r, 0.35)));
    water = mix(water, ${color('deep')}, stamp(smoothstep(110.0, 330.0, coast) * 0.94, mix(ripple2, fine.r, 0.3)));
    // Crests, drawn as short pale strokes
    float crest = smoothstep(0.955, 0.975, ripple * 0.6 + ripple2 * 0.4 + 0.12 * step(coast, 60.0) * wild);
    water = mix(water, mix(${color('turquoise')}, ${color('cream')}, 0.62), crest * 0.8);
    // Two lines of foam that breathe in and out
    float foam = smoothstep(2.6, 1.4, abs(shore - 5.0 - swell) + grain * 2.0);
    foam = max(foam, smoothstep(1.6, 0.8, abs(shore - 17.0 - swell * 1.6) + grain * 2.4) * 0.8) * wild;
    if (quay > 0.0) {
      // The wall stands on its head in the water, under a thin pale line
      water = mix(water, ${color('deep')}, quay * stamp(smoothstep(15.0, 1.0, foot) * 0.9, mix(ripple, fine.r, 0.3)));
      foam = max(foam, quay * smoothstep(1.0, 0.5, abs(foot - 1.1)) * smoothstep(0.24, 0.40, ripple2 + grain * 0.2));
      // Two courses of stone, green where the water has been
      float face = quay * smoothstep(-0.5, 0.5, f1.r) * smoothstep(0.5, -0.5, foot);
      float course = step(4.4, f1.r);
      float joint = max(smoothstep(0.9, 0.4, abs(f1.r - 4.4)), smoothstep(0.450, 0.475, abs(fract(p.x / 19.0 + course * 0.43) - 0.5)));
      vec3 stone = mix(${color('stain')}, ${color('concrete')}, stamp(0.4, fine.r)) * mix(1.0, 0.72, joint);
      stone = mix(stone, ${color('pineDark')}, smoothstep(5.6, 6.8, f1.r + grain * 2.0) * 0.72);
      ink = mix(ink, stone, face);
      sun *= 1.0 - 0.9 * face;
      // and its shadow lies on the water
      if (f1.r > 0.0 && f1.r < 40.0) sun *= mix(1.0, smoothstep(-0.6, 0.6, landAt(p + uShear * 13.0)), quay * smoothstep(0.0, 1.0, foot));
    }
    water = mix(water, ${color('cream')}, foam);
    // Wet sand or rock where the last wave reached
    ink = mix(ink, ink * vec3(0.78, 0.74, 0.78), smoothstep(-0.7, 0.7, shore - swell + 9.0 + grain * 3.0) * wild);
    ink = mix(ink, water, smoothstep(-0.6, 0.6, shore - swell * 0.4));
    float wet = smoothstep(0.0, 1.0, shore);
    sun = mix(sun, 1.0 - (1.0 - sun) * 0.6, wet);
    glow += uSkyLow * uNight * wet * crest * 0.5;
  }

  // The road
  // Seen from close by, on the title, its edges are as crisp as everything else there
  bool close = uPaper > 0.0;
  float onRoad = smoothstep(0.35, -0.35, edge / max(close ? 0.0 : 0.35, fwidth(edge)) * 0.7);
  if (onRoad > 0.0) {
    // Brushed the way the traffic goes: along each straight, and on the slant where two of them meet
    vec2 lane = vec2(dot(p, along), dot(p, vec2(-along.y, along.x)));
    vec2 cut = vec2(dot(p, round), dot(p, vec2(-round.y, round.x)));
    float drag = mix(texture(uGrain, cut * vec2(0.0016, 0.0105)).b, texture(uGrain, lane * vec2(0.0016, 0.0105)).b, smoothstep(20.0, 110.0, bend));
    vec3 tar = mix(${color('road')}, ${color('roadWorn')}, stamp(0.16 + 0.34 * smoothstep(0.35, 0.8, blotch), mix(drag, fine.r, 0.35)) * 0.6);
    // Laid in two passes, with a tarred seam down the middle that stops short of the bends
    float seam = smoothstep(1.2, 0.5, centre + grain * 1.6) * smoothstep(40.0, 150.0, bend);
    tar = mix(tar, ${color('roadWorn')} * 0.84, seam * 0.6);
    // White edge line, inside the limit of grip
    float hair = close ? min(0.5, fwidth(edge)) : uHaze.x > 0.0 ? max(0.5, fwidth(edge) * 0.7) : 0.5;
    float line = smoothstep(hair, -hair, abs(edge + 4.6) - 2.6 + (close ? grain * hair * 3.0 : 0.0));
    tar = mix(tar, ${color('cream')}, line * smoothstep(-0.46, -0.30, grain + 0.1));
    ink = mix(ink, tar, onRoad);
  } else {
    // Turf and sand sit against a dark lip where the tarmac stops
    ink *= mix(vec3(1.0), vec3(0.70, 0.64, 0.74), smoothstep(3.4, 1.4, edge + grain * 2.0));
  }

  vec3 color = printGround(ink * (1.0 + grain * 0.045), sun);
  color += ink * lampsOnGround(vWorld, sun) + glow;
  outColor = vec4(hazed(color, vWorld), 1.0);
}
`;

export class Ground {
  private readonly program: Program;
  private readonly fields: Target[] = [];
  private readonly code: [number, number];
  private readonly map: Rect;
  private readonly road = new Float32Array(MAX_ROAD * 4);

  constructor(private readonly gl: GL, shapes: GroundShape[], map: Rect, private readonly hasRoad = true) {
    this.map = map;
    this.program = new Program(gl, 'ground', GROUND_VERTEX, GROUND_FRAGMENT);
    this.code = canRenderHalfFloat(gl) ? [1, 0] : [1 / 512, 0.5];
    this.drawFields(shapes);
  }

  get allPrograms() { return [this.program]; }

  /** Works out the distance map on the GPU: nearest shape of each layer wins. */
  private drawFields(shapes: GroundShape[]) {
    const { gl, map } = this;
    const texel = 6;
    const width = Math.ceil((map.right - map.left) / texel);
    const height = Math.ceil((map.bottom - map.top) / texel);
    this.fields.push(createColorTarget(gl, width, height, true), createColorTarget(gl, width, height, true));
    const program = new Program(gl, 'fields', FIELD_VERTEX, FIELD_FRAGMENT);
    const points = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, points);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.viewport(0, 0, width, height);
    const far = this.code[0] === 1 ? 2000 : 1;
    for (const target of this.fields) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.clearColor(far, far, far, far);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    program.use().i('uPoints', 0).f4('uMap', [map.left, map.top, map.right, map.bottom]).f2('uCode', ...this.code);
    for (const shape of shapes) {
      const layer = LAYERS.indexOf(shape.layer);
      const data = new Float32Array(shape.points.length * 4);
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      shape.points.forEach((p, i) => {
        data[i * 4] = p.x;
        data[i * 4 + 1] = p.y;
        box.left = Math.min(box.left, p.x);
        box.right = Math.max(box.right, p.x);
        box.top = Math.min(box.top, p.y);
        box.bottom = Math.max(box.bottom, p.y);
      });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, shape.points.length, 1, 0, gl.RGBA, gl.FLOAT, data);
      // The sea gets deeper a long way out, and is deep along a quay; nothing else is measured from afar
      const reach = shape.layer === 'land' ? 1e5 : shape.layer === 'paved' ? 160 : 60 + (shape.width ?? 0);
      const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
      program.i('uCount', shape.points.length).f('uWidth', shape.width ?? 0).f4('uRegion', [
        clamp01((box.left - reach - map.left) / (map.right - map.left)), clamp01((box.top - reach - map.top) / (map.bottom - map.top)),
        clamp01((box.right + reach - map.left) / (map.right - map.left)), clamp01((box.bottom + reach - map.top) / (map.bottom - map.top)),
      ]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fields[layer >> 2].framebuffer);
      gl.colorMask((layer & 3) === 0, (layer & 3) === 1, (layer & 3) === 2, (layer & 3) === 3);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.colorMask(true, true, true, true);
    gl.disable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.deleteVertexArray(vao);
    gl.deleteTexture(points);
    program.dispose();
  }

  /** Expects an empty vertex array to be bound. */
  draw(seen: Rect, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void) {
    const { gl, map } = this;
    // Only measure against the stretches of road in or near the picture
    let count = 0;
    for (let i = 0; this.hasRoad && i + 1 < trackPoints.length; i++) {
      const a = trackPoints[i], b = trackPoints[i + 1];
      const reach = HALF_TRACK_WIDTH + 300;
      if (Math.max(a.x, b.x) < seen.left - reach || Math.min(a.x, b.x) > seen.right + reach) continue;
      if (Math.max(a.y, b.y) < seen.top - reach || Math.min(a.y, b.y) > seen.bottom + reach) continue;
      this.road.set([a.x, a.y, b.x, b.y], 4 * count++);
    }
    setUniforms(this.program.use());
    this.fields.forEach((target, i) => {
      gl.activeTexture(gl.TEXTURE4 + i);
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
    });
    if (smoke) {
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, smoke);
    }
    this.program.i('uSmoke', 6).f('uSmokeOn', smoke ? 1 : 0);
    gl.uniform4fv(this.program.location('uRoad[0]'), this.road);
    this.program.i('uFields1', 4).i('uFields2', 5).i('uRoadCount', count).f2('uCode', ...this.code)
      .f4('uFieldRect', [map.left, map.top, 1 / (map.right - map.left), 1 / (map.bottom - map.top)])
      .f('uGrainScale', grainScale)
      .f4('uRect', [seen.left, seen.top, seen.right, seen.bottom]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

