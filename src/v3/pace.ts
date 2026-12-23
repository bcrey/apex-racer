// Holds the frame rate. Nobody can say beforehand how fast a phone's graphics
// chip is, so this watches how long frames really take and draws at a lower
// resolution when they start coming late. A drop is quick; going back up is
// slow, and a step up that did not work out is not tried again.

/** Shares of full resolution, from sharpest to safest. */
export const SCALES = [1, 0.86, 0.74, 0.62, 0.52] as const;
/** A 60 Hz frame is 16.7 ms. Much more than that and one was missed. */
const LATE_MS = 21;
/** Longer than this and the page was away, not slow. */
const AWAY_MS = 250;
/** Frames looked at together. */
const WINDOW = 48;
/** This many late ones among them is too many. */
const TOO_MANY = 9;
/** Frames ignored after a start or a change, while things settle. */
const SETTLE = 24;
/** Clean frames in a row before a sharper picture is tried. */
const PATIENCE = 900;

export class Pace {
  private step = 0;
  /** Steps sharper than this one have been tried and were too much. */
  private best = 0;
  private last = 0;
  private settle = SETTLE * 2;
  private seen = 0;
  private late = 0;
  private clean = 0;
  /** Counts down while a sharper picture is on trial. */
  private trial = 0;

  /** Share of the full resolution to draw at. */
  get scale(): number { return SCALES[this.step]; }

  /** Tells it when a frame starts, in milliseconds. True when the resolution should change. */
  frame(now: number) {
    const ms = now - this.last;
    this.last = now;
    if (ms > AWAY_MS || ms <= 0) {
      this.settle = Math.max(this.settle, SETTLE);
      this.seen = this.late = 0;
      return false;
    }
    if (this.settle > 0) {
      this.settle--;
      return false;
    }
    this.seen++;
    if (this.trial > 0) this.trial--;
    if (ms > LATE_MS) {
      this.late++;
      this.clean = 0;
    } else {
      this.clean++;
    }
    if (this.late >= TOO_MANY && this.step < SCALES.length - 1) {
      if (this.trial > 0) this.best = this.step + 1;
      return this.change(this.step + 1);
    }
    if (this.seen >= WINDOW) this.seen = this.late = 0;
    if (this.clean >= PATIENCE && this.step > this.best) {
      this.change(this.step - 1);
      this.trial = WINDOW * 6;
      return true;
    }
    return false;
  }

  private change(step: number) {
    this.step = step;
    this.settle = SETTLE;
    this.seen = this.late = this.clean = 0;
    this.trial = 0;
    return true;
  }
}
