// The V3 engine: a physical model of a 65-degree V6, not a recording and not a
// tone generator. Six cylinders fire in turn. Each one blows a pressure pulse
// down its own exhaust pipe; three pipes meet in a collector and one tailpipe
// per bank, and the waves bounce between valves, collector and open end the way
// they do in metal. Loud waves travel faster than quiet ones, so under load the
// pulses steepen on the way out: that is the rasp of a race exhaust. The six
// intake trumpets are modelled the same way and carry the howl.
//
// The pipes have fixed lengths, so their resonances stay put while the firing
// notes sweep through them. No two cycles are alike.

import { Biquad, Noise, TAU, clamp01, decay, fastTanh, pole } from './dsp.js';

const CYLINDERS = 6;
/** Crank degrees in a full four-stroke cycle. */
const CYCLE = 720;
const TABLE = 1024;
/** Crank degrees the pulse tables cover. */
const TABLE_SPAN = 360;

/** Firing offsets: bank A takes 0, 240 and 480, bank B the gaps between. No crank is perfect. */
const FIRES_AT = [0, 240.9, 479.3, 120.8, 359.4, 600.6];
/** Exhaust pipe from valve to collector, in metres. Bent to fit, so none match. */
const HEADER = [0.64, 0.655, 0.677, 0.646, 0.662, 0.683];
/**
 * Collector to open end, per bank. The engine sits across the car, so the front
 * bank's pipe has to pass under it and is longer. That keeps the two banks
 * distinct even on one speaker: without it the 1.5 and 4.5 orders cancel out.
 */
const TAIL = [1.12, 1.5];
/**
 * Intake valve to the mouth of each trumpet, short on the front bank and long on
 * the rear. Six alike ring on one note, and near the top of every gear the howl
 * thins out to a whistle; six different ones put the engine out of tune.
 */
const TRUMPET = [0.236, 0.237, 0.238, 0.31, 0.312, 0.314];
/** How strongly each cylinder fires. */
const STRENGTH = [1, 0.95, 1.04, 0.97, 1.05, 0.93];
/** The intake valve opens this many degrees after the exhaust valve. */
const INTAKE_OPENS = 225;
const INTAKE_SHUTS = 232;

/** Speed of sound in the exhaust and in the trumpets, in metres per second. */
const HOT_GAS = 565;
const COLD_AIR = 345;

/** Tailpipe area over header area, which decides how a wave splits at the collector. */
const COLLECTOR = 1.9;

/** Seconds to glide to each new set of revs: a little over one 60 Hz step. */
const GLIDE = 0.018;

// The car around the engine: bodywork, engine cover and cabin ring at their own
// pitches whatever the revs. [Hz, Q, gain]
const BODY = [[118, 2.2, 0.6], [330, 2.2, 0.55], [610, 2, 0.4], [1240, 2, 0.5], [2500, 1.8, 0.6]];

// Pressure at the exhaust valve against crank angle since it opened.
// `BLOWDOWN` is burnt gas bursting out; `PUSH` the piston clearing the rest;
// `GULP` what happens with no fire: the empty cylinder snatches gas back first.
const BLOWDOWN = new Float32Array(TABLE + 2);
const PUSH = new Float32Array(TABLE + 2);
const GULP = new Float32Array(TABLE + 2);
/** Air drawn in through the trumpet, then the slam as the intake valve shuts. */
const SUCK = new Float32Array(TABLE + 2);
for (let i = 0; i < TABLE; i++) {
  const deg = (i * TABLE_SPAN) / TABLE;
  const hump = (from, to) => (deg > from && deg < to ? Math.sin((Math.PI * (deg - from)) / (to - from)) : 0);
  const burst = (peak) => Math.pow(deg / peak, 1.15) * Math.exp(1.15 * (1 - deg / peak));
  BLOWDOWN[i] = burst(21);
  PUSH[i] = hump(0, 245) ** 2;
  GULP[i] = 0.6 * hump(70, 240) ** 2 - 1.5 * burst(17);
  SUCK[i] = 1.25 * hump(INTAKE_SHUTS, INTAKE_SHUTS + 36) - hump(0, INTAKE_SHUTS) ** 1.5;
}

export class EngineKernel {
  constructor(sampleRate, seed = 7) {
    this.sampleRate = sampleRate;
    this.noise = new Noise(seed);

    // Where the game wants the engine, and where it has got to
    this.target = { rpm: 0, load: 0, throttle: 0, road: 0, running: 0, cranking: 0, spark: 1 };
    this.rpmGlide = 0;
    this.rpmStep = 0;
    this.glideLeft = 0;
    this.rpm = 0;
    this.load = 0;
    this.throttle = 0;
    this.road = 0;
    this.running = 0;
    this.cranking = 0;
    /** 0 while the ignition is cut, between gears or on the limiter. */
    this.spark = 1;
    /** How hot the exhaust is: builds under load, feeds the burble after a lift. */
    this.heat = 0;

    /** Relative levels, so a test can listen to one part alone. */
    this.mix = { exhaust: 1, intake: 1, mechanical: 1 };

    // Per cylinder
    this.angle = Float64Array.from(FIRES_AT, (deg) => (CYCLE - deg) % CYCLE);
    this.jitter = new Float32Array(CYLINDERS);
    this.fire = new Float32Array(CYLINDERS);
    /** 1 when a cylinder did not burn this time round and will snatch gas back instead. */
    this.empty = new Float32Array(CYLINDERS);
    this.breath = new Float32Array(CYLINDERS).fill(1);
    this.valveTone = new Float32Array(CYLINDERS);
    this.valveLoss = new Float32Array(CYLINDERS);
    this.trumpetLoss = new Float32Array(CYLINDERS);

    // Every pipe is a ring buffer; all share one write position
    const samples = (metres, speed) => (metres / speed) * sampleRate;
    this.headerDelay = Float32Array.from(HEADER, (m) => samples(m, HOT_GAS));
    this.tailDelay = Float32Array.from(TAIL, (m) => samples(m, HOT_GAS));
    this.trumpetDelay = Float32Array.from(TRUMPET, (m) => samples(m * 2, COLD_AIR));
    this.size = 1;
    while (this.size < Math.max(...this.tailDelay, ...this.trumpetDelay) + 64) this.size *= 2;
    this.mask = this.size - 1;
    this.write = 0;
    const pipes = (count) => Array.from({ length: count }, () => new Float32Array(this.size));
    this.headerOut = pipes(CYLINDERS);
    this.headerBack = pipes(CYLINDERS);
    this.trumpet = pipes(CYLINDERS);
    this.tailOut = pipes(2);
    this.tailBack = pipes(2);
    /** Samples a wave of height 1 gains on its way down the tailpipe. */
    this.steepen = 36 * (sampleRate / 48000);

    // Per bank
    this.mouth = new Float32Array(2);
    this.mouthLow = new Float32Array(2);
    this.jetLow = new Float32Array(2);
    this.popLevel = new Float32Array(2);
    this.popHiss = new Float32Array(2);
    this.popAge = new Float32Array(2).fill(1e6);
    this.popBank = 0;

    this.intakeLow = 0;
    this.wander = 0;
    this.flutter = 0;
    this.valveClick = 0;
    this.timingGear = 0;
    this.finalDrive = 0;
    this.starterGear = 0;

    this.clickTone = new Biquad().bandpass(sampleRate, 3400, 1.1);
    const ring = (detune) => BODY.map(([freq, q]) => new Biquad().bandpass(sampleRate, freq * detune, q));
    this.bodyLeft = ring(0.985);
    this.bodyRight = ring(1.02);
    this.rumbleLeft = new Biquad().highpass(sampleRate, 34);
    this.rumbleRight = new Biquad().highpass(sampleRate, 34);
    this.topLeft = new Biquad().lowpass(sampleRate, 10500, 0.6);
    this.topRight = new Biquad().lowpass(sampleRate, 10500, 0.6);

    this.k = {
      rpm: pole(sampleRate, 30),
      pedal: pole(sampleRate, 18),
      spark: pole(sampleRate, 70),
      heatUp: pole(sampleRate, 0.8),
      coolDown: pole(sampleRate, 0.22),
      wander: pole(sampleRate, 3.5),
      flutter: pole(sampleRate, 45),
      valve: pole(sampleRate, 7600),
      mouth: pole(sampleRate, 2600),
      radiate: pole(sampleRate, 1150),
      trumpet: pole(sampleRate, 2400),
      intakeRadiate: pole(sampleRate, 640),
      jet: pole(sampleRate, 1500),
      click: decay(sampleRate, 0.0011),
      popHiss: decay(sampleRate, 0.011),
    };
  }

  /** What the engine should be doing now. Every value glides, so once a frame is enough. */
  set({ rpm, load, throttle, road, running, cranking = false, cut = false }) {
    const t = this.target;
    if (this.running < 0.001) this.rpm = this.rpmGlide = rpm;
    t.rpm = rpm;
    t.load = load;
    t.throttle = throttle;
    t.road = road;
    t.running = running ? 1 : 0;
    t.cranking = cranking ? 1 : 0;
    t.spark = cut ? 0 : 1;
    this.glideLeft = Math.round(this.sampleRate * GLIDE);
    this.rpmStep = (rpm - this.rpmGlide) / this.glideLeft;
  }

  /** Lights a pocket of unburnt fuel in one of the tailpipes. `strength` is 0 to 1. */
  pop(strength) {
    const bank = this.popBank;
    this.popBank = 1 - bank;
    this.popLevel[bank] = 0.45 + strength * 2.1;
    this.popHiss[bank] = 0.35 + strength;
    this.popAge[bank] = 0;
  }

  /** A cylinder starts a new cycle: decide how this one burns. */
  newCycle(c) {
    const { noise, load, spark } = this;
    // Off the throttle at low revs it still burns enough to turn itself over
    const idling = clamp01(1.6 - this.rpm / 1500) * (1 - this.throttle);
    const uneven = 0.055 + 0.13 * (1 - load);
    let fire = (0.13 + 0.45 * idling + 0.87 * load) * (1 + uneven * noise.bell());
    if (load < 0.25 && spark > 0.5 && noise.unit() < 0.06 + 0.24 * this.heat) {
      // On the overrun most cycles are dead and a few catch: the burble
      fire += (0.2 + 0.7 * noise.unit()) * (0.3 + this.heat) * (1 - idling);
    }
    // A hot cam at idle misses a beat now and then
    if (noise.unit() < 0.06 * idling) fire *= 0.2;
    this.fire[c] = Math.max(0.02, fire) * STRENGTH[c] * (1 - this.cranking) * (0.12 + 0.88 * spark);
    this.empty[c] = clamp01(1 - 1.5 * fire);
    this.breath[c] = 1 + 0.07 * noise.bell();
    // The spark is never at quite the same moment twice. Measured from true each
    // time, or the cylinders would wander out of step.
    const jitter = noise.bell() * (0.5 + 1.4 * idling);
    this.angle[c] += jitter - this.jitter[c];
    this.jitter[c] = jitter;
  }

  /** Adds `n` samples of engine to `left` and `right`. */
  process(left, right, n) {
    const { k, target, mask, angle, fire, empty, noise, mix, sampleRate } = this;
    if (target.running === 0 && this.running < 0.0005) {
      this.running = 0;
      return;
    }
    const degreesPerRpm = 6 / sampleRate;
    const toTable = TABLE / TABLE_SPAN;

    for (let i = 0; i < n; i++) {
      if (this.glideLeft > 0) {
        this.glideLeft--;
        this.rpmGlide += this.rpmStep;
      }
      this.rpm += (this.rpmGlide - this.rpm) * k.rpm;
      this.load += (target.load - this.load) * k.pedal;
      this.throttle += (target.throttle - this.throttle) * k.pedal;
      this.road += (target.road - this.road) * k.pedal;
      this.running += (target.running - this.running) * k.pedal;
      this.cranking += (target.cranking - this.cranking) * k.pedal;
      this.spark += (target.spark - this.spark) * k.spark;
      const { rpm, load, running } = this;
      const revs = rpm / 9000;
      const hotter = load * revs - this.heat;
      this.heat += hotter * (hotter > 0 ? k.heatUp : k.coolDown);

      // Combustion tugs the crank about, so the pitch is alive
      this.wander += (noise.next() - this.wander) * k.wander;
      this.flutter += (noise.next() - this.flutter) * k.flutter;
      const turn = rpm * degreesPerRpm * (1 + this.wander * 0.16 + this.flutter * 0.05);

      const w = this.write;
      const open = (0.06 + 0.94 * this.throttle) * (0.4 + 0.6 * this.spark);
      const push = (0.17 + 0.15 * load) * running * (0.45 + 0.55 * this.spark);
      const gulp = (1 - load) * 0.4 * running * (0.4 + 0.6 * this.spark);
      const force = (0.6 + 0.4 * Math.min(1, revs * 1.35)) * running;
      const valveTone = 0.42 + 0.38 * load + 0.2 * revs;
      const inhale = open * (0.3 + 0.7 * revs) * running;
      // Gas leaves in its own time, so at low revs the burst fills fewer degrees
      const quick = rpm < 5200 ? Math.min(3.2, Math.pow(5200 / (rpm + 1), 0.62)) : 1;
      // Heard as an ear would, not a meter: it opens up for a quiet engine. Without
      // this an honest idle is lost under the crowd.
      const low = rpm < 4200 ? 1 - rpm / 4200 : 0;
      const near = 1 + (5.5 - 3.5 * load) * low * low;
      const hiss = noise.next();
      let collectorA = 0;
      let collectorB = 0;
      let trumpets = 0;

      for (let c = 0; c < CYLINDERS; c++) {
        angle[c] += turn;
        if (angle[c] >= CYCLE) {
          angle[c] -= CYCLE;
          this.newCycle(c);
          this.valveClick += 0.6 + 0.4 * revs;
        }
        const a = angle[c];

        // Exhaust valve open: a pulse goes out, and returning waves leak past the valve
        let source = 0;
        let bounce = 0.93;
        if (a >= 0 && a < TABLE_SPAN) {
          const at = a * toTable;
          const j = at | 0;
          const b = at * quick;
          const bj = b | 0;
          const blow = bj < TABLE ? (BLOWDOWN[bj] + (BLOWDOWN[bj + 1] - BLOWDOWN[bj]) * (b - bj)) * fire[c] * force : 0;
          // Gas tearing past the valve seat: noise that lives inside each pulse
          source = blow * (1 + hiss * 0.16) + PUSH[j] * push + (GULP[j] + (GULP[j + 1] - GULP[j]) * (at - j)) * gulp * empty[c] * (1 + hiss * 0.2);
          bounce -= PUSH[j] * 0.4;
        }
        this.valveTone[c] += (source - this.valveTone[c]) * valveTone;

        const out = this.headerOut[c];
        const back = this.headerBack[c];
        let whole = this.headerDelay[c] | 0;
        let part = this.headerDelay[c] - whole;
        let r = (w - whole) & mask;
        let q = (r - 1) & mask;
        this.valveLoss[c] += (back[r] + (back[q] - back[r]) * part - this.valveLoss[c]) * k.valve;
        out[w] = this.valveTone[c] + this.valveLoss[c] * bounce;
        const arriving = out[r] + (out[q] - out[r]) * part;
        if (c < 3) collectorA += arriving;
        else collectorB += arriving;

        // Intake: the piston pulls, the valve slams, and the trumpet rings
        let ia = a - INTAKE_OPENS;
        if (ia < 0) ia += CYCLE;
        let draw = 0;
        let shut = 0.9;
        if (ia < TABLE_SPAN) {
          draw = SUCK[(ia * toTable) | 0] * this.breath[c] * inhale;
          if (ia < INTAKE_SHUTS) {
            shut = 0.45;
            draw *= 1 + hiss * 0.3;
          }
        }
        const horn = this.trumpet[c];
        whole = this.trumpetDelay[c] | 0;
        part = this.trumpetDelay[c] - whole;
        r = (w - whole) & mask;
        q = (r - 1) & mask;
        this.trumpetLoss[c] += (horn[r] + (horn[q] - horn[r]) * part - this.trumpetLoss[c]) * k.trumpet;
        const wave = draw - this.trumpetLoss[c] * 0.78 * shut;
        horn[w] = wave;
        trumpets += wave;
      }

      let bankA = 0;
      let bankB = 0;
      for (let b = 0; b < 2; b++) {
        const out = this.tailOut[b];
        const back = this.tailBack[b];
        const delay = this.tailDelay[b];
        let whole = delay | 0;
        let part = delay - whole;
        let r = (w - whole) & mask;
        let q = (r - 1) & mask;

        // Three headers meet a tailpipe: they share one pressure, and whatever
        // does not fit goes back up the other pipes
        const fromMouth = back[r] + (back[q] - back[r]) * part;
        const arriving = b === 0 ? collectorA : collectorB;
        const pressure = (2 * (arriving + COLLECTOR * fromMouth)) / (3 + COLLECTOR);
        for (let c = b * 3; c < b * 3 + 3; c++) {
          const line = this.headerOut[c];
          const hw = this.headerDelay[c] | 0;
          const hr = (w - hw) & mask;
          const hq = (hr - 1) & mask;
          this.headerBack[c][w] = (pressure - (line[hr] + (line[hq] - line[hr]) * (this.headerDelay[c] - hw))) * 0.93;
        }

        // Fuel going off in the pipe: a crack, then the pipe rings with it
        let burst = 0;
        if (this.popAge[b] < sampleRate * 0.09) {
          const ms = (this.popAge[b]++ * 1000) / sampleRate;
          const crack = ms < 0.18 ? ms / 0.18 : Math.exp(-(ms - 0.18) / 1.5);
          burst = this.popLevel[b] * (crack - 0.42 * Math.exp(-((ms - 4.2) ** 2) / 3.4)) + this.popHiss[b] * noise.next();
          this.popHiss[b] *= k.popHiss;
        }
        out[w] = pressure - fromMouth + burst;

        // Loud parts of the wave outrun the quiet parts, so the front steepens
        let early = (out[r] + (out[q] - out[r]) * part) * this.steepen;
        if (early > 28) early = 28;
        else if (early < -14) early = -14;
        whole = (delay - early) | 0;
        part = delay - early - whole;
        r = (w - whole) & mask;
        q = (r - 1) & mask;
        const atMouth = out[r] + (out[q] - out[r]) * part;

        // The open end throws the low notes back and lets the high ones out
        this.mouth[b] += (atMouth - this.mouth[b]) * k.mouth;
        const reflected = -0.86 * this.mouth[b];
        back[w] = reflected;
        const flow = atMouth - reflected;
        this.mouthLow[b] += (flow - this.mouthLow[b]) * k.radiate;
        let voice = (flow - this.mouthLow[b]) * 1.15 + flow * 0.13;

        // Jet noise at the tip, strongest at the peak of each pulse
        const speed = flow > 0 ? flow : flow * -0.5;
        const tear = noise.next() * speed * (0.04 + 0.1 * load) * (0.35 + 0.65 * revs);
        this.jetLow[b] += (tear - this.jetLow[b]) * k.jet;
        voice += tear - this.jetLow[b];
        if (b === 0) bankA = voice;
        else bankB = voice;
      }
      this.write = (w + 1) & mask;

      // Trumpets: heard from outside, so the lowest notes thin out
      this.intakeLow += (trumpets - this.intakeLow) * k.intakeRadiate;
      const induction = (trumpets - this.intakeLow) * 0.8 + trumpets * 0.16;

      // Valve gear, timing gears, straight-cut final drive and, for a moment, the starter
      this.valveClick *= k.click;
      this.timingGear += (rpm / 60) * (23 / sampleRate);
      this.timingGear -= this.timingGear | 0;
      this.finalDrive += (this.road * 3190) / sampleRate;
      this.finalDrive -= this.finalDrive | 0;
      let mechanical = this.clickTone.tick(this.valveClick * noise.next()) * 0.05 * running
        + (Math.sin(this.timingGear * TAU) * (0.3 + 0.7 * load) + 0.8 * Math.sin(this.finalDrive * TAU)) * revs * (1 + this.flutter * 3) * 0.0035;
      if (this.cranking > 0.01) {
        // The starter labours as each piston comes up on compression
        const labour = 1 + 0.35 * Math.sin((angle[0] / 120) * TAU);
        this.starterGear += ((rpm / 60) * 118 * (1.12 - 0.12 * labour)) / sampleRate;
        this.starterGear -= this.starterGear | 0;
        mechanical += this.cranking * labour * (0.05 * (this.starterGear - 0.5) + 0.02 * noise.next());
      }

      const centre = induction * 0.24 * near * mix.intake + mechanical * mix.mechanical;
      let l = (bankA * 0.95 + bankB * 0.4) * near * mix.exhaust + centre;
      let r = (bankA * 0.4 + bankB * 0.95) * near * mix.exhaust + centre;
      let ringLeft = 0;
      let ringRight = 0;
      for (let b = 0; b < BODY.length; b++) {
        ringLeft += this.bodyLeft[b].tick(l) * BODY[b][2];
        ringRight += this.bodyRight[b].tick(r) * BODY[b][2];
      }
      l = this.rumbleLeft.tick(l * 0.6 + ringLeft);
      r = this.rumbleRight.tick(r * 0.6 + ringRight);
      left[i] += this.topLeft.tick(fastTanh(l * 0.55));
      right[i] += this.topRight.tick(fastTanh(r * 0.55));
    }
  }
}
