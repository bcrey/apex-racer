// How anything gets onto the ground of the lot: marks, each one bar, ring,
// letter or stencil in one ink. A brush puts them down in the axes of whatever
// is being painted, so a picture can stand anywhere and at any angle.
import { INK, rgb, type Rgb } from './look';
import type { PieceId, Stencil, Stencils } from './stencils';

/** How a mark is drawn. The numbers are shared with the shader in lot.ts. */
export const MARKS = {
  /** A plain bar of paint. */
  bar: 0,
  /** Cut from the stencil sheet. */
  stencil: 1,
  /** A ring; `a` is how wide the line is. With `b` it is cut into that many pieces, `c` the painted share of each. With `d` only that far round either side of its angle. */
  ring: 2,
  /** A broken line along its length; `a` is the pitch, `b` the painted share. */
  dashes: 3,
  /** Spilt oil. `a` is a seed. */
  oil: 4,
  /** Rubber: a streak along its length. `b` is a seed. */
  skid: 5,
  /** A lamp let into the ground: dull by day, lit at night. */
  lamp: 6,
  /** Squares, painted and bare by turns; `a` is their size. */
  chequer: 7,
  /** A line with dark edges; `a` is how wide each of those is. */
  line: 8,
} as const;
export type MarkKind = keyof typeof MARKS;

export type Mark = {
  kind: MarkKind;
  x: number;
  y: number;
  angle: number;
  /** Half the size along `angle`, and across it. */
  long: number;
  wide: number;
  ink: Rgb;
  /** 0 fresh, 1 all gone. */
  wear: number;
  a?: number;
  b?: number;
  c?: number;
  d?: number;
  stencil?: Stencil;
};

type Ink = keyof typeof INK;
type Extra = { turn?: number; wear?: number; a?: number; b?: number; c?: number; d?: number };
type Cut = { turn?: number; wear?: number; /** Mirrored across its own axis. */ flip?: boolean; /** Stretched along its own axes, on top of the scale. */ stretch?: readonly [number, number] };

export class Brush {
  readonly marks: Mark[] = [];
  private readonly cos: number;
  private readonly sin: number;

  /** `wear` is how old the paint is, for every mark that does not say otherwise. */
  constructor(private readonly stencils: Stencils, private readonly x: number, private readonly y: number, private readonly angle = 0, private readonly wear = 0.16) {
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
  }

  put(kind: MarkKind, u: number, v: number, long: number, wide: number, ink: Ink, { turn = 0, wear = this.wear, ...rest }: Extra = {}) {
    this.marks.push({ kind, x: this.x + u * this.cos - v * this.sin, y: this.y + u * this.sin + v * this.cos, angle: this.angle + turn, long, wide, ink: rgb(INK[ink]), wear, ...rest });
    return this;
  }

  bar(u: number, v: number, long: number, wide: number, ink: Ink, extra?: Extra) { return this.put('bar', u, v, long, wide, ink, extra); }
  ring(radius: number, line: number, ink: Ink, extra?: Extra) { return this.put('ring', 0, 0, radius, radius, ink, { a: line, ...extra }); }
  disc(u: number, v: number, radius: number, ink: Ink, extra?: Extra) { return this.put('ring', u, v, radius, radius, ink, { a: radius, ...extra }); }

  /** One of the painters' stencils, with the point it was drawn round at u, v. */
  piece(id: PieceId, u: number, v: number, scale: number, ink: Ink, cut?: Cut) { return this.stencil(this.stencils.piece(id), u, v, scale, ink, cut); }

  private stencil(stencil: Stencil, u: number, v: number, scale: number, ink: Ink, { turn = 0, wear, flip = false, stretch = [1, 1] }: Cut = {}) {
    const [left, top, right, bottom] = stencil.box;
    const [sx, sy] = [scale * stretch[0], scale * stretch[1]];
    const [mx, my] = [((left + right) / 2) * sx, ((top + bottom) / 2) * sy * (flip ? -1 : 1)];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    this.put('stencil', u + mx * c - my * s, v + mx * s + my * c, ((right - left) / 2) * sx, ((bottom - top) / 2) * sy, ink, { turn, wear: wear ?? this.wear });
    this.marks[this.marks.length - 1].stencil = flip ? { ...stencil, v0: stencil.v1, v1: stencil.v0 } : stencil;
    return this;
  }

  /** How long a word is in capitals this high. */
  measure(word: string, cap: number) { return this.stencils.set(word).width * cap; }

  /** A word with its middle at u, v. */
  word(word: string, u: number, v: number, cap: number, ink: Ink, { turn = 0, wear }: { turn?: number; wear?: number } = {}) {
    const { starts, width } = this.stencils.set(word);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    [...word].forEach((char, i) => {
      if (char === ' ') return;
      const x = (starts[i] - width / 2) * cap, y = cap / 2;
      this.stencil(this.stencils.glyph(char), u + x * c - y * s, v + x * s + y * c, cap, ink, { turn, wear });
    });
    return this;
  }

  /** A word round a circle, reading clockwise over the top of it, its middle `turn` past the top. */
  round(word: string, radius: number, turn: number, cap: number, ink: Ink, track = 0) {
    const { starts, width } = this.stencils.set(word);
    const full = width * cap + track * (word.length - 1);
    [...word].forEach((char, i) => {
      if (char === ' ') return;
      const glyph = this.stencils.glyph(char);
      const half = ((glyph.box[2] + glyph.box[0]) / 2) * cap;
      const a = turn + (starts[i] * cap + track * i + half - full / 2) / radius;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // From the middle of the letter back to where its line starts
      this.stencil(glyph, s * radius - half * c - (cap / 2) * s, -c * radius - half * s + (cap / 2) * c, cap, ink, { turn: a });
    });
    return this;
  }
}
