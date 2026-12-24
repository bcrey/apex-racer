// Things that are not bolted down. A tyre wall bursts, a parasol goes over, a
// parked car is shoved aside, a tree shudders, and people get out of the way
// before it comes to that. The game has no walls, so none of this ever slows
// anybody down: it is only what hitting something looks like.

/** How a thing takes a hit. */
export type LooseKind =
  /** Light and round: thrown, bounces, and flops down flat. */
  | 'tyre'
  /** Thrown lower, and comes to rest on any of its sides. */
  | 'box'
  /** Stands on a foot, and goes over: a parasol, a flag, a sign post. */
  | 'pole'
  /** A board: falls on its face or its back, never on its end. */
  | 'panel'
  /** A car, a boat, a boulder: shoved aside, rocking. */
  | 'heavy'
  /** Has roots: shudders and drops leaves. */
  | 'tree'
  /** Runs. */
  | 'person';

export type LooseShape = {
  x: number;
  y: number;
  /** Half its length and half its width, or one radius for round things. */
  half: number | readonly [number, number];
  height: number;
  /** Which way the length runs. For somebody lying down, where the head is. */
  angle?: number;
  /** Height of its foot. */
  z?: number;
  /** How far over a pole ends up, in radians: a parasol comes to rest on its rim. */
  rest?: number;
  /** How far a board leans back to begin with, in radians. */
  slant?: number;
  /** For a person: lying in the sun, and has to get up first. */
  lying?: boolean;
  /** Something heavy that lies in the water: it glides on for longer, and never sinks. */
  afloat?: boolean;
};

export type LooseProp = {
  kind: LooseKind;
  x: number;
  y: number;
  z: number;
  angle: number;
  half: readonly [number, number];
  height: number;
  rest: number;
  slant: number;
  lying: boolean;
  afloat: boolean;
  /** Its own triangles: those that throw shadows, then those that do not, and where each part sits in the patch's list. */
  order: Uint32Array;
  casting: number;
  castingAt: number;
  quietAt: number;
};

export const looseProp = (kind: LooseKind, shape: LooseShape) => ({
  kind, x: shape.x, y: shape.y, z: shape.z ?? 0, angle: shape.angle ?? 0, height: shape.height, rest: shape.rest ?? 1.5, slant: shape.slant ?? 0, lying: shape.lying ?? false, afloat: shape.afloat ?? false,
  half: typeof shape.half === 'number' ? [shape.half, shape.half] as const : shape.half,
});

/** Whether knocking it over puts out the lamp it carries. A car or a boat keeps its lights on. */
export const putsOut = ({ kind }: LooseProp) => kind === 'pole' || kind === 'panel' || kind === 'box';

/** Something built to stay: a house, a grandstand, the leg of a gantry. This is the ground it covers. A `block` is as wide at the top as at its foot, and hides what is behind it. */
export type Fixture = Box & { z?: number; height: number; block?: boolean };

/** A patch of land, as far as this file cares. */
export type LoosePatch = { box: { left: number; top: number; right: number; bottom: number }; loose?: readonly LooseProp[]; fixed?: readonly Fixture[] };

/** Whatever does the hitting: a car, which nothing stops, or something heavy that a car has `shoved`. */
export type Bumper = { x: number; y: number; z: number; angle: number; half: readonly [number, number]; vx: number; vy: number; shoved?: boolean };

/** Something was hit just now. `hard` is 0 to 1. What is fixed stays where it is, and is scraped along. */
export type Knock = { kind: LooseKind | 'fixed'; x: number; y: number; z: number; height: number; hard: number; vx: number; vy: number };

type Quat = [x: number, y: number, z: number, w: number];
type Box = { x: number; y: number; angle: number; half: readonly [number, number] };
/** Anything lower than this has no inside, nor has anything narrower, unless it is a hut. */
const ROOF = 20, HUT = 15;
/** A house counts from this far off: by then an awning may be over the nose of a car. And its neighbours count with it, if they are near enough to be in the same hole. */
const EAVES = 36, NEIGHBOURS = 62;
/** Steps without a touch before running into the same wall is a new blow. */
const APART = 12;

const GRAVITY = 0.36;
/** No more than this many things are out of place at once. */
const MOST = 110;
/** Steps before something that was knocked over may be put back, out of sight. */
const FORGOTTEN = 420;
/** Steps somebody waits after a leap before strolling back, how fast they go, and how far off every car has to be. */
const CATCH_BREATH = 80, STROLL = 0.55, SAFE = 110;

const clamp = (v: number, from: number, to: number) => Math.min(to, Math.max(from, v));
const jitter = (by: number) => (Math.random() - 0.5) * by;

/** Turns by `angle` round an axis, which must have length 1. */
const turning = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};

/** First b, then a. */
const after = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

/** How far a box reaches from its middle, in a direction. */
const reach = ({ angle, half }: Omit<Box, 'x' | 'y'>, x: number, y: number) => {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return half[0] * Math.abs(cos * x + sin * y) + half[1] * Math.abs(cos * y - sin * x);
};

/** The ways two boxes can be told apart: square to each of their sides. */
const sides = (a: Box, b: Box) => {
  const [ac, as, bc, bs] = [Math.cos(a.angle), Math.sin(a.angle), Math.cos(b.angle), Math.sin(b.angle)];
  return [[ac, as], [-as, ac], [bc, bs], [-bs, bc]] as const;
};

/** How far two boxes on the ground overlap, and which way is out for the second. */
export function overlap(a: Box, b: Box): { x: number; y: number; deep: number } | null {
  const dx = b.x - a.x, dy = b.y - a.y;
  let out: { x: number; y: number; deep: number } | null = null;
  for (const [x, y] of sides(a, b)) {
    const away = dx * x + dy * y;
    const deep = reach(a, x, y) + reach(b, x, y) - Math.abs(away);
    if (deep <= 0) return null;
    const side = away < 0 ? -1 : 1;
    if (!out || deep < out.deep) out = { x: x * side, y: y * side, deep };
  }
  return out;
}

/** How far the second of two boxes that overlap has to go to be clear of the first, if it goes towards `x, y`. */
function clearing(a: Box, b: Box, x: number, y: number) {
  let least = Infinity;
  for (const [u, v] of sides(a, b)) {
    const along = x * u + y * v;
    if (Math.abs(along) < 1e-3) continue;
    const away = ((b.x - a.x) * u + (b.y - a.y) * v) * Math.sign(along);
    least = Math.min(least, (reach(a, u, v) + reach(b, u, v) - away) / Math.abs(along));
  }
  return least;
}

/** One thing that is not where it was put. */
export class Piece {
  /** Its middle for things that tumble, its foot for the rest, now and a step ago. */
  private at: [number, number, number];
  private was: [number, number, number];
  private turn: Quat = [0, 0, 0, 1];
  private turned: Quat = [0, 0, 0, 1];
  private v: [number, number, number] = [0, 0, 0];
  /** How it spins, for things that tumble. */
  private w: [number, number, number] = [0, 0, 0];
  /** How far over it is, which way, and how fast it is going; how far round it has turned. */
  private lean = 0;
  private leanSpeed = 0;
  private towards = 0;
  /** How far over it ends up. */
  private rest: number;
  private yaw = 0;
  private yawSpeed = 0;
  /** Steps left to run, and how far somebody has got up. */
  private running = 0;
  private stood = 0;
  /** On the way back to where they were watching from, and back there. */
  private strolling = false;
  private walked = 0;
  home = false;
  /** Steps since it last moved. */
  still = 0;
  /** Steps until it can be hit afresh, and the side it was hit towards. */
  private free = 0;
  private side = 1;
  /** Something heavy that is up against a car goes where the car lets it. */
  private pushed = false;
  private readonly tumbles: boolean;

  constructor(readonly prop: LooseProp, readonly patch: LoosePatch) {
    this.tumbles = prop.kind === 'tyre' || prop.kind === 'box';
    this.rest = prop.rest;
    this.at = [prop.x, prop.y, prop.z + (this.tumbles ? prop.height / 2 : 0)];
    this.was = [...this.at];
  }

  get asleep() { return this.still > 0; }
  get x() { return this.at[0]; }
  get y() { return this.at[1]; }
  /** How far it goes in this step. */
  get way() { return [this.at[0] - this.was[0] + this.v[0], this.at[1] - this.was[1] + this.v[1]] as const; }

  /** The ground it covers. */
  get box(): Box { return { x: this.at[0], y: this.at[1], angle: this.prop.angle + this.yaw, half: this.prop.half }; }

  /** Takes a hit. `out` is the way out of the bumper and how deep in it stands. True if this is worth hearing. */
  hit(by: Bumper, out: { x: number; y: number; deep: number }): boolean {
    const { prop, v } = this;
    const pace = Math.hypot(by.vx, by.vy);
    const [fx, fy] = pace > 0.3 ? [by.vx / pace, by.vy / pace] : [out.x, out.y];
    // The side of the bumper it is on, seen the way the bumper is going
    const offset = (this.at[1] - by.y) * fx - (this.at[0] - by.x) * fy;
    if (this.free <= 0) this.side = Math.abs(offset) < 2 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(offset);
    const [sx, sy] = [-fy * this.side, fx * this.side];
    const fresh = this.free <= 0;
    this.still = 0;

    if (prop.kind === 'heavy') {
      this.free = 14;
      if (by.shoved) {
        this.at[0] += out.x * out.deep;
        this.at[1] += out.y * out.deep;
        if (!fresh) return false;
        v[0] += (sx * 0.24 + fx * 0.10) * pace;
        v[1] += (sy * 0.24 + fy * 0.10) * pace;
      } else {
        // Off to the side, because the bumper keeps coming, and along in front of it until it is out of the way
        const aside = Math.min(clearing(by, this.box, sx, sy), 0.25 + pace * 0.55);
        this.at[0] += sx * aside;
        this.at[1] += sy * aside;
        const ahead = overlap(by, this.box) ? clearing(by, this.box, fx, fy) : 0;
        this.at[0] += fx * ahead;
        this.at[1] += fy * ahead;
        // What it is left with when the bumper lets go of it
        this.pushed = true;
        v[0] = (sx * 0.28 + fx * 0.5) * pace;
        v[1] = (sy * 0.28 + fy * 0.5) * pace;
        if (!fresh) return false;
      }
      // Caught off its middle it swings round
      const arm = (this.at[0] - by.x) * fx + (this.at[1] - by.y) * fy - prop.half[0] * 0.5;
      this.yawSpeed = clamp(-this.side * (0.012 + pace * 0.005) * Math.sign(arm || 1), -0.09, 0.09);
      this.towards = Math.atan2(sy + fy * 0.5, sx + fx * 0.5);
      this.leanSpeed += Math.min(0.06, 0.010 + pace * 0.0035);
      return pace > 1;
    }
    if (this.tumbles && this.at[2] < 11) {
      // Pushed along in front of the bumper or off to the side of it, never carried inside it
      const push = Math.min(out.deep, 1 + pace * 0.5);
      this.at[0] += out.x * push;
      this.at[1] += out.y * push;
    }
    if (!fresh) return false;
    this.free = 10;

    if (this.tumbles) {
      const light = prop.kind === 'tyre' ? 1 : 0.72;
      const carry = (0.42 + Math.random() * 0.42) * pace;
      const aside = 0.5 + pace * 0.13 * Math.random();
      v[0] = fx * carry + out.x * aside + jitter(0.5 + pace * 0.16);
      v[1] = fy * carry + out.y * aside + jitter(0.5 + pace * 0.16);
      v[2] = (0.8 + pace * (0.09 + Math.random() * 0.13)) * light;
      // It goes head over heels, the way it is going
      const spin = 0.03 + pace * 0.016;
      this.w = [-fy * spin + jitter(spin), fx * spin + jitter(spin), jitter(spin * 1.4)];
      return true;
    }
    if (prop.kind === 'tree') {
      this.towards = Math.atan2(fy + sy * 0.4, fx + sx * 0.4);
      this.leanSpeed += Math.min(0.05, 0.010 + pace * 0.0032);
      this.free = 26;
      return pace > 1;
    }
    // A pole or a board: the foot is knocked away to the side, and it goes over
    v[0] = fx * pace * 0.34 + sx * (0.6 + pace * 0.24);
    v[1] = fy * pace * 0.34 + sy * (0.6 + pace * 0.24);
    if (this.lean > this.rest * 0.9) {
      this.yawSpeed = jitter(0.03 * pace);
      return pace > 4;
    }
    v[2] = Math.min(3.4, pace * 0.19);
    this.yawSpeed = jitter(0.012 * pace);
    if (this.lean === 0) {
      if (prop.kind === 'panel') {
        // Flat on its face or flat on its back, whichever is further from the car
        const across = prop.angle + Math.PI / 2;
        const forward = (fx + sx * 0.3) * Math.cos(across) + (fy + sy * 0.3) * Math.sin(across) >= 0;
        this.towards = forward ? across : across + Math.PI;
        this.rest = Math.PI / 2 + (forward ? prop.slant : -prop.slant);
      } else this.towards = Math.atan2(fy * 0.5 + sy, fx * 0.5 + sx) + jitter(0.5);
    }
    this.leanSpeed += 0.022 + pace * 0.0075;
    return true;
  }

  /** Turned or tipped, it may have swung back into a car. */
  clear(by: Bumper) {
    const out = overlap(by, this.box);
    if (!out) return;
    this.at[0] += out.x * out.deep;
    this.at[1] += out.y * out.deep;
  }

  /** Somebody sees a car coming and leaps out of its way, towards `x, y`. */
  flee(x: number, y: number, hurry: number) {
    this.still = 0;
    this.strolling = false;
    this.running = 26;
    this.v = [x * hurry, y * hurry, 1.7];
    this.towards = Math.atan2(y, x);
  }

  get flees() { return this.running > 0; }

  /** Sends somebody back to their place once the coast is clear, and stops them when it no longer is. */
  mind(clear: boolean) {
    if (this.running > 0) return;
    if (this.strolling && !clear) {
      this.strolling = false;
      this.settle();
    } else if (!this.strolling && clear && this.still > CATCH_BREATH) {
      this.strolling = true;
      this.walked = 0;
      this.still = 0;
    }
  }

  /** Before anything happens in a step. */
  begin() {
    this.was = [...this.at];
    this.turned = this.turn;
  }

  /** One physics step. `floor` is the height of the ground at a spot. */
  step(floor: (x: number, y: number) => number) {
    if (this.still > 0) {
      this.still++;
      return;
    }
    this.free--;
    if (this.tumbles) this.tumble(floor);
    else if (this.strolling) this.stroll(floor);
    else if (this.prop.kind === 'person') this.run(floor);
    else this.topple(floor);
  }

  private tumble(floor: (x: number, y: number) => number) {
    const { prop, at, v, w } = this;
    v[2] -= GRAVITY;
    for (let k = 0; k < 3; k++) at[k] += v[k];
    const spin = Math.hypot(w[0], w[1], w[2]);
    if (spin > 1e-4) this.turn = after(turning(w[0] / spin, w[1] / spin, w[2] / spin, spin), this.turn);

    // Which way its own up points now, and how far below its middle that leaves the lowest point
    const [x, y, z, s] = this.turn;
    const up = [2 * (x * z + s * y), 2 * (y * z - s * x), 1 - 2 * (x * x + y * y)];
    const radius = Math.min(prop.half[0], prop.half[1]), tall = prop.height / 2;
    const low = Math.abs(up[2]) * tall + Math.sqrt(Math.max(0, 1 - up[2] * up[2])) * radius;
    const ground = floor(at[0], at[1]) + low;
    if (at[2] > ground) return;
    at[2] = ground;
    if (v[2] < 0) {
      const bounce = v[2] < -0.9 ? (prop.kind === 'tyre' ? 0.48 : 0.26) : 0;
      if (bounce) for (let k = 0; k < 3; k++) w[k] = w[k] * 0.7 + jitter(0.05);
      v[2] *= -bounce;
    }
    v[0] *= 0.86;
    v[1] *= 0.86;
    // It wants to lie flat; a crate is as happy on its side
    const flat = tall < radius * 0.8 || Math.abs(up[2]) > (tall > radius * 1.6 ? 0.96 : 0.7);
    const side = Math.hypot(up[0], up[1]) || 1;
    const goal = flat ? [0, 0, up[2] < 0 ? -1 : 1] : [up[0] / side, up[1] / side, 0];
    const pull = [up[1] * goal[2] - up[2] * goal[1], up[2] * goal[0] - up[0] * goal[2], up[0] * goal[1] - up[1] * goal[0]];
    for (let k = 0; k < 3; k++) w[k] = w[k] * 0.84 + pull[k] * 0.055;
    if (Math.hypot(v[0], v[1], v[2]) < 0.06 && spin < 0.008 && Math.hypot(pull[0], pull[1], pull[2]) < 0.02) this.settle();
  }

  private topple(floor: (x: number, y: number) => number) {
    const { prop, at, v } = this;
    const ground = prop.afloat ? Math.max(0, floor(at[0], at[1])) : floor(at[0], at[1]);
    if (!this.pushed) {
      at[0] += v[0];
      at[1] += v[1];
    }
    this.pushed = false;
    this.yaw += this.yawSpeed;
    if (prop.kind === 'heavy') {
      const drag = prop.afloat ? 0.91 : 0.86;
      v[0] *= drag;
      v[1] *= drag;
      this.yawSpeed *= 0.86;
      this.leanSpeed = (this.leanSpeed - this.lean * 0.075) * 0.90;
      this.lean += this.leanSpeed;
      at[2] = ground + Math.abs(Math.sin(this.lean)) * Math.min(prop.half[0], prop.half[1]) * 0.8;
    } else if (prop.kind === 'tree') {
      this.leanSpeed = (this.leanSpeed - this.lean * 0.052) * 0.945;
      this.lean += this.leanSpeed;
    } else {
      v[2] -= GRAVITY;
      at[2] += v[2];
      // Lying down, a board is as thick as a board
      const lying = ground + (prop.kind === 'panel' ? Math.sin(Math.min(this.lean, Math.PI / 2)) * 0.8 : 0);
      if (at[2] <= lying) {
        at[2] = lying;
        v[2] *= v[2] < -1 ? -0.3 : 0;
        v[0] *= 0.84;
        v[1] *= 0.84;
        this.yawSpeed *= 0.8;
      }
      this.leanSpeed += Math.sin(Math.max(0.12, Math.min(this.lean, Math.PI / 2))) * 0.0085;
      this.lean += this.leanSpeed;
      if (this.lean > this.rest) {
        this.lean = this.rest;
        this.leanSpeed *= this.leanSpeed > 0.03 ? -0.32 : 0;
      }
    }
    const [over, round] = [turning(-Math.sin(this.towards), Math.cos(this.towards), 0, this.lean), turning(0, 0, 1, this.yaw)];
    // What stands rocks whichever way it has turned; what has fallen turns as it lies
    this.turn = prop.kind === 'heavy' ? after(over, round) : after(round, over);
    const calm = Math.hypot(v[0], v[1]) < 0.05 && Math.abs(this.leanSpeed) < 0.0012 && Math.abs(this.yawSpeed) < 0.001;
    if (calm && at[2] <= ground + 1.1 && (Math.abs(this.lean) < 0.004 || this.lean >= this.rest)) this.settle();
  }

  private run(floor: (x: number, y: number) => number) {
    const { at, v } = this;
    this.running--;
    v[2] -= GRAVITY;
    for (let k = 0; k < 3; k++) at[k] += v[k];
    const ground = floor(at[0], at[1]);
    if (at[2] <= ground) {
      at[2] = ground;
      // A leap, then a few quick steps
      v[2] = this.running > 0 ? 0.75 : 0;
      const slow = this.running > 0 ? 0.80 : 0.4;
      v[0] *= slow;
      v[1] *= slow;
    }
    this.stood = Math.min(1, this.stood + 0.14);
    this.bow(this.running > 6 ? 0.34 : 0);
    if (this.running <= 0 && at[2] <= ground && Math.hypot(v[0], v[1]) < 0.05 && this.lean < 0.01) this.settle();
  }

  /** Back to where they stood, a step at a time, and down on the towel again if they came from one. */
  private stroll(floor: (x: number, y: number) => number) {
    const { prop, at } = this;
    const dx = prop.x - at[0], dy = prop.y - at[1], far = Math.hypot(dx, dy);
    if (far > 0.01) {
      const step = Math.min(far, STROLL);
      this.walked += step;
      this.towards = Math.atan2(dy, dx);
      at[0] += (dx / far) * step;
      at[1] += (dy / far) * step;
      // Over the last few steps the ground gives way to whatever they were standing on
      const near = Math.max(0, 1 - far / 8);
      at[2] = floor(at[0], at[1]) * (1 - near) + prop.z * near + Math.abs(Math.sin(far * 0.42)) * 1.1 * Math.min(1, far / 4, this.walked / 6);
      this.bow(far > 4 ? 0.08 : 0);
      return;
    }
    at[2] = prop.z;
    if (prop.lying) this.stood = Math.max(0, this.stood - 0.05);
    this.bow(0);
    this.home = this.lean < 0.004 && (!prop.lying || this.stood === 0);
  }

  /** Leans somebody the way they are going. */
  private bow(goal: number) {
    this.lean += (goal - this.lean) * 0.25;
    this.turn = turning(-Math.sin(this.towards), Math.cos(this.towards), 0, this.lean);
    if (!this.prop.lying) return;
    // Up from the towel: the head comes round from where it lay to the top
    const { angle } = this.prop;
    this.turn = after(this.turn, turning(Math.sin(angle), -Math.cos(angle), 0, (Math.PI / 2) * this.stood));
  }

  private settle() {
    this.still = 1;
    this.v = [0, 0, 0];
    this.w = [0, 0, 0];
    this.yawSpeed = this.leanSpeed = 0;
    if (this.prop.kind === 'tree') this.lean = 0;
  }

  /** For something that is drawn as what it is, and not as triangles: where it stands, which way it has turned, and how it leans over which way. */
  stance(alpha: number) {
    const { at, was } = this;
    return { x: was[0] + (at[0] - was[0]) * alpha, y: was[1] + (at[1] - was[1]) * alpha, z: was[2] + (at[2] - was[2]) * alpha, angle: this.prop.angle + this.yaw - this.yawSpeed * (1 - alpha), lean: this.lean, towards: this.towards };
  }

  /** Where to draw it: whatever stood `from` there now stands at `to`, turned by the matrix. `alpha` is the share of the step to show. */
  pose(alpha: number, turn: Float32Array, from: Float32Array, to: Float32Array) {
    const { prop, at, was, turn: q, turned: p } = this;
    from.set([prop.x, prop.y, prop.z + (this.tumbles ? prop.height / 2 : 0)]);
    for (let k = 0; k < 3; k++) to[k] = was[k] + (at[k] - was[k]) * alpha;
    const near = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1;
    let [x, y, z, s] = p.map((v, k) => v * near + (q[k] - v * near) * alpha);
    const l = Math.hypot(x, y, z, s) || 1;
    [x, y, z, s] = [x / l, y / l, z / l, s / l];
    turn.set([
      1 - 2 * (y * y + z * z), 2 * (x * y + s * z), 2 * (x * z - s * y),
      2 * (x * y - s * z), 1 - 2 * (x * x + z * z), 2 * (y * z + s * x),
      2 * (x * z + s * y), 2 * (y * z - s * x), 1 - 2 * (x * x + y * y),
    ]);
  }
}

const CAR: readonly [number, number] = [24, 13];
/** From this high up a car clears it. */
const top = (prop: LooseProp) => prop.z + prop.height * 0.8;
/** How near a bumper has to be for any of this to matter. */
const NEAR = 190;

/** Everything that is out of place. `hands` lifts a thing out of its patch and puts it back. */
export class LooseThings<Patch extends LoosePatch = LoosePatch> {
  readonly pieces: (Piece & { patch: Patch })[] = [];
  private readonly out = new Map<LooseProp, Piece>();
  private patches: readonly Patch[] = [];
  /** When each wall was last touched, in steps. */
  private readonly touched = new WeakMap<Fixture, number>();
  private clock = 0;

  constructor(private readonly hands: { lift(patch: Patch, prop: LooseProp): void; replace(patch: Patch, prop: LooseProp, gone: boolean): void }) {}

  /** The level's patches. Things from patches that are no longer there are forgotten. */
  watch(patches: readonly Patch[]) {
    if (patches === this.patches) return;
    this.patches = patches;
    const here = new Set<LoosePatch>(patches);
    this.drop((piece) => !here.has(piece.patch), true);
  }

  /** What hides a spot on the ground from the `eye`, or is about to: the house over it, or the one in front of it, and then those next door. */
  roofs(x: number, y: number, eye: ArrayLike<number>): Fixture[] {
    const near: { wall: Fixture; off: number }[] = [];
    for (const { box, fixed } of this.patches) {
      if (!fixed?.length || x < box.left - NEAR || x > box.right + NEAR || y < box.top - NEAR || y > box.bottom + NEAR) continue;
      for (const wall of fixed) {
        const { angle, half, height, z = 0, block } = wall;
        if (height < ROOF || z > ROOF || Math.min(...half) < (block ? HUT : ROOF)) continue;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        // Up along the line of sight, until it is above the roof
        const steps = block ? Math.ceil((z + height) / ROOF) : 0;
        let off = Infinity;
        for (let i = 0; i <= steps; i++) {
          const up = steps ? ((z + height) * i) / steps / eye[2] : 0;
          const dx = x + (eye[0] - x) * up - wall.x, dy = y + (eye[1] - y) * up - wall.y;
          off = Math.min(off, Math.max(Math.abs(dx * cos + dy * sin) - half[0], Math.abs(dy * cos - dx * sin) - half[1]));
        }
        if (off < (block ? NEIGHBOURS : 0)) near.push({ wall, off });
      }
    }
    near.sort((a, b) => a.off - b.off);
    return near.length && near[0].off < EAVES ? near.map(({ wall }) => wall) : [];
  }

  /** Puts everything back. */
  reset() { this.drop(() => true, false); }

  /** Puts back what has been lying about out of sight. */
  tidy(seen: { left: number; top: number; right: number; bottom: number }) {
    const hidden = (x: number, y: number) => x < seen.left - 260 || x > seen.right + 260 || y < seen.top - 260 || y > seen.bottom + 260;
    this.drop((p) => p.still > FORGOTTEN && hidden(p.x, p.y) && hidden(p.prop.x, p.prop.y), false);
  }

  private drop(which: (piece: Piece) => boolean, gone: boolean) {
    let kept = 0;
    for (const piece of this.pieces) {
      if (which(piece)) {
        this.out.delete(piece.prop);
        this.hands.replace(piece.patch, piece.prop, gone);
      } else this.pieces[kept++] = piece;
    }
    this.pieces.length = kept;
  }

  private pick(prop: LooseProp, patch: Patch): Piece | null {
    if (this.pieces.length >= MOST) return null;
    const piece = new Piece(prop, patch) as Piece & { patch: Patch };
    this.pieces.push(piece);
    this.out.set(prop, piece);
    this.hands.lift(patch, prop);
    return piece;
  }

  /** One physics step. Returns what was hit. */
  step(cars: readonly Omit<Bumper, 'half'>[], floor: (x: number, y: number) => number): Knock[] {
    const knocks: Knock[] = [];
    for (const piece of this.pieces) piece.begin();
    this.clock++;
    const bumpers = cars.map((car): Bumper => ({ ...car, half: CAR }));
    for (const by of bumpers) {
      this.bump(by, floor, knocks, null);
      this.scrape(by, floor, knocks);
    }
    // What was shoved shoves in turn, all the way down the row
    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i];
      if (piece.prop.kind !== 'heavy' || piece.asleep) continue;
      const [vx, vy] = piece.way;
      this.bump({ ...piece.box, z: 0, vx: vx * 0.8, vy: vy * 0.8, shoved: true }, floor, knocks, piece);
    }
    let home = false;
    for (const piece of this.pieces) {
      if (piece.prop.kind === 'person') piece.mind(!cars.some((car) => Math.abs(car.x - piece.x) < SAFE && Math.abs(car.y - piece.y) < SAFE));
      piece.step(floor);
      if (piece.prop.kind === 'heavy' && !piece.asleep) for (const by of bumpers) if (by.z - floor(by.x, by.y) <= top(piece.prop)) piece.clear(by);
      home ||= piece.home;
    }
    if (home) this.drop((piece) => piece.home, false);
    return knocks;
  }

  private bump(by: Bumper, floor: (x: number, y: number) => number, knocks: Knock[], self: Piece | null) {
    const pace = Math.hypot(by.vx, by.vy);
    if (pace < 0.25 && !self) return;
    const up = self ? 0 : by.z - floor(by.x, by.y);
    const strike = (piece: Piece, prop: LooseProp, out: { x: number; y: number; deep: number }) => {
      if (!piece.hit(by, out)) return;
      const hard = clamp(pace / 13, 0.08, 1);
      knocks.push({ kind: prop.kind, x: piece.x - out.x * 4, y: piece.y - out.y * 4, z: prop.z, height: prop.height, hard, vx: by.vx, vy: by.vy });
    };
    for (const patch of this.patches) {
      const { box, loose } = patch;
      if (!loose?.length || by.x < box.left - NEAR || by.x > box.right + NEAR || by.y < box.top - NEAR || by.y > box.bottom + NEAR) continue;
      for (const prop of loose) {
        const known = this.out.get(prop);
        const place = known ?? prop;
        const dx = place.x - by.x, dy = place.y - by.y;
        if (Math.abs(dx) > NEAR || Math.abs(dy) > NEAR || known === self && self) continue;
        if (prop.kind === 'person') {
          if (up < 14 && !known?.flees) this.warn(by, pace, prop, patch, known, dx, dy);
          continue;
        }
        // Once it is sliding, something heavy sweeps the small things along
        if (self && prop.kind !== 'heavy' && pace < 1.5) continue;
        const near = by.half[0] + by.half[1] + prop.half[0] + prop.half[1];
        if (dx * dx + dy * dy > near * near || up > top(prop)) continue;
        const out = overlap(by, known ? known.box : prop);
        if (!out) continue;
        const piece = known ?? this.pick(prop, patch);
        if (piece) strike(piece, prop, out);
      }
    }
  }

  /** A car against something built to stay: one blow, and then sparks for as long as it runs along the wall. */
  private scrape(by: Bumper, floor: (x: number, y: number) => number, knocks: Knock[]) {
    const pace = Math.hypot(by.vx, by.vy);
    if (pace < 0.6) return;
    for (const { box, fixed } of this.patches) {
      if (!fixed?.length || by.x < box.left - NEAR || by.x > box.right + NEAR || by.y < box.top - NEAR || by.y > box.bottom + NEAR) continue;
      for (const wall of fixed) {
        const dx = by.x - wall.x, dy = by.y - wall.y, far = wall.half[0] + wall.half[1] + 40;
        if (Math.abs(dx) > far || Math.abs(dy) > far || by.z > (wall.z ?? 0) + wall.height || by.z + 14 < (wall.z ?? 0) || !overlap(by, wall)) continue;
        const fresh = this.clock - (this.touched.get(wall) ?? -APART) >= APART;
        this.touched.set(wall, this.clock);
        const cos = Math.cos(wall.angle), sin = Math.sin(wall.angle);
        const along = dx * cos + dy * sin, across = dy * cos - dx * sin;
        // Well inside there is a roof over it, and nothing to see
        if (Math.abs(along) < wall.half[0] - 8 && Math.abs(across) < wall.half[1] - 8 || !fresh && this.clock % 3) continue;
        const [s, t] = [clamp(along, -wall.half[0], wall.half[0]), clamp(across, -wall.half[1], wall.half[1])];
        const x = wall.x + s * cos - t * sin, y = wall.y + s * sin + t * cos;
        knocks.push({ kind: 'fixed', x, y, z: Math.max(floor(x, y), wall.z ?? 0), height: wall.height, hard: clamp(pace / 13, 0.08, 1) * (fresh ? 1 : 0.35), vx: by.vx, vy: by.vy });
      }
    }
  }

  /** People keep an eye on the road. */
  private warn(by: Bumper, pace: number, prop: LooseProp, patch: Patch, known: Piece | undefined, dx: number, dy: number) {
    if (pace < 1.2) return;
    const [fx, fy] = [by.vx / pace, by.vy / pace];
    const ahead = dx * fx + dy * fy, aside = -dx * fy + dy * fx;
    if (ahead < -22 || ahead > 40 + pace * 9 || Math.abs(aside) > 30) return;
    const piece = known ?? this.pick(prop, patch);
    if (!piece) return;
    const way = (Math.abs(aside) < 3 ? Math.sign(jitter(1)) : Math.sign(aside)) || 1;
    // Far enough to be clear of the car, and a little along with it
    const hurry = 2.2 + (30 - Math.abs(aside)) * 0.10;
    const along = 0.15 + Math.random() * 0.3;
    piece.flee(-fy * way + fx * along, fx * way + fy * along, hurry);
  }
}
