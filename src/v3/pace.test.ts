import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Pace, SCALES } from './pace';

/** Runs frames of a given length and counts the changes. */
function run(pace: Pace, clock: { now: number }, frames: number, ms: (i: number) => number) {
  let changes = 0;
  for (let i = 0; i < frames; i++) {
    clock.now += ms(i);
    if (pace.frame(clock.now)) changes++;
  }
  return changes;
}

describe('pace', () => {
  it('leaves a steady 60 or 120 Hz alone', () => {
    for (const ms of [16.7, 8.3]) {
      const pace = new Pace();
      assert.equal(run(pace, { now: 0 }, 5000, () => ms), 0);
      assert.equal(pace.scale, 1);
    }
  });

  it('forgives a hiccup and a page that was away', () => {
    const pace = new Pace();
    assert.equal(run(pace, { now: 0 }, 3000, (i) => (i % 200 === 0 ? 50 : i === 1500 ? 9000 : 16.7)), 0);
  });

  it('drops the resolution within about a second when frames come late', () => {
    const pace = new Pace();
    const clock = { now: 0 };
    run(pace, clock, 200, () => 16.7);
    run(pace, clock, 40, () => 33.4);
    assert.ok(pace.scale < 1);
  });

  it('goes straight to the safest step on a very slow machine, and stays there', () => {
    const pace = new Pace();
    const clock = { now: 0 };
    const chip = () => 20 + 70 * pace.scale ** 2;
    assert.equal(run(pace, clock, 30, chip), 1);
    assert.equal(pace.scale, SCALES[SCALES.length - 1]);
    assert.equal(run(pace, clock, 5000, chip), 0);
  });

  it('stays sharp when the phone is saving battery and shows 30 frames a second whatever is drawn', () => {
    const pace = new Pace();
    const clock = { now: 0 };
    run(pace, clock, 400, () => 33.3);
    assert.equal(pace.scale, 1);
    assert.equal(run(pace, clock, 5000, () => 33.3), 0);
    // Back on the charger, it watches out for late frames again
    run(pace, clock, 200, () => 16.7);
    run(pace, clock, 60, () => 33.3);
    assert.ok(pace.scale < 1);
  });

  it('tries a sharper picture later, and gives up on one that was too much', () => {
    const pace = new Pace();
    const clock = { now: 0 };
    // A chip that can only keep up below full resolution
    const chip = () => (pace.scale === 1 ? 33.4 : 16.7);
    run(pace, clock, 200, chip);
    assert.equal(pace.scale, SCALES[1]);
    run(pace, clock, 8000, chip);
    assert.equal(pace.scale, SCALES[1]);
    assert.equal(run(pace, clock, 8000, chip), 0);
  });
});
