// What the renderer needs from a level: something to stand on, things standing
// on it, and what it is like to be at any given spot.
import type { Blade } from './beacon';
import type { Rect } from './camera';
import type { CarPose } from './car';
import type { Surface } from './effects';
import type { Program } from './gl';
import type { Light } from './lights';
import type { StaticMesh } from './mesh';
import type { RacingPoint } from './line';

export interface World {
  /** Puts everything up. Each step is a short piece of work, so that a loading page can breathe in between. */
  build?(): Generator<void, void>;
  /** Its own shaders, to be compiled before they are needed. */
  readonly programs?: Program[];
  /** Everything built so far. The renderer only draws the patches in view. */
  readonly patches: StaticMesh[];
  /** What stops a headlight, when that is not simply everything built. */
  readonly solids?: StaticMesh[];
  /** True when nothing here can stand between the camera and a car. */
  readonly open?: boolean;
  /** How far there is anything to see, for a camera with the horizon in its picture. By then everything has faded into the air. */
  readonly sight: number;
  /** Fixed lamps, only lit at night. */
  readonly lamps: Light[];
  /** Racing cars that are only there to be looked at. */
  readonly parked?: CarPose[];
  /** Rubber already worn into the road, if there is a line to follow. */
  readonly line?: RacingPoint[];
  /**
   * Called before every frame with the ground in view and the cars as they will
   * be drawn. Returns a rectangle when the plan of solid things, which
   * headlights stop at, has to be drawn again. `time` is in seconds.
   */
  prepare(seen: Rect, cars: readonly CarPose[], time: number): Rect | null;
  /** Draws the ground plane, with an empty vertex array bound. */
  drawGround(seen: Rect, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void): void;
  /** Lights that move or change by themselves, by the second. `night` is 0 to 1, `start` counts the start lamps down. */
  movingLights?(time: number, night: number, start: number): Light[];
  /** Light that shows in the air at night. */
  blades?(time: number): Blade[];
  /** Height of whatever the wheels stand on. */
  height(x: number, y: number): number;
  surfaceAt(x: number, y: number, onRoad: boolean): Surface;
  /** 0 to 1: how loud the crowd, and the sea, are from here. */
  crowd(x: number, y: number): number;
  sea(x: number, y: number): number;
}
