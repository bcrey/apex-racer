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
  test(`from behind, the horizon is in the picture, the car stays low and near the middle and points up on ${name}, and the way there is smooth`, () => {
    let last: { x: number; y: number } | null = null, jump = 0;
    lap(width, height, scale, ({ step, car, camera }) => {
      const p = camera.project(car.x, car.y, 0);
      if (last) jump = Math.max(jump, Math.hypot(p.x - last.x, p.y - last.y));
      last = p;
      assert.ok(p.x > 0 && p.x < width && p.y > 0 && p.y < height, `off the screen at step ${step}`);
      if (step < 80 || (step > 380 && step < 580)) return;
      assert.ok(camera.sky && camera.haze === 1, `no sky at step ${step}`);
      assert.ok(camera.horizon > height * 0.1 && camera.horizon < height * 0.22, `the horizon is at ${camera.horizon.toFixed(0)} px at step ${step}`);
      assert.ok(Math.abs(p.x - width / 2) < width * 0.17 && p.y > height * 0.5 && p.y < height * 0.8, `${p.x.toFixed(0)}, ${p.y.toFixed(0)} at step ${step}`);
      const nose = camera.turn({ x: Math.cos(car.angle), y: Math.sin(car.angle) });
      assert.ok(nose.y < -0.7, `points ${nose.x.toFixed(2)}, ${nose.y.toFixed(2)} at step ${step}`);
    }, (step) => step > 10 && (step < 400 || step > 500));
    assert.ok(jump < height * 0.05, `${jump.toFixed(1)} px`);
  });
}

/** Follows a car from behind, away from the circuit. `at` says how it goes at each step; steps in between are for faster screens. */
function chase(steps: number, at: (step: number) => { angle: number; course?: number; speed?: number; z?: number; push?: number }, hz = 60, calm = false) {
  const director = new Director(), camera = new Camera(), seen: { yaw: number; nose: number; x: number; size: number }[] = [];
  let x = 9000, y = 9000;
  for (let i = 0; i < (steps * hz) / 60; i++) {
    const { angle, course = angle, speed = 14, z = 0, push = 0 } = at((i * 60) / hz);
    x += (Math.cos(course) * speed * 60) / hz;
    y += (Math.sin(course) * speed * 60) / hz;
    const view = director.update({ x, y, z, vx: Math.cos(course) * speed, vy: Math.sin(course) * speed, angle }, {
      ms: 1000 / hz, time: i / hz, width: 1000, height: 840, viewportScale: 1, intro: 0, follow: true, push, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: false, calm,
    });
    camera.set(view, 1000, 840);
    const p = camera.project(x, y, z), off = angle - view.yaw!;
    seen.push({ yaw: view.turned!, nose: Math.atan2(Math.sin(off), Math.cos(off)), x: p.x / 1000 - 0.5, size: p.scale });
  }
  return seen;
}
const reach = (values: number[]) => Math.max(...values) - Math.min(...values);

test('from behind, the camera swings round after the car: late, gently, looking into the turn, and never past it', () => {
  const corner = (step: number) => ({ angle: Math.min(Math.PI / 2, Math.max(0, step - 60) * 0.04) });
  const seen = chase(260, corner), turn = seen.slice(60, 100);
  const behind = Math.max(...turn.map((s) => s.nose));
  assert.ok(behind > 0.3 && behind < 0.75, `the car turns ${behind.toFixed(2)} ahead of it`);
  assert.ok(Math.min(...turn.map((s) => s.x)) < -0.07, 'the car makes room on the inside of the turn');
  assert.ok(Math.abs(seen[259].x) < 0.01 && Math.abs(seen[259].nose) < 0.03, 'and is back in the middle after it');
  assert.ok(Math.max(...seen.map((s) => s.yaw)) < Math.PI / 2 + 0.02, 'swings past the car');
  const kick = Math.max(...seen.slice(2).map((s, i) => Math.abs(s.yaw - 2 * seen[i + 1].yaw + seen[i].yaw)));
  assert.ok(kick < 0.006, `jerks ${kick.toFixed(4)}`);
  for (const hz of [30, 144]) {
    const other = chase(260, corner, hz);
    for (const step of [80, 95, 110]) assert.ok(Math.abs(other[Math.round((step * hz) / 60)].yaw - seen[step].yaw) < 0.08, `another swing at ${hz} Hz`);
  }
});

test('from behind, a car that twitches does not take the camera along, and neither does reversing', () => {
  const twitch = chase(300, (step) => ({ angle: 0.05 * Math.sin(step * 0.35) })).slice(120);
  assert.ok(reach(twitch.map((s) => s.yaw)) < 0.025, `${reach(twitch.map((s) => s.yaw)).toFixed(3)}`);
  const back = chase(200, (step) => ({ angle: 0, course: step < 60 ? 0 : Math.PI, speed: 4 }));
  assert.ok(reach(back.map((s) => s.yaw)) < 0.01, 'turns round to look back');
});

test('from behind, a car that lands turned round is caught up with, not overshot', () => {
  const seen = chase(300, (step) => ({ angle: Math.min(2.8, Math.max(0, step - 60) * 0.04), course: 0, speed: step < 130 ? 14 : 2, z: step >= 60 && step < 130 ? 60 : 0 }));
  assert.ok(Math.max(...seen.slice(60, 128).map((s) => Math.abs(s.yaw))) < 0.05, 'it spins along in the air');
  assert.ok(Math.min(...seen.slice(131).map((s) => s.nose)) > -0.1, 'overshoots');
  assert.ok(Math.abs(seen[200].nose) < 0.1, 'is still not behind the car');
});

test('from behind, the camera falls back when the car leaps away and closes up when it brakes, unless asked for less motion', () => {
  const go = (step: number) => ({ angle: 0, speed: Math.min(19, step * 0.3), push: step < 63 ? 0.3 : 0 });
  const stop = (step: number) => ({ angle: 0, speed: step < 100 ? 19 : Math.max(0, 19 - (step - 100) * 0.5), push: step >= 100 && step < 138 ? -0.5 : 0 });
  const away = chase(300, go).map((s) => s.size), braking = chase(300, stop).map((s) => s.size);
  assert.ok(Math.min(...away) < away[299] * 0.95 && Math.max(...braking) > braking[299] * 1.03);
  const calm = chase(300, go, 60, true);
  assert.ok(Math.min(...calm.map((s) => s.size)) > calm[299].size * 0.995);
  assert.ok(reach(chase(260, (step) => ({ angle: Math.max(0, step - 60) * 0.03 }), 60, true).map((s) => s.x)) < 0.01, 'the car wanders off the middle');
});

test('in a jump the horizon stays where it is behind the car, and a spin does not turn the camera', () => {
  const director = new Director(), camera = new Camera();
  let yaw = 0;
  for (let step = 0; step < 240; step++) {
    const z = step < 60 ? 0 : Math.max(0, 260 * Math.sin(((step - 60) / 150) * Math.PI));
    const car = { x: step * 18, y: 0, z, vx: 18, vy: 0, angle: z > 0 ? ((step - 60) / 150) * Math.PI * 2 : 0 };
    camera.set(director.update(car, { ms: 1000 / 60, time: step / 60, width: 390, height: 844, viewportScale: 0.55, intro: 0, follow: true, push: 0, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: false, calm: false }), 390, 844);
    yaw = Math.max(yaw, Math.abs(director.view.yaw!));
    const at = camera.project(car.x, car.y, car.z);
    assert.ok(at.scale > 0 && at.y > 0 && at.y < 844, `the car is at ${at.y.toFixed(0)} px`);
    assert.ok(Math.abs(camera.horizon - 844 * 0.19) < 2, `the horizon is at ${camera.horizon.toFixed(0)} px`);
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

test('with the horizon in the picture, everything up to a distance lies within the land it gives for that', () => {
  const camera = new Camera();
  for (const yaw of [0, 0.8, 2.2, -1.9]) {
    camera.set({ x: 0, y: 0, tilt: 1.28, zoom: 3, lens: 0.85, yaw }, 1180, 820, 4000);
    assert.ok(camera.sky && camera.far === 4000);
    const { left, right, top, bottom } = camera.within(1500);
    for (let x = -4000; x <= 4000; x += 100) for (let y = -4000; y <= 4000; y += 100) for (const z of [0, 60, 300]) {
      const p = camera.project(x, y, z), depth = (camera.focal * 820) / (2 * p.scale);
      if (depth < 0 || depth > 1500 || p.x < 0 || p.x > 1180 || p.y < 0 || p.y > 820) continue;
      assert.ok(x >= left - 1 && x <= right + 1 && y >= top - 1 && y <= bottom + 1, `${x}, ${y}, ${z}`);
    }
  }
});

test('looking down there is no sky and no haze, and it draws as far as it always did', () => {
  lap(1440, 900, 1, ({ camera }) => assert.ok(!camera.sky && camera.haze === 0));
  const director = new Director(), camera = new Camera();
  camera.set(director.update({ x: 0, y: 0, z: 0, vx: 0, vy: 0, angle: 0 }, { ms: 16, time: 0, width: 390, height: 844, viewportScale: 0.55, intro: 1, push: 0, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: true, calm: false }), 390, 844);
  assert.ok(!camera.sky && camera.haze === 0, 'on the grid');
});

/** What V2 shows: its camera and zoom, as App.tsx moves them. */
class V2View {
  private x = NaN;
  private y = NaN;
  zoom = NaN;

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

  test(`at any speed the car is about as large as in V2 on ${name}, no direction has a tenth less road to see, and the camera backs off as it gets faster`, () => {
    for (let way = 0; way < 16; way++) {
      const angle = (way / 8) * Math.PI, ux = Math.cos(angle), uy = Math.sin(angle);
      let before = Infinity;
      for (const speed of [2, 8, 10, 13, 16, 19]) {
        const director = new Director(), camera = new Camera(), v2 = new V2View(width, height);
        const car = { x: 0, y: 0, z: 0, vx: ux * speed, vy: uy * speed, angle };
        for (let step = 0; step < 240; step++) {
          car.x += car.vx;
          car.y += car.vy;
          v2.step(car);
          camera.set(director.update(car, { ms: 1000 / 60, time: 0, width, height, viewportScale: scale, intro: 0, push: 0, kerb: 0, slip: 0, drift: 0, bravo: 0, circuit: false, calm: false }), width, height);
        }
        const at = `at speed ${speed}, heading ${(angle * 57.3).toFixed(0)}`;
        const size = camera.project(car.x, car.y, 0).scale / v2.zoom;
        assert.ok(size > 0.94 && size < 1.12, `${(size * 100).toFixed(0)}% as large ${at}`);
        assert.ok(director.view.zoom < before, `no further back ${at}`);
        before = director.view.zoom;
        if (speed < 8) continue;
        const ahead = (far: number) => ({ x: car.x + ux * far, y: car.y + uy * far });
        const now = sight(ahead, inView(camera)), then = sight(ahead, (x, y) => v2.shows(x, y));
        assert.ok(now >= then * 0.9, `${now} against ${then} units ${at}`);
      }
    }
  });

  test(`round a lap V3 looks as close as V2 on ${name}, with a little more road ahead`, () => {
    const v2 = new V2View(width, height);
    let sum = 0, sumV2 = 0, size = 0, short = 0, frames = 0;
    lap(width, height, scale, ({ step, car, camera }) => {
      v2.step(car);
      if (step < 60 || Math.hypot(car.vx, car.vy) < 8) return;
      const { at } = lapPosition(car.x, car.y), road = (far: number) => pointOnLap(at + far);
      const now = sight(road, inView(camera)), then = sight(road, (x, y) => v2.shows(x, y));
      sum += now; sumV2 += then; frames++;
      size += camera.project(car.x, car.y, 0).scale / v2.zoom;
      if (now < then * 0.85) short++;
    });
    const larger = size / frames, further = sum / sumV2;
    const said = `the car is ${(larger * 100).toFixed(0)}% as large, the road ${(further * 100).toFixed(0)}% as long, much shorter in ${short} of ${frames} frames`;
    assert.ok(larger > 0.99 && larger < 1.07 && further > 1.03 && further < 1.16 && short < frames * 0.02, said);
  });
}
