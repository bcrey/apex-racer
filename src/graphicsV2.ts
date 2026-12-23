// "V2" renderer. The classic look stays in App.tsx untouched; everything here
// draws in world coordinates unless the function name says otherwise.
import { shade } from './color';
import { heightScale, type Ramp } from './stuntPark';
import {
  getGridSlotPosition,
  HALF_TRACK_WIDTH,
  START_FINISH_X,
  START_FINISH_Y,
  TRACK_WIDTH,
  traceTrack,
  trackPoints,
  type Point,
} from './track';

export type GraphicsMode = 'classic' | 'v2' | 'v3';

export type SkidMark = { x: number; y: number; life: number; side: 0 | 1; streak: number; surface?: 'grass' };

// Clippings and clods kicked up by the rear wheels off track. `z` is height
// above the ground, so a bit arcs up, falls, and lies on the grass to fade.
export type GrassParticle = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotation: number;
  spin: number;
  life: number;
  length: number;
  color: string;
  clod: boolean;
};

export type SmokeParticle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number };

export type MinimapCar = { x: number; y: number; color: string };

// Base zoom, easing out a little as speed rises so you can see further ahead.
export const V2_ZOOM = 1.5;
export const V2_ZOOM_AT_SPEED = 1.15;

/** Small screens zoom out so the road ahead stays in view. */
export function getViewportZoomScale(width: number, height: number) {
  return Math.min(1, Math.max(0.55, Math.min(width, height) / 820));
}

export const V2_TOP_SPEED = 19;

// The car's footprint, shared by the body shadow and the headlight occluders
export const CAR_HALF_LENGTH = 24;
export const CAR_HALF_WIDTH = 14;

const GRASS_LIGHT = '#1d8243';
const GRASS_DARK = '#18733a';
const GRASS_TUFT = '#135f2f';
const GRASS_STRIPE = 180;
const KERB_WIDTH = 22;
const EDGE_INSET = 14;
const PAINTED_GRID_SLOTS = 6;

let asphaltPattern: CanvasPattern | null = null;

function getAsphaltPattern(ctx: CanvasRenderingContext2D) {
  if (asphaltPattern) return asphaltPattern;

  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const t = tile.getContext('2d')!;
  t.fillStyle = '#34363c';
  t.fillRect(0, 0, 256, 256);

  // Deterministic speckle so the surface does not shimmer between reloads
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 2600; i++) {
    const light = rand() > 0.5;
    t.fillStyle = light ? `rgba(255,255,255,${0.03 + rand() * 0.05})` : `rgba(0,0,0,${0.08 + rand() * 0.12})`;
    const size = 1 + rand() * 2.5;
    t.fillRect(rand() * 256, rand() * 256, size, size);
  }

  asphaltPattern = ctx.createPattern(tile, 'repeat');
  return asphaltPattern;
}

/** Mowed grass stripes and tufts covering the visible world rectangle. */
export function drawGrassV2(ctx: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number) {
  const first = Math.floor(left / GRASS_STRIPE);
  for (let i = first; i * GRASS_STRIPE < right; i++) {
    ctx.fillStyle = i % 2 === 0 ? GRASS_LIGHT : GRASS_DARK;
    ctx.fillRect(i * GRASS_STRIPE, top, GRASS_STRIPE, bottom - top);
  }

  // All tufts in one path, one fill
  ctx.fillStyle = GRASS_TUFT;
  ctx.beginPath();
  const spacing = 110;
  for (let x = Math.floor(left / spacing) * spacing; x < right + spacing; x += spacing) {
    for (let y = Math.floor(top / spacing) * spacing; y < bottom + spacing; y += spacing) {
      const tx = x + Math.sin(x * 12.345 + y * 67.89) * 40;
      const ty = y + Math.cos(x * 98.76 + y * 54.321) * 40;
      ctx.moveTo(tx + 7, ty);
      ctx.ellipse(tx, ty, 7, 4, (x + y) * 0.01, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

/** Kerbs, textured asphalt, edge lines, start/finish and grid boxes. */
export function drawTrackV2(ctx: CanvasRenderingContext2D) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Worn verge
  traceTrack(ctx);
  ctx.lineWidth = TRACK_WIDTH + KERB_WIDTH * 2 + 50;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.stroke();

  // Red and white kerbs
  ctx.lineWidth = TRACK_WIDTH + KERB_WIDTH * 2;
  ctx.strokeStyle = '#dc2626';
  ctx.stroke();
  // Butt caps, or each dash's round cap would paint over the gaps
  ctx.lineCap = 'butt';
  ctx.setLineDash([40, 40]);
  ctx.strokeStyle = '#f1f5f9';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = 'round';

  // Asphalt, then white edge lines painted just inside the kerbs
  ctx.lineWidth = TRACK_WIDTH;
  ctx.strokeStyle = getAsphaltPattern(ctx) ?? '#34363c';
  ctx.stroke();
  ctx.lineWidth = TRACK_WIDTH - EDGE_INSET * 2;
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.stroke();
  ctx.lineWidth = TRACK_WIDTH - EDGE_INSET * 2 - 12;
  ctx.strokeStyle = getAsphaltPattern(ctx) ?? '#34363c';
  ctx.stroke();

  // Start/finish: three-column checker across the track
  const square = 16;
  const half = HALF_TRACK_WIDTH - EDGE_INSET - 6;
  ctx.save();
  ctx.translate(START_FINISH_X, START_FINISH_Y);
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row * square < half * 2; row++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(-square * 1.5 + col * square, -half + row * square, square, Math.min(square, half * 2 - row * square));
    }
  }
  ctx.restore();

  // Painted grid boxes where cars line up
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let slot = 0; slot < PAINTED_GRID_SLOTS; slot++) {
    const { x, y } = getGridSlotPosition(slot);
    ctx.moveTo(x + 30, y - 22);
    ctx.lineTo(x + 38, y - 22);
    ctx.lineTo(x + 38, y + 22);
    ctx.lineTo(x + 30, y + 22);
  }
  ctx.stroke();
}

/** Continuous rubber lines (or churned ruts on grass) instead of dotted circles. */
export function drawSkidMarksV2(ctx: CanvasRenderingContext2D, marks: SkidMark[]) {
  ctx.lineCap = 'round';
  const last: (SkidMark | undefined)[] = [undefined, undefined];
  for (const mark of marks) {
    const prev = last[mark.side];
    if (prev && prev.streak === mark.streak) {
      const grass = mark.surface === 'grass';
      ctx.lineWidth = grass ? 7 : 6;
      ctx.strokeStyle = grass ? `rgba(20, 58, 24, ${mark.life * 0.4})` : `rgba(10, 10, 12, ${mark.life * 0.45})`;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(mark.x, mark.y);
      ctx.stroke();
    }
    last[mark.side] = mark;
  }
}

export function spawnSmoke(particles: SmokeParticle[], x: number, y: number, vx: number, vy: number) {
  if (particles.length > 160) return;
  const maxLife = 34 + Math.random() * 20;
  particles.push({
    x: x + (Math.random() - 0.5) * 8,
    y: y + (Math.random() - 0.5) * 8,
    vx: vx * 0.25 + (Math.random() - 0.5) * 0.8,
    vy: vy * 0.25 + (Math.random() - 0.5) * 0.8,
    life: maxLife,
    maxLife,
    size: 8 + Math.random() * 6,
  });
}

export function updateSmoke(particles: SmokeParticle[]) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.95;
    p.vy *= 0.95;
    p.life -= 1;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

// One soft puff, drawn once and stamped per particle
let puffSprite: HTMLCanvasElement | null = null;

function getPuffSprite() {
  if (puffSprite) return puffSprite;
  const size = 64;
  puffSprite = document.createElement('canvas');
  puffSprite.width = size;
  puffSprite.height = size;
  const ctx = puffSprite.getContext('2d')!;
  const puff = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  puff.addColorStop(0, 'rgba(226, 232, 240, 1)');
  puff.addColorStop(1, 'rgba(226, 232, 240, 0)');
  ctx.fillStyle = puff;
  ctx.fillRect(0, 0, size, size);
  return puffSprite;
}

export function drawSmoke(ctx: CanvasRenderingContext2D, particles: SmokeParticle[]) {
  const sprite = getPuffSprite();
  ctx.save();
  for (const p of particles) {
    const age = 1 - p.life / p.maxLife;
    const radius = p.size * (1 + age * 2.2);
    ctx.globalAlpha = (1 - age) * 0.22;
    ctx.drawImage(sprite, p.x - radius, p.y - radius, radius * 2, radius * 2);
  }
  ctx.restore();
}

const GRASS_BITS = ['#4ade80', '#22c55e', '#16a34a', '#86efac', '#15803d'];
const DIRT_BITS = ['#78350f', '#92400e', '#57301a'];
const GRASS_GRAVITY = 0.28;

/** Throws clippings back and out from a rear wheel. `speed` is the car's ground speed. */
export function spawnGrass(
  particles: GrassParticle[],
  x: number,
  y: number,
  carVx: number,
  carVy: number,
  forwardX: number,
  forwardY: number,
  speed: number,
) {
  if (particles.length > 260) return;
  const count = Math.min(4, Math.ceil(speed / 4));
  for (let i = 0; i < count; i++) {
    const clod = Math.random() < 0.18;
    const kick = 1 + Math.random() * 2.5;
    const spread = (Math.random() - 0.5) * 3;
    particles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      z: 2,
      vx: carVx * 0.35 - forwardX * kick - forwardY * spread,
      vy: carVy * 0.35 - forwardY * kick + forwardX * spread,
      vz: 2 + Math.random() * (1.5 + speed * 0.12),
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.6,
      life: 50 + Math.random() * 30,
      length: clod ? 0.625 + Math.random() * 0.5 : 2 + Math.random() * 2,
      color: clod
        ? DIRT_BITS[Math.floor(Math.random() * DIRT_BITS.length)]
        : GRASS_BITS[Math.floor(Math.random() * GRASS_BITS.length)],
      clod,
    });
  }
}

export function updateGrass(particles: GrassParticle[]) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= 1;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    if (p.z > 0 || p.vz > 0) {
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
      p.vz -= GRASS_GRAVITY;
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.rotation += p.spin;
      if (p.z <= 0) {
        p.z = 0;
        p.vz = 0;
      }
    }
  }
}

export function drawGrass(ctx: CanvasRenderingContext2D, particles: GrassParticle[]) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 1;
  for (const p of particles) {
    const alpha = Math.min(1, p.life / 20);
    const y = p.y - p.z;

    // Shadow on the ground shrinks as the bit rises
    if (p.z > 0) {
      ctx.globalAlpha = 0.25 * alpha;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.length * 0.4 - p.z * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = alpha;
    ctx.beginPath();
    if (p.clod) {
      ctx.fillStyle = p.color;
      ctx.arc(p.x, y, p.length, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const dx = Math.cos(p.rotation) * p.length / 2;
      const dy = Math.sin(p.rotation) * p.length / 2;
      ctx.strokeStyle = p.color;
      ctx.moveTo(p.x - dx, y - dy);
      ctx.lineTo(p.x + dx, y + dy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const TYRES = [[16, -12, true], [16, 12, true], [-10, -12, false], [-10, 12, false]] as const;

// Gradients are in car-local coordinates, so each one is built once and reused
const bodyGradients = new Map<string, CanvasGradient>();
const bloomGradients = new Map<number, CanvasGradient>();
let glassGradient: CanvasGradient | null = null;

function getBodyGradient(ctx: CanvasRenderingContext2D, color: string) {
  let body = bodyGradients.get(color);
  if (!body) {
    body = ctx.createLinearGradient(0, -11, 0, 11);
    body.addColorStop(0, shade(color, 0.35));
    body.addColorStop(0.45, color);
    body.addColorStop(1, shade(color, -0.45));
    bodyGradients.set(color, body);
  }
  return body;
}

function getGlassGradient(ctx: CanvasRenderingContext2D) {
  if (!glassGradient) {
    glassGradient = ctx.createLinearGradient(-8, -7, 10, 7);
    glassGradient.addColorStop(0, '#1e3a5f');
    glassGradient.addColorStop(0.5, '#0b1220');
    glassGradient.addColorStop(1, '#020617');
  }
  return glassGradient;
}

/** Lamp bloom centred on the origin; draw it translated to each lamp. */
function getBloomGradient(ctx: CanvasRenderingContext2D, strength: number) {
  let bloom = bloomGradients.get(strength);
  if (!bloom) {
    bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, 9);
    bloom.addColorStop(0, `rgba(255, 244, 214, ${0.4 * strength})`);
    bloom.addColorStop(1, 'rgba(255, 244, 214, 0)');
    bloomGradients.set(strength, bloom);
  }
  return bloom;
}

/**
 * Car painted in the driver's colour, with a light-source shadow, steering
 * front wheels and brake lights. Same 48x28 footprint as the classic car.
 */
export function drawCarV2(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  color: string,
  options: { steer?: number; braking?: boolean; lights?: number; height?: number } = {},
) {
  const steer = options.steer ?? 0;
  const height = options.height ?? 0;

  // Shadow is cast down and to the right no matter which way the car faces;
  // a car in the air throws it further away and fainter
  ctx.save();
  ctx.translate(x + 5 + height * 0.55, y + 7 + height * 0.75);
  ctx.rotate(angle);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.32 * Math.max(0.4, 1 - height / 320)})`;
  ctx.beginPath();
  ctx.roundRect(-CAR_HALF_LENGTH, -CAR_HALF_WIDTH, CAR_HALF_LENGTH * 2, CAR_HALF_WIDTH * 2, 9);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (height > 0) {
    const scale = heightScale(height);
    ctx.scale(scale, scale);
  }

  // Tyres (fronts turn with steering input)
  ctx.fillStyle = '#0b0f19';
  for (const [tx, ty, turn] of TYRES) {
    ctx.save();
    ctx.translate(tx, ty);
    if (turn) ctx.rotate(steer * 0.4);
    ctx.beginPath();
    ctx.roundRect(-6, -3, 12, 6, 2);
    ctx.fill();
    ctx.restore();
  }

  // Body with a top-lit gradient
  ctx.fillStyle = getBodyGradient(ctx, color);
  ctx.beginPath();
  ctx.moveTo(-21, -11);
  ctx.lineTo(12, -11);
  ctx.quadraticCurveTo(24, -10, 24, 0);
  ctx.quadraticCurveTo(24, 10, 12, 11);
  ctx.lineTo(-21, 11);
  ctx.quadraticCurveTo(-23, 11, -23, 9);
  ctx.lineTo(-23, -9);
  ctx.quadraticCurveTo(-23, -11, -21, -11);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Twin racing stripes
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.fillRect(-20, -3.5, 42, 2.5);
  ctx.fillRect(-20, 1, 42, 2.5);

  // Canopy with a glass highlight
  ctx.fillStyle = getGlassGradient(ctx);
  ctx.beginPath();
  ctx.roundRect(-9, -7.5, 20, 15, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.beginPath();
  ctx.moveTo(5, -6);
  ctx.lineTo(10.5, -4.5);
  ctx.lineTo(10.5, 4.5);
  ctx.lineTo(5, 6);
  ctx.closePath();
  ctx.fill();

  // Rear wing with colour-matched end plates
  ctx.fillStyle = '#0b1220';
  ctx.beginPath();
  ctx.roundRect(-26, -12, 5, 24, 1.5);
  ctx.fill();
  ctx.fillStyle = shade(color, -0.2);
  ctx.fillRect(-26, -13, 5, 3);
  ctx.fillRect(-26, 10, 5, 3);

  // Headlights, with a bloom around each lamp when they are on
  if (options.lights) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = getBloomGradient(ctx, options.lights);
    for (const ly of [-6.5, 6.5]) {
      ctx.translate(21, ly);
      ctx.fillRect(-9, -9, 18, 18);
      ctx.translate(-21, -ly);
    }
    ctx.restore();
  }
  ctx.fillStyle = options.lights ? '#fffbeb' : '#fef9c3';
  ctx.beginPath();
  ctx.ellipse(20.5, -6.5, 2, 2.6, 0.3, 0, Math.PI * 2);
  ctx.ellipse(20.5, 6.5, 2, 2.6, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Tail lights flare under braking (an additive halo, not shadowBlur,
  // which costs a blur pass per fill)
  const braking = options.braking ?? false;
  ctx.fillStyle = braking ? '#ff4d4d' : '#b91c1c';
  ctx.fillRect(-23, -9, 2.5, 5);
  ctx.fillRect(-23, 4, 2.5, 5);
  if (braking) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.beginPath();
    ctx.roundRect(-27, -11, 8, 9, 3);
    ctx.roundRect(-27, 2, 8, 9, 3);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}

// Headlight beam sprite, lamp at the left-middle, pointing +x. Rendered once
// per pixel so the cone has a soft edge, a hot spot and a long falloff instead
// of a flat transparent wedge.
const BEAM_LENGTH = 300;
const BEAM_HALF_WIDTH = 150;
const BEAM_SPRITE_SCALE = 2;
let beamSprite: HTMLCanvasElement | null = null;

function getBeamSprite() {
  if (beamSprite) return beamSprite;

  const w = BEAM_LENGTH * BEAM_SPRITE_SCALE;
  const h = BEAM_HALF_WIDTH * 2 * BEAM_SPRITE_SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  const halfAngle = (26 * Math.PI) / 180;
  const smooth = (t: number) => t * t * (3 - 2 * t);

  // Only visit pixels inside the cone; the rest stay transparent
  const tanHalf = Math.tan(halfAngle);
  for (let px = 1; px < w; px++) {
    const spread = Math.ceil(px * tanHalf);
    for (let py = Math.max(0, h / 2 - spread); py < Math.min(h, h / 2 + spread); py++) {
      const x = px / BEAM_SPRITE_SCALE;
      const y = (py - h / 2) / BEAM_SPRITE_SCALE;
      const r = Math.hypot(x, y);
      if (r < 1 || x <= 0) continue;

      // Angular falloff: bright core, feathered edge
      const theta = Math.abs(Math.atan2(y, x)) / halfAngle;
      if (theta >= 1) continue;
      const angular = smooth(1 - theta);

      // Distance: quick fade-in off the lens, long tail to nothing
      const d = r / BEAM_LENGTH;
      if (d >= 1) continue;
      const tail = (1 - d) ** 1.8;
      const fadeIn = smooth(Math.min(1, r / 24));
      // Where the beam hits the road, a slightly brighter pool
      const pool = Math.exp(-(((d - 0.32) / 0.18) ** 2)) * 0.45;
      const intensity = Math.min(1, angular * fadeIn * (tail + pool * angular));

      // Warm white in the core, cooler toward the edges
      const i = (py * w + px) * 4;
      image.data[i] = 255;
      image.data[i + 1] = Math.round(236 + 12 * (1 - theta));
      image.data[i + 2] = Math.round(200 + 30 * theta);
      image.data[i + 3] = Math.round(intensity * 125);
    }
  }

  ctx.putImageData(image, 0, 0);
  beamSprite = canvas;
  return beamSprite;
}

/** How far from a car its headlights can reach, for culling. */
export const HEADLIGHT_REACH = BEAM_LENGTH + CAR_HALF_LENGTH * 2;

/** Builds the beam sprite ahead of time so the first lit frame does not stall. */
export function prepareHeadlights() {
  getBeamSprite();
}

const LAMP_OFFSETS = [[-6.5, -0.09], [6.5, 0.09]] as const;
const LAMP_FORWARD = 21;
const CORNER_SIGNS = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
// Each lamp removes this much light behind an occluder; where both lamps are
// blocked the shadow is darkest, where only one is you get a soft penumbra.
const SHADOW_PER_LAMP = 0.55;

export type LightSource = { id: string; x: number; y: number; angle: number; strength: number };
export type Occluder = { id: string; x: number; y: number; angle: number };

function lampPosition(car: { x: number; y: number; angle: number }, lateral: number) {
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  return { x: car.x + cos * LAMP_FORWARD - sin * lateral, y: car.y + sin * LAMP_FORWARD + cos * lateral };
}

function carCorners(car: Occluder) {
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  return CORNER_SIGNS.map(([fx, fy]) => ({
    x: car.x + cos * CAR_HALF_LENGTH * fx - sin * CAR_HALF_WIDTH * fy,
    y: car.y + sin * CAR_HALF_LENGTH * fx + cos * CAR_HALF_WIDTH * fy,
  }));
}

/** Knocks the shadow a car casts from one lamp out of the light layer. */
function cutShadow(ctx: CanvasRenderingContext2D, lamp: Point, occluder: Occluder) {
  const toCenter = Math.atan2(occluder.y - lamp.y, occluder.x - lamp.x);
  // Angle relative to the lamp-to-car direction, so there is no wrap-around
  const relative = (p: Point) => {
    const a = Math.atan2(p.y - lamp.y, p.x - lamp.x) - toCenter;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  const corners = carCorners(occluder);
  let min = { p: corners[0], a: relative(corners[0]) };
  let max = min;
  for (const p of corners.slice(1)) {
    const a = relative(p);
    if (a < min.a) min = { p, a };
    if (a > max.a) max = { p, a };
  }

  const reach = BEAM_LENGTH * 1.5;
  const far = (p: Point) => {
    const dx = p.x - lamp.x;
    const dy = p.y - lamp.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * reach, y: p.y + (dy / len) * reach };
  };
  const minFar = far(min.p);
  const maxFar = far(max.p);
  ctx.beginPath();
  ctx.moveTo(min.p.x, min.p.y);
  ctx.lineTo(max.p.x, max.p.y);
  ctx.lineTo(maxFar.x, maxFar.y);
  ctx.lineTo(minFar.x, minFar.y);
  ctx.closePath();
  ctx.fill();
}

/**
 * Paints every headlight into `light` (a transparent canvas already set to
 * world coordinates) and cuts out the shadows cars cast. Composite the result
 * over the scene with "screen" so lit surfaces, including other cars'
 * bodywork, brighten and shadowed ones do not.
 */
export function drawLightLayerV2(light: CanvasRenderingContext2D, sources: LightSource[], occluders: Occluder[]) {
  const sprite = getBeamSprite();

  for (const source of sources) {
    if (source.strength <= 0) continue;

    light.save();
    light.globalCompositeOperation = 'lighter';
    light.globalAlpha = source.strength;
    light.translate(source.x, source.y);
    light.rotate(source.angle);
    for (const [ly, toe] of LAMP_OFFSETS) {
      light.save();
      light.translate(LAMP_FORWARD, ly);
      light.rotate(toe);
      light.drawImage(sprite, 0, -BEAM_HALF_WIDTH, BEAM_LENGTH, BEAM_HALF_WIDTH * 2);
      light.restore();
    }
    light.restore();

    light.save();
    light.globalCompositeOperation = 'destination-out';
    light.fillStyle = `rgba(0, 0, 0, ${SHADOW_PER_LAMP})`;
    const forwardX = Math.cos(source.angle);
    const forwardY = Math.sin(source.angle);
    for (const occluder of occluders) {
      if (occluder.id === source.id) continue;
      const dx = occluder.x - source.x;
      const dy = occluder.y - source.y;
      // Only cars ahead of the lamps and within reach of the beam
      if (dx * forwardX + dy * forwardY <= 0) continue;
      if (Math.hypot(dx, dy) > HEADLIGHT_REACH) continue;
      for (const [ly] of LAMP_OFFSETS) {
        cutShadow(light, lampPosition(source, ly), occluder);
      }
    }
    light.restore();
  }
}

const MINIMAP_BOUNDS = (() => {
  const xs = trackPoints.map((p) => p.x);
  const ys = trackPoints.map((p) => p.y);
  return {
    minX: Math.min(...xs) - HALF_TRACK_WIDTH,
    maxX: Math.max(...xs) + HALF_TRACK_WIDTH,
    minY: Math.min(...ys) - HALF_TRACK_WIDTH,
    maxY: Math.max(...ys) + HALF_TRACK_WIDTH,
  };
})();

export const MINIMAP_ASPECT = (MINIMAP_BOUNDS.maxX - MINIMAP_BOUNDS.minX) / (MINIMAP_BOUNDS.maxY - MINIMAP_BOUNDS.minY);

type MinimapState = { ctx: CanvasRenderingContext2D; width: number; height: number; dpr: number; base: HTMLCanvasElement };
const minimapStates = new WeakMap<HTMLCanvasElement, MinimapState>();
const MINIMAP_PAD = 10;

function minimapScale(width: number, height: number) {
  return Math.min(
    (width - MINIMAP_PAD * 2) / (MINIMAP_BOUNDS.maxX - MINIMAP_BOUNDS.minX),
    (height - MINIMAP_PAD * 2) / (MINIMAP_BOUNDS.maxY - MINIMAP_BOUNDS.minY),
  );
}

/** The track and start tick never change, so draw them once per size. */
function drawMinimapBase(width: number, height: number, dpr: number) {
  const base = document.createElement('canvas');
  base.width = Math.round(width * dpr);
  base.height = Math.round(height * dpr);
  const ctx = base.getContext('2d')!;
  const scale = minimapScale(width, height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (MINIMAP_PAD - MINIMAP_BOUNDS.minX * scale), dpr * (MINIMAP_PAD - MINIMAP_BOUNDS.minY * scale));

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  traceTrack(ctx);
  ctx.lineWidth = Math.max(4 / scale, TRACK_WIDTH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();
  ctx.lineWidth = 1.5 / scale;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.stroke();

  const tick = Math.max(3 / scale, HALF_TRACK_WIDTH);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2 / scale;
  ctx.beginPath();
  ctx.moveTo(START_FINISH_X, START_FINISH_Y - tick);
  ctx.lineTo(START_FINISH_X, START_FINISH_Y + tick);
  ctx.stroke();
  return base;
}

/** Draws the whole circuit and every car into a small canvas of its own. */
export function drawMinimap(
  canvas: HTMLCanvasElement,
  local: MinimapCar & { angle: number },
  others: Iterable<MinimapCar>,
  ghost?: Point | null,
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0) return;
  let state = minimapStates.get(canvas);
  if (!state || state.width !== width || state.height !== height || state.dpr !== dpr) {
    const ctx = state?.ctx ?? canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    state = { ctx, width, height, dpr, base: drawMinimapBase(width, height, dpr) };
    minimapStates.set(canvas, state);
  }

  const { ctx, base } = state;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(base, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const scale = minimapScale(width, height);
  const mapX = (x: number) => MINIMAP_PAD + (x - MINIMAP_BOUNDS.minX) * scale;
  const mapY = (y: number) => MINIMAP_PAD + (y - MINIMAP_BOUNDS.minY) * scale;

  // Best-lap ghost as a hollow ring, under the real cars
  if (ghost) {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mapX(ghost.x), mapY(ghost.y), 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const car of others) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(mapX(car.x), mapY(car.y), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Local car as an arrow pointing where it is heading
  ctx.translate(mapX(local.x), mapY(local.y));
  ctx.rotate(local.angle);
  ctx.fillStyle = local.color;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -4.5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// --- Stunt Park -------------------------------------------------------------

const LOT_ROW = 700;
const STALL_DEPTH = 200;
const STALL_WIDTH = 110;

/** Endless asphalt with rows of painted parking stalls, over the visible rectangle. */
export function drawParkingLotV2(ctx: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number) {
  ctx.fillStyle = getAsphaltPattern(ctx) ?? '#34363c';
  ctx.fillRect(left, top, right - left, bottom - top);

  // Each row: stalls facing up, a back line, stalls facing down, then an aisle
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.5)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let row = Math.floor(top / LOT_ROW) * LOT_ROW; row < bottom; row += LOT_ROW) {
    ctx.moveTo(left, row + STALL_DEPTH);
    ctx.lineTo(right, row + STALL_DEPTH);
    for (let x = Math.floor(left / STALL_WIDTH) * STALL_WIDTH; x < right; x += STALL_WIDTH) {
      ctx.moveTo(x, row);
      ctx.lineTo(x, row + STALL_DEPTH * 2);
    }
  }
  ctx.stroke();

  // Faded yellow centre line down each aisle
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
  ctx.lineWidth = 5;
  ctx.setLineDash([60, 50]);
  ctx.beginPath();
  for (let row = Math.floor(top / LOT_ROW) * LOT_ROW; row < bottom; row += LOT_ROW) {
    const aisle = row + STALL_DEPTH * 2 + (LOT_ROW - STALL_DEPTH * 2) / 2;
    ctx.moveTo(left, aisle);
    ctx.lineTo(right, aisle);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawKickerV2(ctx: CanvasRenderingContext2D, ramp: Ramp) {
  const { halfLength: hl, halfWidth: hw } = ramp;
  ctx.save();
  ctx.translate(ramp.x, ramp.y);
  ctx.rotate(ramp.angle);

  // Drop shadow past the lip sells the height
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.moveTo(hl, -hw);
  ctx.lineTo(hl + 46, -hw + 18);
  ctx.lineTo(hl + 46, hw + 18);
  ctx.lineTo(hl, hw);
  ctx.closePath();
  ctx.fill();

  // Deck rises from dark at the foot to lit at the lip
  const deck = ctx.createLinearGradient(-hl, 0, hl, 0);
  deck.addColorStop(0, '#3b4150');
  deck.addColorStop(1, '#a3adbd');
  ctx.fillStyle = deck;
  ctx.fillRect(-hl, -hw, hl * 2, hw * 2);

  // Side rails
  ctx.fillStyle = '#1f2430';
  ctx.fillRect(-hl, -hw - 6, hl * 2, 8);
  ctx.fillRect(-hl, hw - 2, hl * 2, 8);

  // Chevrons pointing the way to go
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'miter';
  for (const offset of [-hl * 0.55, -hl * 0.05]) {
    ctx.beginPath();
    ctx.moveTo(offset, -hw * 0.45);
    ctx.lineTo(offset + 26, 0);
    ctx.lineTo(offset, hw * 0.45);
    ctx.stroke();
  }

  // Hazard stripes on the lip
  const lip = 18;
  ctx.save();
  ctx.beginPath();
  ctx.rect(hl - lip, -hw, lip, hw * 2);
  ctx.clip();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(hl - lip, -hw, lip, hw * 2);
  ctx.fillStyle = '#111827';
  for (let v = -hw - lip; v < hw; v += 36) {
    ctx.beginPath();
    ctx.moveTo(hl - lip, v);
    ctx.lineTo(hl, v + lip);
    ctx.lineTo(hl, v + lip + 16);
    ctx.lineTo(hl - lip, v + 16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

function drawBumpV2(ctx: CanvasRenderingContext2D, ramp: Ramp) {
  const r = ramp.halfWidth;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(ramp.x + 14, ramp.y + 18, r, r, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lit from the top left like everything else
  const mound = ctx.createRadialGradient(ramp.x - r * 0.35, ramp.y - r * 0.35, r * 0.1, ramp.x, ramp.y, r);
  mound.addColorStop(0, '#b4bcc9');
  mound.addColorStop(0.6, '#646c7b');
  mound.addColorStop(1, '#343944');
  ctx.fillStyle = mound;
  ctx.beginPath();
  ctx.arc(ramp.x, ramp.y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.lineWidth = 8;
  ctx.setLineDash([22, 18]);
  ctx.beginPath();
  ctx.arc(ramp.x, ramp.y, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawRampsV2(ctx: CanvasRenderingContext2D, ramps: Ramp[]) {
  for (const ramp of ramps) {
    if (ramp.kind === 'kicker') drawKickerV2(ctx, ramp);
    else drawBumpV2(ctx, ramp);
  }
}
