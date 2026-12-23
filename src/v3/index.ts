// V3 graphics: the way in. The game tells this what happened on every physics
// step and asks for a frame when V3 is on screen. Steps are followed in every
// mode, so switching to V3 in the middle of a lap finds the car already
// leaning, the tyre marks where they were laid, and nothing starting afresh.
import type { CarState, DriveInput, StepInfo } from '../physics';
import { HALF_TRACK_WIDTH } from '../track';
import type { CarPose } from './car';
import { Director, lapPosition } from './director';
import { CarRig } from './rig';
import { V3Renderer } from './renderer';

export type V3Level = 'circuit' | 'stunt';

export type V3Pose = { x: number; y: number; angle: number; z?: number };

export type V3Remote = V3Pose & { id: string; initials: string; color: string; lights: number };

export type V3Step = {
  car: CarState;
  /** Height off the ground. */
  z: number;
  info: StepInfo;
  /** What the driver is doing. Before GO the car is held on the brakes. */
  input: DriveInput;
  /** False until GO. */
  racing: boolean;
};

export type V3Frame = {
  /** Milliseconds, from requestAnimationFrame. */
  time: number;
  frameMs: number;
  /** How far between physics steps this frame falls. */
  alpha: number;
  car: V3Pose & { vx: number; vy: number; color: string; lights: number; destroyed: boolean };
  ghost: V3Pose | null;
  remotes: V3Remote[];
  night: boolean;
  /** 1 when the countdown starts, 0 at GO. */
  intro: number;
};

const SMALLEST_SCALE = 0.55;

export class GraphicsV3 {
  private readonly renderer: V3Renderer;
  private readonly director = new Director();
  private readonly rig = new CarRig();
  private readonly remoteRigs = new Map<string, { rig: CarRig; seen: number }>();
  private level: V3Level = 'circuit';
  private kerb = 0;
  private night: number | null = null;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new V3Renderer(canvas);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.renderer.resize(width, height, Math.min(window.devicePixelRatio || 1, 2));
  }

  /** The car is on the grid again. */
  start(level: V3Level) {
    this.level = level;
    this.rig.reset();
    this.remoteRigs.clear();
    this.director.cut();
  }

  /** Follows one physics step. */
  step({ car, z, info, input }: V3Step) {
    const off = this.level === 'circuit' ? lapPosition(car.x, car.y).off : 0;
    // Outer wheels reach the kerb a little before the car itself leaves the road
    const riding = off > HALF_TRACK_WIDTH - 12 && off < HALF_TRACK_WIDTH + 22 ? 1 : 0;
    this.kerb = riding;
    this.rig.step({ x: car.x, y: car.y, angle: car.angle, vx: car.vx, vy: car.vy, z, input, onRoad: info.isOnTrack, kerb: riding });
  }

  /** A jump ended. `impact` is the falling speed. */
  land(impact: number) {
    this.director.thump(Math.min(1, impact / 12));
  }

  render(frame: V3Frame) {
    const { car } = frame;
    const target = frame.night ? 1 : 0;
    this.night = this.night === null ? target : this.night + Math.sign(target - this.night) * Math.min(Math.abs(target - this.night), frame.frameMs / 2200);
    const viewportScale = Math.min(1, Math.max(SMALLEST_SCALE, Math.min(this.width, this.height) / 820));
    const view = this.director.update({ ...car, z: car.z ?? 0 }, {
      ms: frame.frameMs, time: frame.time / 1000, width: this.width, height: this.height, viewportScale,
      intro: frame.intro, kerb: this.kerb, slip: this.rig.slip, circuit: this.level === 'circuit',
    });

    const cars: CarPose[] = [];
    if (!car.destroyed) cars.push({ x: car.x, y: car.y, z: car.z ?? 0, angle: car.angle, color: car.color, lamps: car.lights, ...this.rig.pose(frame.alpha) });
    this.renderer.render({
      time: frame.time / 1000, camera: view, cars, night: this.night, cheer: 0,
      focus: car.destroyed ? undefined : { x: car.x, y: car.y },
    });
  }

  dispose() {
    this.remoteRigs.clear();
  }
}

/** Builds V3 on a canvas. Rejects when the browser cannot run it. */
export async function createGraphicsV3(canvas: HTMLCanvasElement) {
  return new GraphicsV3(canvas);
}
