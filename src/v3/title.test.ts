import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HALF_TRACK_WIDTH } from '../track';
import { Camera } from './camera';
import { lapPosition } from './director';
import { compose } from './title';

/** The spire of the bell tower. */
const SPIRE = [948, 2176, 206] as const;
/** What the stylesheet asks for on real screens. */
const SCREENS = {
  desktop: { width: 1440, height: 900, tower: { x: 639, top: 61, horizon: 378 }, car: { x: 589, y: 691, width: 532 } },
  television: { width: 1920, height: 1080, tower: { x: 849, top: 58, horizon: 491 }, car: { x: 858, y: 844, width: 601 } },
  laptop: { width: 1280, height: 625, tower: { x: 575, top: 53, horizon: 309 }, car: { x: 499, y: 499, width: 323 } },
  tablet: { width: 820, height: 1180, tower: { x: 653, top: 66, horizon: 388 }, car: { x: 443, y: 690, width: 525 } },
  phone: { width: 390, height: 844, tower: { x: 343, top: 66, horizon: 258 }, car: { x: 211, y: 402, width: 250 } },
  'low phone': { width: 375, height: 667, tower: { x: 328, top: 66, horizon: 248 }, car: { x: 202, y: 354, width: 206 } },
  'phone on its side': { width: 844, height: 390, tower: { x: 237, top: 45, horizon: 158 }, car: { x: 299, y: 306, width: 237 } },
};

describe('the picture on the title', () => {
  for (const [name, { width, height, tower, car }] of Object.entries(SCREENS)) {
    const { view, x, y } = compose({ tower, car }, width, height);
    const camera = new Camera();
    camera.set(view, width, height);

    it(`puts the tower and the car where the page wants them: ${name}`, () => {
      const spire = camera.project(...SPIRE), middle = camera.project(x, y, 0);
      assert.ok(Math.abs(spire.x - tower.x) < 1 && Math.abs(spire.y - tower.top) < 1, `spire at ${spire.x}, ${spire.y}`);
      assert.ok(Math.abs(middle.x - car.x) < 1 && Math.abs(middle.y - car.y) < 1, `car at ${middle.x}, ${middle.y}`);
    });

    it(`knows how high something may stand before it hides a line: ${name}`, () => {
      for (const [px, py] of [[SPIRE[0], SPIRE[1]], [x - 120, y - 30], [x, y]]) {
        const z = camera.heightAt(px, py, tower.top);
        assert.ok(z > 0 && Math.abs(camera.project(px, py, z).y - tower.top) < 0.5, `${z} high at ${px}, ${py}`);
      }
    });

    it(`keeps the car on the road: ${name}`, () => {
      assert.ok(lapPosition(x, y).off < HALF_TRACK_WIDTH - 20, `car at ${x}, ${y}`);
    });
  }

  it('comes out the right way up in a window of any shape, whatever it asks for', () => {
    for (const width of [300, 568, 900, 2600]) for (const height of [280, 520, 1400]) for (const tall of [0.05, 0.2, 0.4]) for (const wide of [0.1, 0.35, 0.65]) {
      const tower = { x: width * 0.4, top: height * 0.1, horizon: height * (0.1 + tall) };
      const car = { x: width * 0.5, y: height * (0.3 + tall), width: width * wide };
      const { view, x, y } = compose({ tower, car }, width, height);
      const camera = new Camera();
      camera.set(view, width, height);
      const [spire, foot, middle] = [camera.project(...SPIRE), camera.project(SPIRE[0], SPIRE[1], 0), camera.project(x, y, 0)];
      const asked = `${width}x${height}, tower ${tall}, car ${wide}`;
      assert.ok(spire.scale > 0 && foot.y - spire.y > 5, `tower from ${foot.y} up to ${spire.y}: ${asked}`);
      assert.ok(middle.scale > spire.scale && Math.abs(middle.x - car.x) < 1 && middle.y < car.y + 1 && middle.y > tower.horizon, `car at ${middle.x}, ${middle.y}: ${asked}`);
    }
  });
});
