// The V3 renderer: owns the WebGL context and draws one frame of the world.
import { Backdrop } from './backdrop';
import { Blades, type Blade } from './beacon';
import { Camera, type CameraView, type Rect } from './camera';
import { AXLE_FRONT, AXLE_REAR, CarModel, TRACK_FRONT, TRACK_REAR, type CarPose } from './car';
import { CapoWorld } from './capoWorld';
import { Chips } from './chips';
import { Contact } from './contact';
import { createShadowTarget, textureFromBytes, textureFromCanvas, type GL, type Program, type Target } from './gl';
import { Lights, type Light } from './lights';
import { moodAt, type Mood } from './look';
import { LooseThings, overlap, putsOut, type Fixture, type LooseProp } from './loose';
import type { StaticMesh } from './mesh';
import { Rubber } from './rubber';
import { SceneryRenderer } from './scenery';
import { PAPER } from './shaders';
import { paintSigns, type SignSheet } from './signs';
import { Smoke } from './smoke';
import { StuntWorld } from './stuntWorld';
import { createGrain } from './textures';
import type { World } from './world';

export type V3Level = 'circuit' | 'stunt';

export type SceneFrame = {
  /** Seconds, for everything that moves on its own. */
  time: number;
  camera: CameraView;
  cars: CarPose[];
  /** 0 in the afternoon, 1 at night, in between while the light changes. */
  night: number;
  /** 0 to 1: how excited the crowd is. */
  cheer: number;
  /** How far the start has been counted down: 1, 2, 3, and 0 when the lamps are out. */
  start?: number;
  /** The car nothing may hide. */
  focus?: { x: number; y: number };
  /** Lights that move: headlights, brake lights, flames. */
  lights?: Light[];
  /** How far between physics steps this frame falls, for things that fly. */
  alpha?: number;
  /** The part of the land to work out shadows and lamps for, when the picture runs on to the horizon. */
  near?: Rect;
  /** Fills what neither the land nor anything on it covers: the sky, in a picture that shows one. */
  backdrop?: (setUniforms: (program: Program) => void) => void;
};

/** Lets the page answer clicks and keys before going on. */
const pause = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A lamp belongs to whatever stands this close to it. */
const LAMP_FOOT = [5, 5] as const;
/** How wide the picture is torn open over a car that a house would hide: enough for the car, and no more than leaves something of a small house. */
const TEAR = [33, 52] as const;
/** How fast that goes, and how long it takes to close again. */
const TEAR_RATE = 24, MEND_SECONDS = 0.22;
const WHEELS = [[AXLE_FRONT, -TRACK_FRONT], [AXLE_FRONT, TRACK_FRONT], [AXLE_REAR, -TRACK_REAR], [AXLE_REAR, TRACK_REAR]] as const;
/** Nothing around the circuit is taller than this. */
const TALLEST = 330;
/** With the horizon in the picture, shadows and lamps are worked out up to this far away. */
const CHARTED = 1500;
/** How far up from the horizon the sky is at its deepest, in radians. */
const ZENITH = 0.42;

export class V3Renderer {
  readonly camera = new Camera();
  private readonly gl: GL;
  private readonly grain: WebGLTexture;
  private readonly blank: WebGLTexture;
  private readonly shadow: Target;
  private readonly car: CarModel;
  private readonly scenery: SceneryRenderer;
  private readonly signs: WebGLTexture;
  private readonly signRects: SignSheet['signs'];
  private readonly worlds: Partial<Record<V3Level, World>> = {};
  private readonly built = new Set<World>();
  /** The level being driven. */
  world!: World;
  private readonly empty: WebGLVertexArrayObject;
  private readonly contact: Contact;
  readonly rubber: Rubber;
  readonly smoke: Smoke;
  readonly chips: Chips;
  /** What the cars have knocked over. */
  readonly loose: LooseThings<StaticMesh>;
  private readonly lights: Lights;
  private readonly blades: Blades;
  private readonly sky: Backdrop;
  private pixelRatio = 1;
  private readonly shadowRect = new Float32Array(4);
  private mood: Mood = moodAt(0);
  /** The car that smoke draws back from, and by how much. */
  private keep: readonly [number, number, number] = [0, 0, 0];
  private time = 0;
  /** The houses over the car, or the last there were, and how wide the picture is torn open there. */
  private roofs: Fixture[] = [];
  private tear = 0;
  /** The world whose solid things the lights know about, and the area each world last asked for. */
  private surveyed: World | null = null;
  private readonly plans = new Map<World, Rect>();
  /** Where things have been lifted out or put back since the lights last looked. */
  private disturbed: Rect | null = null;

  /** Builds the renderer and both levels in short pieces, so the page stays awake, and rehearses each. Ends on `level`. */
  static async open(canvas: HTMLCanvasElement, level: V3Level) {
    const grain = createGrain();
    await pause();
    const renderer = new V3Renderer(canvas, grain);
    await pause();
    // The title is set on the circuit whichever level comes next
    for (const each of level === 'circuit' ? ['stunt', 'circuit'] as const : ['circuit', 'stunt'] as const) {
      const world = renderer.place(each);
      await pause();
      let since = performance.now();
      for (const _ of renderer.unbuilt(world)) {
        if (performance.now() - since < 6) continue;
        await pause();
        since = performance.now();
      }
      renderer.enter(each);
      await renderer.rehearse();
    }
    return renderer;
  }

  /** Expects the typeface to be loaded: signs are painted here. Call `enter` before drawing. */
  constructor(readonly canvas: HTMLCanvasElement, grain = createGrain()) {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.grain = textureFromBytes(gl, grain.size, grain.size, grain.data, { filter: 'mipmap', wrap: 'repeat' });
    this.blank = textureFromBytes(gl, 1, 1, new Uint8Array([0, 0, 0, 0]));
    this.shadow = createShadowTarget(gl, 2048);
    this.car = new CarModel(gl);
    this.scenery = new SceneryRenderer(gl);
    const sheet = paintSigns();
    this.signs = textureFromCanvas(gl, sheet.canvas, { filter: 'mipmap' });
    this.signRects = sheet.signs;
    this.contact = new Contact(gl);
    this.rubber = new Rubber(gl);
    this.smoke = new Smoke(gl);
    this.chips = new Chips(gl);
    this.lights = new Lights(gl);
    this.blades = new Blades(gl);
    this.sky = new Backdrop(gl);
    this.loose = new LooseThings<StaticMesh>({
      lift: (patch, prop) => { this.scenery.lift(patch, prop); this.disturb(prop); },
      replace: (patch, prop, gone) => { this.scenery.replace(patch, prop, gone); if (!gone) this.disturb(prop); },
    });
    this.empty = gl.createVertexArray()!;
  }

  private place(level: V3Level): World {
    return this.worlds[level] ??= level === 'circuit' ? new CapoWorld(this.gl, this.signRects) : new StuntWorld(this.gl, this.signRects);
  }

  /** The building steps a level still has to go through. */
  private unbuilt(world: World) {
    if (this.built.has(world)) return [];
    this.built.add(world);
    return world.build?.() ?? [];
  }

  /** Moves to a level, building it the first time. */
  enter(level: V3Level) {
    const world = this.place(level);
    for (const _ of this.unbuilt(world));
    if (world !== this.world) {
      this.loose.reset();
      this.disturbed = null;
      this.world = world;
      // Now, and not with the next frame: the race may go on in another look
      this.loose.watch(world.patches);
      this.surveyed = null;
      this.rubber.wear(world.line ?? []);
    }
    return world;
  }

  private disturb({ x, y, half }: LooseProp) {
    const reach = half[0] + half[1] + 8, d = this.disturbed ??= { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    [d.left, d.right] = [Math.min(d.left, x - reach), Math.max(d.right, x + reach)];
    [d.top, d.bottom] = [Math.min(d.top, y - reach), Math.max(d.bottom, y + reach)];
  }

  /** Draws one of everything at stamp size: shaders are compiled now and not in the middle of a lap. */
  private async rehearse() {
    const programs = [this.car, this.scenery, this.contact, this.rubber, this.smoke, this.chips, this.lights, this.blades, this.sky].flatMap((part) => part.allPrograms);
    programs.push(...this.world.programs ?? []);
    while (!programs.every((program) => program.ready)) await pause(8);
    const pose: CarPose = {
      x: 0, y: 0, z: 0, angle: 0, roll: 0, pitch: 0, heave: 0, lie: { pitch: 0, roll: 0 }, ride: [0, 0, 0, 0], steer: 0, spinFront: 0, spinRear: 0,
      blur: 0, brake: 0, flame: 0, lamps: 1, color: '#ef4444', initials: 'V3',
    };
    this.resize(64, 64, 1);
    for (const night of [0, 1]) {
      this.smoke.puff({ x: 0, y: 0, vx: 0, vy: 0, dense: 1, late: 0 });
      this.smoke.step();
      this.chips.add({ x: 0, y: 0, ink: [1, 1, 1] });
      this.render({
        time: 0, night, cheer: 0, camera: { x: 0, y: 0, tilt: 0.55, zoom: 1 }, cars: [pose, { ...pose, x: 40, ghost: 0.5 }], focus: { x: 0, y: 0 },
        lights: [{ x: 0, y: 0, reach: 200, height: 7, color: [1, 1, 1], angle: 0, spread: 0.4, blocked: true }],
      });
      await pause();
    }
    this.smoke.clear();
    this.chips.clear();
    // Nobody should see the practice run: a new size wipes the canvas
    this.resize(1, 1, 1);
  }

  /** Where a parked racer is by now, if somebody ran into it. */
  private shoved(car: CarPose, alpha: number): CarPose {
    const piece = this.loose.pieces.find(({ prop }) => prop.kind === 'heavy' && prop.x === car.x && prop.y === car.y);
    if (!piece) return car;
    const { x, y, angle, lean, towards } = piece.stance(alpha);
    return { ...car, x, y, angle, pitch: -lean * Math.cos(towards - angle), roll: lean * Math.sin(towards - angle) };
  }

  resize(width: number, height: number, pixelRatio: number) {
    this.pixelRatio = pixelRatio;
    this.canvas.width = Math.round(width * pixelRatio);
    this.canvas.height = Math.round(height * pixelRatio);
    this.camera.width = width;
    this.camera.height = height;
  }

  render(frame: SceneFrame) {
    const { gl, camera } = this;
    const since = Math.min(0.1, Math.max(0, frame.time - this.time));
    this.time = frame.time;
    this.mood = moodAt(frame.night);
    this.keep = frame.focus ? [frame.focus.x, frame.focus.y, 26] : [0, 0, 0];
    const { world } = this;
    camera.set(frame.camera, camera.width, camera.height, world.sight);
    const seen = camera.visibleRect(0);
    const plan = world.prepare(seen, frame.cars, frame.time) ?? (this.surveyed === world ? null : this.plans.get(world));
    const solids = world.solids ?? world.patches;
    if (plan) {
      this.lights.survey(solids, plan);
      this.surveyed = world;
      this.plans.set(world, plan);
      this.disturbed = null;
    } else if (this.disturbed && this.mood.night > 0.02) {
      this.lights.survey(solids, this.plans.get(world)!, this.disturbed);
      this.disturbed = null;
    }
    this.loose.watch(world.patches);
    this.loose.tidy(seen);
    const roofs = frame.focus && !world.open ? this.loose.roofs(frame.focus.x, frame.focus.y, camera.eye) : [];
    if (roofs.length) {
      const [wide, deep] = roofs[0].half;
      this.tear += (Math.min(TEAR[1], Math.max(TEAR[0], (wide + deep) * 0.66)) - this.tear) * (1 - Math.exp(-since * TEAR_RATE));
      this.roofs = roofs;
    } else {
      this.tear = world.open ? 0 : Math.max(0, this.tear - (since / MEND_SECONDS) * TEAR[1]);
      if (this.tear === 0) this.roofs = roofs;
    }
    const shaded = frame.near ?? (camera.sky ? camera.within(CHARTED) : seen);
    this.placeShadow(shaded);
    const near = (car: CarPose) => car.x > seen.left - 60 && car.x < seen.right + 60 && car.y > seen.top - 60 && car.y < seen.bottom + 60;
    const cars: CarPose[] = frame.cars.map((car) => ({ ...car, aloft: this.aloft(car) }));
    if (world.parked) cars.push(...world.parked.map((car) => this.shoved(car, frame.alpha ?? 1)).filter(near));
    const grainScale = this.grainScale(camera.scale);
    const uniforms = (program: Program) => this.sceneUniforms(program);
    const shadowUniforms = (program: Program) => this.shadowUniforms(program);
    const stage = { time: frame.time, cheer: frame.cheer, night: this.mood.night, start: frame.start ?? 0, grainScale, fade: frame.focus && !world.open ? [frame.focus.x, frame.focus.y, 58] : [0, 0, -1], roofs: this.roofs, tear: this.tear, screen: 6 * this.pixelRatio };

    // Shadows. The map is laid out in world directions, which mirrors nothing,
    // so faces keep their usual winding there
    this.bind(0, this.grain);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.framebuffer);
    gl.viewport(0, 0, this.shadow.width, this.shadow.height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const alpha = frame.alpha ?? 1;
    const knocked = { pieces: this.loose.pieces, alpha };
    this.scenery.drawShadow(world.patches, knocked, this.shadowReach(shaded), camera.eye, stage, shadowUniforms);
    this.car.drawShadow(cars, shadowUniforms);

    this.lights.gather([...(frame.lights ?? []), ...(world.movingLights?.(frame.time, this.mood.night, frame.start ?? 0) ?? []), ...(this.mood.night > 0.05 ? this.standing(world.lamps).map((l) => ({ ...l, color: dimmed(l.color, this.mood.night) })) : [])], shaded);
    this.smoke.gather(camera, alpha, uniforms);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.bind(1, this.shadow.texture);
    this.bind(2, this.lights.on ? this.lights.texture : this.blank);
    this.bind(3, this.signs);

    // Solid things first, so the ground is only shaded where it shows.
    // World y runs down the screen, so front faces come out clockwise
    gl.frontFace(gl.CW);
    if (camera.low) {
      // On the title nothing comes before the car. But a cloud is only one sheet, and it would cut through the wing: so the car is brought forward
      gl.depthRange(0, 0.1);
      this.car.draw(frame.cars, uniforms);
      gl.depthRange(0, 1);
    }
    this.car.draw(camera.low ? cars.slice(frame.cars.length) : cars, uniforms);
    // Seen from below, a gull's wings need their undersides
    if (camera.low || camera.sky) gl.disable(gl.CULL_FACE);
    this.scenery.draw(world.patches, knocked, camera.visibleRect(TALLEST), stage, uniforms);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.empty);
    world.drawGround(seen, grainScale, camera.low ? null : this.smoke.texture, uniforms);
    frame.backdrop?.(uniforms);
    if (camera.sky) {
      const pixels = (camera.focal * camera.height) / 2;
      this.sky.draw(camera.width, camera.height, camera.horizon, [], frame.time, uniforms, ZENITH * pixels, (frame.camera.turned ?? 0) * pixels);
    }
    this.rubber.draw(alpha, uniforms);
    gl.bindVertexArray(this.empty);
    this.contact.draw(cars, this.roofs, Math.min(1, this.tear / TEAR[0]), (x, y) => world.height(x, y), this.mood.night, this.shear, uniforms);
    this.chips.draw(alpha, uniforms);
    this.car.drawGhosts(frame.cars, uniforms);
    gl.bindVertexArray(this.empty);
    this.smoke.draw(camera, grainScale, uniforms);
    gl.bindVertexArray(this.empty);
    if (this.mood.night >= 0.05) this.blades.draw([...(world.blades?.(frame.time) ?? []), ...cars.flatMap(headlights)], uniforms);
    gl.bindVertexArray(null);
  }

  /** How far a car is above whatever is right below it, the ground or a jump: all four wheels have to clear that, however it lies. */
  private aloft({ x, y, z, angle, lie, ghost }: CarPose) {
    if (ghost || z < 1) return 0;
    const cos = Math.cos(angle), sin = Math.sin(angle), nose = Math.sin(lie.pitch), side = Math.sin(lie.roll) * Math.cos(lie.pitch);
    const gap = z - Math.max(...WHEELS.map(([ahead, aside]) => this.world.height(x + ahead * cos - aside * sin, y + ahead * sin + aside * cos) - ahead * nose + aside * side));
    return gap < 1 ? 0 : gap;
  }

  /** The lamps that still stand: one that is knocked over goes out. */
  private standing(lamps: readonly Light[]) {
    const down = this.loose.pieces.filter(({ prop }) => putsOut(prop));
    if (down.length === 0) return lamps;
    return lamps.filter((lamp) => !down.some(({ prop }) => Math.abs(lamp.x - prop.x) < 90 && Math.abs(lamp.y - prop.y) < 90 && overlap({ ...lamp, angle: 0, half: LAMP_FOOT }, prop)));
  }

  /** Grain is printed on the world, at about the size of two screen pixels. */
  private grainScale(zoom: number) {
    const texelsPerUnit = Math.min(3, Math.max(0.8, (zoom * this.pixelRatio) / 1.9));
    return 2 ** (Math.round(Math.log2(texelsPerUnit) * 2) / 2) / 256;
  }

  private bind(unit: number, texture: WebGLTexture) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  /** Lays the shadow map over the visible ground, moving in whole texels so edges do not crawl. */
  private placeShadow(seen: Rect) {
    const size = Math.max(seen.right - seen.left, seen.bottom - seen.top) + 80;
    const step = Math.ceil(size / 128) * 128;
    const texel = step / this.shadow.width;
    const x = Math.floor(((seen.left + seen.right) / 2 - step / 2) / texel) * texel;
    const y = Math.floor(((seen.top + seen.bottom) / 2 - step / 2) / texel) * texel;
    this.shadowRect.set([x, y, 1 / step, 1 / step]);
  }

  private get shear() {
    const [x, y, z] = this.mood.sun;
    return [x / z, y / z] as const;
  }

  /** Where something could stand and still throw a shadow into the picture. */
  private shadowReach(seen: Rect): Rect {
    const [sx, sy] = this.shear;
    return {
      left: seen.left + Math.min(0, sx * TALLEST), right: seen.right + Math.max(0, sx * TALLEST),
      top: seen.top + Math.min(0, sy * TALLEST), bottom: seen.bottom + Math.max(0, sy * TALLEST),
    };
  }

  private shadowUniforms(program: Program) {
    const [sx, sy] = this.shear;
    program.f2('uShear', sx, sy).f4('uShadowRect', this.shadowRect);
  }

  private sceneUniforms(program: Program) {
    const { mood } = this;
    this.shadowUniforms(program);
    program
      .m4('uCamera', this.camera.matrix).f3('uEye', this.camera.eye).f2('uHaze', this.camera.haze, this.camera.far)
      .i('uGrain', 0).i('uShadowMap', 1).i('uLightMap', 2).f4('uLightRect', this.lights.rect).f('uLampsOn', this.lights.on ? 1 : 0)
      .f3('uSun', mood.sun).f3('uInkLit', mood.lit).f3('uInkHalf', mood.half).f3('uInkShade', mood.shade).f3('uInkShadow', mood.shadow)
      .f3('uSkyHigh', mood.skyHigh).f3('uSkyLow', mood.skyLow)
      .f('uNight', mood.night).f('uTime', this.time).f3('uKeep', this.keep).f('uPaper', this.camera.low ? PAPER / this.pixelRatio : 0)
      .f('uDeep', this.camera.low || this.camera.sky ? 1 : 0);
  }
}

/** The headlights of a car in the air. On the ground they are only seen where they fall. */
function headlights({ x, y, z, angle, lie, lamps, aloft = 0 }: CarPose): Blade[] {
  if (aloft < 3 || lamps < 0.05) return [];
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const k = lamps * Math.min(1, aloft / 26);
  return [-8, 8].map((side) => ({
    x: x + 20 * cos - side * sin, y: y + 20 * sin + side * cos, z: z + 7.5 + 20 * Math.sin(lie.pitch), angle: angle + side * 0.004,
    lands: 40 + aloft * 3.2, foot: z - aloft, root: 2.6, widen: 0.34, color: [0.34 * k, 0.27 * k, 0.14 * k],
  }));
}

const dimmed = (color: Light['color'], by: number) => [color[0] * by, color[1] * by, color[2] * by] as const;
