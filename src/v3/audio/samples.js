// Sounds too rich to work out sample by sample while the game runs, so they are
// made once, from scratch, before the race: bells, horns, knocks, the crowd, the
// sea. No recordings; every one is built below from struck metal, moving air,
// friction or a throat. The same seed always makes the same sound.

import { Biquad, Mode, Noise, TAU, clamp01, fastTanh, pole } from './dsp.js';

/** Two channels to build a sound on. A loop wraps round, so it has no seam. */
class Tape {
  constructor(rate, seconds, loop = false) {
    this.rate = rate;
    this.length = Math.round(rate * seconds);
    this.left = new Float32Array(this.length);
    this.right = new Float32Array(this.length);
    this.loop = loop;
  }

  /** Mixes a mono sound in at `at` seconds. `pan` runs from -1 (left) to 1 (right). */
  add(sound, at, gain = 1, pan = 0) {
    const start = Math.round(at * this.rate);
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
    const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < sound.length; i++) {
      let j = start + i;
      if (j >= this.length) {
        if (!this.loop) break;
        j %= this.length;
      }
      this.left[j] += sound[i] * l;
      this.right[j] += sound[i] * r;
    }
    return this;
  }

  /** Copies of the sound off nearby walls: a dozen quiet, late, dull echoes. */
  echo(noise, from, to, amount) {
    for (const side of [this.left, this.right]) {
      const dry = side.slice();
      for (let tap = 0; tap < 12; tap++) {
        const late = Math.round(this.rate * (from + (to - from) * ((tap + noise.unit()) / 12)));
        const gain = amount * (1 - tap / 14) * (noise.next() < 0 ? -1 : 1);
        let dull = 0;
        for (let i = 0; i < this.length; i++) {
          const j = i - late;
          if (j < 0 && !this.loop) continue;
          dull += (dry[j < 0 ? j + this.length : j] - dull) * 0.45;
          side[i] += dull * gain;
        }
      }
    }
    return this;
  }

  /** Brings the loudest moment to `peak` and fades out the last few milliseconds. */
  finish(peak) {
    let loudest = 1e-6;
    for (let i = 0; i < this.length; i++) loudest = Math.max(loudest, Math.abs(this.left[i]), Math.abs(this.right[i]));
    const fade = this.loop ? 0 : Math.min(this.length, Math.round(this.rate * 0.02));
    for (let i = 0; i < this.length; i++) {
      const gain = (peak / loudest) * Math.min(1, (this.length - i) / (fade || 1));
      this.left[i] *= gain;
      this.right[i] *= gain;
    }
    return { left: this.left, right: this.right, rate: this.rate, loop: this.loop };
  }
}

const buffer = (rate, seconds) => new Float32Array(Math.round(rate * seconds));

/** Strikes a set of [Hz, ring in seconds, level] modes with a knock `width` seconds long. */
function strike(rate, seconds, modes, width, noise, grit = 0.25) {
  const out = buffer(rate, seconds);
  const ringing = modes.map(([freq, ring, gain]) => new Mode(rate, freq, ring, gain));
  const contact = Math.max(2, Math.round(width * rate));
  for (let i = 0; i < out.length; i++) {
    let push = 0;
    if (i < contact) push = (Math.sin((Math.PI * i) / contact) * (1 + grit * noise.next()) * 2) / contact;
    let sum = 0;
    for (const mode of ringing) sum += mode.tick(push);
    out[i] = sum;
  }
  return out;
}

// Partials of a cast bell against its strike note, each with how long it rings
// and how loud it starts. Real bells are never quite round, so each partial is a
// close pair that beats: that is the shimmer.
const BELL = [[0.5, 1.5, 0.22], [1, 1, 0.5], [1.19, 0.85, 0.42], [1.5, 0.6, 0.2], [2, 0.85, 1], [2.52, 0.4, 0.45], [3.01, 0.5, 0.62], [4.16, 0.3, 0.55], [5.43, 0.2, 0.45], [6.79, 0.13, 0.38], [8.2, 0.08, 0.3]];

function bell(rate, note, ring, hard, noise) {
  const modes = [];
  for (const [ratio, seconds, level] of BELL) {
    const brightness = level * Math.pow(hard, Math.max(0, ratio - 2) * 0.5);
    modes.push([note * ratio, seconds * ring, brightness * 0.6], [note * ratio * (1.0012 + 0.0009 * noise.unit()), seconds * ring * 0.9, brightness * 0.45]);
  }
  return strike(rate, Math.min(3.2, ring * 3.2), modes, 0.00016 / hard, noise);
}

/**
 * A brass horn blown by a buzzing reed or diaphragm: a stack of overtones shaped
 * by the bell of the horn, sliding up to pitch as the air arrives and sagging as
 * it runs out.
 */
function horn(rate, { note, seconds, attack, release, formants, sag, buzz, air }, noise) {
  const out = buffer(rate, seconds);
  const count = Math.min(40, Math.floor((rate * 0.42) / note));
  const level = [];
  for (let h = 1; h <= count; h++) {
    let gain = Math.pow(h, -buzz);
    for (const [freq, width, boost] of formants) gain *= 1 + boost * Math.exp(-(((h * note - freq) / width) ** 2));
    level.push([gain, noise.unit()]);
  }
  const hiss = new Biquad().bandpass(rate, formants[0][0] * 1.6, 0.8);
  let phase = 0;
  let waver = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const left = seconds - t;
    const blow = clamp01(t / attack) * clamp01(left / release);
    waver += (noise.next() - waver) * 0.0012;
    phase += (note * (1 - 0.05 * Math.exp(-t / 0.025) - sag * (1 - clamp01(left / release)) + waver * 0.08)) / rate;
    let sum = 0;
    // The overtones arrive as the pressure builds, not all at once
    for (let h = 0; h < count; h++) sum += level[h][0] * Math.pow(blow, 0.7 + h * 0.09) * Math.sin(TAU * ((h + 1) * phase + level[h][1]));
    out[i] = fastTanh(sum * 0.5) * (1 + waver * 1.2) + hiss.tick(noise.next()) * blow * air;
  }
  return out;
}

/** Noise through a filter that moves from pitch to pitch. `shape` gives [Hz, level] over 0 to 1. */
function gust(rate, seconds, q, shape, noise) {
  const out = buffer(rate, seconds);
  const filter = new Biquad();
  for (let i = 0; i < out.length; i++) {
    if (i % 32 === 0) filter.bandpass(rate, shape(i / out.length)[0], q);
    out[i] = filter.tick(noise.next()) * shape(i / out.length)[1];
  }
  return out;
}

/** A short cry of rubber: the same stick and slip as the tyre model in road.js. */
function chirp(rate, seconds, from, to, noise) {
  const out = buffer(rate, seconds);
  let x = 0;
  let v = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const drag = 0.9 * Math.min(1, t * 9) * (1 - t) ** 0.7;
    const slip = drag - v;
    const across = Math.abs(slip);
    const step = (TAU * (from + (to - from) * t) * (1 + 0.05 * noise.next())) / rate;
    const jerk = step * ((slip / (across + 0.03)) * (0.45 + 0.85 / (1 + across * 5)) * (1 + 0.35 * noise.next()) - x - 0.07 * v);
    v += jerk;
    x += step * v;
    out[i] = (v * 0.6 + jerk * 7) * Math.min(1, t * 14) * (1 - t);
  }
  return out;
}

// First three resonances of a throat saying each vowel, in Hz
const VOWELS = { a: [730, 1090, 2440], e: [530, 1840, 2480], o: [570, 840, 2410], u: [320, 870, 2240], i: [300, 2200, 2950] };

/**
 * One person. Vocal cords make a buzz at `pitch(t)`; the throat, moving between
 * vowels, shapes it. `loud(t)` is how hard they are using it. Both over 0 to 1.
 */
function person(rate, seconds, { pitch, loud, vowels, size, breath }, noise) {
  const out = buffer(rate, seconds);
  const throat = [new Biquad(), new Biquad(), new Biquad()];
  const gains = [1, 0.62, 0.34];
  let phase = noise.unit();
  let jitter = 0;
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    if (i % 64 === 0) {
      const at = t * (vowels.length - 1);
      const from = VOWELS[vowels[at | 0]];
      const to = VOWELS[vowels[Math.min(vowels.length - 1, (at | 0) + 1)]];
      const mix = clamp01(((at % 1) - 0.3) * 2.5);
      for (let f = 0; f < 3; f++) throat[f].bandpass(rate, (from[f] + (to[f] - from[f]) * mix) * size, 5.5 + f * 2);
    }
    jitter += (noise.next() - jitter) * 0.004;
    phase += (pitch(t) * (1 + jitter * 0.35)) / rate;
    phase -= phase | 0;
    // Cords open slowly and snap shut
    const open = phase < 0.58 ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / 0.58) : phase < 0.76 ? Math.cos((Math.PI * (phase - 0.58)) / 0.36) : 0;
    const source = (open - last) * 9 + noise.next() * breath * (0.3 + open);
    last = open;
    let sum = 0;
    for (let f = 0; f < 3; f++) sum += throat[f].tick(source) * gains[f];
    out[i] = sum * loud(t);
  }
  return out;
}

/** A stand full of people talking at once, none of them quite audible. */
function crowd() {
  const rate = 32000;
  const noise = new Noise(4242);
  const tape = new Tape(rate, 9, true);
  const names = Object.keys(VOWELS);
  for (let p = 0; p < 46; p++) {
    const woman = noise.unit() < 0.42;
    const base = woman ? noise.between(180, 245) : noise.between(95, 150);
    const size = woman ? noise.between(1.1, 1.22) : noise.between(0.94, 1.06);
    const near = noise.unit() ** 2;
    const pan = noise.next() * 0.95;
    let at = noise.unit() * 9;
    const until = at + 8;
    while (at < until) {
      const seconds = noise.between(0.7, 2.2);
      const beats = Math.max(2, Math.round(seconds * noise.between(4, 6)));
      const vowels = Array.from({ length: beats + 1 }, () => names[(noise.unit() * names.length) | 0]);
      const stress = Array.from({ length: beats + 1 }, () => noise.between(0.35, 1));
      const lively = noise.between(0.08, 0.28);
      const talk = person(rate, seconds, {
        size,
        breath: 0.16,
        vowels,
        pitch: (t) => base * (1.14 - 0.24 * t + lively * Math.sin(t * beats * 1.9) * stress[(t * beats) | 0]),
        loud: (t) => Math.sin(Math.PI * t) ** 0.4 * stress[(t * beats) | 0] * Math.abs(Math.sin(Math.PI * t * beats)) ** 0.55,
      }, noise);
      tape.add(talk, at % 9, 0.25 + 0.75 * near, pan);
      at += seconds + noise.between(0.15, 1.3);
    }
  }
  return tape.echo(noise, 0.009, 0.085, 0.26).finish(0.5);
}

/** The same stand on its feet: a swell of open throats, clapping and whistles. */
function cheer() {
  const rate = 32000;
  const noise = new Noise(911);
  const tape = new Tape(rate, 6);
  for (let p = 0; p < 72; p++) {
    const woman = noise.unit() < 0.45;
    const base = woman ? noise.between(290, 430) : noise.between(170, 290);
    const seconds = noise.between(1.3, 3.6);
    const start = 0.02 + 0.75 * noise.unit() ** 1.6 + (noise.unit() < 0.25 ? noise.between(0.8, 2) : 0);
    const rise = noise.between(0.1, 0.4);
    const wobble = noise.between(3, 6);
    const shout = person(rate, seconds, {
      size: woman ? noise.between(1.1, 1.22) : noise.between(0.95, 1.06),
      breath: 0.3,
      vowels: [['e', 'a', 'a', 'e'], ['a', 'a', 'o', 'a'], ['o', 'o', 'u'], ['i', 'e', 'e', 'a']][(noise.unit() * 4) | 0],
      pitch: (t) => base * (0.82 + rise * Math.min(1, t * 5) - 0.34 * Math.max(0, t - 0.55) + 0.025 * Math.sin(t * seconds * wobble * TAU)),
      loud: (t) => Math.min(1, t * 9) * (1 - t) ** 0.8,
    }, noise);
    tape.add(shout, start, 0.3 + 0.7 * noise.unit() ** 2, noise.next() * 0.95);
  }
  for (let hands = 0; hands < 34; hands++) {
    const tone = noise.between(900, 2100);
    const pan = noise.next();
    const every = noise.between(0.19, 0.3);
    const level = noise.between(0.1, 0.34);
    for (let at = noise.between(0.25, 1.3); at < 5.2; at += every * noise.between(0.88, 1.14)) {
      const clap = strike(rate, 0.05, [[tone, 0.004, 1], [tone * 1.9, 0.002, 0.7]], 0.0011, noise, 2.4);
      tape.add(clap, at, level * Math.min(1, (5.6 - at) / 2.4), pan);
    }
  }
  for (const [at, low, high, pan] of [[0.45, 1500, 2700, -0.6], [0.95, 1700, 3000, 0.55], [1.9, 1400, 2500, 0.1]]) {
    const whistle = buffer(rate, 0.75);
    let phase = 0;
    for (let i = 0; i < whistle.length; i++) {
      const t = i / whistle.length;
      // Up, a breath, then up and all the way down
      const f = t < 0.36 ? low + (high - low) * (t / 0.36) ** 2 : low + (high - low) * Math.sin(Math.PI * clamp01((t - 0.42) / 0.58)) ** 0.8;
      phase += (f * (1 + 0.004 * noise.next())) / rate;
      whistle[i] = Math.sin(TAU * phase) * (t < 0.36 ? Math.sin((Math.PI * t) / 0.36) : Math.sin(Math.PI * clamp01((t - 0.42) / 0.58))) * 0.5;
    }
    tape.add(whistle, at, 0.16, pan);
  }
  return tape.echo(noise, 0.009, 0.1, 0.24).finish(0.62);
}

/** Waves on a stony shore: each one gathers, breaks and drags back through the shingle. */
function surf() {
  const rate = 24000;
  const seconds = 17;
  const length = 7.5;
  const noise = new Noise(77);
  const tape = new Tape(rate, seconds, true);
  // Waves come when they like, and the next one is in before the last has drained
  for (const [at, size, pan] of [[0.2, 1, -0.25], [2.9, 0.55, 0.5], [6.7, 0.85, 0.1], [8.8, 0.6, -0.5], [12.3, 0.95, 0.3], [14.6, 0.5, -0.1]]) {
    const rise = noise.between(1.7, 2.4);
    for (const side of [-1, 1]) {
      const wave = buffer(rate, length);
      const roar = new Biquad();
      const wash = new Biquad().highpass(rate, 1500, 0.5);
      let grain = 0;
      for (let i = 0; i < wave.length; i++) {
        const t = i / rate;
        const swell = t < rise ? (t / rise) ** 2.2 : Math.exp(-(t - rise) / 1.3);
        const drag = t < rise - 0.2 ? 0 : Math.min(1, (t - rise + 0.2) / 0.5) * Math.exp(-(t - rise + 0.2) / 2);
        if (i % 64 === 0) roar.lowpass(rate, 210 + 1500 * swell, 0.6);
        grain += (noise.next() - grain) * 0.02;
        const n = noise.next();
        const end = Math.min(1, (length - t) / 0.8);
        wave[i] = (roar.tick(n) * swell * 0.8 + wash.tick(n) * drag * 0.13 * (0.7 + 5 * Math.abs(grain))) * size * end;
      }
      tape.add(wave, at, 1, clampPan(pan + side * 0.7));
    }
  }
  // The sea never quite stops: a low rumble further out, and foam along the rocks
  for (const side of [-0.8, 0.8]) {
    const bed = buffer(rate, seconds);
    const low = new Biquad().lowpass(rate, 420, 0.5);
    const foam = new Biquad().bandpass(rate, 1900, 0.4);
    for (let pass = 0; pass < 2; pass++) {
      // Twice through the same noise, so the filters are already settled at the seam
      const again = new Noise(side < 0 ? 5 : 6);
      for (let i = 0; i < bed.length; i++) {
        const n = again.next();
        const slow = 1 + 0.3 * Math.sin((TAU * 3 * i) / bed.length + side);
        bed[i] = low.tick(n) * 0.34 + foam.tick(n) * 0.075 * slow;
      }
    }
    tape.add(bed, 0, 1, side);
  }
  return tape.finish(0.5);
}

const clampPan = (x) => Math.max(-1, Math.min(1, x));

/** A herring gull, some way off: a yelp that cracks upward and falls, over and over, tiring. */
function gull(seed, calls) {
  return () => {
    const rate = 32000;
    const noise = new Noise(seed);
    const tape = new Tape(rate, 0.6 + calls * 0.42);
    const note = noise.between(780, 960);
    let at = 0.05;
    for (let c = 0; c < calls; c++) {
      const seconds = (c === 0 ? 0.42 : 0.27) * noise.between(0.9, 1.1);
      const out = buffer(rate, seconds);
      const beak = new Biquad().bandpass(rate, 2300, 0.9);
      let phase = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / out.length;
        const f = note * (1 - 0.05 * c) * (0.72 + 0.55 * Math.min(1, t * 6) - 0.5 * t * t + 0.02 * noise.next());
        phase += f / rate;
        let sum = 0;
        for (let h = 1; h <= 6; h++) sum += Math.sin(TAU * h * phase + h) * [0, 0.5, 1, 0.8, 0.5, 0.3, 0.15][h];
        out[i] = beak.tick(fastTanh(sum * (0.8 + 0.4 * noise.next()))) * Math.sin(Math.PI * t) ** 0.6;
      }
      tape.add(out, at, 1 - 0.09 * c, 0);
      at += seconds + noise.between(0.05, 0.11);
    }
    return tape.echo(noise, 0.03, 0.24, 0.2).finish(0.5);
  };
}

/** Six crickets, each a small file dragged over a scraper at its own pitch and pace. */
function crickets() {
  const rate = 32000;
  const seconds = 6;
  const noise = new Noise(31);
  const tape = new Tape(rate, seconds, true);
  for (let c = 0; c < 6; c++) {
    const pitch = noise.between(4050, 4900);
    const songs = [13, 15, 11, 16, 12, 14][c];
    const pan = noise.next();
    const level = noise.between(0.25, 1);
    const offset = noise.unit();
    for (let s = 0; s < songs; s++) {
      for (let pulse = 0; pulse < 3 + (c % 2); pulse++) {
        const out = buffer(rate, 0.015);
        for (let i = 0; i < out.length; i++) out[i] = Math.sin((TAU * pitch * i) / rate) * Math.sin((Math.PI * i) / out.length) ** 1.3;
        const at = ((s + offset + 0.03 * noise.next()) * seconds) / songs + pulse * 0.024;
        tape.add(out, ((at % seconds) + seconds) % seconds, level * (0.7 + 0.1 * pulse), pan);
      }
    }
  }
  return tape.finish(0.5);
}

/** The starter's brass bell, struck once for each of three, two, one. */
function startBell() {
  const noise = new Noise(3);
  return new Tape(44100, 1.9).add(bell(44100, 587, 0.7, 1, noise), 0, 1, -0.1).echo(noise, 0.012, 0.07, 0.1).finish(0.8);
}

/** Go: a pair of compressed-air horns a third apart, as bolted to every tifoso's Fiat. */
function goHorn() {
  const rate = 44100;
  const noise = new Noise(12);
  const tape = new Tape(rate, 1.1);
  const shape = { seconds: 0.72, attack: 0.03, release: 0.14, sag: 0.09, buzz: 0.55, air: 0.05, formants: [[1150, 420, 2.4], [2500, 700, 1.6]] };
  tape.add(horn(rate, { ...shape, note: 370 }, noise), 0, 1, -0.35);
  tape.add(horn(rate, { ...shape, note: 466.2, seconds: 0.7 }, noise), 0.012, 0.9, 0.35);
  return tape.echo(noise, 0.02, 0.16, 0.13).finish(0.8);
}

/** A lap: the timekeeper's hand bell, two quick strokes. */
function lapBell() {
  const noise = new Noise(21);
  return new Tape(44100, 1.7)
    .add(bell(44100, 784, 0.5, 0.8, noise), 0, 0.85, 0.1)
    .add(bell(44100, 784, 0.55, 1, noise), 0.13, 1, 0.1)
    .echo(noise, 0.015, 0.08, 0.1).finish(0.7);
}

/** A personal best: a run up four bells, the last left to ring. */
function bestBells() {
  const noise = new Noise(22);
  const tape = new Tape(44100, 2.8);
  [[587.3, 0], [740, 0.11], [880, 0.22], [1174.7, 0.36]].forEach(([note, at], i) => tape.add(bell(44100, note, i === 3 ? 0.9 : 0.45, 0.9, noise), at, i === 3 ? 1 : 0.75, -0.45 + i * 0.3));
  return tape.echo(noise, 0.015, 0.11, 0.12).finish(0.75);
}

/** No good: a rubber-bulb horn, squeezed without enthusiasm. */
function bulbHorn() {
  const noise = new Noise(8);
  const shape = { attack: 0.035, release: 0.2, sag: 0.24, buzz: 0.85, air: 0.12, formants: [[520, 190, 2.2], [1250, 300, 0.9]] };
  return new Tape(44100, 1)
    .add(horn(44100, { ...shape, note: 208, seconds: 0.24 }, noise), 0, 1, 0)
    .add(horn(44100, { ...shape, note: 156, seconds: 0.46 }, noise), 0.27, 0.95, 0)
    .echo(noise, 0.01, 0.06, 0.1).finish(0.7);
}

/** Leaving the ground: springs unload with a clack and the air rushes in underneath. */
function launch() {
  const noise = new Noise(61);
  const tape = new Tape(44100, 0.8);
  tape.add(strike(44100, 0.3, [[212, 0.035, 1], [470, 0.018, 0.6], [1280, 0.007, 0.35], [2650, 0.004, 0.2]], 0.0012, noise), 0, 0.6, -0.2);
  tape.add(strike(44100, 0.2, [[260, 0.03, 1], [540, 0.016, 0.5], [1500, 0.006, 0.3]], 0.001, noise), 0.028, 0.4, 0.25);
  for (const side of [-0.7, 0.7]) tape.add(gust(44100, 0.72, 0.8, (t) => [260 + 760 * Math.sin(Math.PI * t) ** 1.3, Math.sin(Math.PI * t ** 0.7) ** 1.5], noise), 0.03, 0.75, side);
  return tape.finish(0.6);
}

/** Coming down: the car's weight arriving through the springs, then once more. */
function thump() {
  const noise = new Noise(62);
  const rate = 44100;
  const tape = new Tape(rate, 0.7);
  for (const [at, gain, note] of [[0, 1, 64], [0.135, 0.42, 56]]) {
    const out = buffer(rate, 0.42);
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      phase += (note * (1 + 1.5 * Math.exp(-t / 0.014))) / rate;
      out[i] = Math.sin(TAU * phase) * Math.min(1, t / 0.0025) * Math.exp(-t / 0.075);
    }
    tape.add(out, at, gain, 0);
    // Dampers bottom out: metal on rubber
    tape.add(strike(rate, 0.3, [[148, 0.04, 1], [322, 0.022, 0.7], [690, 0.01, 0.45], [1450, 0.005, 0.25]], 0.0016, noise), at + 0.004, gain * 0.55, 0);
  }
  return tape.finish(0.9);
}

/** All four tyres catching up with the road at once. */
function landingChirp() {
  const noise = new Noise(63);
  return new Tape(44100, 0.3)
    .add(chirp(44100, 0.17, 980, 760, noise), 0, 1, -0.5)
    .add(chirp(44100, 0.21, 860, 690, noise), 0.014, 0.9, 0.5)
    .finish(0.55);
}

/** Every loose thing in the car: fasteners, tools, a door that never shut properly. */
function rattle() {
  const noise = new Noise(64);
  const tape = new Tape(44100, 0.75);
  for (let i = 0; i < 22; i++) {
    const at = 0.5 * noise.unit() ** 1.5;
    const note = noise.between(620, 3900);
    tape.add(strike(44100, 0.12, [[note, noise.between(0.006, 0.028), 1], [note * 1.62, 0.008, 0.6], [note * 2.41, 0.004, 0.4]], 0.0004, noise), at, (0.25 + 0.75 * noise.unit()) * (1 - at * 1.7), noise.next() * 0.8);
  }
  return tape.finish(0.5);
}

/** A dog box going in: two hard teeth, twelve milliseconds apart. */
function dogBox(seed) {
  return () => {
    const noise = new Noise(seed);
    const teeth = (scale) => [[186 * scale, 0.014, 0.8], [1190 * scale, 0.009, 0.8], [2140 * scale, 0.007, 0.7], [3420 * scale, 0.005, 0.5], [5100 * scale, 0.003, 0.35]];
    return new Tape(44100, 0.14)
      .add(strike(44100, 0.12, teeth(1), 0.0004, noise, 0.6), 0, 0.7, 0.1)
      .add(strike(44100, 0.12, teeth(noise.between(0.93, 1.07)), 0.0003, noise, 0.6), noise.between(0.009, 0.014), 1, 0.1)
      .finish(0.6);
  };
}

/** The end of somebody's race: a bang, sheet metal folding, glass, and a hubcap leaving. */
function crash() {
  const rate = 44100;
  const noise = new Noise(99);
  const tape = new Tape(rate, 3.6);
  const sheet = (count, low, high, ring) => Array.from({ length: count }, () => [low * (high / low) ** noise.unit(), ring * noise.between(0.4, 1.4), noise.between(0.3, 1)]);
  const bang = buffer(rate, 0.6);
  const boom = new Biquad().lowpass(rate, 900, 0.6);
  for (let i = 0; i < bang.length; i++) bang[i] = fastTanh(boom.tick(noise.next()) * 3.2 * Math.exp(-i / (rate * 0.07)) + 0.9 * Math.sin((TAU * 52 * i) / rate) * Math.exp(-i / (rate * 0.13)));
  tape.add(bang, 0, 1, 0);
  tape.add(strike(rate, 1.2, sheet(26, 140, 3400, 0.16), 0.0012, noise, 0.8), 0.002, 0.8, -0.2);
  for (let i = 0; i < 34; i++) {
    const at = 0.03 + 0.75 * noise.unit() ** 1.7;
    tape.add(strike(rate, 0.35, sheet(6, 260, 4200, 0.045), noise.between(0.0004, 0.002), noise, 1.4), at, noise.between(0.15, 0.6) * (1 - at), noise.next() * 0.8);
  }
  for (let i = 0; i < 26; i++) {
    const at = 0.1 + 1.1 * noise.unit() ** 1.4;
    const note = noise.between(3100, 8200);
    tape.add(strike(rate, 0.25, [[note, 0.05 * noise.unit() + 0.012, 1], [note * 1.37, 0.02, 0.5]], 0.0002, noise), at, noise.between(0.04, 0.16), noise.next());
  }
  // The hubcap settles like a dropped coin: faster and faster, then nothing
  let at = 0.95;
  for (let gap = 0.19; gap > 0.017; gap *= 0.915) {
    tape.add(strike(rate, 0.3, [[640, 0.11, 0.8], [1010, 0.13, 1], [1730, 0.09, 0.7], [2890, 0.05, 0.4]], 0.0006, noise), at, 0.2 * (0.35 + gap * 3.4), 0.55);
    at += gap;
  }
  return tape.echo(noise, 0.02, 0.17, 0.12).finish(0.9);
}

/** Every baked sound, soonest needed first. */
export const SAMPLES = {
  startBell,
  goHorn,
  dogBox1: dogBox(41),
  dogBox2: dogBox(42),
  thump,
  chirp: landingChirp,
  rattle,
  launch,
  lapBell,
  bestBells,
  bulbHorn,
  crash,
  crickets,
  gull1: gull(101, 5),
  gull2: gull(102, 3),
  gull3: gull(103, 7),
  crowd,
  cheer,
  surf,
};
