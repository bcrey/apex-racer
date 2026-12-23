// V3 graphics: the way in. The game tells this what happened on every physics
// step and asks for a frame when V3 is on screen. Steps are followed in every
// mode, so switching to V3 in the middle of a lap finds the car already
// leaning, the tyre marks where they were laid, and nothing starting afresh.
import type { CarState, DriveInput, StepInfo } from '../physics';
import type { CarPose } from './car';
import { Director, lapPosition } from './director';
import { CarEffects, type Surface } from './effects';
import { kerbHeight } from './kerbs';
import type { Light } from './lights';
import { CarRig, type Motion } from './rig';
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
  car: V3Pose & { vx: number; vy: number; color: string; initials: string; lights: number; destroyed: boolean };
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
  private readonly effects: CarEffects;
  private readonly remotes = new Map<string, { rig: CarRig; effects: CarEffects }>();
  private level: V3Level = 'circuit';
  private night: number | null = null;
  private ghostAt: (V3Pose & { steer: number; spin: number; roll: number }) | null = null;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new V3Renderer(canvas);
    this.effects = new CarEffects('me', this.renderer);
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
    this.remotes.clear();
    this.renderer.rubber.clear();
    this.renderer.smoke.clear();
    this.renderer.chips.clear();
    this.director.cut();
  }

  private readonly groundHeight = (x: number, y: number) => (this.level === 'circuit' ? kerbHeight(x, y, lapPosition(x, y).off) : 0);

  private surfaceAt(x: number, y: number, onRoad: boolean): Surface {
    return onRoad ? 'road' : 'grass';
  }

  /** Follows one physics step. */
  step({ car, z, info, input }: V3Step) {
    const motion: Motion = { x: car.x, y: car.y, angle: car.angle, vx: car.vx, vy: car.vy, z, input, onRoad: info.isOnTrack, ground: this.groundHeight };
    const { landed, fall } = this.rig.step(motion);
    this.effects.step(motion, this.surfaceAt(car.x, car.y, info.isOnTrack), fall);
    if (landed) this.director.thump(Math.min(1, fall / 12));
    this.renderer.smoke.step();
    this.renderer.chips.step();
  }

  /** A jump ended. `impact` is the falling speed. */
  land(_impact: number) {}

  render(frame: V3Frame) {
    const { car } = frame;
    const target = frame.night ? 1 : 0;
    this.night = this.night === null ? target : this.night + Math.sign(target - this.night) * Math.min(Math.abs(target - this.night), frame.frameMs / 2200);
    const viewportScale = Math.min(1, Math.max(SMALLEST_SCALE, Math.min(this.width, this.height) / 820));
    const view = this.director.update({ ...car, z: car.z ?? 0 }, {
      ms: frame.frameMs, time: frame.time / 1000, width: this.width, height: this.height, viewportScale,
      intro: frame.intro, kerb: this.rig.shake, slip: this.rig.slip, circuit: this.level === 'circuit',
    });

    const cars: CarPose[] = [];
    const lights: Light[] = [];
    if (!car.destroyed) {
      const pose: CarPose = { x: car.x, y: car.y, angle: car.angle, color: car.color, initials: car.initials, lamps: car.lights, ...this.rig.pose(frame.alpha) };
      cars.push(pose);
      carLights(pose, this.night, lights);
    }
    if (frame.ghost) {
      const g = frame.ghost;
      const d = Math.hypot(g.x - car.x, g.y - car.y);
      // Fades out when it is right on top of the real car
      const ghost = 0.62 * Math.min(1, Math.max(0.25, (d - 20) / 70));
      cars.push({ ...restingPose, x: g.x, y: g.y, angle: g.angle, color: GHOST_COLOR, lamps: 0, ghost, ...this.followGhost(g) });
    } else {
      this.ghostAt = null;
    }
    this.renderer.render({
      time: frame.time / 1000, camera: view, cars, night: this.night, cheer: 0,
      focus: car.destroyed ? undefined : { x: car.x, y: car.y }, lights, alpha: frame.alpha,
    });
  }

  /** Wheels and lean for the ghost, worked out from how it moved since the last frame. */
  private followGhost(g: V3Pose) {
    const last = this.ghostAt ?? { ...g, steer: 0, spin: 0, roll: 0 };
    const moved = (g.x - last.x) * Math.cos(g.angle) + (g.y - last.y) * Math.sin(g.angle);
    const turned = Math.atan2(Math.sin(g.angle - last.angle), Math.cos(g.angle - last.angle));
    const bend = Math.abs(moved) > 0.5 ? turned / moved : 0;
    const steer = last.steer + (Math.min(0.5, Math.max(-0.5, bend * 90)) - last.steer) * 0.15;
    const roll = last.roll + (Math.min(0.1, Math.max(-0.1, -bend * 22)) - last.roll) * 0.12;
    const spin = last.spin + moved / 4.55;
    this.ghostAt = { ...g, steer, spin, roll };
    return { steer, roll, spinFront: spin, spinRear: spin, blur: Math.min(1, Math.abs(moved) / 6) };
  }

  dispose() {
    this.remotes.clear();
  }
}

const GHOST_COLOR = '#e2e8f0';
const restingPose = {
  z: 0, lie: { pitch: 0, roll: 0 }, roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0, spinRear: 0, blur: 0, droop: 0, brake: 0, flame: 0,
  ride: [0, 0, 0, 0] as [number, number, number, number],
};

/** The lamps a car carries with it. */
function carLights(pose: CarPose, night: number, into: Light[]) {
  const cos = Math.cos(pose.angle), sin = Math.sin(pose.angle);
  const at = (x: number, y: number) => ({ x: pose.x + x * cos - y * sin, y: pose.y + x * sin + y * cos });
  if (pose.lamps > 0.01) {
    const k = pose.lamps * (0.34 + 0.96 * night);
    for (const side of [-1, 1]) {
      into.push({ ...at(20, side * 8), reach: 640, height: 7, color: [1.0 * k, 0.86 * k, 0.55 * k], angle: pose.angle + side * 0.035, spread: 0.46, blocked: true });
    }
    into.push({ ...at(-27, 0), reach: 70, height: 6, color: [0.30 * k, 0.03 * k, 0.03 * k] });
  }
  // Enough light from the stands to see your own car by
  if (night > 0.02) into.push({ ...at(0, 0), reach: 210, height: 78, color: [0.27 * night, 0.31 * night, 0.42 * night] });
  if (pose.brake > 0.5) into.push({ ...at(-29, 0), reach: 120, height: 9, color: [0.55 * (0.25 + night), 0.06, 0.04] });
  if (pose.flame > 0.05) into.push({ ...at(-32, 0), reach: 130, height: 10, color: [pose.flame * (0.3 + night), pose.flame * 0.5 * (0.3 + night), 0.1 * pose.flame] });
}

/** Builds V3 on a canvas. Rejects when the browser cannot run it. */
export async function createGraphicsV3(canvas: HTMLCanvasElement) {
  return new GraphicsV3(canvas);
}
