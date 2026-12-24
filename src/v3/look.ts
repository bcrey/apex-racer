// The art direction in numbers: inks, the two times of day, and the paint each
// driver's car wears.

export type Rgb = readonly [number, number, number];

export function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * The whole world is printed from this box of inks. Nothing in V3 invents a
 * colour of its own, which is what keeps car, road, trees and signs in one
 * picture.
 */
export const INK = {
  paper: '#f6e8c9',
  cream: '#fbf0d6',
  navy: '#1d2747',
  vermilion: '#df412a',
  mustard: '#f0b033',
  coral: '#ee8465',
  rose: '#e7a290',
  teal: '#1c7f84',
  turquoise: '#58bdb0',
  sea: '#2797a1',
  deep: '#1b6a8d',
  road: '#806b77',
  roadWorn: '#6c5969',
  concrete: '#d9c8b0',
  stain: '#bda6a8',
  joint: '#a48f99',
  sand: '#ecd3a0',
  gravel: '#dfbf8c',
  earth: '#d99a5b',
  clay: '#cb7148',
  straw: '#d8ba68',
  grass: '#adae5c',
  meadow: '#8ea257',
  scrub: '#6f9058',
  pine: '#3f7859',
  pineDark: '#2c5f52',
  bark: '#8a5a48',
  rubber: '#2c2438',
} as const;

/** Everything that changes between afternoon and night. */
export type Mood = {
  /** Direction to the sun or moon: right, down the screen, up. */
  sun: Rgb;
  lit: Rgb;
  half: Rgb;
  shade: Rgb;
  /** What a shadow on the ground is printed with, over grass and road alike. */
  shadow: Rgb;
  /** Reflected in bodywork, glass and water. */
  skyHigh: Rgb;
  skyLow: Rgb;
  /** How much lamps show: 0 in daylight, 1 at night. */
  night: number;
};

const direction = (azimuth: number, elevation: number): Rgb => {
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
};

/** Late afternoon: a low sun over the left shoulder of the page. */
export const DAY: Mood = {
  sun: direction(166, 37),
  lit: [1.05, 1.0, 0.92],
  half: [0.94, 0.81, 0.77],
  shade: [0.52, 0.45, 0.70],
  shadow: [0.27, 0.205, 0.375],
  skyHigh: rgb('#8fc4cf'),
  skyLow: rgb('#fdf0d2'),
  night: 0,
};

/** Night: moonlight on Prussian blue, and everything else is up to the lamps. */
export const NIGHT: Mood = {
  sun: direction(222, 48),
  lit: [0.215, 0.275, 0.475],
  half: [0.175, 0.225, 0.42],
  shade: [0.095, 0.12, 0.285],
  shadow: [0.06, 0.075, 0.17],
  skyHigh: rgb('#16244e'),
  skyLow: rgb('#4a62a0'),
  night: 1,
};

/** Between the two, passing through a red dusk rather than plain grey. */
export function moodAt(night: number): Mood {
  if (night <= 0) return DAY;
  if (night >= 1) return NIGHT;
  const dusk: Mood = {
    sun: direction(171, 13),
    lit: [1.0, 0.70, 0.52],
    half: [0.80, 0.52, 0.52],
    shade: [0.32, 0.27, 0.52],
    shadow: [0.18, 0.13, 0.30],
    skyHigh: rgb('#6a5a92'),
    skyLow: rgb('#ffb27a'),
    night: 0.45,
  };
  const [a, b, t] = night < 0.5 ? [DAY, dusk, night * 2] : [dusk, NIGHT, night * 2 - 1];
  const s = mixRgb(a.sun, b.sun, t);
  const length = Math.hypot(...s);
  return {
    sun: [s[0] / length, s[1] / length, s[2] / length],
    lit: mixRgb(a.lit, b.lit, t),
    half: mixRgb(a.half, b.half, t),
    shade: mixRgb(a.shade, b.shade, t),
    shadow: mixRgb(a.shadow, b.shadow, t),
    skyHigh: mixRgb(a.skyHigh, b.skyHigh, t),
    skyLow: mixRgb(a.skyLow, b.skyLow, t),
    night: a.night + (b.night - a.night) * t,
  };
}

/** A works livery: body colour, the band over it, and the ink for numbers. */
export type Livery = { name: string; body: string; band: string; ink: string };

// Keyed by the colours in PLAYER_COLORS: those stay the driver's identity on
// the map and in the HUD, these are how the same colour looks as paint
const LIVERIES: Record<string, Livery> = {
  '#ef4444': { name: 'Rosso', body: '#d8351f', band: '#fbf0d6', ink: '#1d2747' },
  '#3b82f6': { name: 'Bleu', body: '#2463bd', band: '#fbf0d6', ink: '#df412a' },
  '#22c55e': { name: 'Verde', body: '#1b8a4d', band: '#f4bd3d', ink: '#1d2747' },
  '#eab308': { name: 'Giallo', body: '#f2b21c', band: '#1d2747', ink: '#fbf0d6' },
  '#a855f7': { name: 'Prugna', body: '#864fc4', band: '#f4bd3d', ink: '#1d2747' },
  '#f97316': { name: 'Arancio', body: '#ef7318', band: '#fbf0d6', ink: '#1d2747' },
  '#06b6d4': { name: 'Celeste', body: '#4fb4d3', band: '#ef7318', ink: '#1d2747' },
  '#ec4899': { name: 'Rosa', body: '#ea6f9e', band: '#fbf0d6', ink: '#8c1f3f' },
  '#84cc16': { name: 'Acido', body: '#a2c727', band: '#1d2747', ink: '#fbf0d6' },
  '#14b8a6': { name: 'Petrolio', body: '#12938a', band: '#f0805e', ink: '#fbf0d6' },
};

export function liveryFor(color: string): Livery {
  return LIVERIES[color.toLowerCase()] ?? { name: 'Privato', body: color, band: INK.cream, ink: INK.navy };
}
