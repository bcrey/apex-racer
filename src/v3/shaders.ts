// GLSL shared by every V3 surface. One lighting model for the whole world:
// flat inks, a hard sun, violet shade, and crayon grain where they meet.

import { INK, rgb } from './look';

const glsl = (name: keyof typeof INK) => `vec3(${rgb(INK[name]).map((v) => v.toFixed(4)).join(', ')})`;

export const PRECISION = `
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

/** Height range the shadow map can hold, in world units. */
export const SHADOW_FLOOR = 32;
export const SHADOW_RANGE = 512;

/** The paper the title is printed on: how much of its grain there is to a CSS pixel. */
export const PAPER = 0.0019;

/**
 * Crayon grain. In the race it is printed on the world and goes along with it. The title is a still,
 * so there it is the grain of the paper: as fine on what is close by as on what is far away.
 */
export const CRAYON = `
uniform sampler2D uGrain;
uniform float uPaper;         // how far one pixel is on that paper, 0 in the race
vec4 crayon(vec2 onWorld) { return texture(uGrain, uPaper > 0.0 ? gl_FragCoord.xy * uPaper : onWorld); }
`;

/** The ink of the air at the horizon: the lowest of the sky, and what everything far off fades into. */
export const MIST = `
vec3 mist() {
  vec3 low = mix(mix(${glsl('cream')}, ${glsl('sand')}, 0.55), vec3(0.42, 0.40, 0.64), uNight);
  return mix(low, ${glsl('coral')}, uNight * (1.0 - uNight) * 3.2);
}
`;

/** No more houses than this are torn open at a time. */
export const ROOFS = 5;

/**
 * A house is too solid to thin out into dots. Over a car that one would hide, the poster itself is torn open, down to the bare paper.
 * The tear runs straight from one kink to the next, as in a heavy paper, and never leaves an island.
 */
export const TEAR = `
uniform vec3 uFade;           // the car that must stay visible: x, y, radius
uniform float uTear;          // how wide the hole over it is, 0 without one
uniform int uRoofs;           // the houses it goes through
uniform vec4 uRoofAt[${ROOFS}];      // the middle of each, the height of its floor and that of its roof
uniform vec4 uRoof[${ROOFS}];        // half its size, and which way it stands
/** Heights at random, and flat facets between them. */
float facet(vec2 p) {
  p += (p.x + p.y) * 0.3660254;
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  float a = texelFetch(uGrain, i & 255, 0).a, b = texelFetch(uGrain, (i + (f.x > f.y ? ivec2(1, 0) : ivec2(0, 1))) & 255, 0).a, c = texelFetch(uGrain, (i + 1) & 255, 0).a;
  return a * (1.0 - max(f.x, f.y)) + b * abs(f.x - f.y) + c * min(f.x, f.y);
}
/** Below 0 the paper is gone. \`under\` is the spot on the ground that a point of the house hides. */
float tear(vec2 under) {
  return length(under - uFade.xy) + (facet(under / 28.0) - 0.5) * 17.0 + (facet(under / 12.0 + 5.5) - 0.5) * 3.0 - uTear;
}
/** How far outside the walls of the nearest one, and how high its floor and its roof are. */
vec3 house(vec2 p) {
  vec3 near = vec3(1000.0, 0.0, 0.0);
  for (int i = 0; i < uRoofs; i++) {
    vec4 at = uRoofAt[i], roof = uRoof[i];
    vec2 off = abs(mat2(roof.z, -roof.w, roof.w, roof.z) * (p - at.xy)) - roof.xy;
    float outside = max(off.x, off.y);
    if (outside < near.x) near = vec3(outside, at.zw);
  }
  return near;
}
`;

export const LIGHTING = `
${CRAYON}
uniform vec3 uSun;
uniform vec2 uShear;          // how far a shadow slides per unit of height
uniform vec4 uShadowRect;     // min corner, 1 / size
uniform sampler2DShadow uShadowMap;
uniform sampler2D uLightMap;
uniform vec4 uLightRect;
uniform float uLampsOn;
uniform vec3 uInkLit;
uniform vec3 uInkHalf;
uniform vec3 uInkShade;
uniform vec3 uInkShadow;
uniform float uNight;
uniform float uTime;
uniform vec3 uEye;
uniform vec2 uHaze;           // how much there is of it, 0 looking down, and how far away nothing else is left
${MIST}
/** Whatever is far off fades into the air. */
float hazeAt(vec2 p) { return uHaze.x == 0.0 ? 0.0 : uHaze.x * smoothstep(0.16, 0.94, length(p - uEye.xy) / uHaze.y); }
vec3 hazed(vec3 color, vec3 p) { return uHaze.x == 0.0 ? color : mix(color, mist(), hazeAt(p.xy)); }
/** Shadows and lamps are only worked out for the land nearby. When there is more to see, this goes from 1 to 0 at the end of that. */
float charted(vec2 at) {
  if (uHaze.x == 0.0) return 1.0;
  vec2 off = abs(at - 0.5);
  return smoothstep(0.495, 0.44, max(off.x, off.y));
}

/** 1 in the sun, 0 in shadow. The shadow map is laid flat on the ground. Moonlight casts a softer shadow. */
float sunlight(vec3 p, float rough) {
  vec2 q = p.xy - uShear * p.z;
  q += (texture(uGrain, q * 0.0085).rg - 0.5) * rough;
  vec3 at = vec3((q - uShadowRect.xy) * uShadowRect.zw, 1.0 - (p.z + 1.1 + ${SHADOW_FLOOR.toFixed(1)}) / ${SHADOW_RANGE.toFixed(1)});
  vec2 e = uShadowRect.zw * (0.55 + 0.45 * uNight);
  float s = texture(uShadowMap, at + vec3(e.x, e.y, 0.0)) + texture(uShadowMap, at + vec3(-e.x, e.y, 0.0))
    + texture(uShadowMap, at + vec3(e.x, -e.y, 0.0)) + texture(uShadowMap, at + vec3(-e.x, -e.y, 0.0));
  return mix(1.0, s * 0.25, charted(at.xy));
}

/** The moon's shadows are thin as well. This comes last, once their edges are cut: before that, the grain would eat holes in them. */
float moonlit(float sun) { return mix(sun, 1.0, 0.24 * uNight); }

/** Lamps, beams and glows falling on a point, printed in steps like everything else. The edges between those are this rough and this soft. */
vec3 lampsIn(vec3 p, vec3 n, float most, float rough, float soft) {
  if (uLampsOn == 0.0) return vec3(0.0);
  vec2 at = (p.xy + n.xy * 6.0 - uLightRect.xy) * uLightRect.zw;
  vec4 l = texture(uLightMap, at) * charted(at);
  float top = max(l.r, max(l.g, l.b));
  if (top < 0.003) return vec3(0.0);
  // Ink can only get so bright: strong light fills the tone, it does not bleach it
  float tone = 1.0 - exp(-top * 1.25);
  float steps = tone * most + rough;
  float stepped = (floor(steps) + smoothstep(0.5 - soft, 0.5 + soft, fract(steps))) / most;
  // Alpha is the share that comes from low lamps, which cannot reach high up
  float low = clamp(l.a / top, 0.0, 1.0);
  return l.rgb / top * mix(tone, stepped, 0.85) * mix(1.0, exp(-max(0.0, p.z - 8.0) * 0.022), low);
}
vec3 lamps(vec3 p, vec3 n) {
  if (uLampsOn == 0.0) return vec3(0.0);
  return lampsIn(p, n, 5.0, (texture(uGrain, p.xy * 0.0117 + p.z * 0.007).r - 0.5) * 0.34, 0.14);
}

/** Lamplight on flat ground. By day shade is printed last, so it stays violet there too; at night a lamp puts the moon's shadows out. */
vec3 lampsOnGround(vec3 p, float sun) {
  return lamps(p, vec3(0.0)) * mix(vec3(0.60, 0.53, 0.82), vec3(1.0), max(sun, uNight));
}

/**
 * Prints a surface: sunlit ink, half tone and shade, with grain eating into
 * the borders between them. grain is -0.5..0.5, open is 0 in deep corners.
 */
vec3 printInk(vec3 base, vec3 n, float sun, float grain, float open) {
  float facing = dot(n, uSun);
  float lit = smoothstep(0.0, 0.09, facing + grain * 0.16) * sun;
  float full = smoothstep(0.26, 0.36, facing + grain * 0.30);
  vec3 shade = uInkShade * (0.90 + 0.14 * n.z);
  vec3 ink = mix(shade, mix(uInkHalf, uInkLit, full), lit);
  ink *= mix(uInkShade * 0.5 + 0.42, vec3(1.0), smoothstep(0.15, 0.85, open + grain * 0.35));
  return base * ink;
}

/**
 * The same for flat ground. A shadow is an ink of its own there, so it stays one colour from the grass
 * to the road, and level ground turns with the light all at once instead of breaking into patches.
 */
vec3 printGround(vec3 base, float sun) {
  // By moonlight the eye loses reds and yellows first: grass goes blue-green, not grey
  base = mix(base, dot(base, vec3(0.2, 0.5, 0.3)) * vec3(0.66, 1.08, 1.28), 0.22 * uNight);
  vec3 lit = mix(uInkHalf, uInkLit, smoothstep(0.10, 0.50, uSun.z));
  return mix(base * mix(uInkShade * 1.04, lit, sun), uInkShadow, 0.42 * (1.0 - sun));
}
`;

export const FULLSCREEN_VERTEX = `
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** Shadow pass: slide each point down the sun's direction onto the ground, keep the highest. */
export const SHADOW_POSITION = `
uniform vec2 uShear;
uniform vec4 uShadowRect;
vec4 shadowPosition(vec3 p) {
  vec2 q = (p.xy - uShear * p.z - uShadowRect.xy) * uShadowRect.zw;
  return vec4(q * 2.0 - 1.0, (1.0 - (p.z + ${SHADOW_FLOOR.toFixed(1)}) / ${SHADOW_RANGE.toFixed(1)}) * 2.0 - 1.0, 1.0);
}
`;

export const SHADOW_FRAGMENT = `
precision mediump float;
void main() {}
`;
