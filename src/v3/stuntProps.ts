// What the flying circus brought with it to jump off: timber kickers with
// striped lips and sponsor boards. Every surface follows jumps.ts, the same
// shape the wheels roll over. All sides slope, since every jump can be hit from
// every side.
import type { Ramp } from '../stuntPark';
import { deckHeight, KICKER, wingShare } from './jumps';
import type { Light } from './lights';
import { INK, mixRgb, rgb, type Rgb } from './look';
import { chance, type Card } from './lotPlan';
import { SURFACE, type MeshBuilder } from './mesh';
import { SPONSORS, type Sign, type SignSheet } from './signs';

type Random = () => number;
const between = (random: Random, a: number, b: number) => a + (b - a) * random();
const pick = <T>(random: Random, from: readonly T[]) => from[Math.floor(random() * from.length)];
const tint = ([r, g, b]: Rgb, by: number): Rgb => [r * by, g * by, b * by];

/** The paint one crew put on its ramp: the two inks of the lip, the wings, the slats behind, the chevrons, and what it had left for the ground. */
type Crew = { lip: readonly [string, string]; wing: string; bank: string; mark: string; ground: keyof typeof INK };
const CREWS: readonly Crew[] = [
  { lip: [INK.vermilion, INK.cream], wing: INK.teal, bank: INK.cream, mark: INK.cream, ground: 'teal' },
  { lip: [INK.vermilion, INK.cream], wing: INK.navy, bank: INK.cream, mark: INK.vermilion, ground: 'navy' },
  { lip: [INK.navy, INK.cream], wing: INK.vermilion, bank: INK.cream, mark: INK.cream, ground: 'vermilion' },
  { lip: [INK.navy, INK.mustard], wing: INK.teal, bank: INK.cream, mark: INK.navy, ground: 'navy' },
  { lip: [INK.vermilion, INK.cream], wing: INK.mustard, bank: INK.teal, mark: INK.cream, ground: 'teal' },
];
/** Whose ramp this is. The one that is the wing of the racing seaplane matches the rest of her. */
export const crewOf = (ramp: Ramp, card?: Card) => CREWS[card === 'racer' ? 2 : Math.floor(chance(Math.round(ramp.x * 8), Math.round(ramp.y * 8), 53) * CREWS.length)];

const SAWN = rgb(INK.gravel), WEATHERED = rgb(INK.earth), DARK = tint(rgb(INK.rubber), 1.1);
const timber = (random: Random): Rgb => tint(mixRgb(SAWN, WEATHERED, random() ** 1.4 * 0.72), between(random, 0.93, 1.05));

/** A strip of paint across one plank: where it starts and ends at the plank's lower and upper edge. */
type Band = { from: [number, number]; to: [number, number]; ink: string };

/** A bare light bulb. */
export function bulb(b: MeshBuilder, x: number, y: number, z: number, size = 2.1) {
  b.ink(INK.paper, SURFACE.lamp).blob(x, y, z, size, size, size, { coarse: true, under: 0 });
}

/** A launch ramp: planked deck, hazard-striped lip, wings, and a slatted bank with the sponsors on it. */
export function kicker(b: MeshBuilder, ramp: Ramp, signs: SignSheet['signs'], random: Random, card?: Card): Light[] {
  const { halfLength: hl, halfWidth: hw } = ramp;
  const { lip, height, bank, wing } = KICKER;
  const crew = crewOf(ramp, card);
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

  const board = (ink: string | Rgb) => b.ink(ink, SURFACE.timber);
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
        board(timber(random));
        patch(u0, u1, a, last ? c : [c[0] - 0.6, c[1] - 0.6]);
        a = c;
        if (last) break;
      }
    };
    let edge: [number, number] = [v, v];
    for (const band of bands) {
      fill(edge, band.from);
      board(mixRgb(rgb(band.ink), timber(random), random() < 0.25 ? 0.34 : 0.08));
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
      if (a0 <= 0 && a1 <= 0) bands.push({ from: [-b0, -b1], to: [b0, b1], ink: crew.mark });
      else bands.push({ from: [-b0, -b1], to: [-a0, -a1], ink: crew.mark }, { from: [a0, a1], to: [b0, b1], ink: crew.mark });
    }
    bands.sort((p, q) => p.from[0] + p.from[1] - q.from[0] - q.from[1]);
    plank(u0, u1, bands);
  }

  // Steel sheet where the wheels first hit
  board(INK.joint);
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
        board(tint(rgb(crew.lip[i % 2]), between(random, 0.96, 1.03)));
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
  const wingInk = rgb(crew.wing);
  for (const side of [-1, 1]) {
    const [inner, outer] = [side * (deck + 1.4), side * hw];
    const slab = (u0: number, u1: number, ink: Rgb, lift = 0) => {
      board(ink);
      if (side > 0) patch(u0, u1, [inner, inner], [outer, outer], lift);
      else patch(u0, u1, [outer, outer], [inner, inner], lift);
    };
    const front = 8, wide = (lip - 14 + hl) / front;
    for (let i = 0; i < front; i++) slab(-hl + i * wide, -hl + (i + 1) * wide - 0.7, tint(wingInk, between(random, 0.93, 1.07)));
    const back = 6, deep = (hl - lip - 2) / back;
    for (let i = 0; i < back; i++) slab(lip + 2 + i * deep, lip + 2 + (i + 1) * deep - 0.7, tint(wingInk, between(random, 0.93, 1.07)));
    // Rail along the edge of the deck
    board(INK.cream);
    const rail = (u0: number, u1: number) => {
      const [v0, v1] = [side * deck - 1.5, side * deck + 1.5];
      patch(u0, u1, [v0, v0], [v1, v1], 1.1);
    };
    for (const [u0, u1] of [[-hl + 1, -48], [-48, -22], [-22, lip - 14.5], [lip + 2, hl - 1]]) rail(u0, u1);
  }

  // The bank: slats over the dark, then the boards
  const slats = 8, run = (hl - lip - 2.4) / slats;
  const bankInk = rgb(crew.bank);
  for (let i = 0; i < slats; i++) {
    const u0 = lip + 2.4 + i * run, u1 = u0 + run - 1.7;
    let v = -deck + 1.4;
    while (v < deck - 2) {
      const next = Math.min(deck - 1.4, v + between(random, 90, 150));
      const stop = deck - 1.4 - next < 30 ? deck - 1.4 : next;
      board(tint(bankInk, between(random, 0.92, 1.04)));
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

/** What a headlight sees of a kicker: it runs up the deck and stops behind the lip. */
export function solidKicker(b: MeshBuilder, ramp: Ramp) {
  // As deep as the bank, so a beam cannot step over it
  b.place(ramp.x, ramp.y, 0, ramp.angle).box(KICKER.lip + 24, 0, 6, 48, ramp.halfWidth * 2 - 34, 14);
}
