// The flying boat that calls at the station. Every now and then it comes over,
// low, and its shadow slides across the lot and over your car. The aircraft
// itself keeps to your left, where the sun is, so it never hides you.
import type { Rect } from './camera';
import { DAY } from './look';
import { SPAN } from './seaplanes';

/** Where a shadow falls, for every unit of height. */
const CAST = { x: -DAY.sun[0] / DAY.sun[2], y: -DAY.sun[1] / DAY.sun[2] };
/** How far up the page something appears for every unit of height. */
const LEAN = 0.61;
/** Steps until the first visit, which is there to welcome you, and between the others. */
const WELCOME = 12;
const AWAY = [2300, 4300];
/** How low it dares to fly, and how high it needs to be. */
const LOW = 150, HIGH = 240;
/** Slow enough to have a good look at it. */
const CRUISE = 6.5;
/** How much faster than the car it is, so that it always gets past. */
const FASTER = 8.5;
/** Ground out of sight that it needs to come in and to leave. */
const RUN_IN = 330;
/** The least there is between the middle of the aircraft and a car, and how far past the car the middle of its shadow falls. */
export const BERTH = SPAN + 80;
const PAST = 60;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

export type Followed = { x: number; y: number; vx: number; vy: number };

export class Flyover {
  here = false;
  x = 0;
  y = 0;
  z = 0;
  /** Positive with the right wing down. */
  bank = 0;
  /** How far the propellers have turned. */
  spin = 0;
  private vx = 0;
  private vy = 0;
  private wait = WELCOME;

  get heading() { return Math.atan2(this.vy, this.vx); }
  /** The spot its shadow is on. */
  get shadow() { return { x: this.x + CAST.x * this.z, y: this.y + CAST.y * this.z }; }
  /** The spot its lamp is on by night: in front of its nose, as you see it. */
  get beam() { return { x: this.x + Math.cos(this.heading) * 200, y: this.y - this.z * LEAN + Math.sin(this.heading) * 200 }; }

  /** Moves on by so many steps of a sixtieth of a second. `car` is the one in the middle of the picture. */
  move(seen: Rect, car: Followed, steps: number) {
    if (!this.here) {
      this.wait -= steps;
      if (this.wait <= 0) this.arrive(seen, car);
      return;
    }
    // The pilot has seen you: he leans over until his shadow lies in your way, and opens up to get past
    const off = this.lane(car) - this.x, way = Math.sign(this.vy);
    const push = clamp(off * 0.0016 + (car.vx - this.vx) * 0.055, -0.34, 0.34);
    this.vx += push * steps;
    this.vy += clamp(this.pace(car, way) - this.vy, -0.3, 0.3) * steps;
    this.bank += (clamp(push * -2.4 * way, -0.42, 0.42) - this.bank) * (1 - 0.94 ** steps);
    this.x += this.vx * steps;
    this.y += this.vy * steps;
    // Whatever you do, he does not get between you and the camera
    this.x = Math.min(this.x, car.x - BERTH);
    this.spin += 0.9 * steps;
    if (this.y < seen.top - RUN_IN * 1.2 || this.y > seen.bottom + RUN_IN * 1.2) {
      this.here = false;
      this.wait = AWAY[0] + Math.random() * (AWAY[1] - AWAY[0]);
    }
  }

  /** Where to fly for the shadow to cross the car and the aircraft to pass beside it. */
  private lane(car: Followed) { return car.x - Math.max(BERTH, CAST.x * this.z - PAST); }

  private pace(car: Followed, way: number) { return way * Math.max(CRUISE, way * car.vy + FASTER); }

  private arrive(seen: Rect, car: Followed) {
    // Up the page, so that its name can be read, unless you are on your way down it
    const way = car.vy > 5 ? 1 : -1;
    this.here = true;
    this.z = clamp((seen.right - seen.left) * 0.185, LOW, HIGH);
    this.vx = car.vx;
    this.vy = this.pace(car, way);
    this.x = this.lane(car);
    this.y = way < 0 ? seen.bottom + RUN_IN : seen.top - RUN_IN;
    this.bank = 0;
  }
}
