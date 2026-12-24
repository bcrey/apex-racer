// Renders the V3 sound to WAV files without a browser, to listen to or to measure.
// It runs the same kernel the game runs, driven by the real physics and gearbox.
//
//   npx tsx scripts/v3/render-sound.ts [folder] [scene ...]
//
// Scenes: lap (default), grid, sweep, road, places, cues, or all.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDistanceToTrack, PHYSICS_HZ, stepCar, type CarState } from '../../src/physics';
import { createLapState, updateLap } from '../../src/lap';
import { getGridSlotPosition, HALF_TRACK_WIDTH, START_FINISH_X, START_FINISH_Y, trackPoints } from '../../src/track';
import { createDrivetrain, stepDrivetrain } from '../../src/v3/drivetrain';
import { RaceKernel } from '../../src/v3/audio/kernel.js';
import { SAMPLES } from '../../src/v3/audio/samples.js';
import { toFrame, type RaceSoundState } from '../../src/v3/audio/state';

const SAMPLE_RATE = 48000;
const PER_STEP = SAMPLE_RATE / PHYSICS_HZ;
const TOP_SPEED = 19;

type Kernel = InstanceType<typeof RaceKernel>;
type Scene = { seconds: number; step: (t: number, kernel: Kernel) => RaceSoundState };

const drivetrain = () => createDrivetrain();
const parked = (state: Partial<RaceSoundState> & Pick<RaceSoundState, 'drivetrain'>): RaceSoundState => ({
  speedRatio: 0, throttle: false, brake: false, slide: 0, drift: 0, kerb: 0, grass: 0, water: 0,
  airborne: false, crowd: 0, cheer: false, sea: 0, night: 0, running: true, ...state,
});

/** The centreline with its corners rounded off, a point every 20 units. */
function racingLine() {
  const raw: { x: number; y: number }[] = [];
  for (let i = 0; i < trackPoints.length - 1; i++) {
    const a = trackPoints[i];
    const b = trackPoints[i + 1];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20);
    for (let k = 0; k < n; k++) raw.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return raw.map((_, i) => {
    let x = 0;
    let y = 0;
    for (let k = -15; k <= 15; k++) {
      const p = raw[(i + k + raw.length) % raw.length];
      x += p.x / 31;
      y += p.y / 31;
    }
    return { x, y };
  });
}

/** The start, with some revving, then `laps` laps by a driver who lifts and brakes for corners. */
function lapScene(seconds = 40): Scene {
  const line = racingLine();
  const start = getGridSlotPosition(0);
  const car: CarState = { x: start.x, y: start.y, vx: 0, vy: 0, angle: 0 };
  const engine = drivetrain();
  const lap = createLapState();
  let index = 0;
  let tick = 0;
  let best = Infinity;
  let drift = 0;
  let cheer = 0;
  return {
    seconds,
    step(t, kernel) {
      const held = t < 3;
      const beat = Math.round(t * PHYSICS_HZ);
      if (beat % PHYSICS_HZ === 0 && beat <= 180) kernel.cue('countdown', beat === 180);
      if (beat === 180) cheer = 30;
      let gas = held ? (t > 0.9 && t < 1.25) || (t > 1.65 && t < 1.9) || t > 2.35 : true;
      let brake = false;
      let slide = 0;
      let speed = 0;
      if (!held) {
        for (let k = index; k < index + 60; k++) {
          const p = line[k % line.length];
          const q = line[index % line.length];
          if (Math.hypot(p.x - car.x, p.y - car.y) < Math.hypot(q.x - car.x, q.y - car.y)) index = k;
        }
        const aim = (steps: number) => {
          const p = line[(index + steps) % line.length];
          const turn = Math.atan2(p.y - car.y, p.x - car.x) - car.angle;
          return Math.atan2(Math.sin(turn), Math.cos(turn));
        };
        speed = Math.hypot(car.vx, car.vy);
        const near = aim(Math.round(8 + speed * 1.2));
        const far = Math.abs(aim(Math.round(12 + speed * 2.3)));
        gas = speed < 10 || far < 0.62;
        brake = speed > 13 && Math.abs(near) > 0.5;
        const from = { x: car.x, y: car.y };
        const info = stepCar(car, { gas, brake, steer: Math.abs(near) > 0.03 ? Math.sign(near) : 0 });
        const event = updateLap(lap, from, car, ++tick);
        if (event?.type === 'finish') {
          kernel.cue('lap', event.ticks < best);
          best = Math.min(best, event.ticks);
          cheer = 10;
        }
        speed = Math.hypot(car.vx, car.vy);
        slide = info.isOnTrack ? Math.min(1, Math.abs(info.lateralSpeed) / 8) : 0;
      }
      drift += ((slide > 0.35 ? 1 : 0) - drift) * 0.03;
      stepDrivetrain(engine, { speedRatio: speed / TOP_SPEED, throttle: gas, brake, held, airborne: false, slide });
      const off = getDistanceToTrack(car);
      return parked({
        drivetrain: engine, speedRatio: speed / TOP_SPEED, throttle: gas, brake, slide, drift,
        kerb: off > HALF_TRACK_WIDTH - 30 && off < HALF_TRACK_WIDTH + 10 ? 1 : 0,
        grass: off > HALF_TRACK_WIDTH ? 1 : 0,
        crowd: Math.max(0, 1 - Math.hypot(car.x - START_FINISH_X, car.y - START_FINISH_Y) / 1500),
        cheer: cheer-- > 0,
        sea: Math.min(1, Math.max(0, (car.y - 800) / 2000)),
      });
    },
  };
}

/** Blipping the throttle in neutral, then holding it on the limiter. */
function gridScene(): Scene {
  const engine = drivetrain();
  return {
    seconds: 9,
    step(t) {
      const throttle = (t > 1.6 && t < 1.85) || (t > 2.7 && t < 2.95) || (t > 3.2 && t < 3.5) || (t > 4.6 && t < 6.2);
      stepDrivetrain(engine, { speedRatio: 0, throttle, brake: false, held: true, airborne: false, slide: 0 });
      return parked({ drivetrain: engine, throttle, crowd: 0.8 });
    },
  };
}

/** Smoothly up the rev range on full load, then down it with the throttle shut. */
function sweepScene(): Scene {
  const engine = { ...drivetrain(), cranking: false };
  return {
    seconds: 12,
    step(t) {
      const up = t < 6;
      const revs = up ? t / 6 : Math.max(0, 1 - (t - 6.5) / 5);
      engine.rpm = 1200 + 7800 * Math.min(1, revs);
      engine.throttle = engine.load = t < 6.5 ? 1 : 0;
      return parked({ drivetrain: engine, throttle: t < 6.5 });
    },
  };
}

/** The road with the engine off: wind, a growing slide, a drift, kerbs, grass, water, a landing. */
function roadScene(): Scene {
  const engine = drivetrain();
  let landed = false;
  return {
    seconds: 24,
    step(t, kernel) {
      if (t > 21 && !landed) {
        landed = true;
        kernel.cue('land', 0.8);
      }
      return parked({
        drivetrain: engine,
        speedRatio: t < 4 ? t / 4 : 0.8,
        slide: t > 4 && t < 11 ? Math.min(0.9, (t - 4) / 4) : 0,
        drift: t > 8 && t < 11 ? Math.min(1, t - 8) : 0,
        kerb: t > 12 && t < 14 ? 1 : 0,
        grass: t > 15 && t < 17 ? 1 : 0,
        water: t > 18 && t < 20 ? 1 : 0,
        running: true,
      });
    },
  };
}

/** Standing still beside each part of the circuit: the stand, the shore, the night. */
function placesScene(): Scene {
  const engine = drivetrain();
  return {
    seconds: 40,
    step: (t) => parked({
      drivetrain: engine, running: false,
      crowd: t < 12 ? 1 : 0, cheer: t > 4 && t < 4.2, sea: t > 13 && t < 31 ? 1 : 0, night: t > 32 ? 1 : 0,
    }),
  };
}

/** Every one-shot in turn. */
function cuesScene(): Scene {
  const engine = drivetrain();
  const cues: [string, number | boolean][] = [
    ['countdown', false], ['countdown', false], ['countdown', false], ['countdown', true], ['lap', false], ['lap', true],
    ['invalid', 0], ['jump', 0], ['land', 0.15], ['land', 0.5], ['land', 1], ['knock', 0.1], ['knock', 0.5], ['knock', 1], ['crash', 0],
  ];
  let next = 0;
  return {
    seconds: 38,
    step(t, kernel) {
      const at = next < 4 ? next : 4 + (next - 4) * 2.8;
      if (next < cues.length && t >= at) kernel.cue(...cues[next++]);
      return parked({ drivetrain: engine, running: false });
    },
  };
}

const SCENES: Record<string, () => Scene> = { lap: lapScene, grid: gridScene, sweep: sweepScene, road: roadScene, places: placesScene, cues: cuesScene };

function writeWav(file: string, left: Float32Array, right: Float32Array) {
  const bytes = Buffer.alloc(44 + left.length * 4);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + left.length * 4, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(SAMPLE_RATE, 24);
  bytes.writeUInt32LE(SAMPLE_RATE * 4, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(left.length * 4, 40);
  const sample = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (let i = 0; i < left.length; i++) {
    bytes.writeInt16LE(sample(left[i]), 44 + i * 4);
    bytes.writeInt16LE(sample(right[i]), 46 + i * 4);
  }
  writeFileSync(file, bytes);
}

export function render(scene: Scene) {
  const kernel = new RaceKernel(SAMPLE_RATE);
  for (const [name, make] of Object.entries(SAMPLES)) kernel.load(name, make());
  const steps = Math.round(scene.seconds * PHYSICS_HZ);
  const left = new Float32Array(steps * PER_STEP);
  const right = new Float32Array(steps * PER_STEP);
  for (let s = 0; s < steps; s++) {
    kernel.set(toFrame(scene.step(s / PHYSICS_HZ, kernel)));
    const at = s * PER_STEP;
    kernel.process(left.subarray(at, at + PER_STEP), right.subarray(at, at + PER_STEP), PER_STEP);
  }
  return { left, right };
}

const [folder = 'sound-demo', ...wanted] = process.argv.slice(2);
const names = wanted.length === 0 ? ['lap'] : wanted.includes('all') ? Object.keys(SCENES) : wanted;
mkdirSync(folder, { recursive: true });
for (const name of names) {
  if (!SCENES[name]) throw new Error(`Unknown scene "${name}". Try: ${Object.keys(SCENES).join(', ')}`);
  const { left, right } = render(SCENES[name]());
  const file = join(folder, `${name}.wav`);
  writeWav(file, left, right);
  console.log(`${file}  ${(left.length / SAMPLE_RATE).toFixed(1)} s`);
}
