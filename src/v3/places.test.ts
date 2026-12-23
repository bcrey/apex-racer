import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HALF_TRACK_WIDTH } from '../track';
import { capoGround, gravelTraps } from './capo';
import { lapPosition, RACE_TILT } from './director';
import { Scenery } from './mesh';
import type { Paint } from './paint';
import { dressCapo } from './places';
import type { SignSheet } from './signs';
import { GroundPlan, Site } from './site';
import { createRandom } from './textures';

/** The gantry is the one thing that crosses the road, well above the cars. It thins out over your own. */
const GANTRY = { left: 870, right: 930, clearance: 80 };

const land = new Scenery();
const signs = new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 1, v1: 1, aspect: 5 }) }) as SignSheet['signs'];
const paint = { shape() {}, box() {}, word() {} } as unknown as Paint;
const site = new Site(land, new GroundPlan(capoGround()), signs, paint, createRandom(56));
for (const _ of dressCapo(site));

/** Counts, by the hundred units, where `isBad` holds, so a failure says where to look. */
function culprits(isBad: (x: number, y: number, z: number) => boolean, gantryFrom = GANTRY.clearance) {
  const found = new Map<string, number>();
  land.each((x, y, z) => {
    if (z > gantryFrom && x > GANTRY.left && x < GANTRY.right) return;
    if (!isBad(x, y, z)) return;
    const key = `${Math.round(x / 100) * 100},${Math.round(y / 100) * 100}`;
    found.set(key, (found.get(key) ?? 0) + 1);
  });
  return Object.fromEntries(found);
}

describe('Capo Apice', () => {
  it('keeps the tarmac clear: nothing solid stands where there is grip', () => {
    assert.deepEqual(culprits((x, y, z) => z > 0.3 && lapPosition(x, y).off < HALF_TRACK_WIDTH - 0.5), {});
  });

  it('leaves the gravel free for cars that run wide', () => {
    const gravel = new GroundPlan(gravelTraps().map((points) => ({ layer: 'sand', points })));
    // From the back of the kerb to well short of the tyre wall
    const runOff = (x: number, y: number) => {
      const past = lapPosition(x, y).off - HALF_TRACK_WIDTH;
      return past > 30 && past < 110 && gravel.inside('sand', x, y);
    };
    assert.deepEqual(culprits((x, y, z) => z > 1 && runOff(x, y)), {});
  });

  it('never hides the edge of the tarmac behind something tall', () => {
    const rise = Math.tan(RACE_TILT);
    assert.deepEqual(culprits((x, y, z) => z > 3 && lapPosition(x, y - z * rise).off < HALF_TRACK_WIDTH - 0.5, 0), {});
  });
});
