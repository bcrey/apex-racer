// Stunt Park as a World: an endless lot, built a cell at a time as it comes
// into view.
import type { Rect } from './camera';
import type { Surface } from './effects';
import type { GL, Program } from './gl';
import { Ground } from './ground';
import type { Light } from './lights';
import type { StaticMesh } from './mesh';
import type { SignSheet } from './signs';
import type { World } from './world';

export class StuntWorld implements World {
  readonly patches: StaticMesh[] = [];
  readonly lamps: Light[] = [];
  private readonly ground: Ground;

  constructor(gl: GL, _signs: SignSheet['signs']) {
    const far = 4000;
    this.ground = new Ground(gl, [{ layer: 'land', points: [{ x: -far, y: -far }, { x: far, y: -far }, { x: far, y: far }, { x: -far, y: far }] }], { left: -500, top: -500, right: 500, bottom: 500 }, false);
  }

  prepare(): Rect | null { return null; }

  drawGround(seen: Rect, grainScale: number, smoke: WebGLTexture | null, setUniforms: (program: Program) => void) {
    this.ground.draw(seen, grainScale, smoke, setUniforms);
  }

  height() { return 0; }
  surfaceAt(): Surface { return 'road'; }
  crowd() { return 0; }
  sea() { return 0; }
}
