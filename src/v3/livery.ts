// Paints the car. The drawings below are laid onto the bodywork like decals:
// one seen from above, one from the side, one each for nose and tail. They
// hold masks, not colours, so one sheet serves every driver's livery.
//
// Sheet 1: red = band colour, green = black (rubber, vents, shut lines), blue = glass.
// Sheet 2: red = headlamp, green = tail lamp, blue = cream.

export const SHEET_SIZE = 1024;
/** Sheet pixels per world unit. */
export const SHEET_SCALE = 18;
/** Where each view starts on the sheet, and the car coordinate at its corner. */
export const SHEET_TOP = { x: 0, y: 0, left: -26, top: -14 };
export const SHEET_SIDE = { x: 0, y: 512, left: -26, top: 17 };
export const SHEET_NOSE = { x: 0, y: 824, left: -14, top: 11 };
export const SHEET_TAIL = { x: 512, y: 824, left: -14, top: 11 };

type Ctx = CanvasRenderingContext2D;
type Mask = 'band' | 'ink' | 'glass' | 'lamp' | 'tail' | 'cream' | 'clear';

function createSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_SIZE;
  canvas.height = SHEET_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, SHEET_SIZE, SHEET_SIZE);
  return { canvas, ctx };
}

/** Draws the same shape on both sheets, so a later mask replaces an earlier one. */
class Painter {
  private readonly one: Ctx;
  private readonly two: Ctx;

  constructor(one: Ctx, two: Ctx) {
    this.one = one;
    this.two = two;
  }

  /** Switches to a view: car coordinates in, sheet pixels out. */
  view(sheet: typeof SHEET_TOP, flipVertical: boolean, width: number, height: number) {
    for (const ctx of [this.one, this.two]) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(sheet.x, sheet.y, width, height);
      ctx.clip();
      const s = SHEET_SCALE;
      ctx.setTransform(s, 0, 0, flipVertical ? -s : s, sheet.x - sheet.left * s, flipVertical ? sheet.y + sheet.top * s : sheet.y - sheet.top * s);
    }
  }

  private inks(mask: Mask): [string, string] {
    switch (mask) {
      case 'band': return ['#f00', '#000'];
      case 'ink': return ['#0f0', '#000'];
      case 'glass': return ['#00f', '#000'];
      case 'lamp': return ['#000', '#f00'];
      case 'tail': return ['#000', '#0f0'];
      case 'cream': return ['#000', '#00f'];
      default: return ['#000', '#000'];
    }
  }

  fill(mask: Mask, draw: (ctx: Ctx) => void) {
    const inks = this.inks(mask);
    [this.one, this.two].forEach((ctx, i) => {
      ctx.fillStyle = inks[i];
      ctx.beginPath();
      draw(ctx);
      ctx.fill();
    });
  }

  line(mask: Mask, width: number, draw: (ctx: Ctx) => void) {
    const inks = this.inks(mask);
    [this.one, this.two].forEach((ctx, i) => {
      ctx.strokeStyle = inks[i];
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      draw(ctx);
      ctx.stroke();
    });
  }

  /** The same drawing on both sides of the car's centre line. */
  both(draw: (side: 1 | -1) => void) {
    draw(1);
    draw(-1);
  }
}

const wrap = (y: number) => 0.058 * y * y;

/** A curve across the car that follows the wrap of the windscreen. */
function across(ctx: Ctx, x: number, half: number, start: boolean, reverse = false, bow = 1) {
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const y = (reverse ? 1 : -1) * half * (1 - (2 * i) / steps) * -1;
    const px = x - wrap(y) * bow;
    if (i === 0 && start) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
}

function paintTop(p: Painter) {
  p.view(SHEET_TOP, false, 936, 504);

  // The band: an arrowhead at the nose that widens towards the tail
  p.fill('band', (c) => {
    c.moveTo(25, -1.2);
    c.lineTo(10, -3.5);
    c.lineTo(-26, -5.6);
    c.lineTo(-26, 5.6);
    c.lineTo(10, 3.5);
    c.lineTo(25, 1.2);
  });
  p.both((s) => p.line('band', 0.5, (c) => {
    c.moveTo(24, s * 2.5);
    c.lineTo(10, s * 4.7);
    c.lineTo(-26, s * 6.9);
  }));

  // Shut lines: bonnet, doors, engine cover
  p.line('ink', 0.17, (c) => {
    c.moveTo(20.2, -5.4); c.lineTo(11.0, -6.6);
    c.moveTo(20.2, 5.4); c.lineTo(11.0, 6.6);
    c.moveTo(20.2, -5.4); c.quadraticCurveTo(21.2, 0, 20.2, 5.4);
    c.moveTo(-19.0, -7.4); c.lineTo(-19.0, 7.4);
  });
  // Radiator outlets on the bonnet
  p.both((s) => p.fill('ink', (c) => {
    c.moveTo(17.6, s * 1.6); c.lineTo(14.6, s * 1.9); c.lineTo(14.2, s * 5.1); c.lineTo(17.2, s * 4.6);
  }));
  p.both((s) => p.line('cream', 0.22, (c) => {
    c.moveTo(15.9, s * 1.9); c.lineTo(15.6, s * 4.7);
  }));
  // Bonnet pins and the fuel cap
  p.both((s) => p.fill('cream', (c) => c.arc(19.3, s * 4.7, 0.34, 0, Math.PI * 2)));

  // Windscreen: a visor that wraps to the doors
  p.fill('ink', (c) => {
    across(c, 10.35, 8.5, true);
    across(c, 3.6, 6.1, false, true);
  });
  p.fill('glass', (c) => {
    across(c, 9.75, 8.0, true);
    across(c, 4.3, 5.75, false, true);
  });
  // One wiper, parked
  p.line('ink', 0.26, (c) => { c.moveTo(9.4, 1.2); c.lineTo(7.4, -4.6); });

  // Louvres down the fastback, over the engine
  p.fill('ink', (c) => {
    c.moveTo(-6.6, -5.3); c.lineTo(-17.6, -4.4); c.lineTo(-17.6, 4.4); c.lineTo(-6.6, 5.3);
  });
  for (let i = 0; i < 6; i++) {
    const x = -7.9 - i * 1.72;
    const half = 4.7 - i * 0.14;
    p.fill('clear', (c) => c.rect(x - 0.42, -half, 0.84, half * 2));
    p.fill('band', (c) => c.rect(x - 0.42, -half, 0.84, half * 2));
  }

  // A dark edge round the opening over each front wheel
  p.both((s) => p.line('ink', 0.55, (c) => c.roundRect(9.8, s > 0 ? 8.9 : -12.2, 6.8, 3.3, 1.3)));

  // Headlamps set into the front wings
  p.both((s) => {
    const almond = (c: Ctx, grow: number) => {
      c.moveTo(22.6 + grow, s * (6.7 - grow * 0.4));
      c.quadraticCurveTo(21.6, s * (10.3 + grow), 17.0 - grow, s * (10.4 + grow));
      c.quadraticCurveTo(18.0, s * (7.2 - grow), 22.6 + grow, s * (6.7 - grow * 0.4));
    };
    p.fill('ink', (c) => almond(c, 0.34));
    p.fill('lamp', (c) => almond(c, 0));
    p.line('ink', 0.2, (c) => { c.moveTo(20.3, s * 6.9); c.lineTo(19.4, s * 10.2); });
  });
  // Tail lamps wrap over the edge of the ducktail so they show from above
  p.fill('ink', (c) => c.rect(-26, -10.9, 3.9, 21.8));
  p.both((s) => p.fill('tail', (c) => c.roundRect(-26, s > 0 ? 4.6 : -10.3, 3.55, 5.7, 0.5)));
}

function paintSide(p: Painter) {
  p.view(SHEET_SIDE, true, 936, 306);
  // Band along the sill, kicking up over the rear wheel
  p.fill('band', (c) => {
    c.moveTo(25, 2.6); c.lineTo(8, 3.0); c.lineTo(-7, 3.6); c.lineTo(-7, 5.0); c.lineTo(8, 4.0); c.lineTo(25, 3.4);
  });
  // Door glass
  p.fill('ink', (c) => {
    c.moveTo(7.0, 8.9); c.lineTo(1.2, 13.4); c.lineTo(-4.6, 13.3); c.lineTo(-11.2, 9.6); c.lineTo(-10.4, 8.9);
  });
  p.fill('glass', (c) => {
    c.moveTo(5.8, 9.45); c.lineTo(0.9, 12.95); c.lineTo(-3.5, 12.95); c.lineTo(-4.1, 9.45);
  });
  p.fill('glass', (c) => {
    c.moveTo(-5.0, 9.45); c.lineTo(-4.5, 12.75); c.lineTo(-9.8, 9.6);
  });
  // Door shut lines and handle
  p.line('ink', 0.17, (c) => {
    c.moveTo(6.6, 9.0); c.lineTo(6.9, 4.6); c.quadraticCurveTo(6.6, 3.0, 5.2, 2.6);
    c.lineTo(-3.0, 2.6); c.quadraticCurveTo(-4.3, 4.5, -4.5, 9.0);
  });
  p.line('ink', 0.4, (c) => { c.moveTo(-2.9, 8.2); c.lineTo(-1.6, 8.2); });
  p.fill('ink', (c) => c.ellipse(-3.7, 6.9, 3.0, 1.35, 0, 0, Math.PI * 2));
}

function paintEnds(p: Painter) {
  p.view(SHEET_NOSE, true, 504, 198);
  p.fill('ink', (c) => c.roundRect(-6.0, 2.3, 12, 2.4, 0.9));
  p.both((s) => p.fill('lamp', (c) => c.ellipse(s * 3.3, 3.5, 1.05, 1.05, 0, 0, Math.PI * 2)));
  p.both((s) => p.fill('lamp', (c) => c.ellipse(s * 8.2, 5.6, 1.7, 0.9, s * -0.3, 0, Math.PI * 2)));

  p.view(SHEET_TAIL, true, 504, 198);
  p.fill('ink', (c) => c.roundRect(-10.4, 3.4, 20.8, 6.9, 0.8));
  p.both((s) => {
    p.fill('tail', (c) => c.arc(s * 5.6, 7.9, 1.35, 0, Math.PI * 2));
    p.fill('tail', (c) => c.arc(s * 8.7, 7.9, 1.35, 0, Math.PI * 2));
  });
}

/** Draws both sheets. */
export function paintLivery() {
  const one = createSheet();
  const two = createSheet();
  one.ctx.save();
  two.ctx.save();
  const painter = new Painter(one.ctx, two.ctx);
  paintTop(painter);
  paintSide(painter);
  paintEnds(painter);
  one.ctx.restore();
  two.ctx.restore();
  return [one.canvas, two.canvas] as const;
}
