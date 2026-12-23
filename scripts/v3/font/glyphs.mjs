// Apice, the lettering of V3: capitals the way a signwriter sets them out with
// a ruler and a compass. Rounds are true circles, waists sit high, the bar of
// the A sits low, and strokes end in clean cuts.
//
// Every glyph is a handful of overlapping shapes: bars, slanted strokes and
// slices of rings. Coordinates have y up, the baseline at 0 and capitals 700
// tall. build-font.mjs turns this into a font file.

export const CAP = 700;
/** Rounds and points run past the lines, or they look short beside flat letters. */
const OVER = 10;
const POINT = 16;
const MIDDLE = CAP / 2;
/** Every numeral is this wide, so a running lap time does not jitter. */
const FIGURE = 568;

// ---------------------------------------------------------------- drawing kit

const rad = (degrees) => (degrees * Math.PI) / 180;
const on = (x, y) => [x, y, true];
const off = (x, y) => [x, y, false];

function area(contour) {
  let sum = 0;
  contour.forEach(([x, y], i) => {
    const [nx, ny] = contour[(i + 1) % contour.length];
    sum += x * ny - nx * y;
  });
  return sum / 2;
}
/** TrueType fills clockwise contours; the other way round cuts a hole. */
const solid = (contour) => (area(contour) > 0 ? contour.slice().reverse() : contour);
const hole = (contour) => (area(contour) < 0 ? contour.slice().reverse() : contour);

const poly = (...points) => [solid(points.map(([x, y]) => on(x, y)))];
const bar = (x0, y0, x1, y1) => poly([x0, y0], [x1, y0], [x1, y1], [x0, y1]);

// Half-planes to trim a shape with: a point stays where a·x + b·y + c >= 0
const above = (y) => [0, 1, -y];
const below = (y) => [0, -1, y];
const rightOf = (x) => [1, 0, -x];
const leftOf = (x) => [-1, 0, x];
/** Keeps what lies to the right of someone walking from p to q. */
const beside = ([px, py], [qx, qy]) => {
  const a = qy - py, b = px - qx;
  return [a, b, -(a * px + b * py)];
};

function trim(points, planes) {
  for (const [a, b, c] of planes) {
    const kept = [];
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      const dp = a * p[0] + b * p[1] + c;
      const dq = a * q[0] + b * q[1] + c;
      if (dp >= 0) kept.push(p);
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq);
        kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    points = kept;
  }
  return points;
}

/** A straight stroke `t` thick. Its left edge lies on the line from p to q; the planes cut its ends. */
function stroke(p, q, t, ...planes) {
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const ux = (q[0] - p[0]) / length, uy = (q[1] - p[1]) / length;
  const far = 3000;
  const a = [p[0] - ux * far, p[1] - uy * far];
  const b = [q[0] + ux * far, q[1] + uy * far];
  return poly(...trim([a, b, [b[0] + uy * t, b[1] - ux * t], [a[0] + uy * t, a[1] - ux * t]], planes));
}
/** The same, measured from the middle of the stroke. */
const midStroke = (p, q, t, ...planes) => {
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const nx = ((q[1] - p[1]) / length) * (t / 2), ny = (-(q[0] - p[0]) / length) * (t / 2);
  return stroke([p[0] - nx, p[1] - ny], [q[0] - nx, q[1] - ny], t, ...planes);
};
const cutBar = (x0, y0, x1, y1, ...planes) => poly(...trim([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], planes));

/** Points along an ellipse from angle a to b, in degrees anticlockwise from the right. */
function curve(cx, cy, rx, ry, a, b) {
  const steps = Math.max(1, Math.ceil(Math.abs(b - a) / 22.5 - 1e-6));
  const h = rad((b - a) / steps) / 2;
  const points = [on(cx + rx * Math.cos(rad(a)), cy + ry * Math.sin(rad(a)))];
  for (let i = 0; i < steps; i++) {
    const m = rad(a) + h * (2 * i + 1);
    points.push(off(cx + (rx * Math.cos(m)) / Math.cos(h), cy + (ry * Math.sin(m)) / Math.cos(h)));
    points.push(on(cx + rx * Math.cos(m + h), cy + ry * Math.sin(m + h)));
  }
  return points;
}
const loop = (cx, cy, rx, ry) => curve(cx, cy, rx, ry, 0, 360).slice(0, -1);

const disc = (cx, cy, r) => [solid(loop(cx, cy, r, r))];
/** A ring `tx` thick at the sides and `ty` at top and bottom. */
const ring = (cx, cy, r, tx, ty) => [solid(loop(cx, cy, r, r)), hole(loop(cx, cy, r - tx, r - ty))];

/**
 * The angle where an arc stops. A number is just that angle. Otherwise the arc
 * is cut straight, by an upright at `x`, a level at `y`, or a line through
 * `at` leaning `lean` degrees; `a` is roughly where to look for it, and where
 * to stop if that line misses the arc.
 */
function stopAngle(end, cx, cy, rx, ry) {
  if (typeof end === 'number') return end;
  const lean = rad(end.lean ?? (end.x === undefined ? 0 : 90));
  const [px, py] = end.at ?? [end.x ?? cx, end.y ?? cy];
  const miss = (a) => (cx + rx * Math.cos(rad(a)) - px) * Math.sin(lean) - (cy + ry * Math.sin(rad(a)) - py) * Math.cos(lean);
  let best = end.a, nearest = Infinity;
  for (let a = end.a - 80; a < end.a + 80; a += 0.5) {
    if (miss(a) * miss(a + 0.5) > 0) continue;
    let lo = a, hi = a + 0.5;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (miss(lo) * miss(mid) <= 0) hi = mid;
      else lo = mid;
    }
    if (Math.abs(lo - end.a) < nearest) {
      best = lo;
      nearest = Math.abs(lo - end.a);
    }
  }
  return best;
}

/** How thick a ring is at an angle (radians), so a straight stroke can leave it without a step. */
const ringWeight = (r, tx, ty, angle) => r - 1 / Math.hypot(Math.cos(angle) / (r - tx), Math.sin(angle) / (r - ty));

/** Part of a ring, anticlockwise from one stop to the other. */
function arc(cx, cy, r, tx, ty, from, to) {
  const ri = [r - tx, r - ty];
  return [solid([
    ...curve(cx, cy, r, r, stopAngle(from, cx, cy, r, r), stopAngle(to, cx, cy, r, r)),
    ...curve(cx, cy, ...ri, stopAngle(to, cx, cy, ...ri), stopAngle(from, cx, cy, ...ri)),
  ])];
}

const move = (contours, dx, dy = 0) => contours.map((c) => c.map(([x, y, o]) => [x + dx, y + dy, o]));
/** Half a turn about a point: a 6 becomes a 9, a W an M. */
const turn = (contours, cx, cy) => contours.map((c) => c.map(([x, y, o]) => [2 * cx - x, 2 * cy - y, o]));
const mirror = (contours, cx) => contours.map((c) => c.map(([x, y, o]) => [2 * cx - x, y, o]).reverse());

/** Two strokes meeting in a point, given clockwise by their outer edges. */
const peak = (a, tip, b, t, ...planes) => [
  ...stroke(a, tip, t, beside(tip, b), ...planes),
  ...stroke(tip, b, t, beside(a, tip), ...planes),
];

/** How wide a slanted stroke is measured along the line of writing. */
function footprint(run, rise, t) {
  let w = t;
  for (let i = 0; i < 20; i++) w = t * Math.hypot(1, (run - w) / rise);
  return w;
}

// ------------------------------------------------------------------- alphabet

/**
 * Draws the alphabet for one weight: `stem` is the width of uprights, `level`
 * of horizontals, `slant` of diagonals. `small` thins the strokes where two
 * bowls share one height. `side` is the space beside uprights, rounds, open
 * sides and slants.
 */
export function drawAlphabet({ stem: V, level: H, slant: D, small, side }) {
  const glyphs = [];
  const add = (chars, left, width, right, ...parts) =>
    glyphs.push({ chars, advance: left + width + right, contours: move(parts.flat(), left) });
  const { upright: I, round: O, open: E, lean: A } = side;
  const waist = 394;
  const top = CAP;

  // Ruler letters
  const stem = bar(0, 0, V, top);
  const tee = (w, foot) => [...bar(0, top - H, w, top), ...bar((w - V) / 2, foot, (w + V) / 2, top)];
  add('Ii', I, V, I, stem);
  add('Ee', I, 408, E, stem, bar(0, top - H, 398, top), bar(0, waist - H / 2, 356, waist + H / 2), bar(0, 0, 408, H));
  add('Ff', I, 394, E - 8, stem, bar(0, top - H, 394, top), bar(0, waist - H / 2, 348, waist + H / 2));
  add('Ll', I, 380, E - 8, stem, bar(0, 0, 380, H));
  add('Hh', I, 600, I, stem, bar(600 - V, 0, 600, top), bar(0, waist - H / 2, 600, waist + H / 2));
  add('Tt', E - 14, 536, E - 14, tee(536, 0));

  // Compass letters: one circle, opened four ways
  const R = MIDDLE + OVER;
  const C = (V + H) / 2 + 2;
  const mouth = R + 206;
  add('Oo', O, R * 2, O, ring(R, MIDDLE, R, C, H));
  add('Cc', O, mouth, E - 6, arc(R, MIDDLE, R, C, H, { x: mouth, a: 50 }, { x: mouth, a: 310 }));
  add('Gg', O, R * 2, O + 16,
    arc(R, MIDDLE, R, C, H, { x: mouth, a: 50 }, { y: MIDDLE + 14, a: 360 }),
    bar(R + 24, MIDDLE + 14 - H, R * 2 - C / 2, MIDDLE + 14));
  const tailFrom = [R + 66, 262], tailTo = [R * 2 + 34, -20];
  add('Qq', O, R * 2 + 24, O,
    ring(R, MIDDLE, R, C, H),
    midStroke(tailFrom, tailTo, D, above(-OVER), beside([tailFrom[0] - 282, tailFrom[1] - 320], [tailFrom[0] + 282, tailFrom[1] + 320])));

  // Bowls hung on an upright
  const bowl = (y0, y1, reach, k = 1) => {
    const r = (y1 - y0) / 2, h = H * k;
    return [
      ...bar(0, y0, reach - r, y0 + h), ...bar(0, y1 - h, reach - r, y1),
      ...arc(reach - r, y0 + r, r, V * (1 + k) / 2, h, -90, 90),
    ];
  };
  const thin = (H * small) / 2;
  add('Dd', I, 602, O, stem, bowl(0, top, 602));
  add('Pp', I, 450, O - 4, stem, bowl(266, top, 450));
  add('Bb', I, 482, O + 2, stem, bowl(waist - thin, top, 438, small), bowl(0, waist + thin, 482, small));
  add('Rr', I, 512, A + 4, stem, bowl(280, top, 454),
    stroke([V + 62 + D, 330], [512, 0], D, above(0), below(330)));
  add('Uu', I - 6, 588, I - 6, arc(294, 284, 294, V, H, 180, 360), bar(0, 284, V, top), bar(588 - V, 284, 588, top));
  add('Jj', E - 16, 372, I - 6, arc(148, 214, 224, V, H, { x: 0, a: 220 }, 360), bar(372 - V, 214, 372, top));

  // Slanted letters
  const ay = (w) => {
    const [a, tip, b] = [[0, 0], [w / 2, top + POINT], [w, 0]];
    return [...peak(a, tip, b, D, above(0)), ...cutBar(0, 116, w, 116 + H, beside(a, tip), beside(tip, b))];
  };
  const vee = (w) => peak([w, top], [w / 2, -POINT], [0, top], D, below(top));
  /** W: outer strokes from the top corners to feet at `x`, inner ones up to a middle point. */
  const double = (w, x, rise, drop = POINT, cut = []) => {
    const foot = [x, -drop], crown = [w / 2, rise];
    // Lean the inner stroke so its far edge passes exactly through the crown
    const reach = Math.hypot(crown[0] - foot[0], crown[1] - foot[1]);
    const angle = Math.atan2(crown[1] - foot[1], crown[0] - foot[0]) - Math.asin(D / reach);
    const up = [foot[0] + Math.cos(angle) * 100, foot[1] + Math.sin(angle) * 100];
    const half = [
      ...stroke(foot, [0, top], D, below(top), beside(up, foot), ...cut),
      ...stroke(up, foot, D, beside(foot, [0, top]), leftOf(w / 2), ...cut),
    ];
    return [...half, ...mirror(half, w / 2)];
  };
  add('Aa', A, 684, A, ay(684));
  add('Vv', A, 672, A, vee(672));
  add('Ww', A, 978, A, double(978, 262, top + POINT));
  // An M is a W upside down with steeper sides and its points cut flat
  add('Mm', I - 26, 838, I - 26, turn(double(838, 122, top + POINT, 34, [above(0)]), 419, MIDDLE));
  const across = (w, t = D) => {
    const f = footprint(w, top, t);
    return stroke([0, 0], [w - f, top], t, above(0), below(top));
  };
  add('Nn', I, 632, I, stem, bar(632 - V, 0, 632, top), mirror(across(632), 316));
  add('Xx', A + 4, 628, A + 4, across(628), mirror(across(628), 314));
  add('Zz', E - 6, 520, E - 6, bar(0, top - H, 520, top), bar(0, 0, 520, H), across(520));
  const fork = 286;
  const arm = stroke([318 - V / 2, fork], [0, top], D, below(top), beside([636, top], [318 + V / 2, fork]), above(fork - 60));
  add('Yy', A, 636, A, bar(318 - V / 2, 0, 318 + V / 2, fork + 40), arm, mirror(arm, 318));
  const armFoot = [V, 340], armHead = [598 - footprint(598 - V, top - 340, D), top];
  add('Kk', I, 622, A, stem,
    stroke(armFoot, armHead, D, below(top), rightOf(V / 2)),
    stroke([622 - 508, 700], [622, 0], D, above(0), beside(armFoot, armHead)));

  // S: two compass circles touching, the lower one larger and set a little
  // to the left, so the spine runs downhill
  const v = V * (1 + small) / 2, h = H * small;
  const total = (top + OVER * 2 + h) / 2;
  const r1 = total * 0.475, r2 = total - r1;
  const y1 = top + OVER - r1, y2 = r2 - OVER;
  {
    const wide = 1.1;
    const shift = 30;
    const gap = r1 + r2 - h;
    const dy = Math.sqrt(gap * gap - shift * shift);
    const lift = (top + OVER * 2 - r1 - r2 - dy) / 2;
    const c1 = [r2 + shift, top + OVER - lift - r1], c2 = [r2, -OVER + lift + r2];
    const spine = (Math.atan2(c2[1] - c1[1], c2[0] - c1[0]) * 180) / Math.PI + 360;
    const s = [
      ...arc(c1[0], c1[1], r1, v / wide, h, { at: [c1[0] + 20, c1[1] + 6], lean: 20, a: 20 }, spine),
      ...arc(c2[0], c2[1], r2, v / wide, h, { at: [c2[0] - 20, c2[1] - 6], lean: 200, a: 200 }, spine + 180),
    ];
    add('Ss', E - 8, (r2 * 2 + 4) * wide, E - 8, s.map((c) => c.map(([x, y, o]) => [x * wide, y, o])));
  }

  const figure = (char, width, ...parts) => {
    glyphs.push({ chars: char, advance: FIGURE, contours: move(parts.flat(), (FIGURE - width) / 2) });
  };
  const track = (w) => {
    const r = w / 2;
    const lap = (rx, ry) => [...curve(r, top + OVER - r, rx, ry, 0, 180), ...curve(r, r - OVER, rx, ry, 180, 360)];
    return [solid(lap(r, r)), hole(lap(r - C, r - H))];
  };
  figure('0', 496, track(496));
  figure('1', 322, bar(138, 0, 138 + V, top), stroke([0, 520], [138 + V, 520 + (138 + V) * 0.78], D * 0.96, below(top), rightOf(0), leftOf(138 + V)));
  figure('8', r2 * 2, ring(r2, y1, r1, v * 0.94, h), ring(r2, y2, r2, v * 0.98, h));

  const B = 238;
  const base = [B, B - OVER];
  const six = () => {
    const tip = [262, top];
    const reach = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
    const angle = Math.atan2(tip[1] - base[1], tip[0] - base[0]) + Math.acos(B / reach);
    const touch = [base[0] + Math.cos(angle) * B, base[1] + Math.sin(angle) * B];
    return [...ring(...base, B, C, H), ...stroke(touch, tip, ringWeight(B, C, H, angle), below(top), beside(base, touch))];
  };
  figure('6', B * 2, six());
  figure('9', B * 2, turn(six(), B, MIDDLE));
  figure('7', 456, bar(0, top - H, 456, top), stroke([96, 0], [456 - footprint(360, top, D), top], D, above(0), below(top)));
  figure('4', 528,
    bar(306, 0, 306 + V, top),
    cutBar(0, 132, 528, 132 + H, beside([0, 132], [300, top])),
    stroke([0, 132], [300, top], D, above(132), below(top), leftOf(306 + V)));
  {
    // The neck of a 2 leaves the circle in a straight line for the corner
    const c = [B - 4, top + OVER - B], corner = [D * 0.62, H * 0.3];
    const t = (C + H) / 2, r = B - t / 2;
    const angle = Math.atan2(corner[1] - c[1], corner[0] - c[0]) + Math.acos(r / Math.hypot(corner[0] - c[0], corner[1] - c[1]));
    const touch = [c[0] + Math.cos(angle) * r, c[1] + Math.sin(angle) * r];
    figure('2', 468,
      arc(...c, B, t, t, (angle * 180) / Math.PI, 170),
      midStroke(touch, corner, t, above(0), rightOf(0), beside(c, touch)),
      bar(0, 0, 468, H));
  }
  // The flat-topped 3 cannot be taken for an 8 at speed
  const shelf = B * 2 - OVER - H;
  figure('3', 462,
    bar(20, top - H, 436, top),
    stroke([436, top], [204, 372], D, below(top), above(shelf)),
    bar(150, shelf, 224, shelf + H * 0.5),
    arc(224, B - OVER, B, C, H, 200, 450));
  // The bowl of the 5 starts exactly where its upright stops
  const b5 = 228, lip = 336;
  const x5 = 42 + Math.sqrt(b5 ** 2 - (lip - b5 + OVER) ** 2);
  figure('5', x5 + b5,
    bar(62, top - H, x5 + 198, top),
    stroke([42, lip], [62, top], V * 0.94, below(top), above(lip)),
    arc(x5, b5 - OVER, b5, C, H, 200, { y: lip, a: 512 }));

  // Points and signs. Dashes, arrows and sums centre on the capitals.
  const dot = V * 0.56;
  const tail = (x, y) => poly([x + 44, y], [x + 44 + V, y], [x + V * 0.62, y - 262], [x, y - 262]);
  const nail = (x, foot) => poly([x, top], [x + V, top], [x + V * 0.82, foot], [x + V * 0.18, foot]);
  add('.', I - 14, dot * 2, I - 14, disc(dot, dot - 4, dot));
  add(':', I - 14, dot * 2, I - 14, disc(dot, 176, dot), disc(dot, top - 176, dot));
  add('·', I - 14, dot * 2, I - 14, disc(dot, MIDDLE, dot));
  add(',', I - 40, V + 44, I - 14, tail(0, V));
  add(';', I - 40, V + 44, I - 14, tail(0, V), disc(44 + dot, top - 176, dot));
  add("'’‘", I - 40, V + 44, I - 40, tail(0, top));
  add('"“”', I - 16, V * 2 + 62, I - 16, nail(0, top - 262), nail(V + 62, top - 262));
  add('!', I, V, I, nail(0, 226), disc(V / 2, dot - 4, dot));
  add('?', E - 6, 426, E,
    arc(213, top + OVER - 214, 214, C, H, 270, 528),
    bar(213 - V / 2, 224, 213 + V / 2, top + OVER - 428 + H), disc(213, dot - 4, dot));
  const dash = (chars, w) => add(chars, I - 10, w, I - 10, bar(0, MIDDLE - H / 2, w, MIDDLE + H / 2));
  dash('-', 226);
  dash('–', 430);
  dash('—', 780);
  const minus = bar(0, MIDDLE - H / 2, 412, MIDDLE + H / 2);
  figure('−', 412, minus);
  figure('+', 412, minus, bar(206 - H / 2, MIDDLE - 206, 206 + H / 2, MIDDLE + 206));
  const cross = midStroke([0, MIDDLE - 206], [412, MIDDLE + 206], H, above(MIDDLE - 176), below(MIDDLE + 176));
  figure('×', 412, cross, mirror(cross, 206));
  add('/', A + 10, 336, A + 10, across(336));
  const bow = arc(660, MIDDLE, 660, V * 0.74, V * 0.74, { y: top + 44, a: 144 }, { y: -44, a: 216 });
  add('(', I - 14, 230, E - 14, bow);
  add(')', E - 14, 230, I - 14, mirror(bow, 115));
  add('%', O + 6, 716, O + 6, ring(146, top - 146, 146, v * 0.74, h * 0.74), ring(570, 146, 146, v * 0.74, h * 0.74),
    move(across(420, D * 0.86), 148));
  const rail = stroke([60, 0], [172, top], V * 0.72, above(0), below(top));
  add('#', E, 600, E, rail, move(rail, 246), bar(12, 176, 560, 176 + H * 0.8), bar(40, 430, 588, 430 + H * 0.8));
  const spoke = (lean) => {
    const [x, y] = [Math.cos(rad(lean)), Math.sin(rad(lean))];
    const t = H * 0.76, c = [186, 514];
    const from = [c[0] - y * (t / 2), c[1] + x * (t / 2)];
    return stroke(from, [from[0] + x, from[1] + y], t, [x, y, 186 - x * c[0] - y * c[1]], [-x, -y, 186 + x * c[0] + y * c[1]]);
  };
  add('*', E - 8, 372, E - 8, spoke(90), spoke(30), spoke(150));
  add('°', O, 250, O, ring(125, top + OVER - 125, 125, v * 0.62, h * 0.62));
  {
    // The lower bowl of the ampersand runs straight on into its arm
    const bowl = [226, 224 - OVER], leave = 320;
    const [x, y] = [Math.cos(rad(leave)), Math.sin(rad(leave))];
    const t = ringWeight(224, v, h, rad(leave));
    const from = [bowl[0] + x * (224 - t), bowl[1] + y * (224 - t)];
    add('&', O, 640, A + 16,
      ring(262, y1 + 14, r1 - 14, v, h),
      arc(...bowl, 224, v, h, 100, { at: bowl, lean: leave + 4, a: leave + 4 }),
      stroke(from, [from[0] - y, from[1] + x], t, below(336), beside(from, bowl)),
      stroke([112, 470], [640, -6], D, above(0), rightOf(140)));
  }
  add('▲', E, 500, E, poly([0, 126], [250, 574], [500, 126]));
  add('▼', E, 500, E, poly([0, 574], [250, 126], [500, 574]));
  const arrow = [...bar(0, MIDDLE - H / 2, 420, MIDDLE + H / 2), ...poly([340, 126], [650, MIDDLE], [340, 574])];
  add('→', E, 650, E, arrow);
  add('←', E, 650, E, mirror(arrow, 325));
  add(' \u00a0', 0, 262, 0);

  // Accented capitals keep the spacing of the plain letter
  const grave = poly([-158, 910], [6, 910], [80, 764], [-24, 764]);
  for (const [chars, base, right] of [['Àà', 'A'], ['Áá', 'A', 1], ['Èè', 'E'], ['Éé', 'E', 1], ['Ìì', 'I'], ['Íí', 'I', 1], ['Òò', 'O'], ['Óó', 'O', 1], ['Ùù', 'U'], ['Úú', 'U', 1]]) {
    const letter = glyphs.find((g) => g.chars[0] === base);
    const mark = move(right ? mirror(grave, 0) : grave, letter.advance / 2);
    glyphs.push({ chars, base, advance: letter.advance, contours: [...letter.contours, ...mark] });
  }
  return { glyphs, kerning: kernPairs(glyphs) };
}

/** Pairs that leave a hole between them, or collide: left letters, right letters, how far to move. */
const KERNING = [
  ['A', 'T', -64], ['A', 'V', -60], ['A', 'W', -46], ['A', 'Y', -66], ['A', 'CGOQ', -22], ['A', 'U', -10],
  ['T', 'A', -64], ['T', 'CGOQ', -24], ['T', 'J', -56], ['T', '.,', -70], ['T', '-–—', -46],
  ['V', 'A', -60], ['V', 'CGOQ', -20], ['V', 'J', -50], ['V', '.,', -88],
  ['W', 'A', -46], ['W', 'CGOQ', -14], ['W', 'J', -36], ['W', '.,', -60],
  ['Y', 'A', -66], ['Y', 'CGOQ', -34], ['Y', 'J', -60], ['Y', '.,', -90], ['Y', '-–—', -50],
  ['L', 'T', -70], ['L', 'V', -64], ['L', 'W', -48], ['L', 'Y', -74], ['L', 'CGOQ', -28], ['L', 'U', -12], ['L', "'\"", -84],
  ['F', 'A', -50], ['F', 'J', -56], ['F', '.,', -86], ['F', 'CGOQ', -10],
  ['P', 'A', -62], ['P', 'J', -58], ['P', '.,', -96],
  ['R', 'T', -16], ['R', 'V', -20], ['R', 'W', -14], ['R', 'Y', -24], ['R', 'CGOQ', -14],
  ['K', 'CGOQ', -34], ['K', 'U', -8], ['X', 'CGOQ', -30], ['Z', 'CGOQ', -14],
  ['DO', 'A', -22], ['DOQ', 'T', -22], ['DOQ', 'V', -20], ['DOQ', 'W', -12], ['DO', 'X', -26], ['DOQ', 'Y', -32], ['DO', 'Z', -14], ['DO', '.,', -28],
  ['G', 'T', -12], ['G', 'V', -14], ['G', 'Y', -20], ['C', 'O', -6], ['C', 'A', 12],
  // The tail of the Q slips under a U, but not under a letter with a foot there
  ['Q', 'BDEFHIKLMNPR', 40], ['Q', 'AXZ', 90], ['Q', '2.,', 56],
  ['B', 'V', -12], ['B', 'Y', -18], ['B', 'T', -8], ['JU', 'A', -12], ["'", 'A', -70], ["'", 'CGOQ', -20],
];

function kernPairs(glyphs) {
  // An accented letter is kerned like the letter under the accent
  const family = (char) => glyphs.filter((g) => g.chars.includes(char) || g.base === char).map((g) => g.chars[0]);
  const pairs = new Map();
  for (const [lefts, rights, amount] of KERNING) {
    for (const l of lefts) for (const r of rights) {
      for (const a of family(l)) for (const b of family(r)) pairs.set(a + b, [a, b, amount]);
    }
  }
  return [...pairs.values()];
}
