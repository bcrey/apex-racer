// A workbench for V3, served only by the dev server at /lab.html. Shows the
// real renderer with hand-set scenes: window.lab.show({...}).
import * as boats from './boats';
import * as buildings from './buildings';
import type { CarPose } from './car';
import { INK } from './look';
import { Scenery } from './mesh';
import * as plants from './plants';
import * as props from './props';
import { V3Renderer, type SceneFrame } from './renderer';
import { createRandom } from './textures';
import * as vehicles from './vehicles';
import { loadApice } from './type/apice';

await loadApice();
const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new V3Renderer(canvas);
renderer.enter('circuit');

export function restingCar(over: Partial<CarPose> = {}): CarPose {
  return {
    x: 0, y: 0, z: 0, angle: 0, roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0.3, spinRear: 0.9, blur: 0,
    droop: 0, brake: 0, lamps: 0, lie: { pitch: 0, roll: 0 }, ride: [0, 0, 0, 0], color: '#ef4444', flame: 0, ...over,
  };
}

const kit = { ...props, ...plants, ...buildings, ...boats, ...vehicles, INK };

const lab = {
  renderer,
  car: restingCar,
  /** Stands something extra in the scene: lab.build((land, kit, random) => kit.pine(land, 0, 0, random)). */
  build(make: (land: Scenery, parts: typeof kit, random: () => number) => void) {
    const land = new Scenery();
    make(land, kit, createRandom(7));
    const added = land.upload(canvas.getContext('webgl2')!);
    renderer.world.patches.push(...added);
    return added.reduce((sum, patch) => sum + patch.count / 3, 0);
  },
  show(frame: Partial<SceneFrame> = {}, pixelRatio = window.devicePixelRatio) {
    renderer.resize(window.innerWidth, window.innerHeight, pixelRatio);
    renderer.render({
      time: 0,
      night: 0,
      cheer: 0,
      camera: { x: 0, y: 0, tilt: 0.55, zoom: 6 },
      cars: [restingCar()],
      ...frame,
    });
  },
};
(window as unknown as { lab: typeof lab }).lab = lab;
lab.show();
