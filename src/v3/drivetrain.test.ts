import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stepCar, type CarState } from '../physics';
import { getGridSlotPosition, trackPoints } from '../track';
import {
  createDrivetrain,
  IDLE_RPM,
  REDLINE_RPM,
  rpmInGear,
  stepDrivetrain,
  TOP_GEAR,
  type DrivetrainInput,
  type DrivetrainState,
} from './drivetrain';

const TOP_SPEED = 19;
const COASTING: DrivetrainInput = { speedRatio: 0, throttle: false, brake: false, held: false, airborne: false, slide: 0 };

function run(s: DrivetrainState, steps: number, input: Partial<DrivetrainInput>, each?: (s: DrivetrainState) => void) {
  for (let i = 0; i < steps; i++) {
    stepDrivetrain(s, { ...COASTING, ...input });
    each?.(s);
  }
  return s;
}

/** On the grid with the engine warm. */
const idling = () => run(createDrivetrain(), 90, { held: true });

/** The real physics from a standstill, flat out in a straight line. */
function launch(s: DrivetrainState, steps: number, each: (s: DrivetrainState, step: number, speedRatio: number) => void) {
  let v = 0;
  for (let i = 0; i < steps; i++) {
    v = (v + 0.6) * 0.97;
    stepDrivetrain(s, { ...COASTING, speedRatio: v / TOP_SPEED, throttle: true });
    each(s, i, v / TOP_SPEED);
  }
}

/** Drives the circuit by chasing a point ahead on a smoothed centreline, lifting for corners. */
function driveCircuit(seconds: number, each: (s: DrivetrainState) => void) {
  const raw: { x: number; y: number }[] = [];
  for (let i = 0; i < trackPoints.length - 1; i++) {
    const a = trackPoints[i];
    const b = trackPoints[i + 1];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20);
    for (let k = 0; k < n; k++) raw.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  const line = raw.map((_, i) => {
    let x = 0;
    let y = 0;
    for (let k = -15; k <= 15; k++) {
      const p = raw[(i + k + raw.length) % raw.length];
      x += p.x / 31;
      y += p.y / 31;
    }
    return { x, y };
  });
  const start = getGridSlotPosition(0);
  const car: CarState = { x: start.x, y: start.y, vx: 0, vy: 0, angle: 0 };
  const s = idling();
  let index = 0;
  for (let tick = 0; tick < seconds * 60; tick++) {
    const away = (k: number) => Math.hypot(line[k % line.length].x - car.x, line[k % line.length].y - car.y);
    for (let k = index; k < index + 60; k++) if (away(k) < away(index)) index = k;
    const speed = Math.hypot(car.vx, car.vy);
    const turn = (ahead: number) => {
      const p = line[(index + Math.round(ahead)) % line.length];
      const e = Math.atan2(p.y - car.y, p.x - car.x) - car.angle;
      return Math.atan2(Math.sin(e), Math.cos(e));
    };
    const steer = turn(8 + speed * 1.2);
    const gas = speed < 10 || Math.abs(turn(12 + speed * 2.3)) < 0.62;
    const brake = speed > 13 && Math.abs(steer) > 0.5;
    const info = stepCar(car, { gas, brake, steer: Math.abs(steer) > 0.03 ? Math.sign(steer) : 0 });
    stepDrivetrain(s, {
      speedRatio: Math.hypot(car.vx, car.vy) / TOP_SPEED, throttle: gas, brake, held: false, airborne: false,
      slide: info.isOnTrack ? Math.min(1, Math.abs(info.lateralSpeed) / 8) : 0,
    });
    each(s);
  }
}

describe('V3 drivetrain', () => {
  it('gives the same revs, shifts and pops for the same drive', () => {
    const log = () => {
      const seen: number[] = [];
      driveCircuit(15, (s) => seen.push(s.rpm, s.gear, s.pops));
      return seen;
    };
    assert.deepEqual(log(), log());
  });

  it('turns over, catches and settles to a lumpy idle', () => {
    const s = createDrivetrain();
    run(s, 10, { held: true });
    assert.ok(s.cranking && s.rpm < 400, `cranking at ${s.rpm}`);
    run(s, 110, { held: true });
    assert.equal(s.cranking, false);
    const revs: number[] = [];
    run(s, 300, { held: true }, () => revs.push(s.rpm));
    const mean = revs.reduce((a, b) => a + b) / revs.length;
    assert.ok(Math.abs(mean - IDLE_RPM) < 120, `idles at ${mean}`);
    assert.ok(Math.max(...revs) - Math.min(...revs) > 60, 'an idle that never moves sounds dead');
  });

  it('fires at once if the car is already being driven', () => {
    const s = createDrivetrain();
    run(s, 2, { throttle: true });
    assert.equal(s.cranking, false);
  });

  it('revs freely on the grid and bounces off the limiter', () => {
    const s = idling();
    let toRedline = 0;
    while (s.rpm < REDLINE_RPM - 100 && toRedline < 120) {
      run(s, 1, { held: true, throttle: true });
      toRedline++;
    }
    assert.ok(toRedline > 12 && toRedline < 48, `${toRedline} steps to the redline`);
    let cuts = 0;
    let cutting = false;
    run(s, 120, { held: true, throttle: true }, () => {
      if (s.limiter && !cutting) cuts++;
      cutting = s.limiter;
      assert.ok(s.rpm <= REDLINE_RPM + 120 && s.rpm > 7800, `${s.rpm}`);
      assert.equal(s.gear, 0);
    });
    assert.ok(cuts >= 12 && cuts <= 30, `${cuts} cuts in two seconds`);
  });

  it('flares in first off the line, then works up through every gear', () => {
    const s = idling();
    const shifts: number[] = [];
    let flare = 0;
    launch(s, 300, (now, i, speedRatio) => {
      // How far the spinning wheels run ahead of the road
      if (i < 12) flare = Math.max(flare, now.rpm - rpmInGear(speedRatio, 1));
      if (now.shiftUp) shifts.push(i);
    });
    assert.ok(flare > 3000, `only ${flare} rpm of wheelspin`);
    assert.equal(s.gear, TOP_GEAR);
    assert.equal(shifts.length, TOP_GEAR - 1);
    assert.ok(shifts[0] > 15, `out of first after ${shifts[0]} steps`);
    for (let i = 1; i < shifts.length; i++) assert.ok(shifts[i] - shifts[i - 1] >= 27, `shifts ${shifts[i] - shifts[i - 1]} steps apart`);
  });

  it('gives a lap a rhythm: a few shifts, no hunting', () => {
    const shifts: { at: number; up: boolean }[] = [];
    const gears = new Set<number>();
    let tick = 0;
    driveCircuit(40, (s) => {
      if (++tick < 240) return;
      gears.add(s.gear);
      if (s.shiftUp || s.shiftDown) shifts.push({ at: tick, up: s.shiftUp });
    });
    const perLap = (shifts.length / (tick - 240)) * 60 * 12;
    assert.ok(perLap > 5 && perLap < 16, `${perLap.toFixed(1)} shifts a lap`);
    assert.ok(gears.size >= 3, `gears used: ${[...gears].join(', ')}`);
    for (let i = 1; i < shifts.length; i++) {
      // Going back on a shift this soon is what hunting sounds like
      if (shifts[i].up !== shifts[i - 1].up) assert.ok(shifts[i].at - shifts[i - 1].at > 20, `changed its mind after ${shifts[i].at - shifts[i - 1].at} steps`);
    }
  });

  it('holds its gear at a steady speed', () => {
    for (let speed = 0.05; speed < 1.03; speed += 0.03) {
      for (const throttle of [true, false]) {
        const s = idling();
        run(s, 240, { speedRatio: speed, throttle });
        const { shiftUps, shiftDowns } = s;
        run(s, 240, { speedRatio: speed, throttle });
        assert.equal(s.shiftUps + s.shiftDowns, shiftUps + shiftDowns, `hunting at ${speed.toFixed(2)}, throttle ${throttle}`);
      }
    }
  });

  it('pops after a lift at high revs, and not at low ones', () => {
    const loud = run(idling(), 200, { speedRatio: 0.95, throttle: true });
    const before = loud.pops;
    run(loud, 90, { speedRatio: 0.9 });
    assert.ok(loud.pops - before >= 1 && loud.pops - before <= 9, `${loud.pops - before} pops`);

    const quiet = run(idling(), 200, { speedRatio: 0.02, throttle: false });
    const none = quiet.pops;
    run(quiet, 200, { speedRatio: 0.02 });
    assert.equal(quiet.pops, none);
  });

  it('flags each event for one step and counts it once', () => {
    let ups = 0;
    let downs = 0;
    let pops = 0;
    let last: DrivetrainState | null = null;
    driveCircuit(25, (s) => {
      if (s.shiftUp) ups++;
      if (s.shiftDown) downs++;
      if (s.overrunPop) pops++;
      last = s;
    });
    assert.deepEqual([ups, downs], [last!.shiftUps, last!.shiftDowns]);
    assert.equal(pops, last!.pops);
    assert.ok(ups > 0 && downs > 0 && pops > 0);
  });

  it('lets the engine race in the air without changing gear', () => {
    const s = run(idling(), 200, { speedRatio: 0.6, throttle: true });
    const { gear, rpm } = s;
    run(s, 25, { speedRatio: 0.6, throttle: true, airborne: true });
    assert.equal(s.gear, gear);
    assert.ok(s.rpm > rpm, `${rpm} then ${s.rpm}`);
  });

  it('shrugs off a bad number from the game', () => {
    const s = run(idling(), 100, { speedRatio: 0.7, throttle: true });
    run(s, 1, { speedRatio: NaN, slide: NaN, throttle: true });
    run(s, 100, { speedRatio: 0.7, throttle: true });
    assert.ok(s.rpm > 5000 && s.rpm < REDLINE_RPM, `${s.rpm}`);
  });

  it('always turns faster when the car goes faster', () => {
    for (let gear = 1; gear <= TOP_GEAR; gear++) {
      for (let v = 0.01; v < 1.03; v += 0.01) assert.ok(rpmInGear(v + 0.01, gear) > rpmInGear(v, gear));
    }
  });
});
