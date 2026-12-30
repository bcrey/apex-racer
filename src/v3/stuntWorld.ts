// Stunt Park as a World: the old seaplane station of Capo Apice, where a
// flying circus has set up its jumps. It has no end, so it is built a cell at a
// time ahead of the car and taken down again behind it.
import { rampsInCell, STUNT_CELL } from '../stuntPark';
import type { Rect } from './camera';
import type { CarPose } from './car';
import type { Surface } from './effects';
import { dome, domeShade, solidDome } from './domes';
import type { GL, Program } from './gl';
import { JumpField } from './jumps';
import type { Light } from './lights';
import { Lot, type PaintedCell } from './lot';
import { LotLife } from './lotLife';
import { LotPainter } from './lotPaint';
import { gapTo } from './lotPlan';
import { Attendants, Plot } from './lotThings';
import { MeshBuilder, type StaticMesh } from './mesh';
import type { SignSheet } from './signs';
import { cutStencils } from './stencils';
import { kicker, solidKicker } from './stuntProps';
import { createRandom } from './textures';
import type { World } from './world';

type Cell = {
  i: number;
  j: number;
  mesh: StaticMesh | null;
  /** Never drawn: it only throws shadows. */
  shade: StaticMesh | null;
  solid: StaticMesh | null;
  paint: PaintedCell;
  lamps: Light[];
  /** Those that stand on the ground, as long as they burn. */
  lanterns: Light[];
};

/** How far a jump, or its shadow, can reach out of its own cell. */
const OVERHANG = 170;
/** How far ahead cells are built, and how far behind they are kept. */
const SOON = OVERHANG + STUNT_CELL;
const KEEP = SOON + STUNT_CELL * 0.75;

const grow = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by });
const holds = (outer: Rect, inner: Rect) => inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;
const cellsOver = (r: Rect) => {
  const [i0, i1, j0, j1] = [r.left, r.right, r.top, r.bottom].map((v) => Math.floor(v / STUNT_CELL));
  const list: [number, number][] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) list.push([i, j]);
  return list;
};

export class StuntWorld implements World {
  patches: StaticMesh[] = [];
  solids: StaticMesh[] = [];
  lamps: Light[] = [];
  /** Every slope here is gentler than the camera's line of sight, so nothing hides a car. */
  readonly open = true;
  /** The jumps go on for ever, so somewhere the air has to close behind them. */
  readonly sight = 2300;
  private readonly field = new JumpField();
  private readonly lot: Lot;
  private readonly painter: LotPainter;
  private readonly attendants: Attendants;
  private readonly life: LotLife;
  private readonly cells = new Map<string, Cell>();
  private order: Cell[] = [];
  private plan: Rect | null = null;

  constructor(private readonly gl: GL, private readonly signs: SignSheet['signs']) {
    const sheet = cutStencils(gl);
    this.lot = new Lot(gl, sheet.texture);
    this.painter = new LotPainter(sheet.stencils);
    this.attendants = new Attendants(this.painter);
    this.life = new LotLife(gl, this.field);
  }

  prepare(seen: Rect, cars: readonly CarPose[], time: number): Rect | null {
    const changed = this.stream(seen);
    this.life.move(seen, grow(seen, KEEP), cars, time);
    if (changed) {
      this.order = [...this.cells.values()].sort((a, b) => a.j - b.j || a.i - b.i);
      this.patches = [...this.order.flatMap((c) => [c.mesh ?? [], c.shade ?? []].flat()), this.life.mesh];
      this.solids = this.order.flatMap((c) => c.solid ?? []);
    }
    if (this.snuff(cars) || changed) this.lamps = this.order.flatMap((c) => [...c.lamps, ...c.lanterns]);
    if (!changed && this.plan && holds(this.plan, seen)) return null;
    // In whole steps, so the plan nearly always keeps its size
    const step = 320, room = grow(seen, 400);
    const [left, top] = [room.left, room.top].map((v) => Math.floor(v / step) * step);
    const [wide, high] = [room.right - room.left, room.bottom - room.top].map((v) => Math.ceil(v / step + 1) * step);
    this.plan = { left, top, right: left + wide, bottom: top + high };
    return this.plan;
  }

  /** Puts out every lantern that is being run over. True if there was one. */
  private snuff(cars: readonly CarPose[]) {
    let out = false;
    for (const cell of this.order) {
      const lit = cell.lanterns.filter((l) => !cars.some(({ x, y, z, angle }) => z < 9 && gapTo({ x, y, angle, long: 24, wide: 14 }, l.x, l.y) < 3));
      if (lit.length < cell.lanterns.length) [cell.lanterns, out] = [lit, true];
    }
    return out;
  }

  /** Builds what is about to show and frees what is long gone. True if anything changed. */
  private stream(seen: Rect) {
    const missing = (rect: Rect) => cellsOver(rect).filter(([i, j]) => !this.cells.has(`${i},${j}`));
    let build = missing(grow(seen, OVERHANG));
    if (build.length === 0) {
      // One at a time, closest first, well before anyone can see them
      const [cx, cy] = [(seen.left + seen.right) / 2, (seen.top + seen.bottom) / 2], [x, y] = [cx / STUNT_CELL - 0.5, cy / STUNT_CELL - 0.5];
      build = missing(grow(seen, SOON)).sort(([a, b], [c, d]) => Math.hypot(a - x, b - y) - Math.hypot(c - x, d - y)).slice(0, 1);
      if (build.length === 0 && !this.painter.scout(cx, cy)) this.attendants.scout(cx, cy);
    }
    for (const [i, j] of build) this.cells.set(`${i},${j}`, this.raise(i, j));

    let freed = false;
    const keep = grow(seen, KEEP);
    for (const [key, cell] of this.cells) {
      const [x, y] = [cell.i * STUNT_CELL, cell.j * STUNT_CELL];
      if (x < keep.right && x + STUNT_CELL > keep.left && y < keep.bottom && y + STUNT_CELL > keep.top) continue;
      this.free(cell);
      this.cells.delete(key);
      freed = true;
    }
    return build.length > 0 || freed;
  }

  private raise(i: number, j: number): Cell {
    const random = createRandom(i * 7919 + j * 104729 + 11);
    const jumps = new MeshBuilder(), shades = new MeshBuilder(), solids = new MeshBuilder();
    const lamps: Light[] = [], lanterns: Light[] = [];
    for (const ramp of rampsInCell(i, j)) {
      const card = this.painter.gallery.around(ramp.x, ramp.y, 0).find((picture) => picture.ramp?.id === ramp.id)?.card;
      if (ramp.kind === 'bump') {
        lamps.push(...dome(jumps, ramp, card));
        domeShade(shades, ramp);
        solidDome(solids, ramp);
      } else {
        lamps.push(...kicker(jumps, ramp, this.signs, random, card));
        solidKicker(solids, ramp);
      }
    }
    this.attendants.raise(new Plot(jumps), lamps, lanterns, i, j, random);
    this.life.settle(i, j);
    const upload = (b: MeshBuilder) => (b.indexCount > 0 ? b.upload(this.gl) : null);
    const shade = upload(shades);
    return { i, j, mesh: upload(jumps), shade: shade && { ...shade, count: 0 }, solid: upload(solids), paint: this.lot.upload(this.painter.paint(i, j)), lamps, lanterns };
  }

  private free({ mesh, shade, solid, paint }: Cell) {
    for (const built of [mesh, shade, solid]) {
      if (!built) continue;
      this.gl.deleteVertexArray(built.vao);
      for (const buffer of built.buffers) this.gl.deleteBuffer(buffer);
    }
    this.lot.discard(paint);
  }

  get programs() { return this.lot.allPrograms; }

  /** How much is standing right now, for checking that nothing piles up. */
  get size() { return { cells: this.cells.size, triangles: this.patches.reduce((sum, p) => sum + p.count / 3, 0), marks: this.order.reduce((sum, c) => sum + c.paint.count, 0), ...this.life.size }; }

  drawGround(seen: Rect, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void) {
    this.lot.draw(seen, this.order.map((c) => c.paint), grainScale, smoke, setUniforms);
  }

  movingLights(_time: number, night: number) { return this.life.lights(night); }
  height(x: number, y: number) { return this.field.height(x, y); }
  surfaceAt(): Surface { return 'road'; }
  crowd() { return 0; }
  sea() { return 0.12; }
}
