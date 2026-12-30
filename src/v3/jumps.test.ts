import assert from 'node:assert/strict';
import test from 'node:test';
import type { CarState } from '../physics';
import { createAirState, rampsInRect, stepStuntCar, type Ramp } from '../stuntPark';
import { archHeights, bodyMatrix } from './car';
import { JumpField, jumpHeight, KICKER } from './jumps';
import { CarRig } from './rig';
import { createRandom } from './textures';

const field = new JumpField();
const ground = (x: number, y: number) => field.height(x, y);
const jumps = rampsInRect(-9000, -9000, 9000, 9000);

type Step = { z: number; pitch: number; arc: number; ground: number; sink: number; body: number; hang: number; landed: boolean; fall: number; impact: number | null };

/** How deep the bodywork is in the ground, wherever that is deepest: its underside, from bumper to bumper. */
function depth({ x, y, angle }: { x: number; y: number; angle: number }, { z, lie }: ReturnType<CarRig['pose']>) {
  const m = bodyMatrix(angle, lie.pitch, lie.roll);
  let most = -Infinity;
  for (const a of [-21, -14, -7, 0, 7, 14, 21]) {
    for (const b of [-11, -5.5, 0, 5.5, 11]) most = Math.max(most, ground(x + a * m[0] + b * m[3], y + a * m[1] + b * m[4]) - (z + a * m[2] + b * m[5]));
  }
  return most;
}

/** Drives at a jump on full gas and notes, step by step, what the physics did and what was drawn. `phase` is where the car starts in the bumps of the road. */
function drive(from: { x: number; y: number }, angle: number, speed: number, steer = 0, steps = 200, phase = 0): Step[] {
  const car: CarState = { ...from, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle };
  const air = createAirState(), rig = new CarRig(phase);
  return Array.from({ length: steps }, () => {
    const input = { gas: true, brake: false, steer: air.z > 0 ? steer : 0 };
    const { event } = stepStuntCar(car, air, input);
    const { landed, fall } = rig.step({ ...car, z: air.z, input, onRoad: true, ground });
    const pose = rig.pose(1), { z, lie } = pose;
    const flat = Math.cos(lie.pitch);
    const sink = [15, -15].map((a) => ground(car.x + a * Math.cos(car.angle) * flat, car.y + a * Math.sin(car.angle) * flat) - (z + a * Math.sin(lie.pitch)));
    const hang = Math.max(...archHeights(pose).map((arch, i) => arch - pose.ride[i]));
    return { z, pitch: lie.pitch, arc: air.z, ground: ground(car.x, car.y), sink: Math.max(...sink), body: depth(car, pose), hang, landed, fall, impact: event?.type === 'land' ? event.impact : null };
  });
}

const longest = (steps: Step[], when: (s: Step) => boolean) => {
  let run = 0, most = 0;
  for (const s of steps) most = Math.max(most, (run = when(s) ? run + 1 : 0));
  return most;
};

test('every jump starts and ends on the ground, where the physics says it does', () => {
  for (const jump of jumps.slice(0, 120)) {
    const c = Math.cos(jump.angle), s = Math.sin(jump.angle);
    const at = (u: number, v: number) => jumpHeight(jump, jump.x + u * c - v * s, jump.y + u * s + v * c);
    const rim: [number, number][] = jump.kind === 'bump'
      ? Array.from({ length: 24 }, (_, i) => [Math.cos(i / 24 * 2 * Math.PI) * jump.halfWidth, Math.sin(i / 24 * 2 * Math.PI) * jump.halfWidth])
      : [-0.9, -0.4, 0, 0.6, 0.9].flatMap((k): [number, number][] => [
        [-jump.halfLength, k * jump.halfWidth], [jump.halfLength, k * jump.halfWidth], [k * jump.halfLength, -jump.halfWidth], [k * jump.halfLength, jump.halfWidth],
      ]);
    for (const [u, v] of rim) {
      assert.equal(at(u * 1.001, v * 1.001), 0);
      assert.ok(at(u * 0.99, v * 0.99) < 4, `${jump.kind} ${jump.id} has a wall at its edge`);
    }
    assert.ok(at(jump.kind === 'bump' ? 0 : KICKER.lip, 0) > 25);
  }
});

test('hit head-on, a kicker throws the drawn car onto the arc of the physics and both land together', () => {
  /** Nothing else to land on for a long way ahead. */
  const alone = (jump: Ramp) => Math.hypot(jump.x, jump.y) < 7000 && jumps.every((other) => {
    const dx = other.x - jump.x, dy = other.y - jump.y, c = Math.cos(jump.angle), s = Math.sin(jump.angle);
    const ahead = dx * c + dy * s;
    return other === jump || ahead < -300 || ahead > 1700 || Math.abs(dy * c - dx * s) > 330;
  });
  const clear = jumps.filter((jump) => jump.kind === 'kicker' && alone(jump)).slice(0, 12);
  assert.ok(clear.length > 3);
  for (const jump of clear) {
    for (const speed of [9, 13, 17, 19]) {
      const from = { x: jump.x - Math.cos(jump.angle) * 190, y: jump.y - Math.sin(jump.angle) * 190 };
      const steps = drive(from, jump.angle, speed, 0, 130);
      const down = steps.findIndex((s) => s.impact !== null), seen = steps.findIndex((s) => s.landed);
      assert.equal(seen, down, `jump ${jump.id} at ${speed}`);
      assert.ok(Math.abs(Math.max(...steps.map((s) => s.z)) - Math.max(...steps.map((s) => s.arc))) < 6);
      assert.ok(Math.abs(steps[seen].fall - steps[down].impact!) < 1.5, 'it lands as hard as it falls');
    }
  }
});

test('whatever a car hits, from wherever, it is never drawn snapping, stuck in timber or left hanging', () => {
  const random = createRandom(5);
  let sunk = 0, count = 0;
  for (let n = 0; n < 500; n++) {
    const jump = jumps[Math.floor(random() * jumps.length)];
    const angle = random() * Math.PI * 2, speed = 3 + random() * 16, off = (random() - 0.5) * 260;
    const from = { x: jump.x - Math.cos(angle) * 420 - Math.sin(angle) * off, y: jump.y - Math.sin(angle) * 420 + Math.cos(angle) * off };
    const steer = random() < 0.6 ? 0 : random() < 0.5 ? -1 : 1;
    // On clear ground, or the first step is a leap onto a jump
    if ([-40, 0, 40].some((a) => ground(from.x + a * Math.cos(angle), from.y + a * Math.sin(angle)) > 0)) continue;
    const steps = drive(from, angle, speed, steer);
    const name = `run ${n}, ${jump.kind} ${jump.id}`;
    steps.forEach((s, i) => assert.ok(i === 0 || s.z - steps[i - 1].z > -16, `${name} drops at step ${i}`));
    assert.ok(longest(steps, (s) => s.sink > 5) <= 5, `${name} sinks`);
    assert.ok(Math.max(...steps.map((s) => s.body)) < 6, `${name} has bodywork in the timber`);
    assert.ok(longest(steps, (s) => s.arc === 0 && s.ground === 0 && s.z > 6) <= 10, `${name} hangs in the air`);
    assert.ok(longest(steps, (s) => Math.abs(s.pitch) > 0.95) <= 5, `${name} stands on end`);
    sunk += steps.filter((s) => s.sink > 5).length;
    count += steps.length;
  }
  assert.ok(sunk / count < 0.002, `${sunk} of ${count} steps inside a surface`);
});

test('up a ramp, over it and down again, the wheels stay in their arches', () => {
  const kicker = jumps.find((jump) => jump.kind === 'kicker')!;
  // The bumps of the road shake the wheels as well, so from ten places in them, 50 and 80 being among the worst
  for (const phase of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]) {
    for (const speed of [6, 11, 16, 19]) {
      for (const askew of [0, 0.5, 1.1, Math.PI / 2, 2.4, Math.PI]) {
        const angle = kicker.angle + askew;
        const steps = drive({ x: kicker.x - Math.cos(angle) * 260, y: kicker.y - Math.sin(angle) * 260 }, angle, speed, 0, 120, phase);
        const name = `at ${speed}, ${askew} off its line, from ${phase}`;
        const out = steps.filter((s) => s.hang > 4.2).length, mean = steps.reduce((sum, s) => sum + s.hang, 0) / steps.length;
        assert.ok(out <= 9, `${name} a wheel is out of its arch for ${out} steps`);
        assert.ok(mean < 2, `${name} wheels hang ${mean} below their arches`);
      }
    }
  }
});

test('a car left standing on a jump, however askew, settles on it and lies still', () => {
  const random = createRandom(9);
  for (let n = 0; n < 400; n++) {
    const jump = jumps[Math.floor(random() * jumps.length)], angle = random() * Math.PI * 2;
    const x = jump.x + (random() - 0.5) * 2.2 * jump.halfLength, y = jump.y + (random() - 0.5) * 2.2 * jump.halfWidth;
    const rig = new CarRig(), name = `${jump.kind} ${jump.id}, spot ${n}`;
    const poses = Array.from({ length: 150 }, () => {
      rig.step({ x, y, angle, vx: 0, vy: 0, z: 0, input: { gas: false, brake: false, steer: 0 }, onRoad: true, ground });
      return rig.pose(1);
    }).slice(100);
    const spread = (of: (pose: (typeof poses)[number]) => number) => Math.max(...poses.map(of)) - Math.min(...poses.map(of));
    assert.ok(spread((p) => p.z) < 0.6 && spread((p) => p.lie.pitch * 14) < 0.6 && spread((p) => p.lie.roll * 11) < 0.6, `${name} shivers`);
    assert.ok(depth({ x, y, angle }, poses[0]) < 5, `${name} is stuck in the timber`);
  }
});
