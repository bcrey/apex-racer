// V3: the way in. The game tells this what happened on every physics step and
// asks for a frame when V3 is on screen. Steps are followed in every mode, so
// switching to V3 in the middle of a lap finds the car already leaning, the
// tyre marks where they were laid, and nothing starting afresh.
import { V2_TOP_SPEED } from '../graphicsV2';
import { HALF_TRACK_WIDTH } from '../track';
import type { CarState, DriveInput, StepInfo } from '../physics';
import { RaceSoundV3 } from './audio/raceSound';
import type { CarPose } from './car';
import { Director, lapPosition } from './director';
import { DriftJudge, GREAT } from './drift';
import { createDrivetrain, stepDrivetrain } from './drivetrain';
import { CarEffects } from './effects';
import type { Light } from './lights';
import type { Knock } from './loose';
import { drawPaper, drawShout, drawTag, type PaperBit, type Shout } from './overlay';
import { Pace } from './pace';
import { CarRig, type Motion } from './rig';
import { V3Renderer, type V3Level } from './renderer';
import { TitlePicture, type TitleMarks } from './title';
import { loadApice } from './type/apice';

export type { V3Level } from './renderer';
export type { TitleMarks } from './title';

export type V3Pose = { x: number; y: number; angle: number; z?: number };

/** Another driver, as drawn this frame. */
export type V3Remote = V3Pose & { id: string; initials: string; color: string; lights: number };

export type V3Step = {
  /** In reverse gear, where `input` has the gas for backing up. */
  reverse: boolean;
  car: CarState;
  /** Height off the ground. */
  z: number;
  info: StepInfo;
  /** What the driver is doing. Before GO the car is held on the brakes. */
  input: DriveInput;
  /** False until GO, and after a crash. */
  racing: boolean;
  /** The other cars after the same step. */
  remotes: Iterable<{ id: string; x: number; y: number; angle: number; vx: number; vy: number; z: number }>;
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
  /** The driver's own zoom: 1 as usual, less to see more road, more to be closer. */
  zoom: number;
  /** The camera goes along behind the car, and turns with it. */
  follow: boolean;
  /** No shakes or swings, for people who asked for less motion. */
  calm: boolean;
};

/** What the title shows: nobody has joined, so there is no race behind it. */
export type V3Title = {
  time: number;
  frameMs: number;
  color: string;
  initials: string;
  lights: number;
  night: boolean;
  /** Nothing moves, for people who asked for less motion. */
  still: boolean;
  /** Where the layout wants the parts of the picture. The same object until that changes. */
  marks: TitleMarks;
};

const SMALLEST_SCALE = 0.55;
/** More than this many pixels a frame is wasted on anything but the biggest screens. */
const MOST_PIXELS = 5.6e6;
/** Steps the crowd stays on its feet. */
const CHEER_STEPS = 170;
/** A great drift is sure of a word when the last one was this many steps ago. The sooner it comes, the less likely, or the words wear out. */
const SHOUT_APART = 900;
/** After this many steps without a frame another look was on screen, and V3 comes back to a car it was not watching. */
const UNSEEN = 20;
/** A slide is only driven out of well if there is still road this many steps on. */
const ROAD_AHEAD = 12;

/** How much of a hit is felt in the car. */
const WEIGHT: Record<Knock['kind'], number> = { tyre: 0.45, box: 0.5, pole: 0.35, panel: 0.5, heavy: 1, tree: 0.9, person: 0, fixed: 1 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const approach = (from: number, to: number, most: number) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), most);

export class GraphicsV3 {
  private readonly renderer: V3Renderer;
  private readonly director = new Director();
  private readonly rig = new CarRig();
  private readonly effects: CarEffects;
  private readonly drift = new DriftJudge();
  private readonly pace = new Pace();
  private readonly remotes = new Map<string, { rig: CarRig; effects: CarEffects }>();
  private drivetrain = createDrivetrain();
  private level: V3Level;
  private night: number | null = null;
  /** How bright the headlights are: they stay on until it is light enough to do without. */
  private beams: number | null = null;
  private ghostAt: (V3Pose & { steer: number; spin: number; roll: number }) | null = null;
  /** The last step, for whatever only runs once a frame. */
  private last: { input: DriveInput; slide: number; pace: number; surface: 'road' | 'grass' | 'sand' | 'water'; airborne: boolean } = {
    input: { gas: false, brake: false, steer: 0 }, slide: 0, pace: 0, surface: 'road', airborne: false,
  };
  private cheering = 0;
  private picture: TitlePicture | null = null;
  private sinceKnock = 0;
  /** Steps since the last frame. */
  private unseen = 0;
  private sinceShout = SHOUT_APART;
  /** The word that hangs beside the car, if there is one. */
  private shouting: Shout | null = null;
  /** True while the handbrake holds the tail out. */
  private sideways = false;
  /** Where the car was drawn last. */
  private me = { x: 0, y: 0, z: 0, calm: false };
  private width = 1;
  private height = 1;
  /** The canvas may no longer have the right size. */
  private misfit = true;

  /** `sound` is V3's own, silent until it is enabled. */
  constructor(renderer: V3Renderer, level: V3Level, readonly sound = new RaceSoundV3()) {
    this.level = level;
    this.renderer = renderer;
    this.effects = new CarEffects('me', this.renderer);
  }

  /** What the rev counter shows. */
  get engine() { return this.drivetrain; }

  /** The quick way round, for the map. Empty where there is no circuit. */
  get line() { return this.renderer.world.line ?? []; }

  /** 0 to 1: how well the current drift is going. */
  get driftQuality() { return this.drift.quality; }

  /** Takes effect with the next picture: a new size wipes the canvas, and the browser may show it before anything is drawn. */
  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.misfit = true;
  }

  /** Sets the resolution: sharp, within reason, and lower if this machine cannot keep up. */
  private fit() {
    this.misfit = false;
    const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST_PIXELS / (this.width * this.height)));
    this.renderer.resize(this.width, this.height, sharp * this.pace.scale);
  }

  /** The car is on the grid again. */
  start(level: V3Level) {
    this.level = level;
    this.picture?.strike();
    this.renderer.enter(level);
    this.rig.reset();
    this.drift.reset();
    this.shouting = null;
    this.sinceShout = SHOUT_APART;
    this.drivetrain = createDrivetrain();
    this.remotes.clear();
    this.renderer.rubber.clear();
    this.renderer.smoke.clear();
    this.renderer.chips.clear();
    this.renderer.loose.reset();
    this.cheering = 0;
    this.director.cut();
  }

  /** Follows one physics step. */
  step({ car, z, info, input, reverse, racing, remotes }: V3Step) {
    const { world, rubber, smoke, chips } = this.renderer;
    this.unseen++;
    rubber.step();
    const ground = (x: number, y: number) => world.height(x, y);
    const surface = world.surfaceAt(car.x, car.y, info.isOnTrack);
    const pace = Math.hypot(car.vx, car.vy);
    const motion: Motion = { x: car.x, y: car.y, angle: car.angle, vx: car.vx, vy: car.vy, z, input, reverse, onRoad: surface === 'road', ground };
    const contact = this.rig.step(motion);
    const { landed, fall, airborne, jolt } = contact;
    this.effects.step(motion, surface, contact);
    if (landed) this.director.thump(clamp01(fall / 12));
    if (jolt > 0) this.director.thump(jolt * 0.3);

    const slide = surface === 'road' && !airborne ? clamp01(Math.abs(info.lateralSpeed) / 8) : 0;
    stepDrivetrain(this.drivetrain, { speedRatio: pace / V2_TOP_SPEED, throttle: input.gas, brake: racing && input.brake, held: !racing, airborne, slide });
    if (this.drivetrain.overrunPop) {
      this.rig.pop(0.4 + this.drivetrain.popStrength * 0.6);
      this.effects.flame(motion, this.drivetrain.popStrength);
    }
    if (info.isDrifting && !airborne && !this.sideways && pace > 7) {
      // It lets go: the camera is flung out with the car, and digs in after it
      this.director.shove(-info.rightX * input.steer * 3.4, -info.rightY * input.steer * 3.4, 0.016);
    }
    this.sideways = info.isDrifting && !airborne;
    const clear = this.level === 'stunt' || lapPosition(car.x + car.vx * ROAD_AHEAD, car.y + car.vy * ROAD_AHEAD).off < HALF_TRACK_WIDTH;
    const caught = this.drift.step(info, this.rig.slip, airborne, clear);
    if (caught) {
      this.rig.catch(caught);
      this.rig.pop(caught);
      this.effects.flame(motion, caught);
    }
    this.sinceShout++;
    if (caught >= GREAT) {
      this.effects.flourish(motion);
      this.cheer();
      if (Math.random() < this.sinceShout / SHOUT_APART) {
        this.sinceShout = 0;
        const outside = Math.sign(this.rig.slip) || 1;
        this.shouting = {
          text: this.drift.shout(), age: 0,
          out: { x: -info.forwardY * outside, y: info.forwardX * outside }, way: { x: car.vx / pace, y: car.vy / pace },
        };
      }
    }
    this.cheering = Math.max(0, this.cheering - 1);
    this.last = { input, slide, pace, surface, airborne };

    const present = new Set<string>();
    const bumpers = [{ ...motion }];
    for (const other of remotes) {
      present.add(other.id);
      let follower = this.remotes.get(other.id);
      if (!follower) this.remotes.set(other.id, follower = { rig: new CarRig(), effects: new CarEffects(other.id, this.renderer) });
      const onRoad = this.level === 'stunt' || lapPosition(other.x, other.y).off < HALF_TRACK_WIDTH;
      const theirs = world.surfaceAt(other.x, other.y, onRoad);
      const move: Motion = { x: other.x, y: other.y, angle: other.angle, vx: other.vx, vy: other.vy, z: other.z, onRoad: theirs === 'road', ground };
      follower.effects.step(move, theirs, follower.rig.step(move));
      bumpers.push(move);
    }
    for (const id of this.remotes.keys()) if (!present.has(id)) this.remotes.delete(id);
    this.collide(bumpers, ground);
    smoke.step();
    chips.step();
  }

  /** What the cars run into flies about. It costs no speed: the game has no walls. */
  private collide(bumpers: readonly Motion[], ground: (x: number, y: number) => number) {
    const [me] = bumpers;
    let felt = 0;
    for (const knock of this.renderer.loose.step(bumpers, ground)) {
      this.effects.knock(knock, this.renderer.world.surfaceAt(knock.x, knock.y, false) === 'water');
      if (Math.hypot(knock.x - me.x, knock.y - me.y) < 90) felt = Math.max(felt, knock.hard * WEIGHT[knock.kind]);
    }
    this.sinceKnock++;
    if (felt < 0.04 || this.sinceKnock < 4) return;
    // The first blow counts; those straight after it only rattle along
    const fresh = Math.min(1, 0.32 + this.sinceKnock / 40);
    this.sinceKnock = 0;
    this.director.thump(felt * fresh * 0.5);
    this.sound.knock(felt * fresh);
  }

  /** Gets the crowd on its feet. */
  cheer() {
    this.cheering = CHEER_STEPS;
  }

  /** The car goes up in smoke. */
  crash(x: number, y: number) {
    this.effects.explode(x, y);
  }

  render(frame: V3Frame) {
    if (this.pace.frame(frame.time) || this.misfit) this.fit();
    if (this.unseen > UNSEEN) {
      // Knocks and words from while nobody was looking are old news
      this.director.cut();
      this.shouting = null;
    }
    this.unseen = 0;
    const { car } = frame;
    const target = frame.night ? 1 : 0;
    this.night = this.night === null ? target : approach(this.night, target, frame.frameMs / 2200);
    const dawning = target < this.night;
    const wanted = dawning && this.night > 0.4 ? Math.max(car.lights, this.beams ?? 0) : car.lights;
    this.beams = this.beams === null ? wanted : approach(this.beams, wanted, frame.frameMs / (dawning ? 420 : 110));
    const viewportScale = Math.min(1, Math.max(SMALLEST_SCALE, Math.min(this.width, this.height) / 820));
    const ride = this.rig.pose(frame.alpha);
    const view = this.director.update({ ...car, z: ride.z }, {
      ms: frame.frameMs, time: frame.time / 1000, width: this.width, height: this.height, viewportScale,
      intro: frame.intro, zoom: frame.zoom, follow: frame.follow, push: this.rig.push, kerb: this.rig.shake, slip: this.rig.slip, drift: this.drift.quality, bravo: this.drift.bravo, circuit: this.level === 'circuit', calm: frame.calm,
    });

    const cars: CarPose[] = [];
    const lights: Light[] = [];
    if (!car.destroyed) {
      const pose: CarPose = { x: car.x, y: car.y, angle: car.angle, color: car.color, initials: car.initials, lamps: this.beams, ...ride };
      cars.push(pose);
      carLights(pose, this.renderer.world.height(car.x, car.y), this.night, lights, true);
    }
    for (const other of frame.remotes) {
      const rig = this.remotes.get(other.id)?.rig;
      const pose: CarPose = { ...(rig?.pose(frame.alpha) ?? restingPose), x: other.x, y: other.y, angle: other.angle, color: other.color, initials: other.initials, lamps: other.lights };
      cars.push(pose);
      carLights(pose, this.renderer.world.height(other.x, other.y), this.night, lights, false);
    }
    if (frame.ghost) {
      const g = frame.ghost;
      const d = Math.hypot(g.x - car.x, g.y - car.y);
      // Fades when it is right on top of the real car
      const ghost = 0.62 * Math.min(1, Math.max(0.25, (d - 20) / 70));
      cars.push({ ...restingPose, x: g.x, y: g.y, angle: g.angle, color: GHOST_COLOR, lamps: 0, ghost, ...this.followGhost(g) });
    } else {
      this.ghostAt = null;
    }
    if (this.shouting) this.shouting.age += frame.frameMs;
    this.me = { x: car.x, y: car.y, z: ride.z, calm: frame.calm };
    this.renderer.render({
      time: frame.time / 1000, camera: view, cars, night: this.night, cheer: clamp01(this.cheering / 60),
      start: this.level === 'circuit' && frame.intro > 0 ? 4 - Math.ceil(frame.intro * 3) : 0,
      focus: car.destroyed ? undefined : { x: car.x, y: car.y }, lights, alpha: frame.alpha,
    });

    const { world } = this.renderer;
    const { input, slide, pace, surface, airborne } = this.last;
    this.sound.update({
      drivetrain: this.drivetrain, speedRatio: pace / V2_TOP_SPEED, throttle: input.gas, brake: input.brake,
      slide, drift: this.drift.quality, kerb: this.rig.kerb, airborne, night: this.night, running: !car.destroyed,
      grass: airborne || surface === 'road' || surface === 'water' ? 0 : clamp01(pace / 3), water: surface === 'water' && !airborne ? clamp01(pace / 3) : 0,
      crowd: world.crowd(car.x, car.y), cheer: this.cheering > 0, sea: world.sea(car.x, car.y),
    });
  }

  /** The picture on the title. Only draws: nothing is heard, timed or sent. */
  title({ time, frameMs, color, initials, lights, night, still, marks }: V3Title) {
    if (this.pace.frame(time) || this.misfit) this.fit();
    this.renderer.enter(this.level = 'circuit');
    const target = night ? 1 : 0;
    this.night = this.night === null || still ? target : approach(this.night, target, frameMs / 2200);
    this.beams = this.beams === null || still ? lights : approach(this.beams, lights, frameMs / 160);
    this.picture ??= new TitlePicture(this.renderer);
    this.picture.draw({
      marks, width: this.width, height: this.height, frameMs, still, night: this.night, color, initials, lamps: this.beams,
      lights: (pose) => {
        const lamps: Light[] = [];
        carLights(pose, 0, this.night!, lamps, true);
        return lamps;
      },
    });
  }

  /** What V3 still draws flat, over the scene: names, a word and paper. Expects CSS pixel coordinates. */
  drawOverlay(ctx: CanvasRenderingContext2D, remotes: readonly V3Remote[], paper: readonly PaperBit[]) {
    for (const other of remotes) {
      const p = this.renderer.camera.project(other.x, other.y, (this.remotes.get(other.id)?.rig.pose(1).z ?? other.z ?? 0) + 26);
      if (p.scale > 0 && p.x > -60 && p.x < this.width + 60 && p.y > -20 && p.y < this.height + 60) drawTag(ctx, p.x, p.y, other.initials, other.color);
    }
    if (this.shouting) {
      const { x, y, z, calm } = this.me;
      const { camera } = this.renderer;
      const shout = { ...this.shouting, out: camera.turn(this.shouting.out), way: camera.turn(this.shouting.way) };
      if (!drawShout(ctx, shout, camera.project(x, y, z), { width: this.width, height: this.height }, (this.night ?? 0) > 0.5, calm)) this.shouting = null;
    }
    if (paper.length > 0) drawPaper(ctx, paper);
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
    this.sound.setEnabled(false);
    this.remotes.clear();
  }
}

const GHOST_COLOR = '#e2e8f0';
const restingPose = {
  z: 0, lie: { pitch: 0, roll: 0 }, roll: 0, pitch: 0, heave: 0, steer: 0, spinFront: 0, spinRear: 0, blur: 0, brake: 0, flame: 0,
  ride: [0, 0, 0, 0] as [number, number, number, number],
};

/** The lamps a car carries with it. `ground` is how high whatever is under it stands. */
function carLights(pose: CarPose, ground: number, night: number, into: Light[], own: boolean) {
  const cos = Math.cos(pose.angle), sin = Math.sin(pose.angle);
  const at = (x: number, y: number) => ({ x: pose.x + x * cos - y * sin, y: pose.y + x * sin + y * cos });
  // Off the ground, the beams come down further ahead, and thinner
  const aloft = Math.max(0, pose.z - ground), up = 1 / (1 + aloft / 60);
  // They follow the nose: down on the brakes, out over the road on the gas
  const throwOf = 1 + Math.min(0.10, Math.max(-0.20, pose.pitch * 1.35));
  if (pose.lamps > 0.01) {
    const k = pose.lamps * (0.22 + 1.08 * night) * up;
    for (const side of [-1, 1]) {
      into.push({ ...at(20, side * 8), reach: 640 * throwOf + aloft * 2, height: 7 + aloft, color: [1.0 * k, 0.86 * k, 0.55 * k], angle: pose.angle + side * 0.035, spread: 0.46, blocked: pose.z < 12 });
    }
    into.push({ ...at(-27, 0), reach: 70, height: 6, color: [0.30 * k, 0.03 * k, 0.03 * k] });
  }
  // Enough light to see your own car by
  if (own && night > 0.02) into.push({ ...at(0, 0), reach: 230, height: 70, color: [0.19 * night, 0.22 * night, 0.31 * night] });
  if (pose.brake > 0.05) {
    const k = pose.brake * up;
    for (const side of [-1, 1]) into.push({ ...at(-31, side * 9), reach: 120 + 30 * night, height: 12, color: [(0.62 - 0.14 * night) * k, 0.055 * k, 0.03 * k] });
  }
  if (pose.flame > 0.05) into.push({ ...at(-32, 0), reach: 130, height: 10, color: [pose.flame * (0.3 + night), pose.flame * 0.5 * (0.3 + night), 0.1 * pose.flame] });
}

/** Builds V3 on a canvas. Rejects when the browser cannot run it. Pass the `sound` of an earlier build to carry on with it. */
export async function createGraphicsV3(canvas: HTMLCanvasElement, level: V3Level, sound?: RaceSoundV3) {
  await loadApice();
  return new GraphicsV3(await V3Renderer.open(canvas, level), level, sound);
}
