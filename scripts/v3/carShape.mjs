// The shape of the V3 car, written as surfaces rather than polygons.
//
// Each function returns a signed distance (negative inside). The body is cut
// from curve tables, the way a car is drawn: a side profile, a plan shape and
// a cross-section, blended together with fillets. Openings are cut out of it
// afterwards, as clean as with a knife. build-car.mjs turns all this into the
// triangles the game draws.
//
// Units are game units: the car is 48 long and sits on z = 0.
// x points out of the nose, y to the driver's right, z up.

export const AXLE_FRONT = 14.2;
export const AXLE_REAR = -13.4;
export const WHEEL_Z = 4.55;

/** Smooth minimum: joins two shapes with a fillet of size `k`. */
export const blend = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** Smooth maximum: intersects two shapes with a rounded edge of size `k`. */
export const carve = (a, b, k) => -blend(-a, -b, k);

/** A curve through control points (Catmull-Rom), held flat past the ends. */
export function curve(points) {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[p.length - 1][0]) return p[p.length - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const [x1, y1] = p[i];
    const [x2, y2] = p[i + 1];
    const [x0, y0] = p[i - 1] ?? [2 * x1 - x2, y1];
    const [x3, y3] = p[i + 2] ?? [2 * x2 - x1, y2];
    const t = (x - x1) / (x2 - x1);
    const m1 = ((y2 - y0) / (x2 - x0)) * (x2 - x1);
    const m2 = ((y3 - y1) / (x3 - x1)) * (x2 - x1);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * m2;
  };
}

const ellipsoid = (x, y, z, rx, ry, rz) => {
  const k0 = Math.hypot(x / rx, y / ry, z / rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const roundBox = (x, y, z, hx, hy, hz, r) => {
  const qx = Math.abs(x) - hx + r;
  const qy = Math.abs(y) - hy + r;
  const qz = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

// Side view: height of bonnet and engine deck along the centre line. The
// flick at the end is the ducktail.
const deckLine = curve([
  [24.5, 3.9], [23, 4.7], [20, 5.7], [15, 6.8], [10, 7.9], [5, 8.7], [0, 9.0],
  [-8, 9.2], [-14, 9.0], [-18, 9.1], [-20.5, 9.8], [-22.4, 10.8], [-23.4, 11.2],
]);
// Plan view: a pinched waist between two pairs of hips
const waistLine = curve([[24, 9.0], [19, 10.3], [14, 10.8], [7, 10.1], [1, 9.6], [-5, 10.1], [-12, 11.2], [-18, 11.4], [-23, 10.8]]);
const floorLine = curve([[24, 2.0], [19, 1.6], [-16, 1.6], [-20, 2.4], [-23.5, 4.2]]);

function hull(x, y, z) {
  const top = (z - (deckLine(x) - 0.012 * y * y)) * 0.985;
  const side = (y - (waistLine(x) - 0.045 * (z - 5.6) ** 2)) * 0.97;
  const nose = (x - (24.2 - 5.2 * (y / 11) ** 3 - 0.07 * (z - 3.6) ** 2)) * 0.9;
  const tail = -23.1 - 0.10 * (z - 6) + 0.012 * y * y - x;
  const floor = floorLine(x) - z;
  let d = carve(top, side, 3.0);
  d = carve(d, nose, 2.2);
  d = carve(d, tail, 0.7);
  return carve(d, floor, 1.0);
}

// Front wings rise above the bonnet so the driver can place the wheels; the
// rear pair are the widest, tallest part of the car
function hips(x, y, z) {
  // Drawn out into a point at the front, where the headlamps sit
  const stretch = x > 14 ? 1.0 : 1.12;
  const front = ellipsoid((x - 14.0) / stretch, y - 9.3, z - 4.5, 10.4, 3.55, 6.0);
  const rear = ellipsoid(x + 13.4, y - 9.3, z - 4.9, 11.6, 4.1, 7.1);
  return Math.min(front, rear);
}

// Greenhouse: a visor windscreen that wraps round to the doors, a small roof,
// and a long louvred fastback running down to the ducktail
function cabin(x, y, z) {
  const wrap = 0.058;
  const rake = 1.22;
  const screen = (x + rake * (z - 8.4) + wrap * y * y - 10.4) / Math.sqrt(1 + rake * rake + (2 * wrap * y) ** 2);
  const roof = z - (13.9 - 0.022 * y * y - 0.012 * (x + 0.5) ** 2);
  const side = (y - (8.9 - 0.47 * (z - 8.4) - 0.0125 * (x - 1.5) ** 2)) / 1.1;
  const back = (z - (14.0 + 0.335 * (x + 5.0) - 0.02 * y * y)) / 1.055;
  let d = carve(roof, back, 2.4);
  d = carve(d, screen, 1.0);
  d = carve(d, side, 1.5);
  return Math.max(d, 6 - z);
}

/** The proud lip round each wheel arch. */
const archLip = (x, y, z, axle, radius, outer) => {
  const r = Math.hypot(x - axle, z - WHEEL_Z);
  const ring = Math.abs(r - radius) - 0.85;
  return Math.max(carve(ring, y - outer, 0.7), 10.2 - y, 1.9 - z);
};

/** The bodywork in one piece, before anything is cut out of it. */
export function shell(x, yy, z) {
  const y = Math.abs(yy);
  let d = blend(hull(x, y, z), hips(x, y, z), 2.6);
  d = blend(d, cabin(x, y, z), 0.9);
  d = blend(d, archLip(x, y, z, AXLE_FRONT, 5.95, 12.85), 1.0);
  d = blend(d, archLip(x, y, z, AXLE_REAR, 6.05, 13.25), 1.0);
  // Keep the floor flat under the hips
  d = carve(d, floorLine(x) - z, 0.8);
  // Tail panel: slice the back off square, slightly dished
  return carve(d, -23.1 - 0.10 * (z - 6) + 0.012 * y * y - x, 0.5);
}

const ring = (u, v, ru, rv = ru, steps = 80) => Array.from({ length: steps }, (_, i) => {
  const a = (i / steps) * Math.PI * 2;
  return [u + ru * Math.cos(a), v + rv * Math.sin(a)];
});
/** A rectangle with round corners, leaning by `slant` towards +u as v goes up. */
const rounded = (u, v, hu, hv, r, slant = 0) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([su, sv], corner) => Array.from({ length: 13 }, (_, i) => {
  const a = ((corner + i / 12) * Math.PI) / 2;
  const at = sv * (hv - r) + r * Math.sin(a);
  return [u + su * (hu - r) + r * Math.cos(a) + at * slant, v + at];
}));

/**
 * What is cut out of the shell: an outline, pushed through along one axis from a
 * depth `from` to somewhere outside. Whatever the knife leaves is bare black.
 */
export const CUTS = [
  { axis: 'y', outline: ring(AXLE_FRONT, WHEEL_Z, 5.22), from: 6.9, to: 16, both: true },
  { axis: 'y', outline: ring(AXLE_REAR, WHEEL_Z, 5.32), from: 6.9, to: 16, both: true },
  // A slot in the top of the front arch: lets air out, and lets you watch the wheel steer
  { axis: 'z', outline: rounded(AXLE_FRONT - 1.0, 10.55, 3.3, 1.55, 1.2), from: 6, to: 16, both: true },
  // Air intakes behind the doors, feeding the engine
  { axis: 'y', outline: rounded(-3.9, 6.95, 2.9, 1.3, 1.15, -0.3), from: 8.4, to: 16, both: true },
  // Mouth of the nose, with a lamp at each end
  { axis: 'x', outline: rounded(0, 3.5, 5.6, 0.95, 0.7), from: 22.5, to: 28, both: false },
];

/** Distance to an outline, negative inside it. */
function insideOutline(outline, u, v) {
  let best = Infinity, inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [au, av] = outline[j], [bu, bv] = outline[i];
    const eu = bu - au, ev = bv - av, t = Math.min(1, Math.max(0, ((u - au) * eu + (v - av) * ev) / (eu * eu + ev * ev)));
    best = Math.min(best, Math.hypot(u - au - eu * t, v - av - ev * t));
    if (av > v !== bv > v && u < au + ((v - av) / ev) * eu) inside = !inside;
  }
  return inside ? -best : best;
}

/** What the knife takes away. */
export function cut(x, yy, z) {
  const y = Math.abs(yy);
  let d = Infinity;
  for (const { axis, outline, from } of CUTS) {
    const [u, v, w] = axis === 'x' ? [yy, z, x] : axis === 'y' ? [x, z, y] : [x, y, z];
    // Cheap to rule out: most of the car is nowhere near a cut
    if (from - w > d) continue;
    d = Math.min(d, Math.max(insideOutline(outline, u, v), from - w));
  }
  return d;
}

/** A sheet bent over a front tyre from one end of its arch to the other, seen from both sides. */
const guard = (y, inner, outer = 5.35, steps = 12) => Array.from({ length: steps }, (_, i) => {
  const at = (k, r) => {
    const a = (-10 + (200 * k) / steps) * (Math.PI / 180);
    return [AXLE_FRONT + r * Math.cos(a), y, WHEEL_Z + 0.15 + r * Math.sin(a)];
  };
  return [1, -1].map((way) => ({ normal: [0, way, 0], corners: [at(i, inner), at(i + 1, inner), at(i + 1, outer), at(i, outer)] }));
}).flat();

/**
 * Black sheets inside the housings, or the road would show past a wheel that
 * hangs: a floor on the inside, no wider than a wheel that steers leaves room
 * for, and two guards that the tyre hides until it hangs below the slot.
 */
export const LINERS = [1, -1].flatMap((side) => [
  ...[AXLE_FRONT, AXLE_REAR].map((x) => ({ normal: [0, 0, 1], corners: [[x - 5, 6.9 * side, 2.4], [x + 5, 6.9 * side, 2.4], [x + 5, 9.1 * side, 2.4], [x - 5, 9.1 * side, 2.4]] })),
  ...guard(11.0 * side, 4.0), ...guard(12.0 * side, 3.9),
]);

/** Rear wing: a slim swept plane on two pylons, held between end plates. */
export function wing(x, yy, z) {
  const y = Math.abs(yy);
  const cx = -20.9 - 0.011 * y * y;
  const cz = 14.7 + (x - cx) * -0.16 - 0.03 * (x - cx) ** 2;
  const plane = roundBox(x - cx, y, z - cz, 1.95, 11.3, 0.36, 0.34);
  const pylon = roundBox(x + 20.4 + (z - 11) * 0.2, y - 5.4, z - 11.9, 1.25, 0.24, 2.9, 0.22);
  return blend(plane, pylon, 0.5);
}

/** The end plates carry the high brake lights. */
export function plates(x, yy, z) {
  const y = Math.abs(yy);
  return roundBox(x + 22.0 + (z - 14.4) * 0.35, y - 11.5, z - 14.2, 2.7, 0.3, 1.75, 0.28);
}

/** Splitter, sills and rear valance: the unpainted black parts. */
export function trim(x, yy, z) {
  const y = Math.abs(yy);
  const splitter = roundBox(x - (22.2 - 5.0 * (y / 11) ** 4), y, z - 1.75, 2.2, 10.2, 0.42, 0.3);
  const sill = roundBox(x - 0.4, y - 10.4, z - 1.95, 7.2, 0.95, 0.5, 0.35);
  const valance = roundBox(x + 21.6, y, z - 3.3, 1.7, 9.2, 0.85, 0.4);
  const strake = Math.min(roundBox(x + 21.8, y - 3.6, z - 2.8, 1.6, 0.22, 1.1, 0.2), roundBox(x + 21.8, y - 7, z - 2.8, 1.6, 0.22, 1.1, 0.2));
  return Math.min(splitter, sill, valance, strake);
}

export function mirrors(x, yy, z) {
  const y = Math.abs(yy);
  const head = ellipsoid(x - 7.0, y - 10.6, z - 10.1, 1.05, 1.25, 0.85);
  const stalk = roundBox(x - 6.8, y - 9.9, z - 9.2, 0.35, 0.3, 0.9, 0.2);
  return blend(head, stalk, 0.4);
}

/** One pipe from each bank of the V6, side by side in the middle of the tail. */
export function pipes(x, yy, z) {
  const y = Math.abs(yy);
  const r = Math.hypot(y - 1.25, z - 4.9);
  return Math.max(Math.abs(r - 0.82) - 0.2, Math.abs(x + 23.0) - 1.3);
}
