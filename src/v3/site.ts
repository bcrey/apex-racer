// The building site: knows what the ground is at any spot, keeps things off
// the road and out of each other's way, and never lets anything tall stand
// where it would hide the tarmac from the camera.
import { HALF_TRACK_WIDTH } from '../track';
import { lapPosition, RACE_TILT } from './director';
import type { GroundShape, Layer } from './ground';
import type { Scenery } from './mesh';
import type { Paint } from './paint';
import type { SignSheet } from './signs';
import { createRandom } from './textures';

/** A lamp standing somewhere, for the night's light map. `warm` runs from 0 (moon white) to 1 (tungsten). */
export type Lamp = { x: number; y: number; height: number; reach: number; warm: number; strength?: number };

/** How far up the page something appears for every unit of its height. */
const RISE = Math.tan(RACE_TILT);

export class GroundPlan {
  constructor(private readonly shapes: readonly GroundShape[]) {}

  inside(layer: Layer, x: number, y: number) {
    return this.shapes.some((shape) => {
      if (shape.layer !== layer || shape.width) return false;
      const { points } = shape;
      let odd = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
      }
      return odd;
    });
  }

  /** Distance to the nearest edge or stroke of a layer. */
  edge(layer: Layer, x: number, y: number) {
    let nearest = Infinity;
    for (const { layer: name, points, width } of this.shapes) {
      if (name !== layer) continue;
      const last = width ? points.length - 1 : points.length;
      for (let i = 0; i < last; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        const [ex, ey] = [b.x - a.x, b.y - a.y];
        const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)));
        nearest = Math.min(nearest, Math.hypot(x - a.x - ex * t, y - a.y - ey * t) - (width ?? 0) / 2);
      }
    }
    return nearest;
  }
}

export type Clearance = {
  /** Room the thing needs around it. */
  radius: number;
  /** How tall it is, so it is not put where it would hide the road, and how far it reaches up there if that is more than its foot. */
  height?: number;
  spread?: number;
  /** Ground it must not stand on. Water never counts as ground. */
  avoid?: readonly Layer[];
  /** Ground it must stand on. */
  only?: Layer;
  /** Kept this far from the tarmac. */
  verge?: number;
};

export class Site {
  readonly lamps: Lamp[] = [];
  private readonly taken: { x: number; y: number; r: number }[] = [];
  random = createRandom(1);

  constructor(readonly land: Scenery, readonly plan: GroundPlan, readonly signs: SignSheet['signs'], readonly paint: Paint) {}

  /** Throws new dice for one stretch, so changing it leaves all the others exactly as they were. */
  begin(stretch: number) {
    this.random = createRandom(5600 + stretch * 37);
  }

  /** Marks a spot as used, so nothing else is scattered there. */
  claim(x: number, y: number, r: number) {
    this.taken.push({ x, y, r });
  }

  /** Whether something already stands within `r` of here. */
  isTaken(x: number, y: number, r: number) {
    return this.taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + r);
  }

  /** Whether something fits here. */
  clear(x: number, y: number, { radius, height = 0, spread = radius, avoid = ['sand', 'paved', 'path'], only, verge = 24 }: Clearance) {
    if (lapPosition(x, y).off < HALF_TRACK_WIDTH + verge + radius) return false;
    if (this.isTaken(x, y, radius)) return false;
    if (!this.plan.inside('land', x, y) || this.plan.edge('land', x, y) < radius * 0.8) return false;
    if (only && !this.plan.inside(only, x, y)) return false;
    for (const layer of avoid) {
      if (layer === only) continue;
      if (this.plan.inside(layer, x, y) || this.plan.edge(layer, x, y) < radius * 0.7) return false;
    }
    // Would its top cover the road, seen from the south?
    for (let k = 1; k <= 4; k++) {
      const up = (k / 4) * height * RISE;
      for (const side of [-spread, 0, spread]) if (lapPosition(x + side, y - up).off < HALF_TRACK_WIDTH + 6) return false;
    }
    return true;
  }

  /** Tries `count` random spots in a box and builds on the ones that fit. */
  scatter(count: number, box: readonly [number, number, number, number], need: Clearance, build: (x: number, y: number) => void) {
    const [left, top, right, bottom] = box;
    for (let i = 0; i < count; i++) {
      const x = left + this.random() * (right - left), y = top + this.random() * (bottom - top);
      if (!this.clear(x, y, need)) continue;
      this.claim(x, y, need.radius);
      build(x, y);
    }
  }

  /** Builds on a loose grid, turned by `angle`, wherever there is room: orchards and groves. */
  grid(box: readonly [number, number, number, number], gap: readonly [number, number], angle: number, loose: number, need: Clearance, build: (x: number, y: number) => void) {
    const [left, top, right, bottom] = box;
    const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
    const reach = Math.hypot(right - left, bottom - top) / 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    for (let u = -reach; u <= reach; u += gap[0]) {
      for (let v = -reach; v <= reach; v += gap[1]) {
        const a = u + (this.random() - 0.5) * loose, b = v + (this.random() - 0.5) * loose;
        const x = cx + a * cos - b * sin, y = cy + a * sin + b * cos;
        if (x < left || x > right || y < top || y > bottom || !this.clear(x, y, need)) continue;
        this.claim(x, y, need.radius);
        build(x, y);
      }
    }
  }
}
