// A drift is judged by the corners this circuit has: right angles and half of that.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepCar, type CarState } from '../physics';
import { DriftJudge, GREAT } from './drift';
import { CarRig } from './rig';

/** Arrives at `pace`, holds the handbrake until the nose has come round by `turn` degrees, then drives on. Returns every time the tail was caught. */
function corner(turn: number, pace: number, gas = true, clear = true) {
  const car: CarState = { x: 0, y: 0, vx: pace, vy: 0, angle: 0 };
  const rig = new CarRig(), judge = new DriftJudge();
  const caught: number[] = [];
  let through = false;
  for (let step = 0; step < 240; step++) {
    through ||= Math.abs(car.angle) >= (turn * Math.PI) / 180;
    const input = { gas: through || gas, brake: !through, steer: through ? 0 : 1 };
    car.x = car.y = 0;
    const info = stepCar(car, input);
    rig.step({ ...car, z: 0, input, onRoad: true });
    const good = judge.step(info, rig.slip, false, clear);
    if (good) caught.push(good);
  }
  return caught;
}

test('a right-angled corner taken sideways on the gas is a great drift, once', () => {
  for (const pace of [13, 16, 19]) {
    const caught = corner(88, pace);
    assert.equal(caught.length, 1);
    assert.ok(caught[0] >= GREAT, `${caught[0]} at ${pace}`);
  }
});

test('a flick through half a corner is worth a smaller answer', () => {
  for (const pace of [13, 16, 19]) {
    const caught = corner(45, pace);
    assert.equal(caught.length, 1);
    assert.ok(caught[0] > 0.2 && caught[0] < 0.7, `${caught[0]} at ${pace}`);
  }
});

test('sliding off the road is never a great drift', () => {
  for (const good of corner(88, 16, true, false)) assert.ok(good < 0.5, `${good}`);
});

test('spinning on the spot, or sliding to a stop, is worth nothing', () => {
  assert.deepEqual(corner(360, 19), []);
  assert.deepEqual(corner(88, 16, false), []);
});
