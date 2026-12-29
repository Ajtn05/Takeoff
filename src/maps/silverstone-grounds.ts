import type { MapPoint } from '../flight/simulation';
import type { AcaciaTree } from './tree-model';
import { silverstonePoint as point } from './silverstone';

// Airport sheds, paddock hospitality, national garages and service buildings.
// Positions follow the approximate map used for the racing surface.
export const paddock = [
  [304, 652, 206, 9, 28, 1.495],
  [344, 585, 86, 7, 30, 1.49],
  [358, 700, 108, 9, 31, 1.49],
  [396, 544, 92, 7, 34, -0.17],
  [442, 580, 116, 8, 30, -0.17],
  [369, 813, 65, 6, 21, 1.48],
  [624, 759, 90, 8, 32, 0.6],
  [652, 731, 99, 7, 23, 0.6],
  [927, 797, 91, 7, 21, 0.6],
  [996, 844, 96, 8, 21, 0.6],
  [1069, 894, 115, 8, 21, 0.6],
  [1177, 739, 82, 9, 27, 0.49],
  [1138, 760, 90, 7, 26, 0.49],
  [751, 968, 73, 8, 36, 0.56],
  [815, 1011, 110, 10, 36, 0.56],
  [1129, 566, 104, 9, 32, 0.48],
  [1225, 615, 142, 7, 27, 0.48],
].map(([x, z, w, h, d, heading]) => ({
  name: 'Paddock building',
  point: point(x, z),
  size: [w, h, d],
  heading,
}));

export function randomSequence(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function circuitTrees(): AcaciaTree[] {
  const random = randomSequence(7931);
  const trees: AcaciaTree[] = [];
  function tree(x: number, z: number) {
    const height = 6 + random() * 10,
      r = height * (0.31 + random() * 0.15);
    const shade = Math.floor(random() * 5);
    trees.push({
      x,
      z,
      height,
      base: 0,
      setting: 'woodland',
      limbs: [
        {
          from: [x, 0, z],
          to: [x, height * 0.64, z],
          bottomRadius: height * 0.025,
          topRadius: 0.12,
        },
      ],
      crowns: [
        { center: [x, height * 0.66, z], radii: [r, height * 0.36, r * 0.92], shade },
        {
          center: [x + r * 0.48, height * 0.56, z - r * 0.27],
          radii: [0.79 * r, height * 0.31, 0.7 * r],
          shade,
        },
      ],
    });
  }
  // Broken belts of deciduous trees, leaving space around the pit complex,
  // stands and approach paths. No random placement in the racing corridor.
  const belts: MapPoint[][] = [
    [
      [186, 810],
      [166, 594],
      [177, 428],
      [242, 332],
      [430, 308],
      [567, 320],
    ],
    [
      [650, 293],
      [794, 272],
      [880, 288],
      [973, 384],
      [1062, 421],
    ],
    [
      [1122, 466],
      [1194, 502],
      [1272, 545],
      [1373, 596],
      [1470, 628],
    ],
    [
      [1538, 731],
      [1516, 823],
      [1437, 885],
      [1339, 948],
      [1274, 1045],
    ],
    [
      [1166, 1143],
      [1082, 1103],
      [998, 1054],
      [920, 999],
      [831, 938],
      [755, 889],
    ],
    [
      [591, 1020],
      [471, 1043],
      [391, 1024],
      [285, 1003],
      [219, 899],
    ],
    [
      [550, 819],
      [582, 785],
      [637, 836],
      [698, 867],
    ],
    [
      [390, 476],
      [520, 458],
      [580, 449],
    ],
    [
      [938, 515],
      [960, 558],
      [1039, 597],
    ],
    [
      [660, 593],
      [628, 648],
      [671, 683],
    ],
    [
      [1264, 746],
      [1319, 754],
      [1366, 726],
    ],
  ];
  for (const row of belts) {
    for (let i = 1; i < row.length; i++) {
      const [x, z] = point(...row[i - 1]),
        [u, v] = point(...row[i]);
      const length = Math.hypot(u - x, v - z);
      for (let d = 0; d < length; d += 4 + random() * 5) {
        if (random() < 0.14) continue;
        const t = d / length;
        tree(x + (u - x) * t + 24 * random() - 12, z + (v - z) * t + 24 * random() - 12);
      }
    }
  }
  return trees;
}
