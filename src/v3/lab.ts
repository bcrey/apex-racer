// A workbench for V3, served only by the dev server at /lab.html. Shows the
// real renderer with hand-set scenes: window.lab.show({...}).
import type { CarPose } from './car';
import { V3Renderer, type SceneFrame } from './renderer';
import { loadApice } from './type/apice';

await loadApice();
const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new V3Renderer(canvas);

export function restingCar(over: Partial<CarPose> = {}): CarPose {
  return {
    x: 0, y: 0, z: 0, angle: 0, roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0.3, spinRear: 0.9, blur: 0,
    droop: 0, brake: 0, lamps: 0, lie: { pitch: 0, roll: 0 }, ride: [0, 0, 0, 0], color: '#ef4444', flame: 0, ...over,
  };
}

const lab = {
  renderer,
  car: restingCar,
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
