// The whole V3 sound in one object: engine, road, baked sounds, the echo of the
// place and a limiter so nothing ever clips. The game sends it one frame of state
// at a time; it fills in the audio between. The same object runs in the
// AudioWorklet, in the offline renderer and in the tests, so what is measured is
// what is played.

import { Noise, clamp01, pole } from './dsp.js';
import { EngineKernel } from './engine.js';
import { RoadKernel } from './road.js';

const BLOCK = 128;
/** Seconds without news from the game before the car is taken to have gone. */
const LOST = 0.6;
/** Seconds a sound may be late, still baking, before it is not worth playing. */
const TOO_LATE = 0.35;
/** Seconds between roars, and between pops that fell in the same frame. */
const CHEER_REST = 4;
const POP_GAP = 0.016;

/** Plays baked sounds: loops that swell and fade, and one-shots. */
class Player {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.sounds = new Map();
    this.loops = new Map();
    this.voices = [];
    this.late = [];
    this.kLevel = pole(sampleRate, 1.2);
  }

  load(name, sound) {
    this.sounds.set(name, sound);
  }

  loop(name, level) {
    let voice = this.loops.get(name);
    if (!voice) {
      voice = { name, level: 0, target: 0, at: 0 };
      this.loops.set(name, voice);
    }
    voice.target = level;
  }

  play(name, level, pitch = 1, delay = 0) {
    this.late.push({ name, level, pitch, wait: Math.round(delay * this.sampleRate), age: 0 });
  }

  /** One-shots go into the room with the car; loops carry their own space. */
  shots(left, right, n) {
    for (let v = this.late.length - 1; v >= 0; v--) {
      const shot = this.late[v];
      const sound = this.sounds.get(shot.name);
      if (shot.wait > 0) shot.wait -= n;
      else if (sound) {
        this.voices.push({ sound, at: 0, step: (sound.rate / this.sampleRate) * shot.pitch, level: shot.level });
        this.late.splice(v, 1);
      } else if ((shot.age += n) > TOO_LATE * this.sampleRate) this.late.splice(v, 1);
    }
    for (let v = this.voices.length - 1; v >= 0; v--) {
      const voice = this.voices[v];
      const { sound, step, level } = voice;
      const last = sound.left.length - 1;
      for (let i = 0; i < n && voice.at < last; i++) {
        const j = voice.at | 0;
        const f = voice.at - j;
        left[i] += (sound.left[j] + (sound.left[j + 1] - sound.left[j]) * f) * level;
        right[i] += (sound.right[j] + (sound.right[j + 1] - sound.right[j]) * f) * level;
        voice.at += step;
      }
      if (voice.at >= last) this.voices.splice(v, 1);
    }
  }

  ambience(left, right, n) {
    for (const voice of this.loops.values()) {
      const sound = this.sounds.get(voice.name);
      if (!sound || (voice.target < 0.0005 && voice.level < 0.0005)) continue;
      const { length } = sound.left;
      const step = sound.rate / this.sampleRate;
      for (let i = 0; i < n; i++) {
        voice.level += (voice.target - voice.level) * this.kLevel;
        const j = voice.at | 0;
        const next = j + 1 < length ? j + 1 : 0;
        const f = voice.at - j;
        left[i] += (sound.left[j] + (sound.left[next] - sound.left[j]) * f) * voice.level;
        right[i] += (sound.right[j] + (sound.right[next] - sound.right[j]) * f) * voice.level;
        voice.at += step;
        if (voice.at >= length) voice.at -= length;
      }
    }
  }
}

/**
 * Where the car is: a few distinct echoes off barriers and buildings, then a
 * short blur. Outdoors, so it is mostly the slap and very little tail.
 */
class Room {
  constructor(sampleRate) {
    const samples = (ms) => Math.round((ms * sampleRate) / 1000);
    this.tapsLeft = [[11.3, 0.5], [19.7, -0.36], [31.1, 0.4], [47.9, -0.27], [68.3, 0.22], [93.7, 0.13]].map(([ms, gain]) => [samples(ms), gain]);
    this.tapsRight = [[13.9, 0.48], [23.3, 0.38], [29.3, -0.36], [53.9, 0.28], [71.9, -0.2], [88.7, 0.14]].map(([ms, gain]) => [samples(ms), gain]);
    this.size = 1;
    while (this.size < samples(96)) this.size *= 2;
    this.mask = this.size - 1;
    this.write = 0;
    this.inLeft = new Float32Array(this.size);
    this.inRight = new Float32Array(this.size);
    this.dullLeft = 0;
    this.dullRight = 0;
    // Four delays feeding each other: the blur, gone in about 0.7 s
    this.delays = [37.1, 43.7, 53.3, 61.9].map(samples);
    this.lines = this.delays.map(() => new Float32Array(this.size));
    this.keep = this.delays.map((length) => Math.pow(10, (-3 * length) / (0.7 * sampleRate)));
    this.damp = new Float32Array(4);
    this.kDull = pole(sampleRate, 5200);
    this.kDamp = pole(sampleRate, 2600);
  }

  process(left, right, n, amount) {
    const { mask, inLeft, inRight, tapsLeft, tapsRight, lines, delays, keep, damp, kDull, kDamp } = this;
    for (let i = 0; i < n; i++) {
      const w = this.write;
      this.dullLeft += (left[i] - this.dullLeft) * kDull;
      this.dullRight += (right[i] - this.dullRight) * kDull;
      inLeft[w] = this.dullLeft;
      inRight[w] = this.dullRight;
      let l = 0;
      let r = 0;
      for (let t = 0; t < 6; t++) {
        l += inLeft[(w - tapsLeft[t][0]) & mask] * tapsLeft[t][1];
        r += inRight[(w - tapsRight[t][0]) & mask] * tapsRight[t][1];
      }
      let sum = 0;
      for (let d = 0; d < 4; d++) {
        damp[d] += (lines[d][(w - delays[d]) & mask] * keep[d] - damp[d]) * kDamp;
        sum += damp[d];
      }
      sum *= 0.5;
      lines[0][w] = l * 0.5 + damp[0] - sum;
      lines[1][w] = r * 0.5 + damp[1] - sum;
      lines[2][w] = r * 0.3 + damp[2] - sum;
      lines[3][w] = l * 0.3 + damp[3] - sum;
      left[i] += (l + (damp[0] + damp[2]) * 0.55) * amount;
      right[i] += (r + (damp[1] + damp[3]) * 0.55) * amount;
      this.write = (w + 1) & mask;
    }
  }
}

/**
 * Sees peaks coming two milliseconds ahead and eases the level down to meet them,
 * so the output can never pass the ceiling and never sounds squashed.
 */
export class Limiter {
  constructor(sampleRate, ceiling = 0.89) {
    this.ceiling = ceiling;
    this.size = 2;
    while (this.size < sampleRate * 0.002) this.size *= 2;
    this.left = new Float32Array(this.size);
    this.right = new Float32Array(this.size);
    this.eased = new Float64Array(this.size).fill(1);
    this.total = this.size;
    // The lowest gain asked for in the last `size` samples, as a queue of candidates
    this.asked = new Float32Array(this.size);
    this.askedAt = new Float64Array(this.size);
    this.head = 0;
    this.tail = 0;
    this.now = 0;
    this.gain = 1;
    this.recover = pole(sampleRate, 2.2);
  }

  process(left, right, n) {
    const { size, ceiling, asked, askedAt, eased } = this;
    const mask = size - 1;
    for (let i = 0; i < n; i++) {
      const at = this.now & mask;
      const loudest = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      const need = loudest > ceiling ? ceiling / loudest : 1;
      while (this.tail > this.head && asked[(this.tail - 1) & mask] >= need) this.tail--;
      asked[this.tail & mask] = need;
      askedAt[this.tail & mask] = this.now;
      this.tail++;
      if (askedAt[this.head & mask] <= this.now - size) this.head++;
      const lowest = asked[this.head & mask];
      this.gain = lowest < this.gain ? lowest : this.gain + (lowest - this.gain) * this.recover;
      this.total += this.gain - eased[at];
      eased[at] = this.gain;
      // The sample leaving now went in size - 1 ago, just as this average fills up
      const out = (this.now + 1) & mask;
      this.left[at] = left[i];
      this.right[at] = right[i];
      const level = Math.min(1, this.total / size);
      left[i] = this.left[out] * level;
      right[i] = this.right[out] * level;
      this.now++;
    }
  }
}

export class RaceKernel {
  constructor(sampleRate, seed = 7) {
    this.sampleRate = sampleRate;
    this.noise = new Noise(seed * 13 + 5);
    this.engine = new EngineKernel(sampleRate, seed);
    this.road = new RoadKernel(sampleRate, seed + 4);
    this.player = new Player(sampleRate);
    this.room = new Room(sampleRate);
    this.limiter = new Limiter(sampleRate);
    this.left = new Float32Array(BLOCK);
    this.right = new Float32Array(BLOCK);
    this.frame = null;
    this.sinceFrame = 0;
    this.echo = 0.2;
    this.cheerRest = 0;
    this.gullWait = 2;
    // Pops that fell in the same frame as another go off just after it
    this.popsDue = 0;
    this.popWait = 0;
    this.seen = { shiftUps: 0, shiftDowns: 0, pops: 0, popStrength: 0, cheer: false };
  }

  /** Hands over a baked sound: { left, right, rate, loop }. */
  load(name, sound) {
    this.player.load(name, sound);
  }

  /** One frame of the game: see toFrame in state.ts. */
  set(frame) {
    const { engine, road, seen } = this;
    const first = this.frame === null || frame.fresh;
    this.frame = frame;
    this.sinceFrame = 0;
    const { running, speed } = frame;
    engine.set({ rpm: frame.rpm, load: frame.load, throttle: frame.throttle, road: speed, running, cranking: frame.cranking, cut: frame.cut });
    // Hard on the brakes the front tyres complain, even in a straight line
    const braking = running && frame.brake && frame.grass < 0.5 ? clamp01(speed * 1.2 - 0.3) * 0.32 : 0;
    road.set({
      speed: running ? speed : 0,
      slide: running ? Math.max(frame.slide, braking) : 0,
      drift: frame.drift,
      spin: running ? frame.wheelspin * (1 - frame.grass) : 0,
      kerb: running ? frame.kerb : 0,
      grass: running ? frame.grass : 0,
      water: running ? frame.water : 0,
      airborne: frame.airborne,
    });

    // Counters, so nothing is missed or repeated however many steps a frame covers.
    // One that has gone backwards belongs to a new race, and the first frame, or the
    // first after a pause, may join a race halfway through: neither is news.
    if (running && !first) {
      const pops = Math.min(3, frame.pops - seen.pops);
      if (pops > 0) engine.pop(frame.popStrength);
      if (pops > 1) {
        this.popsDue = pops - 1;
        this.popWait = POP_GAP;
      }
      if (frame.shiftUps > seen.shiftUps) this.shift(0.2);
      if (frame.shiftDowns > seen.shiftDowns) this.shift(0.26);
    }
    seen.pops = frame.pops;
    seen.popStrength = frame.popStrength;
    seen.shiftUps = frame.shiftUps;
    seen.shiftDowns = frame.shiftDowns;

    this.echo = 0.17 + 0.22 * frame.crowd;
    this.player.loop('crowd', 0.36 * frame.crowd ** 1.5);
    this.player.loop('surf', 0.5 * frame.sea ** 1.3);
    this.player.loop('crickets', 0.075 * frame.night * (1 - 0.6 * frame.crowd));
    if (frame.cheer && !seen.cheer) this.roar(0.35 + 0.65 * frame.crowd);
    seen.cheer = frame.cheer;
  }

  shift(level) {
    this.player.play(this.noise.next() < 0 ? 'dogBox1' : 'dogBox2', level, this.noise.between(0.94, 1.08));
  }

  roar(level) {
    if (this.cheerRest > 0) return;
    this.cheerRest = CHEER_REST;
    this.player.play('cheer', level * 0.42, this.noise.between(0.96, 1.04));
  }

  /** Things that happen once. `value` is go, personal best or strength, depending on the cue. */
  cue(name, value) {
    const { player, noise } = this;
    if (name === 'countdown') player.play(value ? 'goHorn' : 'startBell', value ? 0.3 : 0.55);
    else if (name === 'lap') {
      player.play(value ? 'bestBells' : 'lapBell', value ? 0.6 : 0.5);
      if (value) this.roar(0.9);
    } else if (name === 'invalid') player.play('bulbHorn', 0.4);
    else if (name === 'jump') player.play('launch', 0.6, noise.between(0.95, 1.05));
    else if (name === 'land') {
      const hard = clamp01(value);
      player.play('thump', 0.3 + 0.65 * hard, 1.08 - 0.14 * hard);
      if (hard > 0.15) player.play('chirp', 0.42 * hard, noise.between(0.94, 1.06), 0.012);
      player.play('rattle', 0.12 + 0.4 * hard, noise.between(0.93, 1.07), 0.02);
    } else if (name === 'knock') {
      // Lighter than a landing, and higher: something else took the blow
      const hard = clamp01(value);
      player.play('thump', 0.16 + 0.55 * hard, noise.between(1.25, 1.45) - 0.3 * hard);
      player.play('rattle', 0.10 + 0.30 * hard, noise.between(1.1, 1.4), 0.015);
    } else if (name === 'crash') player.play('crash', 0.95);
  }

  /** Life by the sea: a gull now and then in daylight, never on a beat. */
  gulls(seconds) {
    const { frame, noise } = this;
    if (!frame || frame.sea < 0.12 || frame.night > 0.5) return;
    this.gullWait -= seconds;
    if (this.gullWait > 0) return;
    this.gullWait = noise.between(3.5, 13);
    this.player.play(['gull1', 'gull2', 'gull3'][(noise.unit() * 3) | 0], 0.13 * frame.sea * noise.between(0.4, 1), noise.between(0.88, 1.1));
  }

  /** Fills `left` and `right` with the next `n` samples. */
  process(left, right, n) {
    for (let start = 0; start < n; start += BLOCK) {
      const size = Math.min(BLOCK, n - start);
      const l = this.left;
      const r = this.right;
      l.fill(0);
      r.fill(0);
      const seconds = size / this.sampleRate;
      this.cheerRest = Math.max(0, this.cheerRest - seconds);
      this.sinceFrame += seconds;
      if (this.frame && this.sinceFrame > LOST) {
        // The game has stopped talking to us: switch off and let everything fade
        this.set({ ...this.frame, running: false, cheer: false, crowd: 0, sea: 0, night: 0 });
        this.frame = null;
      }
      if (this.popsDue > 0 && (this.popWait -= seconds) <= 0) {
        this.popsDue--;
        this.popWait = POP_GAP;
        this.engine.pop(this.seen.popStrength * 0.6);
      }
      this.gulls(seconds);
      this.engine.process(l, r, size);
      this.road.process(l, r, size);
      this.player.shots(l, r, size);
      this.room.process(l, r, size, this.echo);
      this.player.ambience(l, r, size);
      this.limiter.process(l, r, size);
      for (let i = 0; i < size; i++) {
        left[start + i] = l[i];
        right[start + i] = r[i];
      }
    }
  }
}
