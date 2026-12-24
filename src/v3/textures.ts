// The one texture every V3 surface shares: grain. Four tileable patterns in the
// four channels, each evened out so that "above 0.3" covers 70% of the area.
// The shaders use them to break up edges the way litho crayon does.

const SIZE = 256;

/** Small seeded generator, so the world looks the same on every visit. */
export function createRandom(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 1 | s);
    s = (s + Math.imul(s ^ (s >>> 7), 61 | s)) ^ s;
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wrapping blur with separate widths across and along. */
function blur(source: Float32Array, sigmaX: number, sigmaY: number) {
  const pass = (input: Float32Array, sigma: number, across: boolean) => {
    if (sigma <= 0) return input;
    const radius = Math.ceil(sigma * 3);
    const weights = Float64Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
    const total = weights.reduce((sum, w) => sum + w, 0);
    const out = new Float32Array(input.length);
    // One line at a time, copied out with its ends wrapped round
    const line = new Float32Array(SIZE + radius * 2);
    for (let l = 0; l < SIZE; l++) {
      const at = (i: number) => (across ? l * SIZE + i : i * SIZE + l);
      for (let i = 0; i < line.length; i++) line[i] = input[at((i - radius + SIZE * 4) % SIZE)];
      for (let i = 0; i < SIZE; i++) {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) sum += line[i + k] * weights[k];
        out[at(i)] = sum / total;
      }
    }
    return out;
  };
  return pass(pass(source, sigmaX, true), sigmaY, false);
}

/** Spreads values evenly over 0..255 by rank. */
function even(values: Float32Array) {
  let low = Infinity, high = -Infinity;
  for (const v of values) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  // Each value with its place packed underneath, so plain numbers can be sorted
  const count = values.length, fine = 2 ** 34 / (high - low);
  const order = Float64Array.from(values, (v, i) => Math.floor((v - low) * fine) * count + i).sort();
  const out = new Uint8Array(count);
  order.forEach((packed, rank) => {
    out[packed % count] = Math.floor((rank / count) * 256);
  });
  return out;
}

const add = (a: Float32Array, b: Float32Array, k: number) => a.map((v, i) => v + b[i] * k);

/** R crayon grain, G soft blotches, B dry-brush streaks along x, A fine dither. */
export function createGrain() {
  const random = createRandom(4711);
  const white = () => Float32Array.from({ length: SIZE * SIZE }, () => random() - 0.5);
  const crayon = even(add(blur(white(), 0.75, 0.75), blur(white(), 2.2, 2.2), 1.1));
  const blotch = even(add(add(blur(white(), 22, 22), blur(white(), 9, 9), 0.32), blur(white(), 3.5, 3.5), 0.07));
  const streak = even(add(blur(white(), 16, 0.6), blur(white(), 5, 1.6), 0.5));
  const dither = even(add(white(), blur(white(), 1.2, 1.2), -0.9));
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = crayon[i];
    data[i * 4 + 1] = blotch[i];
    data[i * 4 + 2] = streak[i];
    data[i * 4 + 3] = dither[i];
  }
  return { size: SIZE, data };
}
