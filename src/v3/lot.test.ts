import assert from 'node:assert/strict';
import test from 'node:test';
import { rampsInRect, type Ramp } from '../stuntPark';
import { BERTH, Flyover } from './flyover';
import type { LooseShape } from './loose';
import { LotPainter } from './lotPaint';
import { areaOf, cardAt, disc, runwayGap, touching, type Area } from './lotPlan';
import { Attendants } from './lotThings';
import { Scenery } from './mesh';
import { SPAN } from './seaplanes';
import { PIECES, type Stencils } from './stencils';
import { createRandom } from './textures';

/** The stencil sheet without its pictures: only the sizes matter here, and those of the letters are close enough. */
const stencils: Stencils = {
  piece: (id) => ({ u0: 0, v0: 0, u1: 1, v1: 1, box: PIECES[id].box }),
  glyph: () => ({ u0: 0, v0: 0, u1: 1, v1: 1, box: [-0.03, -1.04, 0.8, 0.04] }),
  set: (word) => ({ starts: [...word].map((_, i) => i * 0.8), width: word.length * 0.8 }),
};
const painter = new LotPainter(stencils);
const REACH = 6;
const fields = Array.from({ length: (REACH * 2 + 1) ** 2 }, (_, k) => [(k % (REACH * 2 + 1)) - REACH, Math.floor(k / (REACH * 2 + 1)) - REACH] as const);
const pictures = fields.flatMap(([i, j]) => painter.gallery.at(i, j) ?? []);
const near = ({ x, y, long, wide }: Area) => rampsInRect(x - long - wide - 400, y - long - wide - 400, x + long + wide + 400, y + long + wide + 400);
const cells = Array.from({ length: 28 * 28 }, (_, k) => [(k % 28) - 14, Math.floor(k / 28) - 14] as const);

test('a picture never comes back in the next field, nor in the one after that', () => {
  for (const [i, j] of fields) for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
    if (di || dj) assert.notEqual(cardAt(i, j), cardAt(i + di, j + dj), `field ${i},${j}`);
  }
});

test('every picture is whole: no jump stands in it but its own, and no other picture touches it', () => {
  assert.ok(pictures.length > fields.length * 0.75, `only ${pictures.length} pictures in ${fields.length} fields`);
  for (const picture of pictures) for (const area of picture.keep) {
    for (const ramp of near(area)) if (ramp.id !== picture.ramp?.id) assert.ok(!touching(area, areaOf(ramp)), `${picture.name} runs under jump ${ramp.id}`);
    for (const other of pictures) if (other !== picture) assert.ok(!other.keep.some((k) => touching(area, k)), `${picture.name} runs into ${other.name}`);
  }
});

test('nothing is painted under a jump, except the picture it is part of', () => {
  const own = new Set(pictures.map((picture) => picture.ramp?.id));
  for (const [i, j] of cells) for (const mark of painter.paint(i, j)) {
    const area: Area = mark.kind === 'ring' ? disc(mark.x, mark.y, mark.long) : mark;
    for (const ramp of near(area)) if (!own.has(ramp.id)) assert.ok(!touching(area, areaOf(ramp)), `${mark.kind} at ${Math.round(mark.x)},${Math.round(mark.y)} lies under jump ${ramp.id}`);
  }
});

test('whoever stands about on the lot is clear of the jumps, of the way down from them, and of the runways', () => {
  const found: LooseShape[] = [];
  class Census extends Scenery {
    override loose(_kind: string, shape: LooseShape) { found.push(shape); }
  }
  const attendants = new Attendants(painter);
  for (const [i, j] of cells) attendants.raise(new Census(), [], [], i, j, createRandom(i * 31 + j));
  assert.ok(found.length > 300, `only ${found.length} things on the lot`);
  const flight = ({ x, y, angle }: Ramp): Area => ({ x: x + Math.cos(angle) * 215, y: y + Math.sin(angle) * 215, angle, long: 565, wide: 90 });
  for (const { x, y } of found) {
    const spot = disc(x, y, 4), where = `something at ${Math.round(x)},${Math.round(y)}`;
    // The starter is the only one with any business on a runway
    if (Math.hypot(x - 834, y + 146) > 5) assert.ok(runwayGap(x, y) > 0, `${where} stands on a runway`);
    for (const ramp of rampsInRect(x - 1000, y - 1000, x + 1000, y + 1000)) {
      assert.ok(!touching(spot, areaOf(ramp)), `${where} stands in jump ${ramp.id}`);
      if (ramp.kind === 'kicker') assert.ok(!touching(spot, flight(ramp)), `${where} is where jump ${ramp.id} comes down`);
    }
  }
});

test('the flying boat always gets past you, never over you, and its shadow finds you', () => {
  const view = (x: number, y: number) => ({ left: x - 655, right: x + 655, top: y - 480, bottom: y + 361 });
  for (const [speed, turn] of [[0, 0], [7, 0], [19, 0], [19, 0.02]]) for (let way = 0; way < 8; way++) {
    const flyover = new Flyover();
    let [x, y, angle, visits, nearest] = [0, 0, (way * Math.PI) / 4, 0, Infinity];
    for (let step = 0; step < 14000; step++) {
      const [vx, vy, was] = [Math.cos(angle) * speed, Math.sin(angle) * speed, flyover.here];
      x += vx;
      y += vy;
      angle += turn;
      flyover.move(view(x, y), { x, y, vx, vy }, 1);
      if (flyover.here) {
        assert.ok(flyover.x <= x - BERTH, 'it flies over the car');
        nearest = Math.min(nearest, Math.hypot(flyover.shadow.x - x, flyover.shadow.y - y));
      } else if (was) {
        visits++;
        if (!turn) assert.ok(nearest < SPAN - 30, `the shadow stays ${Math.round(nearest)} away from a car at ${speed} on its way ${way}`);
        nearest = Infinity;
      }
    }
    assert.ok(visits >= 3, `${visits} visits to a car at ${speed} on its way ${way}`);
  }
});

test('the lot is the same on every visit', () => {
  const again = new LotPainter(stencils);
  for (const [i, j] of cells.slice(300, 360).reverse()) assert.deepEqual(again.paint(i, j), painter.paint(i, j));
});
