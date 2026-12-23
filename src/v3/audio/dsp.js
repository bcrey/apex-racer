// Small signal-processing parts shared by the V3 sound kernels. Plain JavaScript
// so it runs in an AudioWorklet, in a Worker, in Node and on the main thread.

export const TAU = Math.PI * 2;

/** One-pole smoothing factor for a cutoff in Hz. */
export function pole(sampleRate, freq) {
  return 1 - Math.exp((-TAU * freq) / sampleRate);
}

/** Per-sample factor for something that dies away to 1/e in `seconds`. */
export function decay(sampleRate, seconds) {
  return Math.exp(-1 / (seconds * sampleRate));
}

export function clamp01(x) {
  return x > 0 ? (x < 1 ? x : 1) : 0;
}

/** Gentle saturation: close to tanh, much cheaper. */
export function fastTanh(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/** A repeatable random source: the same seed gives the same sound. */
export class Noise {
  constructor(seed = 1) {
    this.seed = seed | 0 || 1;
  }

  /** -1 to 1. */
  next() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    return this.seed * 4.656612873077393e-10;
  }

  /** 0 to 1. */
  unit() {
    return (this.next() + 1) * 0.5;
  }

  /** Bell-shaped around 0, mostly within -1 to 1. */
  bell() {
    return (this.next() + this.next() + this.next()) * 0.85;
  }

  between(low, high) {
    return low + (high - low) * this.unit();
  }
}

/** Second-order filter section. */
export class Biquad {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;
    this.z1 = 0; this.z2 = 0;
  }

  set(b0, b1, b2, a0, a1, a2) {
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }

  bandpass(sampleRate, freq, q) {
    const w = (TAU * Math.min(freq, sampleRate * 0.45)) / sampleRate;
    const alpha = Math.sin(w) / (2 * q);
    return this.set(alpha, 0, -alpha, 1 + alpha, -2 * Math.cos(w), 1 - alpha);
  }

  highpass(sampleRate, freq, q = 0.707) {
    const w = (TAU * freq) / sampleRate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    return this.set((1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
  }

  lowpass(sampleRate, freq, q = 0.707) {
    const w = (TAU * Math.min(freq, sampleRate * 0.45)) / sampleRate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    return this.set((1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
  }

  tick(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** Something that rings when struck: a bell partial, a panel, a kerb. */
export class Mode {
  constructor(sampleRate, freq, ring, gain = 1) {
    const r = decay(sampleRate, ring);
    const w = (TAU * Math.min(freq, sampleRate * 0.45)) / sampleRate;
    this.a1 = 2 * r * Math.cos(w);
    this.a2 = -r * r;
    // Struck with a 1, it starts at about `gain` whatever its pitch
    this.gain = gain * Math.sin(w);
    this.y1 = 0;
    this.y2 = 0;
  }

  tick(x) {
    const y = x * this.gain + this.a1 * this.y1 + this.a2 * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}
