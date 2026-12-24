import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { IDLE_RPM, REDLINE_RPM } from '../drivetrain';
import { DIAL_TOP, dialPlan, needleAngle, swingNeedle, type Needle } from './dial';

const degrees = (rpm: number) => (needleAngle(rpm) * 180) / Math.PI;

/** The needle after `ms` of the engine holding `rpm`, drawn `fps` times a second. */
function after(ms: number, rpm: number, fps = 60, needle: Needle = { rpm: IDLE_RPM, speed: 0 }) {
  for (let i = 0; i < Math.round((ms * fps) / 1000); i++) swingNeedle(needle, rpm, 1000 / fps);
  return needle;
}

describe('the rev counter', () => {
  it('sweeps clockwise from the lower left to the lower right', () => {
    assert.equal(Math.round(degrees(0)), 135);
    assert.equal(Math.round(degrees((DIAL_TOP * 1000) / 2)), 270); // Straight up
    assert.equal(Math.round(degrees(DIAL_TOP * 1000)), 405);
  });

  it('has the red sector on the scale, and never leaves it', () => {
    assert.ok(degrees(REDLINE_RPM) < degrees(DIAL_TOP * 1000));
    assert.equal(degrees(-500), degrees(0));
    assert.equal(degrees(99999), degrees(DIAL_TOP * 1000));
  });

  it('never points its needle over a figure, on a large dial or a small one', () => {
    for (const size of [172, 118]) {
      const { needle, figures, boss, speed } = dialPlan(size);
      // A capital is about as wide as it is high, less a fifth: this is the furthest a corner of it reaches in
      const corner = Math.hypot(figures.cap / 2, figures.cap * 0.4);
      assert.ok(needle < figures.at - corner, `${needle} reaches ${figures.at - corner}`);
      assert.ok(boss < speed.foot - speed.font * 0.7, 'the boss is clear of the speed');
    }
  });

  it('settles on what the engine is doing', () => {
    for (const rpm of [IDLE_RPM, 4000, REDLINE_RPM]) assert.ok(Math.abs(after(600, rpm).rpm - rpm) < 25, `${rpm}`);
  });

  it('is quick enough to shift by: most of the way in a twelfth of a second', () => {
    const { rpm } = after(83, REDLINE_RPM);
    assert.ok(rpm > IDLE_RPM + (REDLINE_RPM - IDLE_RPM) * 0.8, `${rpm}`);
  });

  it('swings a little past, like a needle with weight, but never far', () => {
    const needle: Needle = { rpm: IDLE_RPM, speed: 0 };
    let highest = 0;
    for (let i = 0; i < 60; i++) highest = Math.max(highest, after(1000 / 60, 6000, 60, needle).rpm);
    assert.ok(highest > 6000 && highest < 6500, `${highest}`);
  });

  it('moves the same on slow and fast screens', () => {
    const [slow, usual, fast] = [30, 60, 120].map((fps) => after(100, 8000, fps).rpm);
    assert.ok(Math.abs(slow - usual) < 120 && Math.abs(fast - usual) < 120, `${slow} ${usual} ${fast}`);
  });

  it('comes back from a long pause without flying off', () => {
    const needle: Needle = { rpm: IDLE_RPM, speed: 0 };
    swingNeedle(needle, 7000, 60_000);
    assert.ok(needle.rpm > 0 && needle.rpm < DIAL_TOP * 1000);
    assert.ok(Math.abs(after(600, 7000, 60, needle).rpm - 7000) < 25);
  });
});
