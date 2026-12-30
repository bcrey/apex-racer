import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getViewportZoomScale, V2_TOP_SPEED, V2_ZOOM, V2_ZOOM_AT_SPEED } from '../graphicsV2';
import { easeForFrame, stepCar, type CarState } from '../physics';
import { Camera } from './camera';
import { Director, lapPosition, pointOnLap } from './director';
import { DriftJudge } from './drift';
import { racingLine } from './line';
import { CarRig } from './rig';

const line = racingLine();

/** Drives a lap and a bit, handbrake and all, and calls back after every frame drawn. */
function lap(width: number, height: number, viewportScale: number, seen: (frame: { step: number; car: CarState; view: { x: number; y: number; zoom: number }; camera: Camera }) => void, follow: (step: number) => boolean = () => false) {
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
      slip: rig.slip, drift: judge.quality, bravo: judge.bravo, circuit: true, calm: false, follow: follow(step),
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

const SCREENS = [['a desktop', 1440, 900, 1], ['a tablet', 1180, 820, 1], ['a phone held upright', 390, 844, 0.55], ['a phone on its side', 844, 390, 0.55]] as const;

for (const [name, width, height, scale] of SCREENS) {
  test(`from behind, the car stays low in the middle and points up the picture on ${name}, and the way there is smooth`, () => {
    let last: { x: number; y: number } | null = null, jump = 0;
    lap(width, height, scale, ({ step, car, camera }) => {
      const p = camera.project(car.x, car.y, 0);
      if (last) jump = Math.max(jump, Math.hypot(p.x - last.x, p.y - last.y));
      last = p;
      assert.ok(p.x > 0 && p.x < width && p.y > 0 && p.y < height, `off the screen at step ${step}`);
      // The top of the picture is ground, close enough to be drawn
      for (const px of [0, width]) {
        const far = camera.unproject(px, 0);
        const depth = (far.x - camera.eye[0]) * camera.matrix[3] + (far.y - camera.eye[1]) * camera.matrix[7] - camera.eye[2] * camera.matrix[11];
        const { scale: size, y } = camera.project(far.x, far.y, 0);
        assert.ok(size > 0 && Math.abs(y) < 1, `sky at step ${step}: ${depth.toFixed(0)} away`);
      }
      if (step < 80 || (step > 380 && step < 580)) return;
      assert.ok(Math.abs(p.x - width / 2) < 2 && p.y > height * 0.5 && p.y < height * 0.8, `${p.x.toFixed(0)}, ${p.y.toFixed(0)} at step ${step}`);
      const nose = camera.turn({ x: Math.cos(car.angle), y: Math.sin(car.angle) });
      assert.ok(nose.y < -0.7, `points ${nose.x.toFixed(2)}, ${nose.y.toFixed(2)} at step ${step}`);
    }, (step) => step > 10 && (step < 400 || step > 500));
    assert.ok(jump < height * 0.05, `${jump.toFixed(1)} px`);
  });
}

test('a jump never lifts the camera behind the car up to the horizon, and a spin does not turn it', () => {
  const director = new Director(), camera = new Camera();
  let yaw = 0;
  for (let step = 0; step < 240; step++) {
    const z = step < 60 ? 0 : Math.max(0, 260 * Math.sin(((step - 60) / 150) * Math.PI));
    const car = { x: step * 18, y: 0, z, vx: 18, vy: 0, angle: z > 0 ? ((step - 60) / 150) * Math.PI * 2 : 0 };
    camera.set(director.update(car, { ms: 1000 / 60, time: step / 60, width: 390, height: 844, viewportScale: 0.55, intro: 0, follow: true, push: 0, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: false, calm: false }), 390, 844);
    yaw = Math.max(yaw, Math.abs(director.view.yaw!));
    const at = camera.project(car.x, car.y, car.z);
    assert.ok(at.scale > 0 && at.y > 0 && at.y < 844, `the car is at ${at.y.toFixed(0)} px`);
    const far = camera.unproject(0, 0);
    assert.ok(Math.abs(camera.project(far.x, far.y, 0).y) < 1, `sky at ${z.toFixed(0)}`);
  }
  assert.ok(yaw < 0.12, `turned ${yaw.toFixed(2)}`);
});

test('what is on screen is where the camera says it is, whichever way it faces', () => {
  const camera = new Camera();
  for (const yaw of [undefined, 0, 1, 2.5, -2]) {
    camera.set({ x: 300, y: -200, tilt: 1, zoom: 3, lens: 0.9, roll: 0.02, yaw }, 1180, 820);
    for (const [px, py] of [[0, 0], [1180, 0], [500, 700]]) {
      const p = camera.unproject(px, py, 10), back = camera.project(p.x, p.y, 10);
      assert.ok(Math.hypot(back.x - px, back.y - py) < 0.5, `${yaw}: ${back.x.toFixed(1)}, ${back.y.toFixed(1)}`);
    }
  }
});

/** What V2 shows: its camera and zoom, as App.tsx moves them. */
class V2View {
  private x = NaN;
  private y = NaN;
  private zoom = NaN;

  constructor(private readonly width: number, private readonly height: number) {}

  step(car: { x: number; y: number; vx: number; vy: number }) {
    const pace = Math.min(1, Math.hypot(car.vx, car.vy) / V2_TOP_SPEED);
    const x = car.x + car.vx * 15, y = car.y + car.vy * 15;
    const zoom = (V2_ZOOM + (V2_ZOOM_AT_SPEED - V2_ZOOM) * pace) * getViewportZoomScale(this.width, this.height);
    if (Number.isNaN(this.x)) [this.x, this.y, this.zoom] = [x, y, zoom];
    this.x += (x - this.x) * easeForFrame(0.1, 1000 / 60);
    this.y += (y - this.y) * easeForFrame(0.1, 1000 / 60);
    this.zoom += (zoom - this.zoom) * easeForFrame(0.05, 1000 / 60);
  }

  shows(x: number, y: number) {
    return Math.abs(x - this.x) * this.zoom <= this.width / 2 && Math.abs(y - this.y) * this.zoom <= this.height / 2;
  }
}

/** How far along a path you can see before it leaves the picture. */
function sight(path: (far: number) => { x: number; y: number }, shows: (x: number, y: number) => boolean) {
  let far = 0;
  while (far < 4000) {
    const p = path(far);
    if (!shows(p.x, p.y)) break;
    far += 4;
  }
  return far;
}

for (const [name, width, height] of [...SCREENS, ['a tablet held upright', 820, 1180], ['a monitor', 1920, 1080], ['a big monitor', 2560, 1440]] as const) {
  const scale = getViewportZoomScale(width, height);
  const inView = (camera: Camera) => (x: number, y: number) => {
    const p = camera.project(x, y, 0);
    return p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
  };

  test(`at racing speed V3 shows at least as much of what is ahead as V2 on ${name}, and backs off as the car gets faster`, () => {
    for (let way = 0; way < 16; way++) {
      const angle = (way / 8) * Math.PI, ux = Math.cos(angle), uy = Math.sin(angle);
      let before = 0;
      for (const speed of [8, 10, 13, 16, 19]) {
        const director = new Director(), camera = new Camera(), v2 = new V2View(width, height);
        const car = { x: 0, y: 0, z: 0, vx: ux * speed, vy: uy * speed, angle };
        for (let step = 0; step < 240; step++) {
          car.x += car.vx;
          car.y += car.vy;
          v2.step(car);
          camera.set(director.update(car, { ms: 1000 / 60, time: 0, width, height, viewportScale: scale, intro: 0, push: 0, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: false, calm: false }), width, height);
        }
        const ahead = (far: number) => ({ x: car.x + ux * far, y: car.y + uy * far });
        const now = sight(ahead, inView(camera)), then = sight(ahead, (x, y) => v2.shows(x, y));
        assert.ok(now >= then * 0.99, `${now} against ${then} units at speed ${speed}, heading ${(angle * 57.3).toFixed(0)}`);
        assert.ok(now > before, `no further at speed ${speed}`);
        before = now;
      }
    }
  });

  test(`round a lap V3 shows more of the road ahead than V2 on ${name}, and hardly ever a tenth less`, () => {
    const v2 = new V2View(width, height);
    let sum = 0, sumV2 = 0, short = 0, frames = 0, worst = 0;
    lap(width, height, scale, ({ step, car, camera }) => {
      v2.step(car);
      if (step < 60 || Math.hypot(car.vx, car.vy) < 8) return;
      const { at } = lapPosition(car.x, car.y), road = (far: number) => pointOnLap(at + far);
      const now = sight(road, inView(camera)), then = sight(road, (x, y) => v2.shows(x, y));
      sum += now; sumV2 += then; frames++;
      if (now < then * 0.9) short++;
      worst = Math.max(worst, then - now);
    });
    const said = `${(sum / frames).toFixed(0)} against ${(sumV2 / frames).toFixed(0)} units, shorter in ${short} of ${frames} frames, by ${worst} at worst`;
    assert.ok(sum > sumV2 * 1.1 && short < frames * 0.01, said);
  });
}
