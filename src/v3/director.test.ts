import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stepCar, type CarState } from '../physics';
import { Camera } from './camera';
import { Director } from './director';
import { DriftJudge } from './drift';
import { racingLine } from './line';
import { CarRig } from './rig';

const line = racingLine();

/** Drives a lap and a bit, handbrake and all, and calls back after every frame drawn. */
function lap(width: number, height: number, viewportScale: number, seen: (frame: { step: number; car: CarState; view: { x: number; y: number; zoom: number }; camera: Camera }) => void) {
  const car: CarState = { x: 760, y: 80, vx: 0, vy: 0, angle: 0 };
  const director = new Director(), rig = new CarRig(), judge = new DriftJudge(), camera = new Camera();
  for (let step = 0; step < 1000; step++) {
    let nearest = 0, best = Infinity;
    line.forEach((p, i) => {
      const d = Math.hypot(p.x - car.x, p.y - car.y);
      if (d < best) [best, nearest] = [d, i];
    });
    const speed = Math.hypot(car.vx, car.vy);
    const target = line[(nearest + Math.round((60 + speed * 14) / 24)) % line.length];
    const off = Math.atan2(target.y - car.y, target.x - car.x) - car.angle, turn = Math.atan2(Math.sin(off), Math.cos(off));
    const input = { gas: true, brake: Math.abs(turn) > 0.55 && speed > 9, steer: Math.abs(turn) < 0.03 ? 0 : Math.sign(turn) };
    const info = stepCar(car, input);
    rig.step({ ...car, z: 0, input, onRoad: info.isOnTrack });
    judge.step(info, rig.slip, false);
    const view = director.update({ ...car, z: 0 }, {
      ms: 1000 / 60, time: step / 60, width, height, viewportScale, intro: 0, push: rig.push, kerb: 0,
      slip: rig.slip, drift: judge.quality, bravo: judge.bravo, circuit: true, calm: false,
    });
    camera.set(view, width, height);
    seen({ step, car, view, camera });
  }
}

test('the picture never jerks: it scrolls faster or slower by a pixel or two a frame at most', () => {
  let last: { x: number; y: number } | null = null, pace = { x: 0, y: 0 }, worst = 0;
  lap(1440, 900, 1, ({ step, view }) => {
    if (last) {
      const now = { x: (view.x - last.x) * view.zoom, y: (view.y - last.y) * view.zoom };
      if (step > 10) worst = Math.max(worst, Math.hypot(now.x - pace.x, now.y - pace.y));
      pace = now;
    }
    last = { x: view.x, y: view.y };
  });
  assert.ok(worst < 2, `${worst.toFixed(1)} px`);
});

for (const [name, width, height, scale, atLeast] of [['a desktop', 1440, 900, 1, 0.45], ['a phone held upright', 390, 844, 0.55, 0.38]] as const) {
  test(`at speed there is road to see ahead on ${name}, whichever way the car goes`, () => {
    let least = Infinity;
    lap(width, height, scale, ({ car, camera }) => {
      if (Math.hypot(car.vx, car.vy) < 18) return;
      let seconds = 0;
      for (; seconds < 3; seconds += 0.02) {
        const p = camera.project(car.x + car.vx * seconds * 60, car.y + car.vy * seconds * 60, 0);
        if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) break;
      }
      least = Math.min(least, seconds);
    });
    assert.ok(least > atLeast, `${least.toFixed(2)} s`);
  });
}

test('the camera moves the same however fast the screen is', () => {
  const drive = (hz: number) => {
    const director = new Director();
    let view = director.view;
    for (let i = 0; i < hz * 3; i++) {
      const t = i / hz, speed = Math.min(19, t * 14);
      view = director.update({ x: speed * t * 30, y: 80, z: 0, vx: speed, vy: 0, angle: 0 }, {
        ms: 1000 / hz, time: t, width: 1440, height: 900, viewportScale: 1, intro: 0, push: 0, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: false, calm: false,
      });
    }
    const t = (hz * 3 - 1) / hz;
    return view.x - Math.min(19, t * 14) * t * 30;
  };
  const [slow, usual, fast] = [30, 60, 144].map(drive);
  assert.ok(Math.abs(slow - usual) < 2 && Math.abs(fast - usual) < 2, `${slow.toFixed(1)}, ${usual.toFixed(1)}, ${fast.toFixed(1)}`);
});
