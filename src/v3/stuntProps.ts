// What the flying circus brought with it: timber kickers with striped lips and
// sponsor boards, and bumps painted like giant beach umbrellas. Every surface
// follows jumps.ts, the same shape the wheels roll over. All sides slope, since
// every jump can be hit from every side.
import type { Ramp } from '../stuntPark';
import { deckHeight, domeHeight, KICKER, wingShare } from './jumps';
import type { Light } from './lights';
import { INK, mixRgb, rgb, type Rgb } from './look';
import { SURFACE, type MeshBuilder } from './mesh';
import { SPONSORS, type Sign, type SignSheet } from './signs';

type Random = () => number;
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const tint = ([r, g, b]: Rgb, by: number): Rgb => [r * by, g * by, b * by];

/** The paint one crew put on its ramp: the two inks of the lip, the wings, the slats behind. */
type Scheme = { lip: readonly [string, string]; wing: string; bank: string; mark: string };
const SCHEMES: readonly Scheme[] = [
  { lip: [INK.vermilion, INK.cream], wing: INK.teal, bank: INK.cream, mark: INK.cream },
  { lip: [INK.vermilion, INK.cream], wing: INK.navy, bank: INK.cream, mark: INK.vermilion },
  { lip: [INK.navy, INK.cream], wing: INK.vermilion, bank: INK.cream, mark: INK.cream },
  { lip: [INK.navy, INK.mustard], wing: INK.teal, bank: INK.cream, mark: INK.navy },
  { lip: [INK.vermilion, INK.cream], wing: INK.mustard, bank: INK.teal, mark: INK.cream },
];

const SAWN = rgb(INK.gravel), WEATHERED = rgb(INK.earth), DARK = tint(rgb(INK.rubber), 1.1);
const timber = (random: Random): Rgb => tint(mixRgb(SAWN, WEATHERED, random() ** 1.4 * 0.72), between(random, 0.93, 1.05));

/** A strip of paint across one plank: where it starts and ends at the plank's lower and upper edge. */
type Band = { from: [number, number]; to: [number, number]; ink: string };

/** A bare light bulb. */
function bulb(b: MeshBuilder, x: number, y: number, z: number, size = 2.1) {
  b.ink(INK.paper, SURFACE.lamp).blob(x, y, z, size, size, size, { coarse: true, under: 0 });
}

/** A launch ramp: planked deck, hazard-striped lip, wings, and a slatted bank with the sponsors on it. */
export function kicker(b: MeshBuilder, ramp: Ramp, signs: SignSheet['signs'], random: Random): Light[] {
  const { halfLength: hl, halfWidth: hw } = ramp;
  const { lip, height, bank, wing } = KICKER;
  const scheme = pick(random, SCHEMES);
  const deck = hw - wing;
  b.place(ramp.x, ramp.y, 0, ramp.angle);

  const at = (u: number, v: number, lift = 0) => [u, v, deckHeight(u, hl) * wingShare(v, hw) + lift];
  const patch = (u0: number, u1: number, v0: [number, number], v1: [number, number], lift = 0, open = 1) => {
    const corners = [at(u0, v0[0], lift), at(u1, v0[1], lift)];
    // Pieces can come to a point at either end
    if (v1[1] - v0[1] > 0.05) corners.push(at(u1, v1[1], lift));
    if (v1[0] - v0[0] > 0.05) corners.push(at(u0, v1[0], lift));
    if (corners.length > 2) b.face(corners, open);
  };

  // The dark inside, seen through every gap. Cut finely enough to stay under the curl of the deck
  b.ink(DARK);
  const inside = (from: number, to: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const [u0, u1] = [from + ((to - from) * i) / steps, from + ((to - from) * (i + 1)) / steps];
      for (const [v0, v1] of [[-hw, -deck], [-deck, deck], [deck, hw]]) patch(u0, u1, [v0, v0], [v1, v1], -1.2, 0.6);
    }
  };
  inside(-hl, lip, 12);
  inside(lip + 0.01, hl, 6);

  // One plank, laid across the ramp: timber, with any paint cut in where it falls
  const plank = (u0: number, u1: number, bands: readonly Band[]) => {
    let v = -deck + 1.4;
    const end = deck - 1.4;
    const fill = (from: [number, number], to: [number, number]) => {
      // Butt joints between boards of uneven length
      let a = from;
      while (Math.max(to[0] - a[0], to[1] - a[1]) > 0.4) {
        const next = Math.max(a[0], a[1]) + between(random, 62, 118);
        const last = Math.min(to[0], to[1]) - next < 26;
        const c: [number, number] = last ? to : [next, next];
        b.ink(timber(random));
        patch(u0, u1, a, last ? c : [c[0] - 0.6, c[1] - 0.6]);
        a = c;
        if (last) break;
      }
    };
    let edge: [number, number] = [v, v];
    for (const band of bands) {
      fill(edge, band.from);
      b.ink(mixRgb(rgb(band.ink), timber(random), random() < 0.25 ? 0.34 : 0.08));
      patch(u0, u1, band.from, band.to);
      edge = band.to;
    }
    v = end;
    fill(edge, [v, v]);
  };

  // Chevrons pointing the way to go, broken by the gaps between the planks
  const [thick, lean] = [15, 0.3];
  const arm = Math.min(118, deck - 30);
  const chevrons = [-37, -8];
  const across = (u: number, tip: number) => Math.min(arm, Math.max(0, (tip - u) / lean));
  const foot = 6.5, rows = 10, pitch = (lip - 14 + hl - foot) / rows;
  for (let r = 0; r < rows; r++) {
    const u0 = -hl + foot + r * pitch, u1 = u0 + pitch - 0.75;
    const bands: Band[] = [];
    for (const tip of chevrons) {
      const [a0, a1] = [across(u0, tip - thick), across(u1, tip - thick)];
      const [b0, b1] = [across(u0, tip), across(u1, tip)];
      if (b0 <= 0 && b1 <= 0) continue;
      if (a0 >= arm && a1 >= arm) continue;
      if (a0 <= 0 && a1 <= 0) bands.push({ from: [-b0, -b1], to: [b0, b1], ink: scheme.mark });
      else bands.push({ from: [-b0, -b1], to: [-a0, -a1], ink: scheme.mark }, { from: [a0, a1], to: [b0, b1], ink: scheme.mark });
    }
    bands.sort((p, q) => p.from[0] + p.from[1] - q.from[0] - q.from[1]);
    plank(u0, u1, bands);
  }

  // Steel sheet where the wheels first hit
  b.ink(INK.roadWorn);
  patch(-hl, -hl + foot - 0.6, [-deck, -deck], [deck, deck], 0.3);

  // The lip: two boards of hazard stripes that run on down both wings to the ground
  const stripe = 25, slant = 0.9;
  for (const [u0, u1] of [[lip - 14, lip - 7.4], [lip - 6.8, lip]]) {
    const count = Math.ceil((hw * 2) / stripe) + 1;
    for (let i = 0; i < count; i++) {
      const v = -hw + (i - 0.5) * stripe;
      const [a0, a1] = [v + (u0 - lip) * slant, v + (u1 - lip) * slant];
      const cut = (k: number) => Math.min(hw, Math.max(-hw, k));
      const edges: [number, number][] = [[cut(a0), cut(a1)], [cut(a0 + stripe), cut(a1 + stripe)]];
      // A stripe that crosses the fold onto a wing is cut there
      const folds = [-deck, deck].filter((f) => edges[0][1] < f && edges[1][0] > f);
      const cuts = [edges[0], ...folds.map((f): [number, number] => [f, f]), edges[1]];
      for (let k = 0; k + 1 < cuts.length; k++) {
        if (cuts[k + 1][0] - cuts[k][0] < 0.2 && cuts[k + 1][1] - cuts[k][1] < 0.2) continue;
        b.ink(tint(rgb(scheme.lip[i % 2]), between(random, 0.96, 1.03)));
        patch(u0, u1, cuts[k], cuts[k + 1], 0.5);
      }
    }
  }

  // Beam under the lip, with the bulbs on it
  const drop = (v: number, z: number) => [lip + 1.6, v, z * wingShare(v, hw)];
  b.ink(INK.navy);
  for (const [v0, v1] of [[-hw, -deck], [-deck, deck], [deck, hw]]) {
    b.face([drop(v0, bank - 1), drop(v1, bank - 1), drop(v1, height + 0.5), drop(v0, height + 0.5)], [0.55, 0.55, 1, 1]);
    b.face([[lip, v0, height * wingShare(v0, hw) + 0.5], drop(v0, height + 0.5), drop(v1, height + 0.5), [lip, v1, height * wingShare(v1, hw) + 0.5]]);
  }
  const lamps = Math.round((deck * 2) / 27);
  for (let i = 0; i <= lamps; i++) bulb(b, lip + 3, -deck + (deck * 2 * i) / lamps, height - 6);
  for (const side of [-1, 1]) for (let i = 1; i <= 3; i++) {
    const v = side * (deck + (wing * i) / 3.6);
    bulb(b, lip + 3, v, (height - 6) * wingShare(v, hw) + 0.6);
  }

  // Wings: planks down the slope, in the crew's colour
  const wingInk = rgb(scheme.wing);
  for (const side of [-1, 1]) {
    const [inner, outer] = [side * (deck + 1.4), side * hw];
    const slab = (u0: number, u1: number, ink: Rgb, lift = 0) => {
      b.ink(ink);
      if (side > 0) patch(u0, u1, [inner, inner], [outer, outer], lift);
      else patch(u0, u1, [outer, outer], [inner, inner], lift);
    };
    const front = 8, wide = (lip - 14 + hl) / front;
    for (let i = 0; i < front; i++) slab(-hl + i * wide, -hl + (i + 1) * wide - 0.7, tint(wingInk, between(random, 0.93, 1.07)));
    const back = 6, deep = (hl - lip - 2) / back;
    for (let i = 0; i < back; i++) slab(lip + 2 + i * deep, lip + 2 + (i + 1) * deep - 0.7, tint(wingInk, between(random, 0.93, 1.07)));
    // Rail along the edge of the deck
    b.ink(INK.cream);
    const rail = (u0: number, u1: number) => {
      const [v0, v1] = [side * deck - 1.5, side * deck + 1.5];
      patch(u0, u1, [v0, v0], [v1, v1], 1.1);
    };
    for (const [u0, u1] of [[-hl + 1, -48], [-48, -22], [-22, lip - 14.5], [lip + 2, hl - 1]]) rail(u0, u1);
  }

  // The bank: slats over the dark, then the boards
  const slats = 8, run = (hl - lip - 2.4) / slats;
  const bankInk = rgb(scheme.bank);
  for (let i = 0; i < slats; i++) {
    const u0 = lip + 2.4 + i * run, u1 = u0 + run - 1.7;
    let v = -deck + 1.4;
    while (v < deck - 2) {
      const next = Math.min(deck - 1.4, v + between(random, 90, 150));
      const stop = deck - 1.4 - next < 30 ? deck - 1.4 : next;
      b.ink(tint(bankInk, between(random, 0.92, 1.04)));
      patch(u0, u1, [v, v], [stop - 0.6, stop - 0.6]);
      v = stop;
    }
  }
  const [top, low] = [lip + 9.5, hl - 9.5];
  const slope = Math.hypot(low - top, deckHeight(top, hl) - deckHeight(low, hl));
  const poster = (sign: Sign, middle: number) => {
    const w = (slope * sign.aspect) / 2;
    // Whoever reads it stands behind the ramp, which puts +v on their left
    const corners = (lift: number, grow: number) => [at(top - grow, middle - w - grow, lift), at(low + grow, middle - w - grow, lift), at(low + grow, middle + w + grow, lift), at(top - grow, middle + w + grow, lift)];
    b.ink(INK.navy).face(corners(1.0, 1.6));
    b.ink('#ffffff', SURFACE.sign).face(corners(1.5, 0), 1, [[sign.u1, sign.v0], [sign.u1, sign.v1], [sign.u0, sign.v1], [sign.u0, sign.v0]]);
    return w;
  };
  const first = pick(random, SPONSORS), second = SPONSORS[(SPONSORS.indexOf(first) + 1 + Math.floor(random() * (SPONSORS.length - 1))) % SPONSORS.length];
  if (random() < 0.5) poster(signs[first], 0);
  else for (const [id, side] of [[first, -1], [second, 1]] as const) poster(signs[`${id}Hoarding`], side * slope * 1.36);

  // Toe boards: the exact edge of what throws the car
  b.ink(INK.cream);
  for (const side of [-1, 1]) {
    b.box(0, side * (hw - 1.1), 0, hl * 2, 2.2, 1.5);
    b.box(side * (hl - 1.1), 0, 0, 2.2, hw * 2 - 4.4, side > 0 ? 1.5 : 0.7);
  }

  const c = Math.cos(ramp.angle), s = Math.sin(ramp.angle);
  const spot = (u: number, v: number, reach: number, h: number, k: number): Light => ({
    x: ramp.x + u * c - v * s, y: ramp.y + u * s + v * c, reach, height: h, color: [1.15 * k, 0.80 * k, 0.40 * k],
  });
  return [-0.62, 0, 0.62].map((t) => spot(lip + 14, t * hw, 270, 48, 0.86));
}

const UMBRELLAS: readonly (readonly [string, string])[] = [
  [INK.vermilion, INK.cream], [INK.teal, INK.cream], [INK.mustard, INK.cream], [INK.coral, INK.cream], [INK.navy, INK.cream], [INK.turquoise, INK.cream], [INK.vermilion, INK.mustard],
];

/** A bump: a low timber dome, painted as a beach umbrella lying in the sun. */
export function umbrella(b: MeshBuilder, ramp: Ramp, random: Random): Light[] {
  const R = ramp.halfWidth;
  const inks = pick(random, UMBRELLAS);
  const gores = 16;
  b.place(ramp.x, ramp.y, 0, between(random, 0, Math.PI));
  const target = random() < 0.28;
  const rings = target ? [0.09, 0.27, 0.45, 0.63, 0.81, 0.985] : [0.09, 0.34, 0.58, 0.77, 0.895, 0.985];
  const point = (rho: number, a: number, puff: number) => [Math.cos(a) * rho * R, Math.sin(a) * rho * R, domeHeight(rho * R, R) + puff];
  for (let g = 0; g < gores; g++) {
    // Each panel is folded down its middle, like cloth pulled over ribs
    for (const half of [0, 1]) {
      const a0 = ((g + half / 2) / gores) * Math.PI * 2, a1 = ((g + (half + 1) / 2) / gores) * Math.PI * 2;
      const [p0, p1] = half ? [1.1, 0] : [0, 1.1];
      for (let i = 0; i + 1 < rings.length; i++) {
        const valance = i === rings.length - 2;
        const ink = target ? inks[i % 2] : inks[(g + (valance ? 1 : 0)) % 2];
        b.ink(tint(rgb(ink), between(random, 0.975, 1.02)));
        const [k0, k1] = [Math.sin(rings[i] * Math.PI), Math.sin(rings[i + 1] * Math.PI)];
        b.face([point(rings[i], a0, p0 * k0), point(rings[i + 1], a0, p0 * k1), point(rings[i + 1], a1, p1 * k1), point(rings[i], a1, p1 * k0)]);
      }
    }
  }
  // Button on top, a hoop round the edge
  const top = domeHeight(0, R);
  b.ink(inks[0]).lathe([[R * 0.115, top - 2.2], [R * 0.105, top + 1.2], [R * 0.06, top + 3.2], [0, top + 3.6]], 14, [0.6, 1, 1, 1]);
  b.ink(INK.navy).lathe([[R, 0], [R, 1.6], [R * 0.978, 2.6]], 48, [0.5, 1, 1]);
  for (let g = 0; g < gores; g++) {
    const a = (g / gores) * Math.PI * 2, r = R * 0.955;
    bulb(b, Math.cos(a) * r, Math.sin(a) * r, domeHeight(r, R) + 1.8, 2);
  }
  return [{ x: ramp.x, y: ramp.y, reach: R * 2.5, height: R * 0.62, color: [1.0, 0.68, 0.34] }];
}

/** What a headlight sees of a kicker: it runs up the deck and stops behind the lip. */
export function solidKicker(b: MeshBuilder, ramp: Ramp) {
  // As deep as the bank, so a beam cannot step over it
  b.place(ramp.x, ramp.y, 0, ramp.angle).box(KICKER.lip + 24, 0, 6, 48, ramp.halfWidth * 2 - 34, 14);
}

export function solidUmbrella(b: MeshBuilder, ramp: Ramp) {
  b.place(ramp.x, ramp.y).lathe([[ramp.halfWidth * 0.4, 15], [0, 15.2]], 16);
}
