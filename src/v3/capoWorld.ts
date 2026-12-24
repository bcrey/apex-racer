// The circuit as a World.
import { Beacon } from './beacon';
import type { Rect } from './camera';
import type { CarPose } from './car';
import { CAPO_MAP, capoGround, CROWDS } from './capo';
import { lapPosition } from './director';
import type { Surface } from './effects';
import type { GL, Program } from './gl';
import { Ground, type GroundShape } from './ground';
import { kerbHeight } from './kerbs';
import type { Light } from './lights';
import { racingLine } from './line';
import { Scenery, type StaticMesh } from './mesh';
import { Paint } from './paint';
import { dressCapo } from './places';
import type { SignSheet } from './signs';
import { GroundPlan, Site } from './site';
import type { World } from './world';

/** Where the lamps hang that count the start down. */
const START_LAMPS = { x: 974, y: 0, height: 104 };

/** The sea never comes closer than this to the middle of the road. */
const NEAREST_SHORE = 250;

export class CapoWorld implements World {
  readonly patches: StaticMesh[] = [];
  readonly lamps: Light[] = [];
  readonly parked: CarPose[] = [];
  readonly line = racingLine();
  private readonly ground: Ground;
  private readonly paint: Paint;
  private readonly shapes: GroundShape[];
  private readonly plan: GroundPlan;
  private readonly beacon: Beacon;
  private surveyed = false;

  constructor(private readonly gl: GL, private readonly signs: SignSheet['signs']) {
    this.shapes = capoGround();
    this.plan = new GroundPlan(this.shapes);
    this.ground = new Ground(gl, this.shapes, CAPO_MAP);
    this.paint = new Paint(gl);
    this.beacon = new Beacon(gl);
  }

  get programs() { return [...this.ground.allPrograms, ...this.paint.allPrograms, ...this.beacon.allPrograms]; }

  *build() {
    const land = new Scenery();
    const site = new Site(land, this.plan, this.signs, this.paint);
    const { beacon, parked } = yield* dressCapo(site);
    this.beacon.lamp = beacon;
    this.parked.push(...parked);
    this.lamps.push(...site.lamps.map(({ x, y, reach, height, warm, strength = 1 }) => ({
      x, y, reach, height, color: [1.15 * strength, (0.80 + 0.18 * (1 - warm)) * strength, (0.42 + 0.45 * (1 - warm)) * strength] as const,
    })));
    yield;
    this.patches.push(...land.upload(this.gl));
  }

  prepare(): Rect | null {
    if (this.surveyed) return null;
    this.surveyed = true;
    return CAPO_MAP;
  }

  drawGround(seen: Rect, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void) {
    this.ground.draw(seen, grainScale, smoke, setUniforms);
    this.paint.draw(grainScale, setUniforms);
  }

  movingLights(time: number, night: number, start: number) {
    const lights = night < 0.05 ? [] : this.beacon.lights(time, night);
    const red = (start / 3) * (0.35 + 0.65 * night);
    if (red > 0) lights.push({ ...START_LAMPS, reach: 330, color: [0.62 * red, 0.05 * red, 0.03 * red] });
    return lights;
  }

  drawAir(time: number, night: number, setUniforms: (program: Program) => void) {
    if (night >= 0.05) this.beacon.draw(time, setUniforms);
  }

  height(x: number, y: number) {
    const { off } = lapPosition(x, y);
    return off < NEAREST_SHORE ? kerbHeight(x, y, off) : -this.depth(x, y);
  }

  /** How far a car sinks in off the shore: until the water is at its sills. */
  private depth(x: number, y: number) {
    if (this.plan.inside('land', x, y)) return 0;
    const out = Math.min(1, this.plan.edge('land', x, y) / 48);
    return 4.7 * out * (2 - out);
  }

  surfaceAt(x: number, y: number, onRoad: boolean): Surface {
    if (onRoad) return 'road';
    if (!this.plan.inside('land', x, y)) return 'water';
    return this.plan.inside('sand', x, y) ? 'sand' : 'grass';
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
}
