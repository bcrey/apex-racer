import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LooseThings, looseProp, overlap, type LooseKind, type LoosePatch, type LooseProp, type LooseShape } from './loose';
import { createRandom } from './textures';

const flat = () => 0;
const prop = (kind: LooseKind, shape: LooseShape): LooseProp => ({ ...looseProp(kind, shape), order: new Uint32Array(3), casting: 3, castingAt: 0, quietAt: 3 });

/** A field with these things on it, and a log of what is lifted and put back. */
function field(...loose: LooseProp[]) {
  const patch: LoosePatch = { box: { left: -400, top: -400, right: 400, bottom: 400 }, loose };
  const log: string[] = [];
  const things = new LooseThings({ lift: () => log.push('lift'), replace: (_patch, _prop, gone) => log.push(gone ? 'gone' : 'back') });
  things.watch([patch]);
  return { things, patch, log };
}

/** Drives a car straight east through x = 0 and then waits for things to settle. Calls `look` after every step. */
function driveThrough(things: LooseThings, { speed = 8, y = 0, steps = 400 } = {}, look: (car: { x: number; y: number }) => void = () => {}) {
  const heard: string[] = [];
  for (let i = 0; i < steps; i++) {
    const car = { x: -160 + speed * i, y, z: 0, angle: 0, vx: speed, vy: 0 };
    for (const knock of things.step([car], flat)) heard.push(knock.kind);
    look(car);
  }
  return heard;
}

const [turn, from, to] = [new Float32Array(9), new Float32Array(3), new Float32Array(3)];
/** Where a point of a thing is now. */
const placed = (piece: LooseThings['pieces'][number], x: number, y: number, z: number, alpha = 1) => {
  piece.pose(alpha, turn, from, to);
  const [a, b, c] = [x - from[0], y - from[1], z - from[2]];
  return [0, 1, 2].map((k) => to[k] + turn[k] * a + turn[k + 3] * b + turn[k + 6] * c);
};

describe('things that are not bolted down', () => {
  it('knows when two boxes touch and which way is out', () => {
    const car = { x: 0, y: 0, angle: 0, half: [24, 13] as const };
    assert.equal(overlap(car, { x: 60, y: 0, angle: 0.4, half: [10, 10] }), null);
    const out = overlap(car, { x: 3, y: 20, angle: 0, half: [10, 10] })!;
    assert.deepEqual([out.x, out.y, out.deep].map((v) => Math.round(v * 100) / 100 + 0), [0, 1, 3]);
  });

  it('throws a tyre up and lets it come down flat, on the ground', () => {
    for (let k = 0; k < 12; k++) {
      const { things } = field(prop('tyre', { x: 0, y: (k - 6) * 3, z: 4.4, half: 7.2, height: 4.4 }));
      let highest = 0;
      assert.deepEqual(driveThrough(things, { speed: 9 }, () => {
        const [piece] = things.pieces;
        if (!piece) return;
        const [, , z] = placed(piece, piece.prop.x, piece.prop.y, 6.6);
        highest = Math.max(highest, z);
        assert.ok(z > 1.5, `sank to ${z}`);
      })[0], 'tyre');
      const [piece] = things.pieces;
      assert.ok(piece.asleep, 'still moving after six seconds');
      assert.ok(highest > 8, `only got up to ${highest}`);
      placed(piece, 0, 0, 0);
      assert.ok(Math.abs(turn[8]) > 0.97, `came to rest leaning: ${turn[8]}`);
      assert.ok(Math.abs(placed(piece, piece.prop.x, piece.prop.y, 6.6)[2] - 2.2) < 0.3);
    }
  });

  it('knocks a parasol over onto its rim, away from the car', () => {
    const { things } = field(prop('pole', { x: 0, y: 8, half: 7, height: 28, rest: 0.89 }));
    driveThrough(things);
    const [piece] = things.pieces;
    assert.ok(piece.asleep);
    const foot = placed(piece, 0, 8, 0), top = placed(piece, 0, 8, 28);
    assert.ok(Math.abs(foot[2]) < 0.01);
    assert.ok(Math.abs(top[2] - 28 * Math.cos(0.89)) < 0.5);
    assert.ok(foot[1] > 13 && top[1] > foot[1], 'fell in front of the car');
  });

  it('lays a board down flat, whichever side it is hit from', () => {
    const slant = Math.atan(0.24), high = 28;
    for (const angle of [0.3, 1.2, 1.9, 2.8, 4.1, 5.5]) for (const y of [-14, 0, 14]) {
      const { things } = field(prop('panel', { x: 0, y: 0, angle, half: [62, 4], height: high, slant }));
      assert.equal(driveThrough(things, { y })[0], 'panel');
      const [piece] = things.pieces;
      assert.ok(piece.asleep, 'still moving');
      // The corners of its face, which leans back from a line on the ground
      for (const s of [-62, 62]) for (const z of [0, high]) {
        const back = -z * 0.24;
        const lies = placed(piece, s * Math.cos(angle) - back * Math.sin(angle), s * Math.sin(angle) + back * Math.cos(angle), z)[2];
        assert.ok(lies > 0.2 && lies < 1.5, `a corner lies at ${lies}`);
      }
    }
  });

  it('never lets a car into something heavy, however fast it comes and whichever way it is turned', () => {
    const random = createRandom(3);
    for (let run = 0; run < 300; run++) {
      const afloat = run % 3 === 0;
      const half = [8 + random() * 40, 8 + random() * 10] as const;
      const { things } = field(prop('heavy', { x: 0, y: 0, angle: random() * 6.3, half, height: 18, afloat }));
      const course = random() * 6.3, speed = 0.6 + random() * 19, off = (random() - 0.5) * 70, turn = random() < 0.5 ? 0 : (random() - 0.5) * 0.05, slip = (random() - 0.5) * 2;
      let [x, y, heading] = [-Math.cos(course) * 160 - Math.sin(course) * off, -Math.sin(course) * 160 + Math.cos(course) * off, course];
      let [was, further] = [[0, 0], 0];
      for (let i = 0; i < 260 / speed + 30; i++) {
        heading += turn;
        const [vx, vy] = [Math.cos(heading) * speed, Math.sin(heading) * speed];
        [x, y] = [x + vx, y + vy];
        const car = { x, y, z: 0, angle: heading + slip, vx, vy };
        things.step([car], afloat ? () => -4.7 : flat);
        const [piece] = things.pieces;
        if (!piece) continue;
        const inside = overlap({ ...car, half: [24, 13] }, piece.box)?.deep ?? 0;
        assert.ok(inside < 0.01, `run ${run}: ${inside} units inside at ${speed}`);
        further = Math.max(further, Math.hypot(piece.x - was[0], piece.y - was[1]));
        was = [piece.x, piece.y];
      }
      assert.ok(further < 12 + speed * 1.7, `run ${run}: jumped ${further} in one step at ${speed}`);
      for (let i = 0; i < 200; i++) things.step([], afloat ? () => -4.7 : flat);
      const [piece] = things.pieces;
      if (!piece) continue;
      assert.ok(piece.asleep, `run ${run}: never came to rest`);
      const [px, py, pz] = placed(piece, 0, 0, 0);
      assert.ok(Math.abs(pz) < 0.2, `run ${run}: came to rest at ${pz}`);
      assert.ok(Math.hypot(px, py) < 420, `run ${run}: went ${Math.hypot(px, py)} far`);
    }
  });

  it('shoves a whole row when the first one is hit', () => {
    const row = [0, 25, 50].map((y) => prop('heavy', { x: 0, y, half: [24, 11], height: 18 }));
    const { things } = field(...row);
    driveThrough(things, { speed: 9, y: -14 }, (car) => {
      for (const piece of things.pieces) assert.ok((overlap({ ...car, angle: 0, half: [24, 13] }, piece.box)?.deep ?? 0) < 0.01, 'the car is inside one of them');
    });
    assert.ok(things.pieces.length >= 2);
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
      const [one, two] = [a, b].map((k) => things.pieces.find((p) => p.prop === row[k])?.box ?? row[k]);
      assert.ok((overlap(one, two)?.deep ?? 0) < 3, `${a} came to rest inside ${b}`);
    }
  });

  it('gets people out of the way in time', () => {
    for (const [speed, y] of [[2.7, 0], [2.7, 10], [6, -4], [10, 2], [14, 12]]) {
      const { things } = field(prop('person', { x: 0, y: 0, half: 3, height: 18 }));
      driveThrough(things, { speed, y }, (car) => {
        const [piece] = things.pieces;
        const [x, py] = piece ? [piece.x, piece.y] : [0, 0];
        assert.ok(Math.abs(x - car.x) > 24 || Math.abs(py - car.y) > 13, `run over at ${speed}`);
      });
      for (let i = 0; i < 300; i++) things.step([], flat);
      assert.equal(things.pieces.length, 0, 'never went back');
    }
  });

  it('sends people back to their place, but not in front of a car', () => {
    for (const lying of [false, true]) {
      const { things, log } = field(prop('person', { x: 0, y: 4, z: 0.4, half: 3, height: 18, lying }));
      driveThrough(things, { steps: 60 });
      const [piece] = things.pieces;
      assert.ok(Math.abs(piece.y) > 13);
      const waiting = { x: piece.x + 60, y: piece.y, z: 0, angle: 0, vx: 0, vy: 0 };
      for (let i = 0; i < 300; i++) things.step([waiting], flat);
      assert.ok(piece.asleep, 'walked towards a car');
      for (let i = 0; i < 400 && things.pieces.length; i++) {
        const [x, y, z] = placed(piece, 0, 4, 0.4);
        things.step([], flat);
        const [nx, ny, nz] = placed(piece, 0, 4, 0.4);
        assert.ok(Math.hypot(nx - x, ny - y) < 0.7 && Math.abs(nz - z) < 0.7, `jumped ${[x, y, z, nx, ny, nz].map((v) => v.toFixed(2))}`);
      }
      assert.deepEqual(log, ['lift', 'back']);
      const [x, y, z] = placed(piece, 0, 4, 18);
      assert.ok(Math.hypot(x, y - 4, z - 18) < 0.2, 'changed on the way back');
    }
  });

  it('leaves everything alone under a car in the air, and forgets nothing', () => {
    const { things, patch, log } = field(prop('box', { x: 0, y: 0, half: [6, 5], height: 9 }));
    for (let i = 0; i < 60; i++) things.step([{ x: -160 + i * 8, y: 0, z: 40, angle: 0, vx: 8, vy: 0 }], flat);
    assert.equal(things.pieces.length, 0);
    driveThrough(things);
    assert.equal(things.pieces.length, 1);
    things.tidy({ left: -200, top: -200, right: 200, bottom: 200 });
    assert.equal(things.pieces.length, 1, 'vanished in plain sight');
    for (let i = 0; i < 300; i++) things.step([], flat);
    things.tidy({ left: 5000, top: 5000, right: 6000, bottom: 6000 });
    assert.deepEqual(log, ['lift', 'back']);
    driveThrough(things);
    things.watch([{ ...patch }]);
    assert.deepEqual(log, ['lift', 'back', 'lift', 'gone']);
  });

  it('knows the house that hides a car from the camera, and which one when there are two', () => {
    const house = { x: 0, y: 0, angle: 0, half: [60, 30], height: 40, block: true } as const;
    const next = { ...house, x: 130 }, stand = { x: 0, y: 900, angle: 0, half: [60, 30], height: 58 } as const;
    const things = new LooseThings({ lift: () => {}, replace: () => {} });
    things.watch([{ box: { left: -400, top: -400, right: 400, bottom: 1300 }, fixed: [house, next, stand] }]);
    // It looks down from the south, so whatever stands a little to the north of a wall is out of sight
    const over = (x: number, y: number) => things.roofs(x, y, [x, y + 560, 910]);
    assert.deepEqual(over(0, 0), [house]);
    assert.deepEqual(over(0, -50), [house], 'behind the house');
    assert.deepEqual(over(0, -100), [], 'far behind it');
    assert.deepEqual(over(0, 70), [], 'in front of it');
    assert.deepEqual(over(80, 0), [next, house], 'closer to the one next door');
    assert.deepEqual(over(50, 0), [house, next]);
    // A grandstand is open to the front, and only hides who is in it
    assert.deepEqual(over(0, 900), [stand]);
    assert.deepEqual(over(0, 860), []);
  });

  it('throws sparks off a wall that stays, one blow at a time, and none from under the roof', () => {
    const house = { x: 0, y: 40, angle: 0, half: [60, 30], height: 40 } as const;
    const things = new LooseThings({ lift: () => assert.fail('a house was lifted'), replace: () => {} });
    things.watch([{ box: { left: -400, top: -400, right: 400, bottom: 400 }, fixed: [house] }]);
    const run = (y: number, vy = 0) => {
      const knocks = [];
      for (let i = 0; i < 60; i++) knocks.push(...things.step([{ x: -160 + 6 * i, y: y + vy * i, z: 0, angle: 0, vx: 6, vy }], flat));
      return knocks;
    };
    // Along the front of it
    const along = run(0);
    assert.equal(along.filter((k) => k.hard > 0.4).length, 1);
    assert.ok(along.length > 4 && along.every((k) => k.kind === 'fixed' && k.y === 10), JSON.stringify(along));
    // Past it, and straight through it: only the way in and the way out are to be seen
    assert.equal(run(-10).length, 0);
    const through = run(40);
    assert.ok(through.length > 0 && through.every((k) => Math.abs(k.x) > 50), JSON.stringify(through.map((k) => k.x)));
  });
});
