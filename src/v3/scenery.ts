// Draws the solid things around the circuit.
import { createBuffer, Program, type GL } from './gl';
import type { Rect } from './camera';
import { putsOut, type Fixture, type LooseProp, type Piece } from './loose';
import type { StaticMesh } from './mesh';
import { meshArray, PARASOL_SPAN, SURFACE, TILE_SPAN } from './mesh';
import { KERB_SPAN } from './kerbs';
import { INK, rgb } from './look';
import { LIGHTING, PRECISION, ROOFS, SHADOW_POSITION, TEAR } from './shaders';

const glsl = (hex: string) => `vec3(${rgb(hex).map((v) => v.toFixed(4)).join(', ')})`;

const ATTRIBUTES = `
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aNormal;     // w: how open to the sky
layout(location = 2) in vec4 aInk;        // w: surface
layout(location = 3) in vec2 aUv;
uniform float uTime;
uniform float uCheer;
uniform float uNight;
uniform mat3 uTurn;     // for a thing that was knocked over: how it is turned, and where its pivot was and is
uniform vec3 uFrom;
uniform vec3 uTo;

vec3 knocked(vec3 p) { return uTo + uTurn * (p - uFrom); }

/** Breeze in the leaves, wind in the flags, people on their feet. */
vec3 stir(vec3 p, int surface) {
  if (surface == ${SURFACE.leaves}) {
    float t = uTime * 1.1 + p.x * 0.013 + p.y * 0.017;
    p.xy += vec2(sin(t) + 0.4 * sin(t * 2.7 + p.y), cos(t * 0.8) * 0.6) * p.z * 0.0095;
  } else if (surface == ${SURFACE.cloth}) {
    float t = uTime * 5.0 + aPosition.x * 0.05;
    p.y += sin(aUv.x * 7.0 - t) * aUv.x * 5.0;
    p.z += cos(aUv.x * 6.0 - t * 0.9) * aUv.x * 2.0;
  } else if (surface == ${SURFACE.crowd}) {
    float t = uTime * (2.0 + aUv.x * 1.5) + aUv.x * 60.0;
    p.x += sin(t) * 1.1 * aUv.y * aUv.y;
    // A cheer rolls along the stand: up as it arrives, arms in the air, and down again
    float crest = smoothstep(0.1, 1.0, sin(p.x * 0.019 + p.y * 0.011 - uTime * 4.4 + aUv.x));
    p.z += uCheer * (crest * (7.0 + 40.0 * max(0.0, aUv.y - 0.7)) + abs(sin(t * 3.0)) * 1.5);
  } else if (surface == ${SURFACE.afloat}) {
    float t = uTime * 0.9 + aUv.x * 40.0;
    p.z += sin(t) * 1.1;
    p.xy += vec2(sin(t * 0.7) * 0.9 + sin(t) * p.z * 0.045, cos(t * 0.6) * 0.7);
  } else if (surface == ${SURFACE.flying}) {
    float a = aUv.x * 6.28318;
    float way = fract(uTime * 0.026 + aUv.x * 13.7) - 0.5;
    p.xy += vec2(cos(a), sin(a)) * way * 3600.0 + vec2(-sin(a), cos(a)) * sin(uTime * 0.5 + aUv.x * 40.0) * 26.0;
    // A few beats, then a glide
    float beat = smoothstep(-0.2, 0.5, sin(uTime * 0.9 + aUv.x * 70.0));
    p.z += (sin(uTime * 11.0 + aUv.x * 90.0) * beat + 0.25) * aUv.y * 7.0;
  } else if (surface == ${SURFACE.parasol}) {
    // The rim comes in to the pole and hangs down beside it. Knocked over, it bursts open and lies on its rim, as by day
    float a = aUv.x * 6.28318, wide = aUv.y * ${PARASOL_SPAN.toFixed(1)} * uNight * smoothstep(0.65, 1.0, uTurn[2][2]);
    p -= vec3(vec2(cos(a), sin(a)) * wide * 0.86, wide * 0.62);
  }
  return p;
}
`;

const VERTEX = `
${PRECISION}
${ATTRIBUTES}
uniform mat4 uCamera;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vInk;
out vec2 vUv;
out float vOpen;
flat out int vSurface;
void main() {
  vSurface = int(aInk.w + 0.5);
  vInk = aInk.rgb / 255.0;
  vNormal = uTurn * aNormal.xyz;
  vOpen = aNormal.w;
  vUv = aUv;
  vWorld = knocked(stir(aPosition, vSurface));
  gl_Position = uCamera * vec4(vWorld, 1.0);
}
`;

const FRAGMENT = `
${PRECISION}
${LIGHTING}
${TEAR}
uniform sampler2D uSigns;
uniform float uGrainScale;
uniform float uScreen;       // size of one dot of the screen that things thin out to, in pixels
uniform float uAlight;       // 0 for lamps that were knocked over
uniform float uStart;        // how far the start has been counted down: 1, 2, 3, and 0 when the lamps are out
in vec3 vWorld;
in vec3 vNormal;
in vec3 vInk;
in vec2 vUv;
in float vOpen;
flat in int vSurface;
out vec4 outColor;
const vec3 PAPER = vec3(1.0, 0.975, 0.925);
void main() {
  vec3 n = normalize(vNormal);
  vec2 g = vWorld.xy * uGrainScale + vWorld.z * uGrainScale * vec2(0.71, 0.53);
  vec4 fine = crayon(g);
  float grain = fine.r - 0.5;

  vec3 ray = uEye - vWorld;
  vec2 under = vWorld.xy - ray.xy * (vWorld.z / ray.z);
  float torn = 100.0, lee = 0.0;
  bool built = false;
  if (uTear > 0.0) {
    // The walls go down to the floor. Around them only eaves and awnings are in the way, and whoever stands there stays whole
    vec3 at = house(vWorld.xy);
    built = at.x < 26.0 && vWorld.z > at.y + (at.x < 4.0 ? 2.5 : 12.5) && (at.x < 0.0 || vSurface != ${SURFACE.crowd});
    if (built) {
      torn = tear(under);
      if (torn < 0.0) discard;
      // It was pulled away towards you: that is where most of the bare paper shows. The edge stands up, and throws a thin shadow
      vec2 way = normalize(under - uFade.xy);
      torn -= 1.2 + smoothstep(-0.6, 1.0, dot(way, vec2(-0.45, 0.89))) * (1.4 + 4.6 * facet(under / 21.0 + 9.3));
      lee = 3.8 * smoothstep(-0.1, 0.8, dot(way, -normalize(uSun.xy)));
    }
  }
  // Anything else between the camera and the car opens up round it, and the opening has a printed rim of dots
  // High branches make room for the car, low things only for what they would hide of it
  float room = uFade.z * mix(0.52, 1.0, smoothstep(20.0, 60.0, vWorld.z));
  float cover = uFade.z > 0.0 && !built ? smoothstep(room, room * 0.5, length(under - uFade.xy)) * step(14.0, vWorld.z) : 0.0;
  if (cover > 0.0 && length(fract(mat2(0.7071, 0.7071, -0.7071, 0.7071) * gl_FragCoord.xy / uScreen) - 0.5) > mix(0.74, -0.06, cover)) discard;

  vec3 view = normalize(ray);
  // The deck of a jump can lie almost along the sunbeams. Then grain would decide between light and shade, speck by speck: a board is one or the other
  bool board = vSurface == ${SURFACE.timber};
  float sun = board ? sunlight(vWorld + n * 5.0, 0.5) : sunlight(vWorld + n * 1.2, 1.4);
  if (uPaper > 0.0) sun = smoothstep(0.30, 0.70, sun + grain * 0.5);
  sun = moonlit(sun);
  vec3 base = vInk;
  vec3 color;
  bool wall = uPaper > 0.0 && n.z < 0.5;
  float rubbed = wall ? mix(texture(uGrain, gl_FragCoord.xy * uPaper * vec2(0.22, 1.8)).b, fine.r, 0.42) : 0.5;

  if (vSurface == ${SURFACE.leaves}) {
    float rim = dot(n, view);
    if (rim + grain * 0.9 < 0.10) discard;
    float light = dot(n, uSun) * mix(0.35, 1.0, sun) + (vOpen - 1.0) * 0.55;
    vec3 deep = base * vec3(0.50, 0.62, 0.86);
    // The sun turns green leaves yellow, and the grey ones of an olive nearly white
    vec3 high = mix(base * vec3(1.42, 1.22, 0.86) + vec3(0.07, 0.055, 0.0), base * vec3(1.32, 1.26, 1.24), smoothstep(0.37, 0.46, base.b));
    base = mix(deep, base, smoothstep(-0.05, 0.05, light + grain * 0.55 - 0.02));
    base = mix(base, high, smoothstep(-0.05, 0.05, light + grain * 0.75 - 0.72));
    float lit = clamp(0.30 + 0.70 * sun, 0.0, 1.0);
    color = base * mix(mix(uInkShade, uInkHalf, 0.35), uInkLit, lit);
  } else {
    if (vSurface == ${SURFACE.sign}) base = texture(uSigns, vUv).rgb;
    if (vSurface == ${SURFACE.stone}) base *= 1.0 + 0.16 * (texture(uGrain, g * 0.35).g - 0.5) + grain * 0.10;
    if (vSurface == ${SURFACE.tiles}) {
      // Rows of half-round tiles: a lit side, a shaded side, and a dark step under each course
      vec2 t = vUv * ${TILE_SPAN.toFixed(1)};
      float tile = texture(uGrain, floor(t / vec2(5.2, 9.0)) * 0.137).a;
      float across = fract(t.x / 5.2) - 0.5;
      float step_ = smoothstep(0.20, 0.08, fract(t.y / 9.0 + tile * 0.10));
      base *= 0.88 + 0.26 * tile;
      base *= mix(vec3(1.0), vec3(0.62, 0.50, 0.66), max(smoothstep(0.22, 0.44, across + grain * 0.25) * 0.8, step_ * 0.7));
    }
    if (vSurface == ${SURFACE.cloth} && dot(n, view) < 0.0) n = -n;
    float open = vOpen;
    if (vSurface == ${SURFACE.kerb}) {
      // Paint flaking off the concrete, and rubber ground in by everyone who cut the corner
      float flake = smoothstep(-0.05, 0.05, fine.r * 0.45 + texture(uGrain, vWorld.xy * 0.021).r * 0.55 - 0.80);
      base = mix(base, ${glsl(INK.concrete)}, flake * 0.75);
      float streak = mix(texture(uGrain, vec2(vUv.x * ${(KERB_SPAN * 0.0048).toFixed(3)}, vUv.y * 0.10 + 0.4)).b, fine.r, 0.32);
      float press = (1.0 - vOpen) * (1.12 - 0.72 * vUv.y);
      base *= mix(vec3(1.0), vec3(0.47, 0.41, 0.52), smoothstep(-0.12, 0.12, press - streak));
      open = 1.0;
    }
    float tone = board ? grain * 0.1 : grain;
    // The title looks straight at the walls. They are rubbed like its sky, in long strokes and paler towards the top, and what is painted on a board stays clean
    if (wall) tone = vSurface == ${SURFACE.sign} ? 0.5 : clamp((smoothstep(-20.0, 190.0, vWorld.z) - rubbed) * 3.0, -0.5, 0.5);
    color = printInk(base * (1.0 + grain * 0.04), n, sun, tone, open);
    if (vSurface == ${SURFACE.window}) color = mix(color, vec3(1.0, 0.78, 0.42) * (0.75 + 0.4 * vUv.x), uNight * step(0.35, vUv.x));
    if (vSurface == ${SURFACE.lamp}) {
      // Lit from inside: pale in the middle, amber round the rim
      float heart = smoothstep(0.35, 0.70, dot(n, view) + grain * 0.30);
      color = mix(color, mix(vec3(1.0, 0.74, 0.36), vec3(1.0, 0.95, 0.76), heart), uNight * uAlight);
      base *= 1.0 - uNight * uAlight;
    }
    if (vSurface == ${SURFACE.signal}) {
      // Red glass, dark until its turn comes, then white hot in the middle
      float turn = max(1.0, vOpen * 4.0 + 0.06);
      float on = step(floor(turn) - 0.5, uStart);
      color = mix(color * vec3(0.46, 0.40, 0.52), mix(vec3(1.0, 0.19, 0.09), vec3(1.0, 0.90, 0.68), smoothstep(0.30, 0.56, fract(turn) + grain * 0.16)), on);
      base *= 1.0 - on;
    }
  }
  if (torn < lee + 1.0) {
    float bare = smoothstep(0.3, -0.3, torn + grain * 0.7);
    vec3 curl = mix(vec3(1.0), vec3(0.62, 0.54, 0.74), smoothstep(0.3, -0.3, torn - lee));
    color = mix(color * curl, uInkLit * PAPER, bare);
    base = mix(base * curl, PAPER, bare);
  }
  color += base * (wall ? lampsIn(vWorld, n, 5.0, (rubbed - 0.5) * 0.5, 0.10) : lamps(vWorld, n)) * (0.45 + 0.55 * vOpen);
  outColor = vec4(hazed(color, vWorld), 1.0);
}
`;

const SHADOW_VERTEX = `
${PRECISION}
${ATTRIBUTES}
${SHADOW_POSITION}
out vec3 vWorld;
flat out float vGaps;
void main() {
  int surface = int(aInk.w + 0.5);
  vec3 p = vWorld = knocked(stir(aPosition, surface));
  vGaps = surface == ${SURFACE.leaves} ? 1.0 - aUv.y : 0.0;
  gl_Position = shadowPosition(p);
}
`;

// The sun comes through a crown in patches, and they shift with the breeze.
// Measured where the light lands, so every leaf on the way agrees on the gaps
const SHADOW_FRAGMENT = `
${PRECISION}
uniform sampler2D uGrain;
uniform float uTime;
uniform vec2 uShear;
uniform vec3 uEye;
${TEAR}
in vec3 vWorld;
flat in float vGaps;
void main() {
  // What stood on a roof and was torn away with it takes its shadow along
  if (uTear > 0.0) {
    vec3 at = house(vWorld.xy);
    if (at.x < 0.0 && vWorld.z > at.z + 0.5 && tear(vWorld.xy - (uEye.xy - vWorld.xy) * (vWorld.z / (uEye.z - vWorld.z))) < 0.0) discard;
  }
  if (vGaps == 0.0) return;
  vec2 foot = vWorld.xy - uShear * vWorld.z;
  vec2 at = foot + vec2(sin(uTime * 0.9 + foot.y * 0.02), cos(uTime * 0.7 + foot.x * 0.02)) * 1.3;
  if (textureLod(uGrain, at * 0.0021, 0.0).r > 1.0 - 0.30 * vGaps) discard;
}
`;

const UPRIGHT = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const NOWHERE = [0, 0, 0] as const;
/** Things reach about this far from where they stand. */
const REACH = 120;

/** How the picture is opened up over the car: how far things thin out, the houses that are torn open and how wide. */
type Opening = { fade: ArrayLike<number>; roofs: readonly Fixture[]; tear: number };

/** What was knocked over, and how far between physics steps this frame falls. */
export type Knocked = { pieces: readonly Piece[]; alpha: number };

export class SceneryRenderer {
  private readonly program: Program;
  private readonly shadow: Program;
  /** Whatever has been lifted out of its patch has its own list of triangles. */
  private readonly lifted = new Map<LooseProp, { vao: WebGLVertexArrayObject; indices: WebGLBuffer }>();
  private readonly turn = new Float32Array(9);
  private readonly from = new Float32Array(3);
  private readonly to = new Float32Array(3);

  constructor(private readonly gl: GL) {
    this.program = new Program(gl, 'scenery', VERTEX, FRAGMENT);
    this.shadow = new Program(gl, 'scenery shadow', SHADOW_VERTEX, SHADOW_FRAGMENT);
  }

  get allPrograms() { return [this.program, this.shadow]; }

  /** Takes one thing out of its patch, to be drawn wherever it goes. */
  lift(patch: StaticMesh, prop: LooseProp) {
    const { gl } = this;
    this.write(patch, prop, new Uint32Array(prop.order.length));
    const indices = createBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, prop.order, gl.STATIC_DRAW);
    this.lifted.set(prop, { vao: meshArray(gl, patch.buffers[0], indices), indices });
    gl.bindVertexArray(null);
  }

  /** Puts it back, unless its patch is `gone`. */
  replace(patch: StaticMesh, prop: LooseProp, gone: boolean) {
    const own = this.lifted.get(prop);
    if (!own) return;
    this.lifted.delete(prop);
    this.gl.deleteVertexArray(own.vao);
    this.gl.deleteBuffer(own.indices);
    if (!gone) this.write(patch, prop, prop.order);
  }

  private write(patch: StaticMesh, { casting, castingAt, quietAt }: LooseProp, order: Uint32Array) {
    const { gl } = this;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, patch.buffers[1]);
    if (casting > 0) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, castingAt * 4, order.subarray(0, casting));
    if (order.length > casting) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, quietAt * 4, order.subarray(casting));
  }

  private drawPatches(program: Program, patches: StaticMesh[], { pieces, alpha }: Knocked, view: Rect, part: 'count' | 'casting') {
    const { gl } = this;
    program.m3('uTurn', UPRIGHT).f3('uFrom', NOWHERE).f3('uTo', NOWHERE).f('uAlight', 1);
    for (const patch of patches) {
      const { vao, box } = patch;
      if (box.right < view.left || box.left > view.right || box.bottom < view.top || box.top > view.bottom) continue;
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, patch[part], gl.UNSIGNED_INT, 0);
    }
    for (const piece of pieces) {
      const { x, y, prop } = piece, own = this.lifted.get(prop);
      const count = part === 'count' ? prop.order.length : prop.casting;
      if (!own || !count || x < view.left - REACH || x > view.right + REACH || y < view.top - REACH || y > view.bottom + REACH) continue;
      piece.pose(alpha, this.turn, this.from, this.to);
      program.m3('uTurn', this.turn).f3('uFrom', this.from).f3('uTo', this.to).f('uAlight', putsOut(prop) ? 0 : 1);
      gl.bindVertexArray(own.vao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    }
  }

  private open(program: Program, { fade, roofs, tear }: Opening) {
    const count = Math.min(ROOFS, roofs.length);
    program.f3('uFade', fade).f('uTear', count ? tear : 0).i('uRoofs', count);
    for (let i = 0; i < count; i++) {
      const { x, y, z = 0, height, half, angle } = roofs[i];
      program.f4(`uRoofAt[${i}]`, [x, y, z, z + height]).f4(`uRoof[${i}]`, [...half, Math.cos(angle), Math.sin(angle)]);
    }
  }

  draw(patches: StaticMesh[], knocked: Knocked, view: Rect, frame: Opening & { time: number; cheer: number; start: number; grainScale: number; screen: number }, setUniforms: (program: Program) => void) {
    setUniforms(this.program.use());
    this.program.f('uCheer', frame.cheer).f('uGrainScale', frame.grainScale).f('uScreen', frame.screen).f('uStart', frame.start).i('uSigns', 3);
    this.open(this.program, frame);
    this.drawPatches(this.program, patches, knocked, view, 'count');
  }

  drawShadow(patches: StaticMesh[], knocked: Knocked, view: Rect, eye: ArrayLike<number>, frame: Opening & { time: number; cheer: number; night: number }, setUniforms: (program: Program) => void) {
    setUniforms(this.shadow.use());
    this.shadow.f('uTime', frame.time).f('uCheer', frame.cheer).f('uNight', frame.night).f3('uEye', eye).i('uGrain', 0);
    this.open(this.shadow, frame);
    this.drawPatches(this.shadow, patches, knocked, view, 'casting');
  }
}
