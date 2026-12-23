// Holds the frame rate. Nobody can say beforehand how fast a phone's graphics
// chip is, so this watches how long frames really take and draws at a lower
// resolution when they start coming late. A drop is quick; going back up is
// slow, and a step up that did not work out is not tried again. If even the
// lowest resolution is no faster, the pixels are not to blame (a phone saving
// battery shows 30 frames a second whatever it draws), so it stays sharp.

/** Shares of full resolution, from sharpest to safest. */
export const SCALES = [1, 0.86, 0.74, 0.62, 0.52] as const;
/** Aim for this. Much more than that and a frame was missed. */
const FRAME_MS = 1000 / 60;
const LATE_MS = 21;
/** Longer than this and the page was away, not slow. */
const AWAY_MS = 250;
/** Frames looked at together. */
const WINDOW = 48;
/** This many late ones among them is too many. */
const TOO_MANY = 9;
/** Milliseconds ignored after a start or a change, while things settle. */
const SETTLE = 400;
/** Clean frames in a row before a sharper picture is tried. */
const PATIENCE = 900;
/** The lowest resolution has to bring frame times down to this share of what they were, or it is not worth having. */
const WORTH_IT = 0.85;

export class Pace {
  private step = 0;
  /** Steps sharper than this one have been tried and were too much. */
  private best = 0;
  private last = 0;
  private settle = SETTLE * 2;
  private seen = 0;
  private spent = 0;
  private late = 0;
  private clean = 0;
  /** Counts down while a sharper picture is on trial. */
  private trial = 0;
  /** How long frames took at full resolution, when that was last too slow. */
  private sharpMs = 0;
  /** Fewer pixels did not help, so late frames are put up with. */
  private futile = false;

  /** Share of the full resolution to draw at. */
  get scale(): number { return SCALES[this.step]; }

  /** Tells it when a frame starts, in milliseconds. True when the resolution should change. */
  frame(now: number) {
    const ms = now - this.last;
    this.last = now;
    if (ms > AWAY_MS || ms <= 0) {
      this.settle = Math.max(this.settle, SETTLE);
      this.seen = this.spent = this.late = 0;
      return false;
    }
    if (this.settle > 0) {
      this.settle -= ms;
      return false;
    }
    this.seen++;
    this.spent += ms;
    if (this.trial > 0) this.trial--;
    if (ms > LATE_MS) {
      this.late++;
      this.clean = 0;
    } else {
      this.clean++;
    }
    if (this.late >= TOO_MANY && !this.futile) {
      const ms = this.spent / this.seen;
      if (this.step < SCALES.length - 1) {
        if (this.step === 0) this.sharpMs = ms;
        if (this.trial > 0) this.best = this.step + 1;
        return this.change(this.lower(ms));
      }
      if (ms > this.sharpMs * WORTH_IT) {
        this.futile = true;
        return this.change(0);
      }
    }
    if (this.seen >= WINDOW) {
      if (this.late < 2) this.futile = false;
      this.seen = this.spent = this.late = 0;
    }
    if (this.clean >= PATIENCE && this.step > this.best) {
      this.change(this.step - 1);
      this.trial = WINDOW * 6;
      return true;
    }
    return false;
  }

  /** The next step down, or several at once when frames are far too slow. */
  private lower(ms: number) {
    // Screens show a frame on the next tick, so up to one tick of this was waiting, not work
    const work = ms - FRAME_MS;
    const pixels = this.scale ** 2 * Math.min(1, FRAME_MS / work);
    const enough = SCALES.findIndex((scale, step) => step > this.step && scale ** 2 <= pixels);
    return enough < 0 ? SCALES.length - 1 : enough;
  }

  private change(step: number) {
    this.step = step;
    this.settle = SETTLE;
    this.seen = this.spent = this.late = this.clean = 0;
    this.trial = 0;
    return true;
  }
}
