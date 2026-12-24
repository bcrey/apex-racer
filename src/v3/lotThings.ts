// Who and what stands about on the lot. Every great picture has somebody who
// belongs to it: judges at the target, an angler who is after the octopus, a
// painter who never finishes his poster. Some crews have left their drums next
// to the way up to their ramp. Nothing here is bolted down, and loose.ts sees
// to it that all of it gives way to a car.
import { rampsInCell, STUNT_CELL, type Ramp } from '../stuntPark';
import { strut } from './buildings';
import type { Light } from './lights';
import { INK, mixRgb, rgb } from './look';
import type { LooseKind, LooseShape } from './loose';
import { groundOf, STAGE, type Landmark } from './landmarks';
import type { LotPainter } from './lotPaint';
import { chance, disc, FIELD, gapTo, note, touching, type Area, type Card } from './lotPlan';
import { Scenery, SURFACE, type MeshBuilder } from './mesh';
import { angler, person, table } from './people';
import { parkRacer, RACER } from './seaplanes';
import { crewOf } from './stuntProps';
import { festoon, shade, sunbather } from './trackside';

type Random = () => number;
/** A place to stand, looking along `angle`. */
type Post = { x: number; y: number; angle: number };

/** Everything that stands in a cell, in one mesh with its jumps. */
export class Plot extends Scenery {
  private within = false;

  constructor(private readonly mesh: MeshBuilder) { super(); }

  override at(x: number, y: number, z = 0, angle = 0, scale = 1) { return this.mesh.place(x, y, z, angle, scale); }

  override loose(kind: LooseKind, shape: LooseShape, build: () => void) {
    // A thing within a thing goes wherever the outer one goes
    if (this.within) return build();
    this.within = true;
    this.mesh.loose(kind, shape, build);
    this.within = false;
  }
}

// ------------------------------------------------------------------- things

function drum(land: Scenery, x: number, y: number, ink: string) {
  land.loose('box', { x, y, half: 4.8, height: 12 }, () => {
    const b = land.at(x, y);
    b.ink(ink).lathe([[4.8, 0], [4.8, 4], [4.8, 8], [4.8, 12], [4, 12.2], [3.8, 11.4], [0, 11.4]], 9, [0.5, 0.9, 0.9, 1, 1, 0.7, 0.8]);
    b.ink(INK.cream).lathe([[4.95, 4.6], [4.95, 7.4]], 9);
  });
}

function crate(land: Scenery, x: number, y: number, angle: number, z = 0, size = 11) {
  const ink = mixRgb(rgb(INK.sand), rgb(INK.bark), 0.2);
  land.loose('box', { x, y, z, angle, half: size / 2, height: size * 0.8 }, () => {
    const b = land.at(x, y, z, angle), h = size * 0.8;
    b.ink(ink).box(0, 0, 0, size, size, h, mixRgb(rgb(INK.straw), rgb(INK.sand), 0.5));
    b.ink(INK.bark);
    for (const v of [-0.25, 0.25]) b.face([[-size / 2, v * size - 0.5, h + 0.1], [size / 2, v * size - 0.5, h + 0.1], [size / 2, v * size + 0.5, h + 0.1], [-size / 2, v * size + 0.5, h + 0.1]]);
  });
}

function suitcase(land: Scenery, x: number, y: number, angle: number, ink: string) {
  land.loose('box', { x, y, angle, half: [4.6, 1.8], height: 6.6 }, () => {
    const b = land.at(x, y, 0, angle);
    b.ink(ink).box(0, 0, 0, 9.2, 3.6, 6.2);
    for (const u of [-2.6, 2.6]) b.ink(INK.cream).box(u, 0, 0, 1, 3.9, 6.4);
  });
}

function pot(land: Scenery, x: number, y: number, ink: string) {
  land.loose('box', { x, y, half: 3.2, height: 6 }, () => {
    const b = land.at(x, y);
    b.ink(INK.joint).lathe([[2.9, 0], [3.3, 6], [2.8, 6], [2.7, 5]], 8, [0.6, 1, 1, 0.6]);
    b.ink(ink).lathe([[2.8, 5.2], [0, 5.3]], 8);
  });
}

/** A bale of straw, and here and there another on top of it. */
function bale(land: Scenery, { x, y, angle }: Post, random: Random) {
  for (let k = random() < 0.4 ? 1 : 0; k >= 0; k--) {
    const z = k * 8, turn = angle + (random() - 0.5) * 0.14, ink = mixRgb(rgb(INK.straw), rgb(INK.mustard), 0.25 + random() * 0.3);
    land.loose('box', { x, y, z, angle: turn, half: [8.75, 5], height: 8 }, () => land.at(x, y, z, turn).ink(ink).box(0, 0, 0, 17.5, 10, 8, mixRgb(ink, rgb(INK.sand), 0.45)));
  }
}

/** A skittle for giants: taller than anyone who sets it up. */
function skittle(land: Scenery, x: number, y: number) {
  land.loose('box', { x, y, half: 7, height: 40 }, () => {
    const b = land.at(x, y), sides = 9;
    b.ink(INK.cream).lathe([[4.6, 0], [7.2, 9], [6.8, 16], [3.3, 25]], sides, [0.5, 0.85, 1, 0.9]);
    b.ink(INK.vermilion).lathe([[3.3, 25], [2.9, 27.5], [3.1, 30]], sides);
    b.ink(INK.cream).lathe([[3.1, 30], [4.5, 34], [3.9, 38], [2, 40], [0, 40.6]], sides);
  });
}

/** Shows pilots which way the wind blows, and how hard. */
function windsock(land: Scenery, x: number, y: number, height = 60) {
  land.loose('pole', { x, y, half: 2, height }, () => {
    const b = land.at(x, y), bands = 6, sides = 7, long = 46;
    for (let k = 0; k < 4; k++) b.ink(k % 2 ? INK.vermilion : INK.cream).lathe([[1.5, (k * height) / 4], [1.4, ((k + 1) * height) / 4]], 5);
    const rim = (k: number, i: number) => {
      const t = k / bands, a = (i / sides) * Math.PI * 2, r = 7.4 - t * 3.6;
      return [2 + t * long, Math.cos(a) * r, height - 5 - t * t * 10 + Math.sin(a) * r];
    };
    for (let k = 0; k < bands; k++) for (let i = 0; i < sides; i++) {
      const [u, v] = [k / bands, (k + 1) / bands];
      const quad = [rim(k, i), rim(k + 1, i), rim(k + 1, i + 1), rim(k, i + 1)], uv = [[u, 0.5], [v, 0.5], [v, 0.5], [u, 0.5]];
      b.ink(k % 2 ? INK.cream : INK.vermilion, SURFACE.cloth).face(quad, 1, uv);
    }
  });
}

/** A ship's lantern, for whoever is still here after dark. */
function lantern(land: Scenery, x: number, y: number) {
  land.loose('box', { x, y, half: 3, height: 9 }, () => {
    const b = land.at(x, y);
    b.ink(INK.navy).lathe([[3, 0], [3, 1.6], [2, 1.8]], 7);
    b.ink(INK.paper, SURFACE.lamp).lathe([[2.2, 1.8], [2.6, 4], [2.2, 6.2]], 7);
    b.ink(INK.vermilion).lathe([[3, 6], [1.2, 8.4], [0, 8.8]], 7);
  });
}

/** A table in the shade. The sun is low, so its parasol stands well to one side. */
function jury(land: Scenery, x: number, y: number, inks: readonly [string, string], random: Random) {
  table(land, x, y, random, 3);
  shade(land, x - 40, y + 9, random, inks, 1.4);
}

// ----------------------------------------------------- who belongs to what

type Spot = readonly [number, number];
/** Puts everyone in their places, and says where their lantern goes. */
type Group = (land: Scenery, post: Post, random: Random) => Spot;

/** Points round a post: so far ahead, and so far to the right of that. */
const round = ({ x, y, angle }: Post) => (u: number, v: number): Spot => [x + u * Math.cos(angle) - v * Math.sin(angle), y + u * Math.sin(angle) + v * Math.cos(angle)];

const travellers: Group = (land, post, random) => {
  const at = round(post);
  person(land, ...at(8, -8), 0, post.angle - 0.2, random, 'points', { dress: false, hat: 'straw' });
  person(land, ...at(2, 8), 0, post.angle + 0.1, random, 'peers', { dress: true, hat: 'straw' });
  for (const [u, v, turn, ink] of [[-10, -8, 0.4, INK.teal], [-12, 5, 1.9, INK.vermilion], [-18, -2, 1.1, INK.earth]] as const) suitcase(land, ...at(u, v), post.angle + turn, ink);
  return at(-2, -2);
};

/** Drums, crates, and somebody who has seen you coming. */
const workshop = (inks: readonly string[]): Group => (land, post, random) => {
  const at = round(post);
  [[-6, -16], [4, -22], [-15, -23], [-4, -28]].forEach(([u, v], i) => drum(land, ...at(u, v), inks[i % inks.length]));
  crate(land, ...at(-14, 6), post.angle + 0.2, 0, 13);
  crate(land, ...at(-3, 13), post.angle - 0.4, 0, 11);
  crate(land, ...at(-13, 7), post.angle + 0.5, 10.4, 9);
  person(land, ...at(20, -3), 0, post.angle, random, 'waves', { dress: false, hat: 'cap', shirt: inks[0] });
  person(land, ...at(8, 22), 0, post.angle - 0.5, random, 'proud', { dress: false, shirt: INK.cream, trousers: INK.navy });
  return at(8, 6);
};

const GROUPS: Record<Card, Group> = {
  name: travellers,
  rose: travellers,
  racer: workshop([INK.vermilion, INK.navy]),

  /** One of them says it was this big. */
  octopus(land, post, random) {
    const at = round(post);
    crate(land, ...at(0, 0), post.angle, 0, 7);
    angler(land, ...at(0, 0), post.angle, random);
    shade(land, post.x - 34, post.y - 14, random, [INK.teal, INK.cream], 1.25);
    person(land, ...at(4, -20), 0, post.angle + 0.6, random, 'cheers', { hat: 'straw' });
    crate(land, ...at(-16, 15), post.angle + 0.3, 0, 12);
    return at(16, 17);
  },

  sun(land, post, random) {
    const at = round(post);
    shade(land, ...at(-4, 0), random, [INK.vermilion, INK.cream], 1.35);
    for (const [u, v, turn] of [[4, -24, 0.3], [6, 22, -0.2], [-30, 6, 0.1]] as const) sunbather(land, ...at(u, v), post.angle + turn, random);
    person(land, ...at(30, -4), 0, post.angle, random, 'peers', { hat: 'straw' });
    return at(-22, -14);
  },

  /** The jury, in the shade. */
  target(land, post, random) {
    const at = round(post);
    jury(land, ...at(0, -6), [INK.navy, INK.cream], random);
    person(land, ...at(20, 16), 0, post.angle, random, 'flags', { dress: false, hat: 'cap', shirt: INK.cream, hatInk: INK.navy });
    person(land, ...at(18, -28), 0, post.angle + 0.3, random, 'watches', { hat: 'straw' });
    return at(31, -7);
  },

  /** It has not moved since they set up the camera. */
  snail(land, post, random) {
    const at = round(post);
    person(land, ...at(0, 0), 0, post.angle, random, 'films', { dress: false, hat: 'cap' });
    person(land, ...at(-6, 18), 0, post.angle - 0.4, random, 'proud', { hat: 'straw' });
    crate(land, ...at(-14, -10), post.angle + 0.5);
    return at(9, -15);
  },

  circus(land, post, random) {
    const at = round(post);
    for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) skittle(land, ...at(24 - row * 22, (k - row / 2) * 25));
    person(land, ...at(34, 44), 0, post.angle + Math.PI, random, 'proud', { dress: false, hat: 'cap', shirt: INK.vermilion, hatInk: INK.navy });
    return at(22, 34);
  },

  /** The last coat, with a brush as long as he is. */
  swallow(land, post, random) {
    const at = round(post), [x, y] = at(0, 0);
    land.loose('person', { x, y, half: 3, height: 18 }, () => {
      person(land, x, y, 0, post.angle, random, 'leans', { dress: false, shirt: INK.cream, trousers: INK.cream, hat: 'cap', hatInk: INK.cream });
      const b = land.at(x, y, 0, post.angle);
      b.ink(INK.bark);
      strut(b, [8, 0, 12], [34, 0, 1.6], 0.6);
      b.ink(INK.vermilion).box(35, 0, 0.4, 3, 11, 2.6);
    });
    for (const [u, v, ink] of [[-4, 16, INK.vermilion], [6, 21, INK.cream], [-6, 25, INK.navy]] as const) pot(land, ...at(u, v), ink);
    person(land, ...at(-14, -20), 0, post.angle + 0.2, random, 'peers', { dress: false, hat: 'straw' });
    return at(16, -15);
  },

  /** They have money on it. */
  tortoise(land, post, random) {
    const at = round(post);
    person(land, ...at(12, 0), 0, post.angle, random, 'flags', { dress: false, hat: 'cap', shirt: INK.navy });
    person(land, ...at(0, 18), 0, post.angle, random, 'cheers', { dress: true });
    person(land, ...at(-4, -16), 0, post.angle, random, 'peers', { hat: 'straw' });
    return at(4, 6);
  },
};

/** The apron next to the starting grid: the red racer on her trolley, those who look after her, and lamps for the evening. */
function stage(land: Scenery, lamps: Light[], random: Random) {
  const at = (u: number, v: number) => [STAGE.x + u, STAGE.y + v] as const;
  const [x, y] = at(-84, -8), angle = -1.02;
  land.loose('heavy', { x, y, angle, half: RACER, height: 34 }, () => parkRacer(land.at(x, y, 0, angle)));
  person(land, ...at(-24, -52), 0, 2.7, random, 'leans', { dress: false, shirt: INK.navy, trousers: INK.navy, hat: 'cap', hatInk: INK.cream });
  person(land, ...at(-14, -4), 0, 3.6, random, 'proud', { dress: false, shirt: INK.cream, trousers: INK.bark, hat: 'cap', hatInk: INK.bark });
  for (const [u, v, ink] of [[-178, 16, INK.teal], [-190, 24, INK.mustard], [-176, 29, INK.teal], [-190, 8, INK.vermilion]] as const) drum(land, ...at(u, v), ink);
  crate(land, ...at(-168, -12), 0.3, 0, 13);
  crate(land, ...at(-184, -16), -0.2);
  jury(land, ...at(104, -16), [INK.vermilion, INK.cream], random);
  person(land, ...at(84, 16), 0, 1.7, random, 'waves', { dress: true, hat: 'scarf' });
  windsock(land, ...at(176, -12));
  // The starter stands at the end of his line
  person(land, ...at(74, 182), 0, 2.4, random, 'flags', { dress: false, shirt: INK.cream, trousers: INK.navy, hat: 'cap', hatInk: INK.navy });
  for (const span of festoon(land, [at(-206, -94), at(-70, -102), at(68, -102), at(206, -94)], 40)) lamps.push({ ...span, reach: 190, height: 44, color: [1.15, 0.78, 0.4] });
}

// -------------------------------------------------------------------- where

/** Free ground a group needs round it. */
const ROOM = 56;
/** Fewer bales than this in a row look forgotten. */
const ROW = 5;

export class Attendants {
  private readonly posts = new Map<string, Post | null>();
  private readonly rows = new Map<string, Post[]>();

  constructor(private readonly painter: LotPainter) {}

  /** Puts up whatever stands in one cell. `lanterns` go out when they are run over, `lamps` hang too high for that. */
  raise(land: Scenery, lamps: Light[], lanterns: Light[], i: number, j: number, random: Random) {
    const inside = ({ x, y }: { x: number; y: number }) => Math.floor(x / STUNT_CELL) === i && Math.floor(y / STUNT_CELL) === j;
    const half = STUNT_CELL / 2, cell: Area = { x: i * STUNT_CELL + half, y: j * STUNT_CELL + half, angle: 0, long: half, wide: half };
    const gather = (group: Group, post: Post) => {
      const [x, y] = group(land, post, random);
      lantern(land, x, y);
      lanterns.push({ x, y, reach: 150, height: 30, color: [1.15, 0.78, 0.4] });
    };
    if (inside(STAGE)) stage(land, lamps, random);
    for (const picture of this.painter.gallery.around(cell.x, cell.y, STUNT_CELL)) {
      // Everybody stands right at the edge, so most pictures need no asking
      if (picture.keep.includes(STAGE) || !groundOf(picture).some((area) => touching(area, cell, ROOM + 14))) continue;
      const post = this.beside(picture);
      if (post && inside(post)) gather(GROUPS[picture.card], post);
      if (picture.card === 'target') for (const spot of this.straw(picture)) if (inside(spot)) bale(land, spot, random);
    }
    for (const ramp of rampsInCell(i, j)) {
      const post = this.corner(ramp);
      if (post) gather(workshop([INK[crewOf(ramp).ground], INK.mustard]), post);
    }
  }

  /** Finds a place for one more group before anyone comes near: a job for a frame with nothing else to do. */
  scout(x: number, y: number) {
    const picture = this.painter.gallery.around(x, y, FIELD).find((p) => !this.posts.has(`${p.x},${p.y}`));
    if (!picture) return;
    this.beside(picture);
    if (picture.card === 'target') this.straw(picture);
  }

  /** The nearest free spot at the edge of a picture, looking at it. In front of it, if that can be. */
  private beside(picture: Landmark): Post | null {
    const { x, y, keep, card } = picture, key = `${x},${y}`, known = this.posts.get(key);
    if (known !== undefined) return known;
    const whole = groundOf(picture), room = card === 'swallow' ? 26 : ROOM;
    const open = this.painter.clearing(x, y, 760, keep), first = Math.PI * (0.3 + chance(Math.round(x), Math.round(y), 71) * 0.4);
    let post: Post | null = null;
    for (let k = 0; k < 16 && !post; k++) {
      const angle = first + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8), c = Math.cos(angle), s = Math.sin(angle);
      let far = 0;
      while (whole.some((area) => gapTo(area, x + c * far, y + s * far) < room)) far += 12;
      const spot = disc(x + c * far, y + s * far, ROOM - 16);
      if (open(spot)) post = { x: spot.x, y: spot.y, angle: angle + Math.PI };
    }
    return note(this.posts, key, post, 300);
  }

  /** Beside the way up to a ramp, well out of the way. */
  private corner(ramp: Ramp): Post | null {
    const luck = chance(Math.round(ramp.x), Math.round(ramp.y), 72);
    if (ramp.kind !== 'kicker' || luck > 0.24) return null;
    const c = Math.cos(ramp.angle), s = Math.sin(ramp.angle), u = -ramp.halfLength - 60;
    const open = this.painter.clearing(ramp.x, ramp.y, 420, []);
    for (const side of luck < 0.12 ? [1, -1] : [-1, 1]) {
      const v = side * (ramp.halfWidth + 34), spot = disc(ramp.x + u * c - v * s, ramp.y + u * s + v * c, 42);
      if (open(spot)) return { x: spot.x, y: spot.y, angle: ramp.angle - (side * Math.PI) / 2 };
    }
    return null;
  }

  /** Straw round the far side of a target, with a gate in it for whoever has landed. */
  private straw({ x, y, keep: [ring, way] }: Landmark): Post[] {
    const key = `${x},${y}`, known = this.rows.get(key);
    if (known) return known;
    const reach = ring.long + 44, step = 19.5 / reach, open = this.painter.clearing(x, y, reach + 20, [ring, way]);
    const spots: Post[] = [];
    for (const side of [-1, 1]) {
      let row: Post[] = [];
      for (let turn = 0.46; turn < 1.31; turn += step) {
        const angle = way.angle + side * turn, spot = disc(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, 12);
        const free = open(spot);
        if (free) row.push({ x: spot.x, y: spot.y, angle: angle + Math.PI / 2 });
        if (free && turn + step < 1.31) continue;
        if (row.length >= ROW) spots.push(...row);
        row = [];
      }
    }
    return note(this.rows, key, spots, 60);
  }
}
