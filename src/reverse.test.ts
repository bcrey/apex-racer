import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLapState, updateLap } from './lap';
import { NO_INPUT, stepCar, type CarState, type DriveInput } from './physics';
import { createGearbox, shiftGear, stepReverse } from './reverse';
import { createAirState, stepStuntCar } from './stuntPark';
import { getGridSlotPosition, START_FINISH_X } from './track';

const GAS: DriveInput = { gas: true, brake: false, steer: 0 };
const BRAKE: DriveInput = { gas: false, brake: true, steer: 0 };

function drive(vx = 0) {
  const start = getGridSlotPosition(0);
  const car: CarState = { x: start.x, y: start.y, vx, vy: 0, angle: 0 };
  const box = createGearbox();
  const run = (input: DriveInput, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const pedals = shiftGear(box, input, car);
      (box.reverse ? stepReverse : stepCar)(car, pedals);
    }
  };
  const doubleTap = () => { run(BRAKE, 5); run(NO_INPUT, 6); };
  return { car, box, run, doubleTap };
}

describe('reverse gear', () => {
  it('backs up on a double tap, to a third of top speed', () => {
    const { car, box, run, doubleTap } = drive();
    doubleTap();
    run(BRAKE, 110);
    assert.equal(box.reverse, true);
    assert.ok(car.vx < -6 && car.vx > -7, `reversing at ${car.vx}`);
  });

  it('backs up once the brake has been held for a second at a stop', () => {
    const { car, box, run } = drive();
    run(BRAKE, 60);
    assert.equal(box.reverse, false);
    assert.equal(car.vx, 0);
    run(BRAKE, 50);
    assert.equal(box.reverse, true);
    assert.ok(car.vx < -4, `reversing at ${car.vx}`);
  });

  it('counts that second from where the car stops, not from where it brakes', () => {
    const { car, box, run } = drive(19);
    let steps = 0;
    for (; Math.hypot(car.vx, car.vy) > 0.5; steps++) run(BRAKE, 1);
    assert.ok(steps > 10);
    run(BRAKE, 60);
    assert.equal(box.reverse, false);
    run(BRAKE, 1);
    assert.equal(box.reverse, true);
  });

  it('starts the second again when the brake is let go or the gas goes down', () => {
    for (const other of [NO_INPUT, { ...BRAKE, gas: true }]) {
      const { car, box, run } = drive();
      run(BRAKE, 50);
      run(other, 1);
      Object.assign(car, { vx: 0, vy: 0 });
      run(BRAKE, 55);
      assert.equal(box.reverse, false);
    }
  });

  it('skips the second only for two quick taps', () => {
    const quick = drive();
    quick.doubleTap();
    quick.run(BRAKE, 1);
    assert.equal(quick.box.reverse, true);
    const slow = drive();
    slow.run(BRAKE, 5);
    slow.run(NO_INPUT, 40);
    slow.run(BRAKE, 50);
    assert.equal(slow.box.reverse, false);
    const long = drive();
    long.run(BRAKE, 40);
    long.run(NO_INPUT, 5);
    long.run(BRAKE, 50);
    assert.equal(long.box.reverse, false);
  });

  it('brakes to a stop first', () => {
    const { car, box, run, doubleTap } = drive(15);
    doubleTap();
    run(BRAKE, 3);
    assert.equal(box.reverse, false);
    assert.ok(car.vx > 2);
    run(BRAKE, 80);
    assert.equal(box.reverse, true);
    assert.ok(car.vx < -3);
  });

  it('stays in reverse until the gas, which stops the car and drives off', () => {
    const { car, box, run, doubleTap } = drive();
    doubleTap();
    run(BRAKE, 100);
    run(NO_INPUT, 20);
    assert.ok(car.vx < -1, 'it rolls on');
    run(BRAKE, 40);
    assert.ok(car.vx < -3, 'one press is enough now');
    run(GAS, 60);
    assert.equal(box.reverse, false);
    assert.ok(car.vx > 5, `driving off at ${car.vx}`);
    run(BRAKE, 50);
    assert.equal(box.reverse, false);
    assert.ok(car.vx >= 0 && car.vx < 0.5, 'the brake is a brake again');
  });

  it('gets back out of the grass', () => {
    const { car, run, doubleTap } = drive();
    car.y += 600;
    doubleTap();
    run(BRAKE, 120);
    assert.ok(car.vx < -2);
  });

  it('swings the nose the other way', () => {
    const { car, run, doubleTap } = drive();
    doubleTap();
    run({ ...BRAKE, steer: 1 }, 30);
    assert.ok(car.angle < 0);
  });

  it('leaves forward driving exactly alone', () => {
    let seed = 7;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    let compared = 0;
    for (let round = 0; round < 300; round++) {
      const { car, box } = drive(random() * 19);
      car.angle = random() * 6;
      const plain = { ...car };
      let input = GAS;
      for (let i = 0, left = 0; i < 400; i++) {
        if (left-- <= 0) {
          input = { gas: random() < 0.6, brake: random() < 0.5, steer: Math.floor(random() * 3) - 1 };
          left = 2 + Math.floor(random() * 25);
        }
        const pedals = shiftGear(box, input, car);
        if (box.reverse) break;
        assert.equal(pedals, input);
        stepCar(car, pedals);
        stepCar(plain, input);
        assert.deepEqual(car, plain);
        compared++;
      }
    }
    assert.ok(compared > 20000, `only ${compared} steps compared`);
  });

  it('gives no lap for backing over the line and crossing it again', () => {
    const { car, box, run } = drive(8);
    car.x = START_FINISH_X - 20;
    const lap = createLapState();
    const events: string[] = [];
    let tick = 0;
    const lapRun = (input: DriveInput, steps: number) => {
      for (let i = 0; i < steps; i++) {
        const prev = { x: car.x, y: car.y };
        run(input, 1);
        const event = updateLap(lap, prev, car, ++tick);
        if (event) events.push(event.type);
      }
    };
    lapRun(GAS, 10);
    const started = lap.startTick;
    lapRun(BRAKE, 5); lapRun(NO_INPUT, 6); lapRun(BRAKE, 150);
    assert.equal(box.reverse, true);
    assert.ok(car.x < START_FINISH_X);
    lapRun(GAS, 120);
    assert.ok(car.x > START_FINISH_X);
    assert.deepEqual(events, ['start']);
    assert.equal(lap.startTick, started, 'the clock never stopped');
  });

  it('works in Stunt Park, and not in the air', () => {
    const car: CarState = { x: 0, y: 0, vx: 0, vy: 0, angle: 0 };
    const air = createAirState();
    const box = createGearbox();
    const run = (input: DriveInput, steps: number, aloft = false) => {
      for (let i = 0; i < steps; i++) {
        const pedals = shiftGear(box, input, car, aloft);
        stepStuntCar(car, air, pedals, box.reverse ? stepReverse : undefined);
      }
    };
    run(BRAKE, 5, true); run(NO_INPUT, 6, true); run(BRAKE, 100, true);
    assert.equal(box.reverse, false);
    run(BRAKE, 40);
    assert.equal(box.reverse, true);
    assert.ok(car.vx < -3);
  });
});
