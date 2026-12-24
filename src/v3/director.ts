// Where the camera stands. It leans into what is coming up, never does
// anything sudden, and keeps at least as much road in view as V2 does.
import { easeForFrame, STEP_MS } from '../physics';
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

/** How far ahead of the car the camera looks, in units per unit of speed. */
const LEAD = 7.8;
/** It has weight of its own: it hangs back when the car leaps away, and runs on when the car brakes. */
const INERTIA = 30;
/** How far it peers round the next corner, at most, and how much further once the car is sideways. */
const PEER = 62;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Goes where it is told and comes to rest there, without ever changing speed abruptly. Times are in physics steps. */
class Glide {
  at = 0;
  speed = 0;

  to(target: number, pull: number, steps: number) {
    const off = this.at - target;
    const run = (this.speed + pull * off) * steps, fade = Math.exp(-pull * steps);
    this.speed = (this.speed - pull * run) * fade;
    this.at = target + (off + run) * fade;
    return this.at;
  }

  put(at: number) {
    this.at = at;
    this.speed = 0;
  }
}

export class Director {
  readonly view: CameraView = { x: 0, y: 0, tilt: RACE_TILT, zoom: 1.4, roll: 0 };
  /** Where the camera looks, measured from the car. */
  private readonly aheadX = new Glide();
  private readonly aheadY = new Glide();
  private readonly zoom = new Glide();
  private readonly roll = new Glide();
  private readonly rise = new Glide();
  private rumble = 0;
  /** Knocks, which swing back: from below, and from the side. */
  private readonly knocks = { x: { at: 0, speed: 0 }, y: { at: 0, speed: 0 }, zoom: { at: 0, speed: 0 } };
  private settled = false;
  /** For working out where to stand so that something lands at a given place on screen. */
  private readonly aim = new Camera();

  /** Jump straight to the car next frame instead of gliding there. */
  cut() {
    this.settled = false;
    for (const knock of Object.values(this.knocks)) knock.at = knock.speed = 0;
  }

  /** A knock from below: a landing. `strength` 0 to 1. */
  thump(strength: number) {
    this.knocks.y.speed += Math.min(1, strength * 5) * 1.5 + strength * 4;
    this.knocks.zoom.speed += (Math.min(1, strength * 5) * 1.5 + strength * 4) * 0.002;
  }

  /** A knock along the ground, in units, and a push in towards the car, as a share of the zoom. */
  shove(x: number, y: number, closer = 0) {
    this.knocks.x.speed += x * 0.45;
    this.knocks.y.speed += y * 0.45;
    this.knocks.zoom.speed += closer * 0.45;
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
   * `intro` runs from 1 at the start of the countdown to 0 at GO. `push` is the
   * speed the car gained in the last step. `kerb` is 0 to 1, `slip` is how
   * sideways the car is, in radians. `drift` is how well a slide is going, and
   * `bravo` falls from 1 once a great one is finished. `calm` is for people who
   * asked for less motion: it follows, and that is all.
   */
  update(car: Subject, frame: { ms: number; time: number; width: number; height: number; viewportScale: number; intro: number; push: number; kerb: number; slip: number; drift: number; bravo: number; circuit: boolean; calm: boolean }) {
    const { width, height, viewportScale } = frame;
    const steps = Math.min(15, frame.ms / STEP_MS);
    const lively = frame.calm ? 0 : 1;
    const speed = Math.hypot(car.vx, car.vy);
    const pace = Math.min(1, speed / TOP_SPEED);
    // Large monitors get a slightly closer look rather than a smaller car
    const big = clamp(Math.min(width / 1500, height / 900), 1, 1.3);
    // Hardly backs off from a jump: a car on its way up should come closer
    const pullBack = 1 - Math.min(0.07, car.z / 3200);
    // Moves in on a good slide, and lets go when the car drives out of it
    const closeness = 1 + (0.06 * smooth(clamp(frame.drift, 0, 1)) - 0.05 * frame.bravo) * lively;
    const targetZoom = (ZOOM_AT_REST + (ZOOM_AT_SPEED - ZOOM_AT_REST) * pace) * viewportScale * big * pullBack * closeness;
    if (this.settled) this.zoom.to(targetZoom, 0.085, steps);
    else this.zoom.put(targetZoom);

    // Lead the car along its path, and look round the next corner
    const lead = LEAD + (speed > 1 ? (-frame.push * INERTIA * lively) / speed : 0) * smooth(clamp(speed / 4, 0, 1));
    let aheadX = car.vx * lead, aheadY = car.vy * lead;
    if (frame.circuit && speed > 1) {
      const bend = pointOnLap(lapPosition(car.x, car.y).at + 180 + speed * 30);
      const side = ((bend.y - car.y) * car.vx - (bend.x - car.x) * car.vy) / speed;
      const peer = clamp(side * 0.2, -PEER, PEER) * smooth(clamp((pace - 0.1) / 0.5, 0, 1)) * (1 + 0.7 * frame.drift);
      aheadX -= (car.vy / speed) * peer;
      aheadY += (car.vx / speed) * peer;
    }
    // A phone held upright needs all the road it can get to the sides, but the car stays clear of the edge
    aheadX *= 1 + 0.35 * clamp((height / width - 1) / 0.8, 0, 1);
    const roomX = (width / this.zoom.at) * 0.35, roomY = height / this.zoom.at;
    aheadX = clamp(aheadX, -roomX, roomX);
    aheadY = clamp(aheadY, -roomY * 0.27, roomY * 0.27);
    if (this.settled) {
      this.aheadX.to(aheadX, 0.082, steps);
      this.aheadY.to(aheadY, 0.082, steps);
    } else {
      this.aheadX.put(aheadX);
      this.aheadY.put(aheadY);
    }
    this.roll.to(clamp(frame.slip * 0.045, -0.02, 0.02) * pace * lively, 0.16, steps);

    // Shake: the rhythm of the blocks over kerbs, and knocks that swing back
    this.rumble += (frame.kerb * lively - this.rumble) * easeForFrame(frame.kerb > this.rumble ? 0.5 : 0.28, frame.ms);
    for (const knock of Object.values(this.knocks)) {
      if (frame.calm) knock.at = knock.speed = 0;
      const step = Math.min(2, steps);
      knock.speed += (-knock.at * 0.09 - knock.speed * 0.2) * step;
      knock.at += knock.speed * step;
    }
    const t = frame.time;
    const shakeX = Math.sin(t * 71) * this.rumble * 1.1 + this.knocks.x.at;
    const shakeY = Math.sin(t * 83 + 1) * this.rumble * 1.7 + this.knocks.y.at;

    // Something up high is drawn further up the screen than the ground below it
    if (this.settled) this.rise.to(car.z * RISE, 0.5, steps);
    else this.rise.put(car.z * RISE);

    // On the grid the camera starts low over the car's shoulder and cranes up
    const intro = smooth(clamp(frame.intro, 0, 1));
    const view = this.view;
    view.x = car.x + lerpTo(this.aheadX.at, 6, intro) + shakeX;
    view.y = car.y + lerpTo(this.aheadY.at - this.rise.at, -12, intro) + shakeY;
    view.zoom = Math.exp(lerpTo(Math.log(this.zoom.at), Math.log(5.2 * viewportScale), intro)) * (1 + this.knocks.zoom.at);
    view.tilt = lerpTo(RACE_TILT, 1.02, intro);
    view.roll = this.roll.at * (1 - intro);
    this.settled = true;
    return view;
  }
}

function lerpTo(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
