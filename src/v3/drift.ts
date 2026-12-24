// Judges a slide as it happens, so the car, camera, tyres and crowd can answer
// to a good one straight away. It scores nothing and saves nothing.
import type { StepInfo } from '../physics';

/** Slide angles, in radians, between which a drift looks and feels right. */
const SWEET_FROM = 0.18;
const SWEET_TO = 0.95;
const FAST_ENOUGH = 7.5;
/** A slide of this quality is worth an answer. */
const GOOD = 0.3;
/** And this is a great one: held all the way through a right-angled corner, on the gas. */
export const GREAT = 0.9;
/** The tail has this many steps to come back in line, or it was no drift but a spin. */
const TO_CATCH = 14;
/** What they shout from behind the rail. */
const SHOUTS = ['Bella!', 'Di traverso!', 'Che curva!', 'Da cartolina!'];

export class DriftJudge {
  /** 0 to 1: builds while a slide is held, falls away when it is lost. */
  quality = 0;
  /** Set to how good a slide was when it is driven out of cleanly, and falls away. */
  bravo = 0;
  private best = 0;
  private left = 0;
  private shouted = 0;

  /** The next thing to shout. */
  shout() {
    return SHOUTS[this.shouted++ % SHOUTS.length];
  }

  reset() {
    this.quality = this.bravo = this.best = this.left = 0;
  }

  /** Returns how good a slide was on the step the tail is caught, and 0 on all others. `clear` is whether there is road ahead: a slide into the barrier is not a good one. */
  step(info: StepInfo, slip: number, airborne: boolean, clear = true) {
    const angle = Math.abs(slip);
    const pace = Math.abs(info.speed);
    const sliding = info.isOnTrack && !airborne && angle > SWEET_FROM && angle < SWEET_TO && pace > FAST_ENOUGH;
    this.quality = sliding ? Math.min(1, this.quality + 0.041 + 0.024 * Math.min(1, (angle - SWEET_FROM) / 0.3)) : Math.max(0, this.quality - 0.045);
    if (sliding && this.quality > GOOD) {
      this.best = Math.max(this.best, this.quality);
      this.left = TO_CATCH;
    }
    const caught = this.left > 0 && !sliding && info.isOnTrack && angle < SWEET_FROM && pace > 9 ? (clear ? this.best : Math.min(this.best, GOOD)) : 0;
    if (!sliding) this.left = Math.max(0, this.left - 1);
    if (caught || this.left === 0) this.best = this.left = 0;
    this.bravo = caught ? caught ** 2 : this.bravo * 0.955;
    return caught;
  }
}
