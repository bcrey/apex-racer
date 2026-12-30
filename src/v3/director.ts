// Where the camera stands. It leans into what is coming up, never does
// anything sudden, and shows the car about as large as V2 does, with a little
// more road to see. Or it goes along behind the car, for a driver who asks for
// that.
import { easeForFrame, STEP_MS } from '../physics';
import { trackPoints } from '../track';
import { FOV, type CameraView } from './camera';

export const RACE_TILT = 0.55;
/** Close by on the grid, then back to where the car is as large as in V2 at the same speed, or a touch larger. */
const ZOOM_AT_REST = 1.65;
const ZOOM_AT_SPEED = 1.2;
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
const LEAD = 8.1;
/** Leaning north, it shows less of the ground to the south, so it looks this much further ahead of a car going that way. */
const LEAD_SOUTH = 1.5;
/** It has weight of its own: it hangs back when the car leaps away, and runs on when the car brakes. */
const INERTIA = 30;
/** How far it peers round the next corner, at most, and how much further once the car is sideways. */
const PEER = 62;

/** Behind the car: how high up, and how much more of it at speed. */
const BEHIND_HEIGHT = 82;
const BEHIND_RISE = 14;
/** Where the horizon is: this share of the picture down from the top, and on a phone held upright, where the dials take up more of it. */
const HORIZON = [0.13, 0.19] as const;
/** Steps it takes to get there from above, or back. */
const SWOOP = 48;
/** It hangs on a spring and swings round after the car: how hard that pulls, how little of it is left for a car that only twitches, and up to what angle. */
const SWING = 0.14;
const TWITCH = 0.3;
const TWITCH_ANGLE = 0.1;
/** How much of a slide it follows the way the car goes, and not the way it points. */
const ALONG = 0.3;
/** It looks into a turn before it has swung round: by so much for how fast the car turns, and for the bend that is coming. The car moves aside for that, by at most this share of half the picture. */
const LOOK_TURN = 5;
const LOOK_BEND = 0.35;
const ASIDE = 0.34;
/** The spring gives lengthwise too, in units per unit of speed gained in a step: it falls back when the car leaps away, and closes up when it brakes. */
const STRETCH = 70;
const STRETCH_BACK = 20;
const STRETCH_CLOSE = 16;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** The short way round from one angle to another. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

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
  /** 0 above the car, 1 behind it, and which side it is on then: it stands facing this way, and is swinging round this fast. */
  private behind = 0;
  private heading = 0;
  private swing = 0;
  /** The way the car went a frame ago, how far the camera looks to the side of it, and how much further back it hangs than usual. */
  private way = 0;
  private readonly look = new Glide();
  private readonly stretch = new Glide();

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
   * `intro` runs from 1 at the start of the countdown to 0 at GO. `zoom` is the
   * driver's own, 1 as usual and less to see more road. `push` is the
   * speed the car gained in the last step. `kerb` is 0 to 1, `slip` is how
   * sideways the car is, in radians. `drift` is how well a slide is going, and
   * `bravo` falls from 1 once a great one is finished. `calm` is for people who
   * asked for less motion: it follows, and that is all. `follow` puts it behind the car.
   */
  update(car: Subject, frame: { ms: number; time: number; width: number; height: number; viewportScale: number; intro: number; zoom?: number; follow?: boolean; push: number; kerb: number; slip: number; drift: number; bravo: number; circuit: boolean; calm: boolean }) {
    const { width, height, viewportScale } = frame;
    const steps = Math.min(15, frame.ms / STEP_MS);
    const lively = frame.calm ? 0 : 1;
    const speed = Math.hypot(car.vx, car.vy);
    const pace = Math.min(1, speed / TOP_SPEED);
    // Most of the way back by the middle of the range: that is where the corners are taken
    const far = 1 - (1 - pace) ** 1.5;
    // Hardly backs off from a jump: a car on its way up should come closer
    const pullBack = 1 - Math.min(0.07, car.z / 3200);
    // Moves in on a good slide, and lets go when the car drives out of it
    const closeness = 1 + (0.06 * smooth(clamp(frame.drift, 0, 1)) - 0.05 * frame.bravo) * lively;
    const targetZoom = (ZOOM_AT_REST + (ZOOM_AT_SPEED - ZOOM_AT_REST) * far) * viewportScale * pullBack * closeness * (frame.zoom ?? 1);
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
    const upright = 0.35 * clamp((height / width - 1) / 0.8, 0, 1);
    aheadX *= 1 + upright;
    if (aheadY > 0) aheadY *= LEAD_SOUTH + upright;
    const roomX = (width / this.zoom.at) * 0.35, roomY = height / this.zoom.at;
    aheadX = clamp(aheadX, -roomX, roomX);
    aheadY = clamp(aheadY, -roomY * 0.28, roomY * 0.28);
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
    view.yaw = view.turned = view.lens = view.focus = undefined;

    this.swingRound(car, speed, frame, steps, lively);
    const there = frame.follow ? 1 : 0;
    if (!this.settled || frame.calm) this.behind = there;
    else this.behind += clamp(there - this.behind, -steps / SWOOP, steps / SWOOP);
    if (this.behind > 0) this.fallIn(car, pace * lively, width, height, shakeX, shakeY);
    this.settled = true;
    return view;
  }

  /** Swings the camera round behind the car, as if on a rubber band. */
  private swingRound(car: Subject, speed: number, frame: { width: number; height: number; follow?: boolean; push: number; circuit: boolean }, steps: number, lively: number) {
    const course = Math.atan2(car.vy, car.vx), slide = turnTo(car.angle, course);
    // In the air a car can point anywhere, and whoever is behind it watches it spin. Sideways it is seen
    // from between its tail and where it came from, but in reverse, or spun round, from its tail
    const way = car.z > 4 && speed > 2 ? course
      : car.angle + slide * ALONG * smooth(clamp(speed / 5, 0, 1)) * (1 - smooth(clamp((Math.abs(slide) - 0.9) / 0.6, 0, 1)));
    if (!this.settled) {
      this.heading = this.way = way;
      this.swing = 0;
      this.look.put(0);
      this.stretch.put(0);
      return;
    }
    for (let left = steps; left > 0; left -= 1) {
      const step = Math.min(1, left), off = turnTo(way, this.heading);
      // A weaker pull with the same brake on it, so that it never swings past the car
      const slack = SWING * Math.sqrt((1 - TWITCH) * (1 - smooth(clamp(Math.abs(off) / TWITCH_ANGLE, 0, 1))));
      const fade = Math.exp(-SWING * step), wide = Math.cosh(slack * step), run = slack > 1e-4 ? Math.sinh(slack * step) / slack : step;
      const now = fade * (off * wide + (this.swing + SWING * off) * run);
      this.swing = fade * (this.swing * wide + (off * (slack * slack - SWING * SWING) - this.swing * SWING) * run);
      this.heading += now - off;
    }

    if (!frame.follow && this.behind === 0) {
      this.way = way;
      this.look.put(0);
      this.stretch.put(0);
      return;
    }
    let look = steps > 0 ? clamp(turnTo(this.way, way) / steps, -0.06, 0.06) * LOOK_TURN : 0;
    this.way = way;
    if (frame.circuit && speed > 1) {
      const road = lapPosition(car.x, car.y), next = pointOnLap(road.at + 120 + speed * 26);
      const bend = turnTo(course, Math.atan2(next.y - car.y, next.x - car.x));
      // Nothing to look for off in the fields, or going the wrong way round
      if (road.off < 220 && Math.abs(bend) < 1.4) look += bend * LOOK_BEND * smooth(clamp((speed - 3) / 6, 0, 1));
    }
    const { lens } = this.lens(frame.width, frame.height, 0);
    const most = Math.atan(ASIDE * Math.tan(lens / 2) * (frame.width / frame.height));
    this.look.to(most * Math.tanh(look / most) * lively, 0.1, steps);
    this.stretch.to(clamp(frame.push * STRETCH, -STRETCH_CLOSE, STRETCH_BACK) * lively, 0.07, steps);
  }

  /** The lens for the view from behind. Held upright, a phone shows more of what is above and below, so it needs a wider one to see to the sides. */
  private lens(width: number, height: number, pace: number) {
    const upright = smooth(clamp((height / width - 0.9) / 0.6, 0, 1));
    return { upright, lens: lerpTo(0.8, 1.05, upright) + 0.05 * pace };
  }

  /** Takes the view from above the car to behind it, or as far on the way there as it has come. */
  private fallIn(car: Subject, pace: number, width: number, height: number, shakeX: number, shakeY: number) {
    const { view, heading } = this;
    const t = smooth(this.behind);
    const { upright, lens } = this.lens(width, height, pace);
    // It rises with a jump, but not all the way, or the car would not seem to
    const up = BEHIND_HEIGHT + BEHIND_RISE * pace + (this.rise.at / RISE) * 0.85;
    const back = lerpTo(168, 142, upright) + 8 * pace + this.stretch.at;
    // However high it is and whatever the lens, the horizon stays where it is
    const tilt = Math.PI / 2 - Math.atan((1 - 2 * lerpTo(HORIZON[0], HORIZON[1], upright)) * Math.tan(lens / 2));
    const on = up * Math.tan(tilt), facing = heading + this.look.at;
    const x = car.x - Math.cos(heading) * back + Math.cos(facing) * on + shakeX * 0.4;
    const y = car.y - Math.sin(heading) * back + Math.sin(facing) * on + shakeY * 0.4;

    const above = height / (2 * Math.tan(FOV / 2) * view.zoom);
    const distance = Math.exp(lerpTo(Math.log(above), Math.log(up / Math.cos(tilt)), t));
    view.lens = lerpTo(FOV, lens, t);
    view.zoom = height / (2 * Math.tan(view.lens / 2) * distance);
    view.x = lerpTo(view.x, x, t);
    view.y = lerpTo(view.y, y, t);
    view.tilt = lerpTo(view.tilt, tilt, t);
    view.yaw = -Math.PI / 2 + turnTo(-Math.PI / 2, facing) * t;
    view.turned = facing;
    // Its middle is far down the road. What counts is how large things are at the car
    view.focus = { x: car.x, y: car.y };
    view.roll = (view.roll ?? 0) * (1 - t);
  }
}

function lerpTo(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
