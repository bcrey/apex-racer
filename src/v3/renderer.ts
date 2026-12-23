// The V3 renderer: owns the WebGL context and draws one frame of the world.
import { Camera, type CameraView, type Rect } from './camera';
import { CarModel, type CarPose } from './car';
import { CapoWorld } from './capoWorld';
import { Chips } from './chips';
import { createShadowTarget, textureFromBytes, textureFromCanvas, type GL, type Program, type Target } from './gl';
import { Lights, type Light } from './lights';
import { moodAt, type Mood } from './look';
import { Rubber } from './rubber';
import { SceneryRenderer } from './scenery';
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
  /** The car nothing may hide. */
  focus?: { x: number; y: number };
  /** Lights that move: headlights, brake lights, flames. */
  lights?: Light[];
  /** How far between physics steps this frame falls, for things that fly. */
  alpha?: number;
};

/** Nothing around the circuit is taller than this. */
const TALLEST = 330;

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
  /** The level being driven. */
  world: World;
  private readonly empty: WebGLVertexArrayObject;
  readonly rubber: Rubber;
  readonly smoke: Smoke;
  readonly chips: Chips;
  private readonly lights: Lights;
  private pixelRatio = 1;
  private readonly shadowRect = new Float32Array(4);
  private mood: Mood = moodAt(0);
  private time = 0;
  /** The world whose solid things the lights know about, and the area they cover. */
  private surveyed: World | null = null;
  private plan: Rect | null = null;

  /** Expects the typeface to be loaded: signs are painted here. */
  constructor(readonly canvas: HTMLCanvasElement, level: V3Level = 'circuit') {
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    const grain = createGrain();
    this.grain = textureFromBytes(gl, grain.size, grain.size, grain.data, { filter: 'mipmap', wrap: 'repeat' });
    this.blank = textureFromBytes(gl, 1, 1, new Uint8Array([0, 0, 0, 0]));
    this.shadow = createShadowTarget(gl, 2048);
    this.car = new CarModel(gl);
    this.scenery = new SceneryRenderer(gl);
    const sheet = paintSigns();
    this.signs = textureFromCanvas(gl, sheet.canvas, { filter: 'mipmap' });
    this.signRects = sheet.signs;
    this.rubber = new Rubber(gl);
    this.smoke = new Smoke(gl);
    this.chips = new Chips(gl);
    this.lights = new Lights(gl);
    this.empty = gl.createVertexArray()!;
    this.world = this.enter(level);
  }

  /** Moves to a level, building it the first time. */
  enter(level: V3Level) {
    const world: World = this.worlds[level] ??= level === 'circuit' ? new CapoWorld(this.gl, this.signRects) : new StuntWorld(this.gl, this.signRects);
    if (world !== this.world) {
      this.world = world;
      this.surveyed = null;
      this.rubber.wear(world.line ?? []);
    }
    return world;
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
    this.time = frame.time;
    this.mood = moodAt(frame.night);
    camera.set(frame.camera, camera.width, camera.height);
    const seen = camera.visibleRect(0);
    const { world } = this;
    const plan = world.prepare(seen) ?? (this.surveyed === world ? null : this.plan);
    if (plan) {
      this.lights.survey(world.patches, plan);
      this.surveyed = world;
      this.plan = plan;
    }
    this.placeShadow(seen);
    const near = (car: CarPose) => car.x > seen.left - 60 && car.x < seen.right + 60 && car.y > seen.top - 60 && car.y < seen.bottom + 60;
    const cars = world.parked ? [...frame.cars, ...world.parked.filter(near)] : frame.cars;
    const grainScale = this.grainScale(frame.camera.zoom);
    const uniforms = (program: Program) => this.sceneUniforms(program);
    const shadowUniforms = (program: Program) => this.shadowUniforms(program);
    const stage = { time: frame.time, cheer: frame.cheer, grainScale, fade: frame.focus ? [frame.focus.x, frame.focus.y, 46] : [0, 0, -1] };

    // Shadows. The map is laid out in world directions, which mirrors nothing,
    // so faces keep their usual winding there
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.framebuffer);
    gl.viewport(0, 0, this.shadow.width, this.shadow.height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.scenery.drawShadow(world.patches, this.shadowReach(seen), stage, shadowUniforms);
    this.car.drawShadow(cars, shadowUniforms);

    this.bind(0, this.grain);
    const alpha = frame.alpha ?? 1;
    this.lights.gather([...(frame.lights ?? []), ...(world.movingLights?.(frame.time, this.mood.night) ?? []), ...(this.mood.night > 0.05 ? world.lamps.map((l) => ({ ...l, color: dimmed(l.color, this.mood.night) })) : [])], seen);
    this.smoke.gather(camera, alpha, uniforms);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.bind(1, this.shadow.texture);
    this.bind(2, this.lights.on ? this.lights.texture : this.blank);
    this.bind(3, this.signs);

    // Solid things first, so the ground is only shaded where it shows.
    // World y runs down the screen, so front faces come out clockwise
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CW);
    this.car.draw(cars, uniforms);
    this.scenery.draw(world.patches, camera.visibleRect(TALLEST), stage, uniforms);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.empty);
    world.drawGround(seen, grainScale, this.smoke.texture, uniforms);
    this.rubber.draw(true, uniforms);
    this.chips.draw(alpha, uniforms);
    this.car.drawGhosts(frame.cars, uniforms);
    gl.bindVertexArray(this.empty);
    this.smoke.draw(camera, this.mood.sun, grainScale, frame.focus ? [frame.focus.x, frame.focus.y, 0.55] : [0, 0, 0], uniforms);
    gl.bindVertexArray(null);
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
      .m4('uCamera', this.camera.matrix).f3('uEye', this.camera.eye)
      .i('uGrain', 0).i('uShadowMap', 1).i('uLightMap', 2).f4('uLightRect', this.lights.rect).f('uLampsOn', this.lights.on ? 1 : 0)
      .f3('uSun', mood.sun).f3('uInkLit', mood.lit).f3('uInkHalf', mood.half).f3('uInkShade', mood.shade)
      .f3('uSkyHigh', mood.skyHigh).f3('uSkyLow', mood.skyLow)
      .f('uNight', mood.night).f('uTime', this.time);
  }
}

const dimmed = (color: Light['color'], by: number) => [color[0] * by, color[1] * by, color[2] * by] as const;
