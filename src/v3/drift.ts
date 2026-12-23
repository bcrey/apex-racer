// Judges a slide as it happens, so the car, camera, tyres and crowd can answer
// to a good one straight away. It scores nothing and saves nothing.
import type { StepInfo } from '../physics';

/** Slide angles, in radians, between which a drift looks and feels right. */
const SWEET_FROM = 0.18;
const SWEET_TO = 0.95;
const FAST_ENOUGH = 7.5;

export class DriftJudge {
  /** 0 to 1: builds while a slide is held, falls away when it is lost. */
  quality = 0;
  /** Falls from 1 after a full drift is driven out of cleanly. */
  bravo = 0;
  private full = 0;

  reset() {
    this.quality = this.bravo = this.full = 0;
  }

  /** Returns true on the step a great drift is finished. */
  step(info: StepInfo, slip: number, airborne: boolean) {
    const angle = Math.abs(slip);
    const pace = Math.abs(info.speed);
    const sliding = info.isOnTrack && !airborne && angle > SWEET_FROM && angle < SWEET_TO && pace > FAST_ENOUGH;
    this.quality = sliding ? Math.min(1, this.quality + 0.021 + 0.012 * Math.min(1, (angle - SWEET_FROM) / 0.3)) : Math.max(0, this.quality - 0.045);
    if (this.quality > 0.92) this.full = 14;
    const finished = this.full > 0 && !sliding && info.isOnTrack && angle < SWEET_FROM && pace > 9;
    if (finished) {
      this.bravo = 1;
      this.full = 0;
    } else {
      this.bravo *= 0.955;
      if (!sliding) this.full = Math.max(0, this.full - 1);
    }
    return finished;
  }
}
