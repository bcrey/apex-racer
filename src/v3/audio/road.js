// Everything the V3 car does to the road, and the air to the car: tyres, kerbs,
// grass, water and wind. Each is a small model of the thing making the noise,
// and costs nothing while it is silent.

import { Biquad, Mode, Noise, TAU, clamp01, decay, fastTanh, pole } from './dsp.js';

/** Below this a voice is inaudible and is skipped. */
const SILENT = 0.0004;

/**
 * Tyre squeal: rubber that sticks, lets go and sticks again, hundreds of times a
 * second. Each tyre is a springy tread block dragged over the road by a friction
 * that is stronger at rest than in motion, which is all it takes to make it sing.
 * Four tyres, four pitches: they clash in a clumsy slide and fall into a chord in
 * a good, held drift.
 */
class Tyres {
  constructor(sampleRate, noise) {
    this.sampleRate = sampleRate;
    this.noise = noise;
    // [own pitch in Hz, note in a drift, how sideways before it speaks, left, right]
    this.voices = [[890, 840, 0.1, 0.85, 0.45], [957, 1260, 0.17, 0.4, 0.9], [1086, 1050, 0.26, 0.9, 0.5], [1216, 630, 0.36, 0.5, 0.85]]
      .map(([pitch, note, from, left, right]) => ({ pitch, note, from, left, right, x: 0, v: 0, drag: 0, load: 1, grain: 0 }));
    /** Sharpens the edges of each stick and slip, where the shriek is. */
    this.edge = sampleRate / (TAU * 900);
    this.slide = 0;
    this.drift = 0;
    this.scrub = 0;
    this.kFast = pole(sampleRate, 14);
    this.kSlow = pole(sampleRate, 3);
    this.kWander = pole(sampleRate, 5);
    this.kGrain = pole(sampleRate, 260);
    this.toneLeft = new Biquad().bandpass(sampleRate, 1650, 0.55);
    this.toneRight = new Biquad().bandpass(sampleRate, 1740, 0.55);
    this.scrubLeft = new Biquad().bandpass(sampleRate, 620, 0.6);
    this.scrubRight = new Biquad().bandpass(sampleRate, 700, 0.6);
  }

  process(left, right, n, sideways, drift, speed, spin) {
    // Wheels spinning up off the line drag rubber too, even standing still
    const slide = Math.max(sideways, spin * 0.6);
    if (slide < 0.01 && this.slide < 0.01) {
      this.slide = 0;
      for (const voice of this.voices) voice.v = voice.x = voice.drag = 0;
      return;
    }
    const { noise, voices, kFast, kSlow, kWander, kGrain, sampleRate } = this;
    // Rubber cannot howl at walking pace
    const rolling = Math.max(clamp01(speed * 3.2), spin);
    for (let i = 0; i < n; i++) {
      this.slide += (slide - this.slide) * kFast;
      this.drift += (drift - this.drift) * kSlow;
      const rough = (0.25 + 0.75 * this.slide) * (1 - 0.8 * this.drift);
      let l = 0;
      let r = 0;
      for (let t = 0; t < 4; t++) {
        const voice = voices[t];
        const pull = (this.slide - voice.from) * rolling;
        voice.drag += ((pull > 0 ? 0.12 + pull * 1.05 : 0) - voice.drag) * kFast;
        if (voice.drag < 0.01) continue;
        voice.load += (1 + noise.next() * 26 * rough - voice.load) * kWander;
        voice.grain += (noise.next() - voice.grain) * kGrain;
        const pitch = (voice.pitch + (voice.note - voice.pitch) * this.drift) * (0.94 + 0.16 * this.slide);
        const step = (TAU * pitch * (1 + (voice.load - 1) * 0.12)) / sampleRate;
        const slip = voice.drag - voice.v;
        const across = slip < 0 ? -slip : slip;
        const grip = (slip / (across + 0.03)) * (0.45 + 0.85 / (1 + across * 5)) * (voice.load + voice.grain * 1.6 * rough);
        const jerk = step * (grip - voice.x - 0.07 * voice.v);
        voice.v += jerk;
        voice.x += step * voice.v;
        const cry = voice.v * 0.6 + jerk * this.edge;
        l += cry * voice.left;
        r += cry * voice.right;
      }
      // The tread tearing: noise that comes and goes with the grain of the road
      this.scrub += (noise.next() - this.scrub) * kWander * 6;
      const tear = this.slide * this.slide * rolling * (0.55 + 2.2 * Math.abs(this.scrub)) * (1 - 0.45 * this.drift);
      left[i] += this.toneLeft.tick(fastTanh(l * 0.5)) * 0.18 + this.scrubLeft.tick(noise.next()) * tear * 0.26;
      right[i] += this.toneRight.tick(fastTanh(r * 0.5)) * 0.18 + this.scrubRight.tick(noise.next()) * tear * 0.26;
    }
  }
}

/** Kerb rumble strips: front then rear wheels drop off each ridge, and the car rings with it. */
class Kerb {
  constructor(sampleRate, noise) {
    this.noise = noise;
    this.level = 0;
    this.front = 0;
    this.rear = 0.37;
    this.click = 0;
    this.k = pole(sampleRate, 25);
    this.clickDecay = decay(sampleRate, 0.0016);
    this.perSample = 1 / sampleRate;
    // Tyre carcass, floor, door skins, trim
    this.modes = [[74, 0.022, 0.95], [171, 0.012, 0.8], [398, 0.0055, 0.6], [935, 0.0024, 0.45]].map(([freq, ring, gain]) => new Mode(sampleRate, freq, ring, gain));
    this.clickTone = new Biquad().bandpass(sampleRate, 1900, 0.7);
  }

  process(left, right, n, kerb, speed) {
    if (kerb < SILENT && this.level < SILENT) {
      this.level = 0;
      return;
    }
    const { noise, modes } = this;
    // Ridges about 70 cm apart: 145 a second flat out
    const ridges = speed * 145 * this.perSample;
    for (let i = 0; i < n; i++) {
      this.level += (kerb - this.level) * this.k;
      let hit = 0;
      this.front += ridges * (1 + 0.05 * noise.next());
      if (this.front >= 1) {
        this.front -= 1;
        hit = 0.8 + 0.35 * noise.next();
      }
      this.rear += ridges;
      if (this.rear >= 1) {
        this.rear -= 1;
        hit += 0.6 + 0.3 * noise.next();
      }
      if (hit > 0) this.click = hit;
      let out = 0;
      for (let m = 0; m < 4; m++) out += modes[m].tick(hit);
      this.click *= this.clickDecay;
      out += this.clickTone.tick(this.click * noise.next()) * 0.9;
      out = fastTanh(out * this.level * (0.35 + 0.65 * speed));
      left[i] += out * 0.135;
      right[i] += out * 0.12;
    }
  }
}

/** Off the road: soft ground drumming, grass whipping the floor, the odd stone. */
class Grass {
  constructor(sampleRate, noise) {
    this.noise = noise;
    this.level = 0;
    this.low = 0;
    this.lower = 0;
    this.whip = 0;
    this.perSample = 1 / sampleRate;
    this.k = pole(sampleRate, 14);
    this.kLow = pole(sampleRate, 95);
    this.kWhip = pole(sampleRate, 38);
    this.thumps = [new Mode(sampleRate, 48, 0.055, 1), new Mode(sampleRate, 97, 0.035, 0.7)];
    this.stones = [new Mode(sampleRate, 1650, 0.004, 0.5), new Mode(sampleRate, 2850, 0.0028, 0.5), new Mode(sampleRate, 610, 0.008, 0.35)];
    this.swishLeft = new Biquad().bandpass(sampleRate, 2300, 0.5);
    this.swishRight = new Biquad().bandpass(sampleRate, 2700, 0.5);
  }

  process(left, right, n, grass, speed) {
    if (grass * speed < SILENT && this.level < SILENT) {
      this.level = 0;
      return;
    }
    const { noise, thumps, stones } = this;
    const moving = clamp01(speed * 2.4);
    const target = grass * moving;
    const bumps = (5 + 26 * speed) * this.perSample;
    const pebbles = (3 + 34 * speed) * this.perSample;
    for (let i = 0; i < n; i++) {
      this.level += (target - this.level) * this.k;
      this.low += (noise.next() - this.low) * this.kLow;
      this.lower += (this.low - this.lower) * this.kLow;
      this.whip += (noise.next() - this.whip) * this.kWhip;
      const bump = noise.unit() < bumps ? 0.4 + 0.6 * noise.unit() : 0;
      const stone = noise.unit() < pebbles ? noise.unit() ** 3 : 0;
      const ground = this.lower * 4.2 + (thumps[0].tick(bump) + thumps[1].tick(bump)) * 0.55;
      const pings = (stones[0].tick(stone) + stones[1].tick(stone) + stones[2].tick(stone)) * 0.35;
      const whip = 0.25 + 5 * Math.abs(this.whip);
      left[i] += (fastTanh(ground) * 0.42 + pings + this.swishLeft.tick(noise.next()) * whip * 0.1) * this.level;
      right[i] += (fastTanh(ground) * 0.42 + pings * 0.6 + this.swishRight.tick(noise.next()) * whip * 0.1) * this.level;
    }
  }
}

/** Through water: a sheet of spray, a heavy slosh and a froth of bubbles. */
class Water {
  constructor(sampleRate, noise) {
    this.sampleRate = sampleRate;
    this.noise = noise;
    this.level = 0;
    this.surge = 0;
    this.k = pole(sampleRate, 16);
    this.kSurge = pole(sampleRate, 11);
    this.sprayLeft = new Biquad().bandpass(sampleRate, 2600, 0.4);
    this.sprayRight = new Biquad().bandpass(sampleRate, 3100, 0.4);
    this.slosh = new Biquad().bandpass(sampleRate, 210, 0.7);
    this.bubbles = Array.from({ length: 4 }, () => ({ phase: 0, freq: 600, level: 0 }));
    this.bubbleDecay = decay(sampleRate, 0.018);
    this.bubbleRise = 1 + 9 / sampleRate;
  }

  process(left, right, n, water, speed) {
    if (water < SILENT && this.level < SILENT) {
      this.level = 0;
      return;
    }
    const { noise, bubbles, sampleRate } = this;
    const target = water * (0.18 + 0.82 * clamp01(speed * 1.6));
    const birth = 11 / sampleRate;
    for (let i = 0; i < n; i++) {
      this.level += (target - this.level) * this.k;
      this.surge += (noise.next() - this.surge) * this.kSurge;
      let froth = 0;
      for (let b = 0; b < 4; b++) {
        const bubble = bubbles[b];
        if (noise.unit() < birth) {
          bubble.freq = noise.between(380, 1500);
          bubble.level = noise.between(0.3, 1);
          bubble.phase = 0;
        }
        bubble.level *= this.bubbleDecay;
        bubble.freq *= this.bubbleRise;
        bubble.phase += bubble.freq / sampleRate;
        if (bubble.phase >= 1) bubble.phase -= 1;
        froth += Math.sin(bubble.phase * TAU) * bubble.level;
      }
      const rush = 0.75 + 8 * this.surge;
      const body = this.slosh.tick(noise.next()) * 0.9 + froth * 0.07;
      left[i] += (this.sprayLeft.tick(noise.next()) * rush * 0.3 + body) * this.level * 0.5;
      right[i] += (this.sprayRight.tick(noise.next()) * rush * 0.3 + body) * this.level * 0.5;
    }
  }
}

/** Air over the car, and under it the hum of the road. Both follow speed only. */
class Wind {
  constructor(sampleRate, noise) {
    this.sampleRate = sampleRate;
    this.noise = noise;
    this.speed = 0;
    this.gust = 0;
    this.k = pole(sampleRate, 5);
    this.kGust = pole(sampleRate, 0.9);
    this.rushLeft = new Biquad();
    this.rushRight = new Biquad();
    this.edgeLeft = new Biquad();
    this.edgeRight = new Biquad();
    this.hum = new Biquad().bandpass(sampleRate, 135, 0.6);
  }

  process(left, right, n, speed, airborne) {
    if (speed < 0.02 && this.speed < 0.02) {
      this.speed = 0;
      return;
    }
    const { noise, sampleRate } = this;
    // The pitch of the rush follows speed and gusts; retuning once a block is plenty
    const v = this.speed;
    const pitch = 190 + 520 * v + 900 * this.gust * v;
    this.rushLeft.lowpass(sampleRate, pitch, 0.8);
    this.rushRight.lowpass(sampleRate, pitch * 1.07, 0.8);
    this.edgeLeft.bandpass(sampleRate, pitch * 2.6, 1.6);
    this.edgeRight.bandpass(sampleRate, pitch * 2.8, 1.6);
    for (let i = 0; i < n; i++) {
      this.speed += (speed - this.speed) * this.k;
      this.gust += (noise.next() - this.gust) * this.kGust;
      const rush = this.speed * this.speed * (1 + 14 * this.gust) * (airborne ? 1.35 : 1);
      const road = airborne ? 0 : this.hum.tick(noise.next()) * this.speed * 0.13;
      const l = noise.next();
      const r = noise.next();
      left[i] += (this.rushLeft.tick(l) * 0.4 + this.edgeLeft.tick(l) * 0.1) * rush + road;
      right[i] += (this.rushRight.tick(r) * 0.4 + this.edgeRight.tick(r) * 0.1) * rush + road;
    }
  }
}

export class RoadKernel {
  constructor(sampleRate, seed = 11) {
    const noise = new Noise(seed);
    this.tyres = new Tyres(sampleRate, noise);
    this.kerb = new Kerb(sampleRate, noise);
    this.grass = new Grass(sampleRate, noise);
    this.water = new Water(sampleRate, noise);
    this.wind = new Wind(sampleRate, noise);
    this.state = { speed: 0, slide: 0, drift: 0, spin: 0, kerb: 0, grass: 0, water: 0, airborne: false };
  }

  /** All 0 to 1 except `airborne`. */
  set({ speed, slide, drift, spin = 0, kerb, grass, water, airborne }) {
    this.state = { speed, slide, drift, spin, kerb, grass, water, airborne };
  }

  /** Adds `n` samples to `left` and `right`. */
  process(left, right, n) {
    const { speed, slide, drift, spin, kerb, grass, water, airborne } = this.state;
    this.wind.process(left, right, n, speed, airborne);
    this.tyres.process(left, right, n, airborne ? 0 : slide, drift, speed, airborne ? 0 : spin);
    this.kerb.process(left, right, n, airborne ? 0 : kerb, speed);
    this.grass.process(left, right, n, airborne ? 0 : grass, speed);
    this.water.process(left, right, n, water, speed);
  }
}
