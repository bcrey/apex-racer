import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createDrivetrain } from '../drivetrain';
import { EngineKernel } from './engine.js';
import { joinModules } from './joinModules';
import { Limiter, RaceKernel } from './kernel.js';
import { SAMPLES } from './samples.js';
import { toFrame, type RaceSoundState, type SoundFrame } from './state';

const RATE = 48000;
const STEP = RATE / 60;

const driving: SoundFrame = {
  rpm: 8000, load: 1, throttle: 1, cranking: false, cut: false, wheelspin: 0, pops: 0, popStrength: 0, shiftUps: 0, shiftDowns: 0,
  speed: 0.9, brake: false, slide: 0, drift: 0, kerb: 0, grass: 0, water: 0, airborne: false, crowd: 0, cheer: false, sea: 0, night: 0, running: true, fresh: false,
};

function render(kernel: InstanceType<typeof RaceKernel>, steps: number, frame: (step: number) => Partial<SoundFrame> | null) {
  const left = new Float32Array(steps * STEP);
  const right = new Float32Array(steps * STEP);
  for (let s = 0; s < steps; s++) {
    const next = frame(s);
    if (next) kernel.set({ ...driving, ...next });
    kernel.process(left.subarray(s * STEP, (s + 1) * STEP), right.subarray(s * STEP, (s + 1) * STEP), STEP);
  }
  return { left, right };
}

/** The engine alone, held at one speed; the first half second is left to settle. */
function engineAt(rpm: number, load: number, seconds = 1.5, extra = {}) {
  const engine = new EngineKernel(RATE);
  const n = Math.round(RATE * (seconds + 0.5));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  engine.set({ rpm, load, throttle: load, road: rpm / 9000, running: true, ...extra });
  engine.process(left, right, n);
  return left.subarray(RATE / 2);
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
const peak = (x: Float32Array) => x.reduce((top, v) => Math.max(top, Math.abs(v)), 0);
const dB = (ratio: number) => 20 * Math.log10(ratio);

/** Strength of the tone at `freq`, through a Hann window. */
function tone(x: Float32Array, freq: number) {
  let re = 0;
  let im = 0;
  for (let i = 0; i < x.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length);
    re += x[i] * w * Math.cos((2 * Math.PI * freq * i) / RATE);
    im += x[i] * w * Math.sin((2 * Math.PI * freq * i) / RATE);
  }
  return Math.hypot(re, im) / x.length;
}

/** The strongest tone near an order of the engine: its pitch wanders a little. */
function order(x: Float32Array, rpm: number, o: number) {
  let best = 0;
  for (let bend = -0.012; bend <= 0.012; bend += 0.002) best = Math.max(best, tone(x, (rpm / 60) * o * (1 + bend)));
  return best;
}

describe('V3 engine sound', () => {
  it('sings on the orders of two banks of three', () => {
    for (const rpm of [4500, 6000, 8000]) {
      const x = engineAt(rpm, 1);
      const main = [1.5, 3, 4.5, 6].map((o) => order(x, rpm, o));
      const between = [1, 2, 2.5, 3.5, 4, 5].map((o) => order(x, rpm, o));
      const strongest = Math.max(...main);
      assert.ok(dB(Math.max(...between) / strongest) < -12, `${rpm}: a stray order at ${dB(Math.max(...between) / strongest).toFixed(1)} dB`);
      assert.ok(main.filter((level) => dB(level / strongest) > -20).length >= 3, `${rpm}: too few strong orders`);
    }
  });

  it('never repeats itself, and never loses the beat', () => {
    const rpm = 7000;
    const x = engineAt(rpm, 1);
    const cycle = (RATE * 120) / rpm;
    let alike = 0;
    for (let lag = Math.floor(cycle * 0.985); lag < cycle * 1.015; lag++) {
      let ab = 0;
      let aa = 0;
      let bb = 0;
      for (let i = 0; i + lag < x.length; i += 3) {
        ab += x[i] * x[i + lag];
        aa += x[i] * x[i];
        bb += x[i + lag] * x[i + lag];
      }
      alike = Math.max(alike, ab / Math.sqrt(aa * bb));
    }
    assert.ok(alike > 0.7 && alike < 0.99, `successive cycles are ${alike.toFixed(3)} alike`);
  });

  it('is far louder pulling than coasting, and louder at the top than the bottom', () => {
    const pulling = rms(engineAt(8000, 1));
    assert.ok(dB(pulling / rms(engineAt(8000, 0))) > 6);
    assert.ok(dB(pulling / rms(engineAt(2500, 1))) > 5);
  });

  it('goes quiet when the ignition is cut', () => {
    assert.ok(dB(rms(engineAt(8900, 1)) / rms(engineAt(8900, 0, 1.5, { throttle: 1, cut: true }))) > 9);
  });

  it('keeps its resonances where they are while the revs move', () => {
    // The rear trumpets ring near 830 Hz and the front ones near 1090 Hz, whichever order is passing through
    for (const [ring, orders] of [[830, [6, 7.5, 9]], [1090, [7.5, 9, 10.5]]] as const) {
      for (const o of orders) {
        const rpm = (ring * 60) / o;
        const x = engineAt(rpm, 1);
        assert.ok(order(x, rpm, o) > order(x, rpm, o + 3) * 1.2, `${ring} Hz: order ${o} at ${rpm.toFixed(0)}`);
      }
    }
  });

  it('howls near the top of a gear without thinning out to a whistle', () => {
    for (const rpm of [8000, 8400, 8700, 9000]) {
      const x = engineAt(rpm, 1);
      const [top, ...rest] = [1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12].map((o) => order(x, rpm, o) ** 2).sort((a, b) => b - a);
      assert.ok(top < rest.reduce((sum, power) => sum + power, 0) * 1.5, `${rpm}: one tone drowns the others`);
    }
  });
});

describe('V3 sound kernel', () => {
  const sounds = Object.entries(SAMPLES as Record<string, () => { left: Float32Array; right: Float32Array; rate: number; loop: boolean }>).map(([name, make]) => [name, make()] as const);
  const loaded = () => {
    const kernel = new RaceKernel(RATE);
    for (const [name, sound] of sounds) kernel.load(name, sound);
    return kernel;
  };

  it('is silent until the game speaks', () => {
    const { left } = render(loaded(), 30, () => null);
    assert.equal(peak(left), 0);
  });

  it('never clips or breaks with everything happening at once', () => {
    const kernel = loaded();
    const { left, right } = render(kernel, 300, (s) => {
      if (s % 50 === 0) kernel.cue(['countdown', 'lap', 'invalid', 'jump', 'land', 'crash'][(s / 50) % 6], 1);
      return {
        rpm: 1000 + ((s * 311) % 8000), pops: s, popStrength: 1, shiftUps: s >> 3, shiftDowns: s >> 4, slide: 1, kerb: 1, grass: 1, water: 1,
        crowd: 1, cheer: s % 60 < 5, sea: 1, night: (s % 100) / 100, brake: s % 40 < 9, airborne: s % 90 > 70, wheelspin: 1, speed: (s % 80) / 80,
      };
    });
    assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite));
    assert.ok(Math.max(peak(left), peak(right)) <= 0.8901, `peak ${peak(left)}`);
    assert.ok(rms(left) > 0.05);
  });

  it('sounds the same every time from the same drive', () => {
    const drive = () => render(loaded(), 60, (s) => ({ rpm: 3000 + s * 90, slide: s / 60, crowd: 0.5 })).left;
    assert.deepEqual(drive(), drive());
  });

  it('counts pops across frames, races and late arrivals', () => {
    const count = (pops: number[]) => {
      const kernel = loaded();
      let heard = 0;
      kernel.engine.pop = () => void heard++;
      render(kernel, pops.length, (s) => ({ pops: pops[s], popStrength: 0.8 }));
      return heard;
    };
    assert.equal(count([0, 1, 1, 1]), 1);
    assert.equal(count([0, 2, 2, 2, 2, 2]), 2, 'two in one frame');
    assert.equal(count([7, 7, 7, 7]), 0, 'joining a race already running');
    assert.equal(count([9, 0, 0, 1, 1]), 1, 'a new race starts from zero');
  });

  it('does not catch up on pops and shifts after a pause', () => {
    const kernel = loaded();
    let heard = 0;
    kernel.engine.pop = kernel.shift = () => void heard++;
    const later = { pops: 9, shiftUps: 6, shiftDowns: 5, popStrength: 0.8 };
    render(kernel, 6, (s) => (s < 3 ? { pops: 1 } : { ...later, fresh: s === 3 }));
    assert.equal(heard, 0);
    render(kernel, 2, () => ({ ...later, pops: 10, shiftUps: 7 }));
    assert.equal(heard, 2, 'and hears the next ones');
  });

  it('makes an overrun pop you can hear', () => {
    const quiet = { load: 0, throttle: 0, rpm: 5500, speed: 0 };
    const level = (pops: (s: number) => number) => peak(render(loaded(), 60, (s) => ({ ...quiet, pops: pops(s), popStrength: 0.8 })).left.subarray(RATE / 2));
    const silent = level(() => 4);
    assert.ok(level((s) => (s >= 40 ? 5 : 4)) > silent * 2);
  });

  it('falls silent if the game stops talking to it', () => {
    const { left } = render(loaded(), 240, (s) => (s < 60 ? { crowd: 1, sea: 1 } : null));
    assert.ok(rms(left.subarray(RATE / 2, RATE)) > 0.03);
    assert.ok(rms(left.subarray(RATE * 3.7)) < 0.003, `${rms(left.subarray(RATE * 3.7))}`);
  });

  it('waits a moment for a sound still baking, then lets it go', () => {
    const bell = sounds.find(([name]) => name === 'startBell')![1];
    const heard = (steps: number) => {
      const kernel = new RaceKernel(RATE);
      kernel.cue('countdown', false);
      render(kernel, steps, () => null);
      kernel.load('startBell', bell);
      return peak(render(kernel, 20, () => null).left);
    };
    assert.ok(heard(6) > 0.05);
    assert.equal(heard(60), 0);
  });

  it('bakes clean samples and seamless loops', () => {
    for (const [name, { left, right, loop }] of sounds) {
      for (const side of [left, right]) {
        assert.ok(side.every(Number.isFinite), `${name} is broken`);
        assert.ok(peak(side) <= 0.95, `${name} peaks at ${peak(side)}`);
        assert.ok(rms(side) > 0.005, `${name} is silent`);
        if (!loop) continue;
        let step = 0;
        for (let i = 1; i < side.length; i++) step = Math.max(step, Math.abs(side[i] - side[i - 1]));
        assert.ok(Math.abs(side[0] - side[side.length - 1]) <= step, `${name} clicks where it loops`);
      }
    }
  });

  it('still runs when its files are joined into one module for the audio thread', async () => {
    const read = (name: string) => readFileSync(new URL(`./${name}.js`, import.meta.url), 'utf8');
    const source = joinModules(['dsp', 'engine', 'road', 'kernel', 'samples'].map(read));
    assert.doesNotMatch(source, /^import /m);
    const joined = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
    assert.deepEqual(Object.keys(joined.SAMPLES), Object.keys(SAMPLES));
    const { left } = render(new joined.RaceKernel(RATE), 20, () => ({}));
    assert.ok(rms(left) > 0.01);
  });
});

describe('V3 limiter', () => {
  it('holds any signal under the ceiling and leaves quiet ones alone', () => {
    const limiter = new Limiter(RATE, 0.89);
    const left = Float32Array.from({ length: RATE }, (_, i) => Math.sin(i * 0.05) * (i % 9000 < 40 ? 4 : 0.5));
    const right = left.map((v) => v * 0.7);
    limiter.process(left, right, left.length);
    assert.ok(peak(left) <= 0.8901, `${peak(left)}`);

    const calm = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i * 0.05) * 0.5);
    const out = calm.slice();
    new Limiter(RATE).process(out, calm.slice(), calm.length);
    const late = out.findIndex((v) => Math.abs(v) > 1e-6);
    assert.ok(late < RATE * 0.004, `${late} samples late`);
    for (let i = late; i < 4000; i++) assert.ok(Math.abs(out[i] - calm[i - late + 1]) < 1e-6);
  });
});

describe('V3 sound state', () => {
  it('sends the kernel plain numbers in range whatever the game says', () => {
    const state: RaceSoundState = {
      drivetrain: createDrivetrain(), speedRatio: 7, throttle: true, brake: false, slide: 3, drift: -1, kerb: NaN, grass: 0.5, water: 2,
      airborne: false, crowd: 1.5, cheer: false, sea: -0.2, night: 0.3, running: true,
    };
    const frame = toFrame(state);
    assert.deepEqual([frame.slide, frame.drift, frame.kerb, frame.grass, frame.water, frame.crowd, frame.sea, frame.night], [1, 0, 0, 0.5, 1, 1, 0, 0.3]);
    assert.ok(frame.speed <= 1.1);
    assert.deepEqual(structuredClone(frame), frame);
  });
});
