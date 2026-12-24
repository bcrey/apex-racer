// Capo Apice: the headland the circuit runs round. Sea on three sides, a
// harbour cut into the east, a town to the north, vines and olives between
// the straights. This file is the map; places.ts builds what stands on it.
import { HALF_TRACK_WIDTH, type Point } from '../track';
import { alongCorner, CORNERS, smoothLine, type Corner } from './course';
import type { GroundShape, Layer } from './ground';

export const CAPO_MAP = { left: -2200, top: -1300, right: 3200, bottom: 5000 };

export type Pair = readonly [number, number];
export const points = (list: readonly Pair[]): Point[] => list.map(([x, y]) => ({ x, y }));

// The coast comes as close to the road as the gravel allows, so the sea is
// part of the lap and not just something on the map
const EAST_CLIFFS: Pair[] = [
  [3300, -1400], [2820, -980], [2650, -600], [2540, -260], [2520, 40], [2500, 330], [2505, 580], [2450, 760], [2394, 900], [2376, 1040], [2400, 1170], [2480, 1300], [2500, 1560], [2480, 1780], [2424, 1925],
];
/** The quays, all straight lines. */
export const QUAY: Pair[] = [[1800, 1925], [1716, 1876], [1600, 1812], [1085, 1812], [1085, 2190], [1236, 2190], [1330, 2130], [1420, 2070]];
const SOUTH_SHORE: Pair[] = [
  [1420, 2070], [1560, 2058], [1700, 2084], [1830, 2156], [1960, 2246], [2070, 2350], [2200, 2470], [2330, 2620], [2430, 2790], [2478, 2960], [2486, 3130], [2430, 3330], [2388, 3480], [2384, 3620], [2440, 3780],
  [2510, 3960], [2486, 4180], [2370, 4370], [2200, 4470], [2010, 4500], [1820, 4478], [1680, 4418], [1500, 4378], [1200, 4366], [900, 4376], [600, 4366], [420, 4394], [250, 4446], [60, 4484], [-130, 4456], [-290, 4366],
  [-420, 4236], [-560, 4096], [-660, 4006], [-760, 3970], [-890, 3934], [-968, 3830], [-960, 3716], [-1030, 3630], [-1142, 3536], [-1274, 3432], [-1402, 3310], [-1464, 3140], [-1472, 2950], [-1446, 2760], [-1400, 2600],
  [-1384, 2400], [-1410, 2200], [-1378, 2000], [-1396, 1800], [-1370, 1600], [-1404, 1400], [-1456, 1220], [-1478, 1000], [-1546, 800], [-1660, 640], [-1850, 480], [-2060, 330], [-2400, 180],
];
export const MOLE: Pair[] = [[2030, 2306], [2306, 2050], [2326, 2032], [2356, 2030], [2378, 2052], [2374, 2082], [2098, 2356]];

/** The street in town, along the fronts of the houses, and the square it opens into. */
const TOWN: Pair[] = [[-462, -246], [-390, -320], [-300, -440], [-190, -470], [404, -480], [404, -346], [60, -346], [30, -424], [-54, -424], [-132, -406], [-206, -378], [-288, -330], [-356, -268], [-426, -200]];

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

/** The gravel outside each corner, in lap order. */
export const gravelTraps = () => [
  trap(1, 260, 353.6, 190, 0), trap(2, 353.6, 260, 190, 1), trap(3, 330, 330, 195), trap(4, 160, 330, 150), trap(5, 330, 200, 150),
  trap(6, 260, 260, 195), trap(7, 220, 330, 185), trap(8, 330, 240, 190), trap(9, 300, 330, 190), trap(10, 300, 330, 185),
  trap(11, 330, 260, 185), trap(12, 260, 260, 180), trap(13, 260, 260, 150),
];

export function capoGround(): GroundShape[] {
  const shapes: GroundShape[] = [];
  const add = (layer: Layer, list: Point[], width?: number) => shapes.push({ layer, points: list, width });
  const round = (list: readonly Pair[]) => smoothLine(list, true, 6);

  // Land, then the mole that shelters the harbour
  add('land', [...points([[-2900, 0], [-2900, -2000], [3400, -2000]]), ...smoothLine(EAST_CLIFFS, false, 5), ...points(QUAY), ...smoothLine(SOUTH_SHORE, false, 5)]);
  add('land', points(MOLE));

  // Gravel where cars run wide, and the beach
  for (const gravel of gravelTraps()) add('sand', gravel);
  add('sand', round([[1660, 4286], [1300, 4282], [900, 4286], [500, 4282], [330, 4300], [380, 4420], [700, 4560], [1300, 4560], [1700, 4440]]));

  // Paddock and pit lane, the quays, the mole, the promenade, the square in town
  add('paved', points([[330, 226], [1250, 226], [1330, 300], [1330, 520], [1240, 600], [330, 600], [240, 520], [250, 300]]));
  add('paved', points([[1096, 1762], [1590, 1762], [1700, 1816], [1810, 1884], [2400, 1902], [2424, 1925], ...QUAY, [1440, 2106], [1350, 2184], [1262, 2240], [776, 2240], [762, 2226], [762, 2112], [1074, 1800]] as Pair[]));
  add('paved', points(MOLE));
  add('paved', points([[336, 4244], [1652, 4244], [1652, 4286], [336, 4286]]));
  for (const layer of ['paved', 'path'] as const) add(layer, points(TOWN));
  add('paved', points([[1440, 3560], [1720, 3560], [1720, 3690], [1440, 3690]]));

  // Cobbles are paved and a path at once: the village here, the town above
  add('path', points([[766, 2108], [1056, 1818], [1056, 2246], [766, 2246]]));

  // Lanes and beaten paths. Each comes from somewhere and leads somewhere, and keeps behind the tyres
  const path = (list: readonly Pair[], width = 26) => add('path', smoothLine(list, false, 8), width);
  // From the gate at Turn 12 down through the farmland to the villa's front door
  path([[-738, 1110], [-600, 1300], [-250, 1760], [-196, 1880], [-176, 2280], [-40, 2580], [30, 2770], [210, 2970], [440, 3190], [470, 3420], [580, 3500], [1090, 3506], [1200, 3558], [1290, 3568], [1460, 3568]]);
  // Out of the paddock, past the tents and round the wheat, with a turning to the farm
  path([[1284, 552], [1336, 640], [1392, 840], [1370, 990], [1240, 1048], [1000, 1040], [780, 1000], [560, 960], [200, 1040], [80, 1500], [30, 1720], [-196, 1880]]);
  path([[130, 1290], [220, 1392], [330, 1398], [450, 1376]], 22);
  path([[-250, 1760], [-420, 1960], [-560, 2080], [-600, 2660], [-300, 2880], [30, 2770]]);
  // Along the cliffs, from the high road to the quay
  path([[2330, -900], [2300, -420], [2440, 60], [2462, 330], [2472, 540], [2446, 696], [2392, 800], [2340, 910], [2314, 1040], [2350, 1170], [2406, 1232], [2466, 1312], [2470, 1440], [2454, 1700], [2400, 1900]], 20);
  // From the camp in the pines round the cape to the lighthouse
  path([[-790, 330], [-920, 300], [-1070, 390], [-1240, 570], [-1396, 750], [-1462, 890], [-1456, 1010], [-1426, 1160], [-1330, 1420], [-1300, 1800], [-1330, 2200], [-1306, 2540], [-1364, 2680], [-1433, 2786], [-1442, 2900], [-1438, 3060], [-1388, 3230], [-1304, 3346], [-1124, 3524], [-930, 3700], [-840, 3830]], 18);
  // From the boats behind Turn 8 down the coast, to where they swim
  path([[2306, 2656], [2394, 2762], [2450, 2900], [2450, 3130], [2372, 3340], [2338, 3520], [2356, 3640], [2412, 3692]], 18);
  // The high road runs into the town at one end and out of it at the other
  path([[-1240, -640], [-900, -490], [-640, -330], [-452, -226]], 36);
  path([[390, -420], [520, -480], [900, -500], [1300, -520], [1700, -640], [2300, -420]], 36);

  // Fields, groves and lawns
  add('soil', points([[800, 2796], [1376, 2796], [1700, 3120], [1700, 3440], [1200, 3440], [1100, 3180], [560, 3180], [560, 2968], [776, 2940]]));
  add('soil', points([[1206, -556], [1430, -586], [1530, -626], [1500, -800], [1200, -800]]));
  add('soil', round([[-136, 1950], [84, 1922], [90, 2130], [30, 2236], [-120, 2210]]));
  add('straw', round([[-740, 1330], [-470, 1300], [-330, 1640], [-420, 1880], [-700, 1960], [-770, 1640]]));
  add('straw', round([[300, 1120], [820, 1060], [860, 1240], [560, 1500], [330, 1700], [170, 1540]]));
  add('straw', round([[-700, 900], [-420, 640], [-180, 420], [-60, 520], [-200, 820], [-560, 1100]]));
  add('wood', round([[1980, -360], [2320, -520], [2520, -200], [2540, 60], [2470, 320], [2430, 60], [2230, -160]]));
  add('wood', round([[-1262, 1380], [-1350, 1420], [-1340, 1900], [-1370, 2300], [-1350, 2560], [-1262, 2500]]));
  add('wood', round([[-1300, 720], [-900, 300], [-560, -20], [-440, -180], [-560, -420], [-1000, -200], [-1520, 380], [-1420, 700]]));
  add('wood', round([[440, -600], [760, -570], [1180, -600], [1180, -900], [440, -900]]));
  add('garden', points([[1395, 340], [1520, 340], [1760, 580], [1760, 820], [1640, 860], [1395, 700]]));
  add('garden', round([[1230, 3700], [1700, 3700], [1740, 3740], [1230, 3744]]));
  add('garden', points([[470, 3560], [1200, 3560], [1200, 3740], [470, 3740]]));
  return shapes;
}

/** Where people watch from, and how many: 1 is the main stand. */
export const CROWDS = [
  { x: 800, y: -330, size: 1 }, { x: 1840, y: -190, size: 0.75 }, { x: 60, y: -360, size: 0.5 }, { x: 1500, y: 1780, size: 0.55 }, { x: 250, y: 2780, size: 0.5 }, { x: 1900, y: 4420, size: 0.4 },
];
