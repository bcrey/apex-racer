// Where the camera stands. It leans into what is coming up, never does
// anything sudden, and keeps at least as much road in view as V2 does.
import { easeForFrame } from '../physics';
import { trackPoints } from '../track';
import { Camera, type CameraView } from './camera';

export const RACE_TILT = 0.55;
const ZOOM_AT_REST = 1.75;
const ZOOM_AT_SPEED = 1.28;
const TOP_SPEED = 19.4;

/** Length of the lap up to each waypoint, to find the road a given distance ahead. */
const LENGTHS = trackPoints.reduce<number[]>((sum, p, i) => {
  sum.push(i === 0 ? 0 : sum[i - 1] + Math.hypot(p.x - trackPoints[i - 1].x, p.y - trackPoints[i - 1].y));
  return sum;
}, []);
const LAP_LENGTH = LENGTHS[LENGTHS.length - 1];

/** How far round the lap a point is, and how far off the middle of the road. */
export function lapPosition(x: number, y: number) {
  let best = Infinity, at = 0;
  for (let i = 0; i + 1 < trackPoints.length; i++) {
    const a = trackPoints[i], b = trackPoints[i + 1];
    const length = LENGTHS[i + 1] - LENGTHS[i];
    const t = Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (length * length)));
    const d = Math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t);
    if (d < best) { best = d; at = LENGTHS[i] + length * t; }
  }
  return { at, off: best };
}

export function pointOnLap(at: number) {
  const s = ((at % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH;
  let i = 0;
  while (i + 2 < LENGTHS.length && LENGTHS[i + 1] < s) i++;
  const t = (s - LENGTHS[i]) / (LENGTHS[i + 1] - LENGTHS[i]);
  const a = trackPoints[i], b = trackPoints[i + 1];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export type Subject = { x: number; y: number; z: number; vx: number; vy: number; angle: number };

/** How much of a jump the camera goes along with, per unit of height: enough to keep the car on a small screen, not all of it, or it would not seem to rise. */
const RISE = Math.tan(RACE_TILT) * 0.62;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

export class Director {
  readonly view: CameraView = { x: 0, y: 0, tilt: RACE_TILT, zoom: 1.4, roll: 0 };
  private x = 0;
  private y = 0;
  private zoom = 1.4;
  private lookX = 0;
  private lookY = 0;
  private roll = 0;
  private rumble = 0;
  private kick = 0;
  private kickSpeed = 0;
  private rise = 0;
  private settled = false;
  /** For working out where to stand so that something lands at a given place on screen. */
  private readonly aim = new Camera();

  /** Jump straight to the car next frame instead of gliding there. */
  cut() {
    this.settled = false;
    this.kick = this.kickSpeed = 0;
  }

  /** A knock from below: a landing. `strength` 0 to 1. */
  thump(strength: number) {
    this.kickSpeed += Math.min(1, strength * 5) * 1.5 + strength * 4;
  }

  /**
   * The title: strolls along with a car that is in no hurry, leaning in and out
   * as it goes. `at` is where on screen to keep the car, in CSS pixels.
   */
  stroll(car: { x: number; y: number }, frame: { time: number; width: number; height: number; at: { x: number; y: number }; zoom: number }) {
    const { view } = this;
    view.tilt = 0.93 + 0.09 * Math.sin(frame.time * 0.07);
    view.zoom = frame.zoom * (1 + 0.07 * Math.sin(frame.time * 0.05 + 1));
    view.x = view.y = view.roll = 0;
    this.aim.set(view, frame.width, frame.height);
    const seen = this.aim.unproject(frame.at.x, frame.at.y);
    view.x = car.x - seen.x;
    view.y = car.y - seen.y;
    return view;
  }

  /**
   * `intro` runs from 1 at the start of the countdown to 0 at GO. `kerb` is
   * 0 to 1, `slip` is how sideways the car is, in radians. `drift` is how well
   * a slide is going, and `bravo` falls from 1 once a great one is finished.
   * `calm` is for people who asked for less motion: it follows, and that is all.
   */
  update(car: Subject, frame: { ms: number; time: number; width: number; height: number; viewportScale: number; intro: number; kerb: number; slip: number; drift: number; bravo: number; circuit: boolean; calm: boolean }) {
    const { ms, width, height, viewportScale } = frame;
    const lively = frame.calm ? 0 : 1;
    const speed = Math.hypot(car.vx, car.vy);
    const pace = Math.min(1, speed / TOP_SPEED);
    // Large monitors get a slightly closer look rather than a smaller car
    const big = clamp(Math.min(width / 1500, height / 900), 1, 1.3);
    const pullBack = 1 - Math.min(0.2, car.z / 900);
    // Moves in on a good slide, and lets go when the car drives out of it
    const closeness = 1 + (0.055 * smooth(clamp(frame.drift, 0, 1)) - 0.05 * frame.bravo) * lively;
    const targetZoom = (ZOOM_AT_REST + (ZOOM_AT_SPEED - ZOOM_AT_REST) * pace) * viewportScale * big * pullBack * closeness;

    // Lead the car along its path, but never push it to the edge of a narrow screen
    const leadX = clamp(car.vx * 15, -(width / this.zoom) * 0.35, (width / this.zoom) * 0.35);
    const leadY = clamp(car.vy * 15, -(height / this.zoom) * 0.27, (height / this.zoom) * 0.30);
    // And look round the next corner
    let bendX = 0, bendY = 0;
    if (frame.circuit && pace > 0.15) {
      const here = lapPosition(car.x, car.y);
      const ahead = pointOnLap(here.at + 180 + speed * 26);
      const straight = pointOnLap(here.at + 20);
      const now = pointOnLap(here.at);
      const dx = straight.x - now.x, dy = straight.y - now.y;
      const l = Math.hypot(dx, dy) || 1;
      const side = ((ahead.x - now.x) * -dy + (ahead.y - now.y) * dx) / l;
      const lean = clamp(side * 0.32, -95, 95) * pace;
      bendX = (-dy / l) * lean;
      bendY = (dx / l) * lean;
    }
    const lookEase = easeForFrame(0.045, ms);
    this.lookX += (bendX - this.lookX) * lookEase;
    this.lookY += (bendY - this.lookY) * lookEase;

    const ease = this.settled ? easeForFrame(0.1, ms) : 1;
    this.x += (car.x + leadX - this.x) * ease;
    this.y += (car.y + leadY - this.y) * ease;
    this.zoom += (targetZoom - this.zoom) * (this.settled ? easeForFrame(0.05, ms) : 1);
    this.roll += (clamp(frame.slip * 0.02, -0.011, 0.011) * pace * (1 + frame.drift * 0.7) * lively - this.roll) * easeForFrame(0.06, ms);

    // Shake: a fine buzz over kerbs, one soft bounce on landing
    this.rumble += (frame.kerb * pace * lively - this.rumble) * easeForFrame(0.25, ms);
    if (frame.calm) this.kick = this.kickSpeed = 0;
    const steps = ms / (1000 / 60);
    this.kickSpeed += (-this.kick * 0.09 - this.kickSpeed * 0.2) * Math.min(2, steps);
    this.kick += this.kickSpeed * Math.min(2, steps);
    const t = frame.time;
    const shakeX = Math.sin(t * 71) * this.rumble * 0.9;
    const shakeY = Math.sin(t * 83 + 1) * this.rumble * 0.9 + this.kick;

    // Something up high is drawn further up the screen than the ground below it
    this.rise += (car.z * RISE - this.rise) * (this.settled ? easeForFrame(0.34, ms) : 1);

    // On the grid the camera starts low over the car's shoulder and cranes up
    const intro = smooth(clamp(frame.intro, 0, 1));
    const view = this.view;
    view.x = lerpTo(this.x + this.lookX, car.x + 6, intro) + shakeX;
    view.y = lerpTo(this.y + this.lookY - this.rise, car.y - 12, intro) + shakeY;
    view.zoom = Math.exp(lerpTo(Math.log(this.zoom), Math.log(5.2 * viewportScale), intro)) * (1 + this.kick * 0.002);
    view.tilt = lerpTo(RACE_TILT, 1.02, intro);
    view.roll = this.roll * (1 - intro);
    this.settled = true;
    return view;
  }
}

function lerpTo(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
