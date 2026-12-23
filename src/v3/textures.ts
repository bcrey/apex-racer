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
  const pass = (input: Float32Array, sigma: number, dx: number, dy: number) => {
    if (sigma <= 0) return input;
    const radius = Math.ceil(sigma * 3);
    const weights = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
    const total = weights.reduce((sum, w) => sum + w, 0);
    const out = new Float32Array(input.length);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          sum += input[((y + dy * k + SIZE * 4) % SIZE) * SIZE + ((x + dx * k + SIZE * 4) % SIZE)] * weights[k + radius];
        }
        out[y * SIZE + x] = sum / total;
      }
    }
    return out;
  };
  return pass(pass(source, sigmaX, 1, 0), sigmaY, 0, 1);
}

/** Spreads values evenly over 0..255 by rank. */
function even(values: Float32Array) {
  const order = Array.from(values.keys()).sort((a, b) => values[a] - values[b]);
  const out = new Uint8Array(values.length);
  order.forEach((index, rank) => {
    out[index] = Math.floor((rank / values.length) * 256);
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
