// The V3 camera: a real perspective camera looking down at the circuit from
// the south, leaning over a little so cars, trees and stands have sides. It
// can also turn, to follow a car from behind, and lean back until the horizon
// comes into the picture.
//
// Everything the car drives on lies on the ground plane (z = 0), and the
// camera maps that plane exactly, so the tarmac edge on screen is the edge the
// physics uses. Tilt and zoom only change the angle you look from.

/** Vertical field of view. Narrow, so the world does not bulge at the edges. */
export const FOV = (26 * Math.PI) / 180;
const FOCAL = 1 / Math.tan(FOV / 2);
const NEAR = 60;
/** How far up the top of the picture looks, from straight down, before the air starts to show, and how much further until all of it does: at the horizon. */
const CLEAR = 1.3, HAZY = Math.PI / 2 - CLEAR;

export type CameraView = {
  /** Point on the ground in the middle of the screen. */
  x: number;
  y: number;
  /** Lean away from straight down, in radians. */
  tilt: number;
  /** CSS pixels per world unit at that point. */
  zoom: number;
  /** Small roll of the whole picture, in radians. */
  roll?: number;
  /** The way it faces along the ground, in radians like a car's angle. North, up the map, unless given. */
  yaw?: number;
  /** The same without ever starting over, so that the sky can turn along. */
  turned?: number;
  /** Another lens than the usual: its vertical field of view, in radians. */
  lens?: number;
  /** For a picture taken from down on the grass, looking along the ground and not down on it, and the spot that one is focused on. */
  low?: boolean;
  focus?: { x: number; y: number };
};

export type Rect = { left: number; top: number; right: number; bottom: number };

export class Camera {
  readonly matrix = new Float32Array(16);
  /** Eye position. */
  readonly eye = new Float32Array(3);
  /** Screen position (-1 to 1) to the ground plane, as a mat3 in homogeneous coordinates. */
  readonly toGround = new Float32Array(9);
  /** CSS pixels per world unit in the middle of the picture, or where it is focused. */
  scale = 1;
  focal = FOCAL;
  /** The farthest the camera sees. */
  far = 1;
  /** True when it looks along the ground and not down on it. */
  low = false;
  /** True when the horizon is in the picture, and not on the title. */
  sky = false;
  /** 0 to 1: how much what is far away fades into the air. None of it, looking down. */
  haze = 0;
  /** The way it faces along the ground. */
  private facingX = 0;
  private facingY = -1;
  private sin = 0;
  private cos = 1;
  private rollSin = 0;
  private rollCos = 1;
  width = 1;
  height = 1;

  /** `sight` is how far there is anything to see once the horizon shows. */
  set(view: CameraView, width: number, height: number, sight = 2600) {
    this.width = width;
    this.height = height;
    const focal = (this.focal = view.lens ? 1 / Math.tan(view.lens / 2) : FOCAL);
    const distance = (height * focal) / (2 * view.zoom);
    const s = (this.sin = Math.sin(view.tilt));
    const c = (this.cos = Math.cos(view.tilt));
    this.low = view.low ?? false;
    const up = view.tilt + Math.atan(1 / focal);
    this.haze = this.low ? 0 : Math.min(1, Math.max(0, (up - CLEAR) / HAZY));
    this.sky = !this.low && up + Math.abs(view.roll ?? 0) > Math.PI / 2 - 0.01;
    const hx = (this.facingX = view.yaw === undefined ? 0 : Math.cos(view.yaw));
    const hy = (this.facingY = view.yaw === undefined ? -1 : Math.sin(view.yaw));
    const rs = (this.rollSin = Math.sin(view.roll ?? 0));
    const rc = (this.rollCos = Math.cos(view.roll ?? 0));
    const eye = this.eye;
    eye[0] = view.x - hx * distance * s;
    eye[1] = view.y - hy * distance * s;
    eye[2] = distance * c;

    // Camera axes in world space: right, up the screen, into the screen.
    // World y points down the screen, so this basis is mirrored; the renderer
    // accounts for that when culling back faces.
    const rx = rc * -hy + rs * c * hx, ry = rc * hx + rs * c * hy, rz = rs * s;
    const ux = rs * hy + rc * c * hx, uy = -rs * hx + rc * c * hy, uz = rc * s;
    const dx = hx * s, dy = hy * s, dz = -c;
    const usual = distance * 3 + 1500;
    const far = (this.far = usual + (sight - usual) * this.haze);
    const near = Math.min(NEAR, eye[2] / 2);
    const a = (far + near) / (far - near);
    const b = (-2 * far * near) / (far - near);
    const fx = (focal * height) / width;
    const fy = focal;
    const m = this.matrix;
    m[0] = fx * rx; m[4] = fx * ry; m[8] = fx * rz; m[12] = -fx * (rx * eye[0] + ry * eye[1] + rz * eye[2]);
    m[1] = fy * ux; m[5] = fy * uy; m[9] = fy * uz; m[13] = -fy * (ux * eye[0] + uy * eye[1] + uz * eye[2]);
    const w = -(dx * eye[0] + dy * eye[1] + dz * eye[2]);
    m[2] = a * dx; m[6] = a * dy; m[10] = a * dz; m[14] = a * w + b;
    m[3] = dx; m[7] = dy; m[11] = dz; m[15] = w;
    this.scale = view.focus ? this.project(view.focus.x, view.focus.y, 0).scale : view.zoom;

    // The ground plane maps to the screen by the x, y and constant columns;
    // invert that to go the other way
    const [a0, a1, a2, b0, b1, b2, c0, c1, c2] = [m[0], m[1], m[3], m[4], m[5], m[7], m[12], m[13], m[15]];
    const g = this.toGround;
    g[0] = b1 * c2 - c1 * b2; g[3] = c0 * b2 - b0 * c2; g[6] = b0 * c1 - c0 * b1;
    g[1] = c1 * a2 - a1 * c2; g[4] = a0 * c2 - c0 * a2; g[7] = c0 * a1 - a0 * c1;
    g[2] = a1 * b2 - b1 * a2; g[5] = b0 * a2 - a0 * b2; g[8] = a0 * b1 - b0 * a1;
  }

  /** A direction along the ground as it runs on screen, leaving out the lean. */
  turn({ x, y }: { x: number; y: number }) {
    return { x: x * -this.facingY + y * this.facingX, y: -(x * this.facingX + y * this.facingY) };
  }

  /** Where a world point lands, in CSS pixels, and how big a unit is there. Behind the camera the size is negative, and the place means nothing. */
  project(x: number, y: number, z: number) {
    const m = this.matrix;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return {
      x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.width,
      y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.height,
      scale: (this.focal * this.height) / (2 * w),
    };
  }

  /** How high something standing at `x, y` can be before it reaches `py`, in CSS pixels from the top of the screen. */
  heightAt(x: number, y: number, py: number) {
    const m = this.matrix, k = 1 - (2 * py) / this.height;
    return (k * (m[3] * x + m[7] * y + m[15]) - (m[1] * x + m[5] * y + m[13])) / (m[9] - k * m[11]);
  }

  /** The point at height `z` seen at a place on screen (CSS pixels). At the horizon and above it, the farthest there is. */
  unproject(px: number, py: number, z = 0) {
    const nx = ((px / this.width) * 2 - 1) * (this.width / this.height) / this.focal;
    const ny = (1 - (py / this.height) * 2) / this.focal;
    // Undo the roll, then build the ray from the camera axes
    const ax = nx * this.rollCos - ny * this.rollSin;
    const ay = nx * this.rollSin + ny * this.rollCos;
    const on = ay * this.cos + this.sin;
    const dx = ax * -this.facingY + on * this.facingX;
    const dy = ax * this.facingX + on * this.facingY;
    const down = Math.max(this.cos - ay * this.sin, this.eye[2] / this.far);
    const t = (this.eye[2] - z) / down;
    return { x: this.eye[0] + dx * t, y: this.eye[1] + dy * t };
  }

  /** How far down the screen the horizon is, in CSS pixels. */
  get horizon() { return (this.height / 2) * (1 - (this.focal * this.cos) / this.sin); }

  /** Smallest world rectangle under everything up to this far away, however high up it is. */
  within(depth: number): Rect {
    const rect = { left: this.eye[0], top: this.eye[1], right: this.eye[0], bottom: this.eye[1] };
    for (const nx of [-1, 1]) for (const ny of [-1, 1]) {
      const side = (nx * this.width) / this.height / this.focal, rise = ny / this.focal;
      const ax = side * this.rollCos - rise * this.rollSin, on = (side * this.rollSin + rise * this.rollCos) * this.cos + this.sin;
      const x = this.eye[0] + (ax * -this.facingY + on * this.facingX) * depth, y = this.eye[1] + (ax * this.facingX + on * this.facingY) * depth;
      rect.left = Math.min(rect.left, x);
      rect.right = Math.max(rect.right, x);
      rect.top = Math.min(rect.top, y);
      rect.bottom = Math.max(rect.bottom, y);
    }
    return rect;
  }

  /** Smallest world rectangle holding everything visible between ground level and height `top`. */
  visibleRect(top = 0): Rect {
    if (this.sky) return this.within(this.far);
    const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    // Looking down, nothing higher up than the camera itself can be in the picture
    const high = this.low ? top : Math.min(top, this.eye[2]);
    for (const z of high > 0 ? [0, high] : [0]) {
      for (const [px, py] of [[0, 0], [this.width, 0], [0, this.height], [this.width, this.height]]) {
        const p = this.unproject(px, py, z);
        rect.left = Math.min(rect.left, p.x);
        rect.right = Math.max(rect.right, p.x);
        rect.top = Math.min(rect.top, p.y);
        rect.bottom = Math.max(rect.bottom, p.y);
      }
    }
    return rect;
  }
}
