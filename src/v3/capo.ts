// Capo Apice: the headland the circuit runs round. Sea on three sides, a
// harbour cut into the east, a town to the north, vines and olives between
// the straights. This file is the map; props.ts knows how to build things.
import { HALF_TRACK_WIDTH, START_FINISH_X, type Point } from '../track';
import { alongCorner, CORNERS, smoothLine, spaced, type Corner, type EdgePoint } from './course';
import type { GroundShape, Layer } from './ground';
import { INK } from './look';
import type { Scenery } from './mesh';
import { armco, board, bush, cypress, flag, grandstand, kerb, lampPost, olive, parasol, pine, rock, tyreWall } from './props';
import { createRandom } from './textures';

export const CAPO_MAP = { left: -2200, top: -1300, right: 3200, bottom: 5000 };

type Pair = readonly [number, number];
const points = (list: readonly Pair[]): Point[] => list.map(([x, y]) => ({ x, y }));

const EAST_CLIFFS: Pair[] = [
  [3300, -1400], [2860, -980], [2700, -600], [2570, -260], [2600, 40], [2510, 330], [2575, 640], [2490, 930], [2545, 1250], [2480, 1560], [2530, 1760], [2450, 1910],
];
const ROCKY_POINT: Pair[] = [
  [1500, 2095], [1700, 2128], [1880, 2225], [2060, 2380], [2270, 2550], [2430, 2720], [2490, 2920], [2540, 3200], [2480, 3500], [2530, 3800], [2490, 4060], [2400, 4270], [2230, 4410],
  [1900, 4445], [1500, 4425], [1100, 4455], [700, 4430], [300, 4452], [0, 4480], [-190, 4440], [-350, 4320], [-560, 4110], [-690, 3990], [-800, 4040], [-930, 4030], [-1010, 3920], [-985, 3790], [-1070, 3690],
  [-1200, 3560], [-1340, 3420], [-1450, 3250], [-1510, 3040], [-1565, 2800], [-1500, 2500], [-1575, 2200], [-1510, 1900], [-1565, 1600], [-1505, 1300], [-1590, 1000], [-1690, 760], [-1860, 520], [-2060, 330], [-2400, 180],
];
const HARBOUR: Pair[] = [[1060, 1910], [1060, 2095]];

const corner = (number: number): Corner => CORNERS[number - 1];

/** Gravel outside a corner, tapering off at both ends, or at one if it runs into the next (`open`: 0 at the exit, 1 at the entry). */
function trap(number: number, before: number, after: number, width: number, open?: 0 | 1): Point[] {
  const c = corner(number);
  const inner = alongCorner(c, 'outside', HALF_TRACK_WIDTH - 12, before, after, 30);
  const outer = alongCorner(c, 'outside', HALF_TRACK_WIDTH, before, after, 30);
  const total = outer[outer.length - 1].s;
  const far = outer.map((p) => {
    const t = Math.min(open === 1 ? Infinity : p.s, open === 0 ? Infinity : total - p.s) / Math.min(before + 40, after + 40);
    const w = width * Math.sin((Math.min(1, t) * Math.PI) / 2) ** 0.7;
    return { x: p.x + p.nx * w, y: p.y + p.ny * w };
  });
  return [...inner, ...far.reverse()];
}

export function capoGround(): GroundShape[] {
  const shapes: GroundShape[] = [];
  const add = (layer: Layer, list: Point[], width?: number) => shapes.push({ layer, points: list, width });
  const round = (list: readonly Pair[]) => smoothLine(list, true, 6);

  // Land, then the mole that shelters the harbour
  add('land', [...points([[-2900, 0], [-2900, -2000], [3400, -2000]]), ...smoothLine(EAST_CLIFFS, false, 5), ...points(HARBOUR), ...smoothLine(ROCKY_POINT, false, 5)]);
  add('land', points([[2300, 2590], [2600, 2262], [2616, 2222], [2652, 2210], [2684, 2232], [2684, 2268], [2650, 2300], [2352, 2636]]));

  // Gravel where cars run wide, and the beach
  add('sand', trap(1, 260, 353.6, 190, 0));
  add('sand', trap(2, 353.6, 260, 190, 1));
  add('sand', trap(3, 330, 330, 195));
  add('sand', trap(4, 160, 330, 150));
  add('sand', trap(5, 330, 200, 150));
  add('sand', trap(6, 260, 260, 195));
  add('sand', trap(7, 220, 330, 185));
  add('sand', trap(8, 330, 240, 190));
  add('sand', trap(9, 300, 330, 190));
  add('sand', trap(10, 300, 330, 185));
  add('sand', trap(11, 330, 260, 185));
  add('sand', trap(12, 260, 260, 180));
  add('sand', trap(13, 260, 260, 150));
  add('sand', round([[2160, 4335], [1700, 4350], [1200, 4332], [700, 4350], [200, 4335], [-140, 4372], [-260, 4500], [0, 4640], [1100, 4640], [2300, 4640], [2330, 4440]]));
  add('sand', round([[2360, 60], [2620, 20], [2640, 260], [2440, 250]]));

  // Paddock and pit lane, harbour quays, the mole
  add('paved', points([[210, 236], [1290, 236], [1360, 300], [1360, 620], [1270, 700], [280, 700], [200, 620], [150, 262]]));
  add('paved', points([[985, 1846], [2380, 1846], [2420, 1930], [1060, 1930], [1060, 2080], [1530, 2080], [1530, 2150], [985, 2150]]));
  add('paved', points([[2280, 2560], [2610, 2240], [2700, 2200], [2700, 2290], [2350, 2650]]));

  // Beaten paths
  const path = (list: readonly Pair[], width = 26) => add('path', smoothLine(list, false, 8), width);
  path([[-760, 1080], [-500, 1240], [-240, 1720], [260, 1900], [330, 2300], [260, 2640], [480, 2900], [560, 3420], [820, 3640], [1500, 3600], [1700, 3300]]);
  path([[1300, 700], [1200, 860], [900, 960], [560, 900], [200, 1040], [80, 1500], [-240, 1720]]);
  path([[-240, 1720], [-560, 1790], [-740, 2100], [-700, 2640], [-300, 2700], [260, 2640]]);
  path([[2330, -900], [2300, -420], [2390, 60], [2360, 600], [2400, 1100], [2350, 1640], [2300, 1850]], 22);
  path([[-1330, 900], [-1360, 1400], [-1310, 1900], [-1370, 2400], [-1300, 2900], [-1180, 3300], [-900, 3680], [-880, 3900]], 18);
  path([[-420, -900], [-380, -420], [100, -470], [900, -560], [1500, -640], [2300, -420]], 34);
  path([[2150, 4300], [1200, 4292], [300, 4300], [-160, 4320]], 26);

  // Fields, groves and lawns
  add('soil', round([[-700, 1240], [-420, 1330], [-280, 1640], [-560, 1720], [-720, 1650]]));
  add('soil', points([[640, 2880], [1330, 2880], [1560, 3100], [1560, 3500], [660, 3420]]));
  add('soil', points([[1220, -430], [2060, -470], [2190, -830], [1260, -860]]));
  add('straw', round([[-660, 1860], [-260, 1800], [180, 2010], [210, 2440], [-240, 2600], [-620, 2520]]));
  add('straw', round([[260, 1100], [820, 1050], [700, 1420], [300, 1700], [150, 1500]]));
  add('straw', round([[-150, 420], [120, 330], [180, 700], [20, 960], [-330, 820]]));
  add('wood', round([[1980, -360], [2320, -520], [2520, -200], [2560, 60], [2470, 320], [2420, 60], [2230, -160]]));
  add('wood', round([[-1330, 1050], [-1440, 1400], [-1420, 2100], [-1460, 2700], [-1350, 3000], [-1290, 2500], [-1320, 1700], [-1270, 1150]]));
  add('wood', round([[-1200, 560], [-760, 120], [-420, -240], [-540, -420], [-1000, -120], [-1420, 420]]));
  add('garden', round([[860, 3500], [1240, 3500], [1260, 3700], [840, 3700]]));
  add('garden', points([[1395, 340], [1520, 340], [1760, 580], [1760, 860], [1395, 860]]));
  return shapes;
}

/** A lamp standing somewhere, for the night's light map. */
export type Lamp = Point & { height: number; reach: number; warm: number };

export function buildCapo(land: Scenery): Lamp[] {
  const random = createRandom(56);
  const lamps: Lamp[] = [];
  kerbs(land);
  firstCorner(land, random, lamps);
  return lamps;
}

function kerbs(land: Scenery) {
  for (const c of CORNERS) {
    const sharp = Math.abs(c.turn) > 1;
    const inside = (d: number) => alongCorner(c, 'inside', d, sharp ? 190 : 150, sharp ? 200 : 165);
    const outside = (d: number) => alongCorner(c, 'outside', d, 40, sharp ? 230 : 190);
    kerb(land, inside, HALF_TRACK_WIDTH);
    kerb(land, outside, HALF_TRACK_WIDTH);
  }
}

function firstCorner(land: Scenery, random: () => number, lamps: Lamp[]) {
  const t1 = corner(1), t2 = corner(2);
  const wall = (d: number, c = t1, before = 170, after = 340) => alongCorner(c, 'outside', d, before, after);
  tyreWall(land, wall(406), random);
  tyreWall(land, wall(406, t2, 352, 190), random);

  // Boards along the tyre wall, all the way round
  const inks = [INK.teal, INK.mustard, INK.vermilion, INK.cream, INK.navy, INK.coral, INK.turquoise];
  let k = 0;
  const line: EdgePoint[] = [...wall(440), ...wall(440, t2, 345, 190)];
  for (const part of [line.slice(0, wall(440).length), line.slice(wall(440).length)]) {
    for (const p of spaced(part, 129, 64)) board(land, p.x, p.y, Math.atan2(-p.ny, -p.nx), null, inks[k++ % inks.length]);
  }

  // The stand on the outside, with the sea behind it
  const out = { x: -Math.cos(Math.PI / 2 + t1.turn / 2), y: -Math.sin(Math.PI / 2 + t1.turn / 2) };
  const stand = grandstand(land, t1.x + out.x * 478, t1.y + out.y * 478, Math.atan2(-out.y, -out.x), random, { length: 360, rows: 7, inks: [INK.vermilion, INK.cream] });
  const side = { x: -out.y, y: out.x };
  for (let i = 0; i < 7; i++) {
    const s = -165 + i * 55;
    flag(land, t1.x + out.x * (478 - stand.back) + side.x * s, t1.y + out.y * (478 - stand.back) + side.y * s, stand.high + 40, 46, [[INK.vermilion, INK.cream], [INK.teal, INK.cream, INK.mustard], [INK.navy, INK.mustard]][i % 3], 30);
  }

  // Pines on the seaward side, a pair of cypresses inside
  const pines: Pair[] = [[1960, -330], [2060, -210], [2150, -330], [2250, -130], [2330, -260], [2290, 40], [2400, 160], [2420, -60], [1290, -560], [1400, -470], [1250, -430], [2440, 330], [2370, 420]];
  pines.forEach(([x, y]) => pine(land, x, y, random));
  const flames: Pair[] = [[1405, 380], [1440, 415], [1475, 450], [1510, 485], [1545, 520]];
  flames.forEach(([x, y]) => cypress(land, x, y, random));
  for (let i = 0; i < 26; i++) bush(land, 1960 + random() * 480, -330 + random() * 700, random, 0.8 + random() * 0.6, random() < 0.4 ? INK.coral : undefined);
  for (let i = 0; i < 10; i++) bush(land, 1390 + random() * 130, 330 + random() * 60, random, 0.7, random() < 0.5 ? INK.coral : INK.cream);
  olive(land, 1340, 760, random);
  olive(land, 1420, 840, random);
  for (let i = 0; i < 40; i++) rock(land, 2560 + random() * 60, -260 + random() * 1200, random, 1 + random());
  parasol(land, 1466, 320, random, [INK.vermilion, INK.cream], 1.1);
  parasol(land, 1590, 420, random, [INK.mustard, INK.cream], 1.1);
  armco(land, alongCorner(t1, 'inside', 262, 60, 120));

  for (const p of spaced(wall(424), 300, 150)) {
    const at = lampPost(land, p.x, p.y, Math.atan2(-p.ny, -p.nx));
    lamps.push({ ...at, reach: 330, warm: 1 });
  }
}
void START_FINISH_X;
