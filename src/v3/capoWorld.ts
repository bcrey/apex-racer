// The circuit as a World.
import type { Rect } from './camera';
import { buildCapo, CAPO_MAP, capoGround, CROWDS } from './capo';
import { lapPosition } from './director';
import type { Surface } from './effects';
import type { GL, Program } from './gl';
import { Ground, type GroundShape, type Layer } from './ground';
import { kerbHeight } from './kerbs';
import type { Light } from './lights';
import { racingLine } from './line';
import { Scenery, type StaticMesh } from './mesh';
import type { SignSheet } from './signs';
import type { World } from './world';

export class CapoWorld implements World {
  readonly patches: StaticMesh[];
  readonly lamps: Light[];
  readonly line = racingLine();
  private readonly ground: Ground;
  private readonly shapes: GroundShape[];
  private surveyed = false;

  constructor(gl: GL, signs: SignSheet['signs']) {
    this.shapes = capoGround();
    this.ground = new Ground(gl, this.shapes, CAPO_MAP);
    const land = new Scenery();
    this.lamps = buildCapo(land, signs).map(({ x, y, reach, height, warm }) => ({
      x, y, reach, height, color: [1.15, 0.80 + 0.18 * (1 - warm), 0.42 + 0.45 * (1 - warm)] as const,
    }));
    this.patches = land.upload(gl);
  }

  prepare(): Rect | null {
    if (this.surveyed) return null;
    this.surveyed = true;
    return CAPO_MAP;
  }

  drawGround(seen: Rect, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void) {
    this.ground.draw(seen, grainScale, smoke, setUniforms);
  }

  height(x: number, y: number) {
    return kerbHeight(x, y, lapPosition(x, y).off);
  }

  surfaceAt(x: number, y: number, onRoad: boolean): Surface {
    if (onRoad) return 'road';
    if (!this.inside('land', x, y)) return 'water';
    return this.inside('sand', x, y) ? 'sand' : 'grass';
  }

  crowd(x: number, y: number) {
    let near = 0;
    for (const stand of CROWDS) near = Math.max(near, stand.size * (1 - Math.hypot(x - stand.x, y - stand.y) / 950));
    return Math.max(0, near);
  }

  sea(x: number, y: number) {
    let nearest = Infinity;
    for (const shape of this.shapes) {
      if (shape.layer !== 'land') continue;
      const { points } = shape;
      for (let i = 0; i < points.length; i += 2) nearest = Math.min(nearest, Math.hypot(points[i].x - x, points[i].y - y));
    }
    return Math.max(0, 1 - nearest / 700);
  }

  private inside(layer: Layer, x: number, y: number) {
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
}
