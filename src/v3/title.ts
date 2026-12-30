// The picture on the title. A photographer lies in the grass beside the road
// and catches a car in the middle of a slide, with the village behind it and
// the name of the game in the sky. The car and the marks it left are held
// still; smoke, flags, water and gulls go on. It is only a picture: nothing
// here is driven, timed, heard or sent.
import { Backdrop, type SetGull, type SetLetter } from './backdrop';
import { Camera, type CameraView } from './camera';
import type { CarPose } from './car';
import { AXLE_REAR, TRACK_REAR } from './car';
import { CarEffects } from './effects';
import type { Light } from './lights';
import type { V3Renderer } from './renderer';
import { CarRig, type Motion } from './rig';

/** Where the layout wants things, in CSS pixels. */
export type TitleMarks = {
  /** The bell tower: its middle, the tip of its spire, and the horizon. */
  tower: { x: number; top: number; horizon: number };
  /** The car: its middle, where it stands on the road, and how wide it is. */
  car: { x: number; y: number; width: number };
  /** How large the smoke is drawn. Less than in the race, to suit a car seen from so close. */
  puff: number;
  letters: SetLetter[];
  gulls: SetGull[];
};

const TOWER = { x: 948, y: 2176, top: 206 };
/** How far down the road's width the car is, and the way it was going. */
const ROW = 2664;
const TRAVEL = 0.14;
const SLIP = 0.64;
/** The body leans far enough to be seen from above. From the roadside this share of it says the same, and it sits this much closer to its wheels. */
const LEAN = 0.32, SETTLED = 0.5;
const RADIUS = 84;
/** Speed in units a step, how finely the way in is drawn, and its length: straight, throwing the tail out, holding it. */
const SPEED = 15;
const STRIDE = 5;
const STEPS = 90;
const THROW = 40;
const HOLD = 30;
const HULL = [[-27, -13], [-27, 13], [27, -13], [27, 13]] as const;
/** Smoke goes by at this share of its real speed. */
const SLOW = 0.34;
/** Seconds on the clock of flags, boats and gulls when the picture goes up: the gulls are over the village then. */
const MOMENT = 20.6;

const heading = TRAVEL + SLIP;
const cos = Math.cos(heading), sin = Math.sin(heading);

/** Where to lie, and with which lens, so that everything lands on its mark. The village cannot move, so the car does. */
export function compose({ tower, car }: Pick<TitleMarks, 'tower' | 'car'>, width: number, height: number): { view: CameraView; x: number; y: number } {
  const horizon = Math.min(tower.horizon, height / 2 - 6);
  // From much higher up it would no longer be the roadside
  const stand = Math.min(car.y, horizon + car.width * 0.9);
  const camera = new Camera();
  let across = 56;
  let result!: { view: CameraView; x: number; y: number };
  for (let round = 0; round < 6; round++) {
    const at = (focal: number) => {
      const down = Math.atan((height / 2 - horizon) / focal);
      const [c, s] = [Math.cos(down), Math.sin(down)];
      const depth = (focal * across) / car.width;
      const up = ((stand - horizon) * c * depth) / focal;
      const south = (depth - up * s) / c;
      const towerDepth = (ROW + south - TOWER.y) * c - (TOWER.top - up) * s;
      return { down, depth, up, south, towerDepth, top: horizon - (focal * (TOWER.top - up)) / (c * towerDepth) };
    };
    // A longer lens brings the tower nearer. Any shorter than this and it would
    // have to stand inside the car or look at its feet, any longer and it would
    // stand behind the hedges: in an odd window the tower gives way
    const least = Math.max(car.width * 1.3, (height / 2 - horizon) * 1.4);
    let [short, long] = [least, Math.max(least, car.width * 3.3)];
    for (let i = 0; i < 40; i++) {
      const middle = Math.sqrt(short * long);
      if (at(middle).top > tower.top) short = middle; else long = middle;
    }
    const { down, depth, up, south, towerDepth } = at(short);
    const eye = TOWER.x - ((tower.x - width / 2) * towerDepth) / short;
    const x = eye + ((car.x - width / 2) * depth) / short;
    const tilt = Math.PI / 2 - down;
    result = { x, y: ROW, view: { x: eye, y: ROW + south - up * Math.tan(tilt), tilt, zoom: (short * Math.cos(tilt)) / up, lens: 2 * Math.atan(height / 2 / short), low: true, focus: { x, y: ROW } } };
    // Measure the car as it came out, and go again
    camera.set(result.view, width, height);
    const edges = HULL.map(([a, b]) => camera.project(x + a * cos - b * sin, ROW + a * sin + b * cos, 6).x);
    across *= (Math.max(...edges) - Math.min(...edges)) / car.width;
  }
  return result;
}

export class TitlePicture {
  private readonly backdrop: Backdrop;
  private marks: TitleMarks | null = null;
  private size = [0, 0];
  private shot!: ReturnType<typeof compose>;
  private pose!: Omit<CarPose, 'color' | 'initials' | 'lamps'>;
  private clock = MOMENT;
  /** Share of a step that the smoke is into the next one. */
  private part = 0;

  constructor(private readonly renderer: V3Renderer) {
    this.backdrop = new Backdrop(renderer.canvas.getContext('webgl2')!);
  }

  /** Lays out the picture again when the page has changed shape: drives the slide up to its moment and lets the smoke gather. */
  private stage(marks: TitleMarks, width: number, height: number) {
    this.marks = marks;
    this.size = [width, height];
    this.shot = compose(marks, width, height);
    this.backdrop.set(marks.letters, window.devicePixelRatio || 1);
    const { rubber, smoke, chips } = this.renderer;
    rubber.clear();
    const { x, y } = this.shot;
    const path = [{ x, y, way: TRAVEL }];
    for (let i = 1; i < STEPS; i++) {
      const p = path[i - 1];
      path.push({ x: p.x - Math.cos(p.way) * STRIDE, y: p.y - Math.sin(p.way) * STRIDE, way: p.way - STRIDE / RADIUS });
    }
    const rig = new CarRig(), effects = new CarEffects('title', this.renderer);
    path.reverse().forEach(({ x, y, way }, i) => {
      const t = Math.min(1, Math.max(0, (i - (STEPS - THROW - HOLD)) / THROW));
      const out = t * t * (3 - 2 * t);
      const motion: Motion = {
        x, y, z: 0, angle: way + SLIP * out, vx: Math.cos(way) * SPEED, vy: Math.sin(way) * SPEED,
        input: { gas: true, brake: false, steer: -0.8 * out }, onRoad: true,
      };
      const contact = rig.step(motion);
      rubber.step();
      effects.step(motion, 'road', contact);
    });
    rubber.finish();
    // Ink that has dried: nothing of it is still being drawn
    rubber.step();
    const leaning = rig.pose(1);
    this.pose = { ...leaning, x, y, angle: heading, roll: leaning.roll * LEAN, heave: leaning.heave - SETTLED, blur: 0 };
    // The marks are real, but the smoke from here on is thrown by a car that holds still
    smoke.clear();
    chips.clear();
    smoke.size = marks.puff;
    // It never climbs over the name
    const camera = new Camera(), foot = Math.max(0, ...marks.letters.map((letter) => letter.foot + letter.size * 0.06));
    camera.set(this.shot.view, width, height);
    smoke.lid = (x, y) => camera.heightAt(x, y, foot);
    for (let i = 0; i < 190; i++) this.pour();
  }

  /** One step of smoke. Thrown back hard, it slows down in the air, climbs, and the breeze takes it. */
  private pour() {
    const { smoke } = this.renderer;
    const { x, y } = this.shot;
    for (const side of [-1, 1]) {
      const at = { x: x + AXLE_REAR * cos - side * TRACK_REAR * sin, y: y + AXLE_REAR * sin + side * TRACK_REAR * cos };
      const throwAt = (speed: number) => {
        const way = TRAVEL + Math.PI + (Math.random() - 0.5) * 0.3;
        return { vx: Math.cos(way) * speed, vy: Math.sin(way) * speed };
      };
      const root = throwAt(2.4 + Math.random() * 2);
      smoke.puff({ ...at, ...root, size: 0.6 + Math.random() * 0.2, dense: 0.9, life: 0.34, trail: { x: root.vx * 0.8, y: root.vy * 0.8 } });
      // Now and then a billow: the further it is thrown, the bigger it grows and the higher it climbs
      const far = Math.random();
      if (Math.random() < 0.28) smoke.puff({ ...at, ...throwAt(3.4 + far * 6), z: 3, size: 0.55 + far * 0.6, dense: 1, life: 0.5 + far * 0.95, rise: 0.02 + far * far * 0.48 });
    }
    smoke.step();
  }

  draw({ marks, width, height, frameMs, still, night, color, initials, lamps, lights }: {
    marks: TitleMarks; width: number; height: number; frameMs: number; still: boolean; night: number;
    color: string; initials: string; lamps: number; lights: (pose: CarPose) => Light[];
  }) {
    if (marks !== this.marks || width !== this.size[0] || height !== this.size[1]) this.stage(marks, width, height);
    if (!still) {
      this.clock += frameMs / 1000;
      this.part += (frameMs / 1000) * 60 * SLOW;
      for (; this.part >= 1; this.part--) this.pour();
    }
    const { x, y, view } = this.shot;
    const pose: CarPose = { ...this.pose, color, initials, lamps };
    // The tail lamps burn into the smoke behind them
    const glow = lamps * night;
    const tail: Light = { x: x - 34 * cos, y: y - 34 * sin, reach: 250, height: 22, color: [0.85 * glow, 0.12 * glow, 0.10 * glow] };
    this.renderer.render({
      time: this.clock, camera: view, cars: [pose], night, cheer: 0, lights: [...lights(pose), tail], alpha: this.part,
      near: { left: x - 620, right: x + 520, top: y - 760, bottom: y + 260 },
      backdrop: (uniforms) => this.backdrop.draw(width, height, marks.tower.horizon, marks.gulls, this.clock, uniforms),
    });
  }

  /** Clears the set for the race. */
  strike() {
    if (!this.marks) return;
    this.marks = null;
    this.renderer.rubber.clear();
    this.renderer.smoke.clear();
    this.renderer.smoke.size = 1;
    this.renderer.smoke.lid = null;
    this.renderer.chips.clear();
  }
}
