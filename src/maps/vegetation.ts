import {
  campusRoadWidth,
  COLLEGE_LANE,
  COLLEGE_APPROACHES,
  CERVINI_DRIVE,
  DORM_PATHS,
  NORTH_PARKING,
  isWalk,
  redBrickRoad,
  SEC_LINKS,
} from './campus-roads';
import { buildingParts, GESU_PLAZA, GYM_APRON } from './landmarks';
import { BLUE_FRONT } from './katipunan';
import { POP_APRON, STATIONS, VENUE_BEDS } from './katipunan-venues';
import type { CampusData } from './maps';
import type { CampusFixtures } from './campus-fixtures';
import {
  pointInPolygon,
  overlapsFootprint,
  type MapPoint,
  type Obstacle,
} from '../flight/simulation';
import { avenueMedian, between, distanceToSegmentSq } from './streets';
import type { Neighborhood } from './surroundings';
import type { GroundSampler } from './terrain';
import {
  createAcacia,
  type AcaciaTree,
  type Point3,
  type TreeCrown,
  type TreeLimb,
} from './tree-model';
export { createAcacia, type AcaciaTree, type TreeCrown, type TreeLimb };

// Approximate canopy regions based on campus aerial views, in meters.
// They supplement the two OSM tree nodes; individual trunks are estimated, not surveyed.
export const SATELLITE_GROVES: { name: string; spacing: number; points: MapPoint[] }[] = [
  {
    name: 'Areté and northwest gardens',
    spacing: 20,
    points: [
      [-435, -230],
      [-155, -235],
      [-160, -115],
      [-315, -90],
      [-435, -95],
    ],
  },
  {
    name: 'West campus woodland',
    spacing: 17,
    points: [
      [-440, -75],
      [-322, -80],
      [-303, 120],
      [-290, 268],
      [-420, 265],
      [-449, 170],
    ],
  },
  {
    name: 'Academic gardens',
    spacing: 19,
    points: [
      [-317, -120],
      [-80, -145],
      [-68, 250],
      [-245, 282],
      [-312, 167],
    ],
  },
  {
    name: 'Bellarmine and Gesù tree belt',
    spacing: 18,
    points: [
      [-65, -236],
      [133, -297],
      [367, -278],
      [369, -109],
      [221, -68],
      [180, 28],
      [42, 32],
      [-59, -104],
    ],
  },
  {
    name: 'Xavier Hall front garden',
    spacing: 16,
    points: [
      [-82, -54],
      [-70, -56],
      [-38, -40],
      [-10, -24],
      [-2, -14],
      [-12, -8],
      [-30, -14],
      [-52, -26],
      [-72, -40],
      [-82, -46],
    ],
  },
  {
    name: 'Xavier and Berchmans fields',
    spacing: 16,
    points: [
      [-58, 2],
      [-58, 88],
      [20, 88],
      [32, 76],
      [32, 44],
      [28, 24],
      [30, 8],
      [20, 2],
    ],
  },
  {
    name: 'Cervini Field perimeter',
    spacing: 16,
    points: [
      [8, 4],
      [104, 4],
      [112, 40],
      [108, 92],
      [100, 114],
      [52, 116],
      [10, 114],
      [4, 60],
    ],
  },
  {
    name: 'Residence and eastern woodland',
    spacing: 17,
    points: [
      [145, -108],
      [326, -144],
      [346, -46],
      [278, 121],
      [330, 181],
      [290, 380],
      [128, 402],
      [34, 280],
      [17, 176],
      [63, 47],
    ],
  },
  {
    name: 'Central acacia belt',
    spacing: 18,
    points: [
      [-134, 129],
      [37, 111],
      [105, 212],
      [81, 412],
      [-86, 418],
      [-148, 311],
    ],
  },
  {
    name: 'Athletics field edges',
    spacing: 19,
    points: [
      [-319, 275],
      [-168, 268],
      [-118, 412],
      [-172, 477],
      [-310, 468],
    ],
  },
  {
    name: 'Gym and Katipunan edge',
    spacing: 19,
    points: [
      [-449, 383],
      [-315, 377],
      [-293, 566],
      [-456, 572],
    ],
  },
  {
    name: 'Observatory and southern woodland',
    spacing: 17,
    points: [
      [-126, 414],
      [76, 383],
      [288, 431],
      [305, 543],
      [233, 634],
      [85, 731],
      [-76, 765],
      [-114, 593],
      [-168, 534],
    ],
  },
  {
    name: 'Grade school gardens',
    spacing: 23,
    points: [
      [-346, 553],
      [-97, 545],
      [-73, 771],
      [-211, 728],
      [-330, 641],
    ],
  },
  {
    name: 'High school and northern gardens',
    spacing: 32,
    points: [
      [125, -748],
      [434, -776],
      [431, -368],
      [329, -264],
      [110, -288],
    ],
  },
  {
    name: 'Katipunan and the west side of the track',
    spacing: 16,
    points: [
      [-443, -165],
      [-415, -150],
      [-404, 200],
      [-420, 385],
      [-457, 390],
    ],
  },
];
const OPEN_LAWNS: MapPoint[][] = [
  // Central open grass of Bellarmine Field, inset ~16 m from Parade Loop,
  // Father Masterson Drive and University Road. The perimeter ring between
  // this polygon and the walkways frames the field without closing it off.
  [
    [-33.2, -63.4],
    [10.6, -140.1],
    [84.2, -99.0],
    [50.7, -38.3],
    [37.8, -18.4],
    [21.9, -29.3],
    [-24.6, -54.9],
  ],
  [
    [-416, 239],
    [-326, 238],
    [-306, 272],
    [-309, 370],
    [-325, 393],
    [-407, 391],
    [-422, 367],
    [-423, 271],
  ],
  [
    [-132, 438],
    [19, 440],
    [23, 483],
    [-32, 506],
    [-153, 505],
  ],
];
const noise = (seed: number) => {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};
interface BoundedPolygon {
  points: MapPoint[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  margin: number;
}
function boundedPolygon(points: MapPoint[], margin: number): BoundedPolygon {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return {
    points,
    minX: minX - margin,
    maxX: maxX + margin,
    minZ: minZ - margin,
    maxZ: maxZ + margin,
    margin,
  };
}
function overlapsBounded(x: number, z: number, poly: BoundedPolygon): boolean {
  return (
    x >= poly.minX &&
    x <= poly.maxX &&
    z >= poly.minZ &&
    z <= poly.maxZ &&
    (poly.points.length === 2
      ? distanceToSegmentSq(x, z, poly.points[0], poly.points[1]) < poly.margin ** 2
      : overlapsFootprint(x, z, poly.points, poly.margin))
  );
}

// Bellarmine Field perimeter ring, ~10 m inside the surrounding road
// centerlines and just inside the walkway setback. Trees are sampled along
// this path before the general grove grid so all four sides stay lined.
const BELLARMINE_RING: MapPoint[] = [
  [-40.6, -62.4],
  [8.3, -148.2],
  [92.3, -101.3],
  [55.9, -35.2],
  [39.5, -10.0],
  [18.8, -24.2],
  [-28.2, -50.0],
];
// Accent trees in the Xavier Hall front lawn, the open field between Xavier,
// Berchmans, EDSA Walk and Gonzaga, and the Cervini Field perimeter. They are
// planted before the grove grid so each area is represented even where the
// groves would otherwise be blocked by paths and setbacks.
const XAVIER_FRONT_TREES: MapPoint[] = [
  [-80, -43],
  [-66, -49],
  [-54, -39],
  [-37, -31],
  [-26, -22],
  [-14, -16],
  [-2, -10],
];
const XAVIER_FIELD_TREES: MapPoint[] = [
  [-50, 22],
  [9, 39],
  [25, 47],
  [-45, 62],
  [7, 58],
  [-35, 80],
  [1, 78],
];
const CERVINI_PERIMETER_TREES: MapPoint[] = [
  [88, 16],
  [109, 61],
  [22, 115],
];

// Keep the preferred launch pads and their facade sightlines open to match
// the two field-edge practice starts (Gesù in the middle of Bellarmine
// Field, Xavier on its University Road edge).
const LAUNCH_OPENINGS: {
  pad: MapPoint;
  clearance: number;
  target: MapPoint;
}[] = [
  { pad: [38.413, -62.949], clearance: 12, target: [121.877, -21.476] },
  { pad: [-12, -53], clearance: 9, target: [-33.2, -15.6] },
];

function blocksLaunch(tree: AcaciaTree, ground: GroundSampler): boolean {
  const obstacle = acaciaObstacle(tree);
  for (const { pad, clearance, target } of LAUNCH_OPENINGS) {
    const [px, pz] = pad;
    if (
      px > obstacle.min[0] - clearance &&
      px < obstacle.max[0] + clearance &&
      pz > obstacle.min[2] - clearance &&
      pz < obstacle.max[2] + clearance
    )
      return true;
    const dx = target[0] - px,
      dz = target[1] - pz;
    const nearX = Math.min(px, target[0]) - 24 <= tree.x && tree.x <= Math.max(px, target[0]) + 24;
    const nearZ = Math.min(pz, target[1]) - 24 <= tree.z && tree.z <= Math.max(pz, target[1]) + 24;
    if (!nearX || !nearZ) continue;
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.5);
    const base = ground(px, pz) + 3.065;
    for (let i = 1; i < steps; i++) {
      const t = i / steps,
        x = px + dx * t,
        z = pz + dz * t;
      if (x <= obstacle.min[0] || x >= obstacle.max[0]) continue;
      if (z <= obstacle.min[2] || z >= obstacle.max[2]) continue;
      for (let h = 0; h <= 14; h += 2) if (obstacle.intersects?.(x, base + h, z, 0, 0)) return true;
    }
  }
  return false;
}

function plantPath(
  add: (x: number, z: number) => boolean,
  points: MapPoint[],
  spacing: number,
  start: number,
) {
  const path = [...points, points[0]];
  let travelled = 0,
    next = start;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1],
      [bx, bz] = path[i];
    const length = Math.hypot(bx - ax, bz - az);
    while (next <= travelled + length) {
      const t = (next - travelled) / length;
      add(ax + (bx - ax) * t, az + (bz - az) * t);
      next += spacing;
    }
    travelled += length;
  }
}

// Hash protected areas once. A two-point feature is an open street
// segment with a setback; a one-point feature reserves a trunk radius.
export class PlantingGrid {
  private cells = new Map<string, BoundedPolygon[]>();
  add(points: MapPoint[], margin: number) {
    const shape = boundedPolygon(points, margin);
    for (let c = Math.floor(shape.minX / 48); c <= Math.floor(shape.maxX / 48); c++)
      for (let r = Math.floor(shape.minZ / 48); r <= Math.floor(shape.maxZ / 48); r++) {
        const key = c + ',' + r;
        const cell = this.cells.get(key) ?? [];
        cell.push(shape);
        this.cells.set(key, cell);
      }
  }
  road(points: MapPoint[], margin: number) {
    for (let i = 1; i < points.length; i++) this.add([points[i - 1], points[i]], margin);
  }
  blocked(x: number, z: number) {
    return this.cells
      .get(Math.floor(x / 48) + ',' + Math.floor(z / 48))
      ?.some((p) => overlapsBounded(x, z, p));
  }
}

function campusGrid(data: CampusData, setback: number) {
  // A mirrored outline can recede slightly from a mapped corner. Keep
  // trunks clear of both the source footprint and projecting model parts.
  const grid = new PlantingGrid();
  for (const f of data.features) {
    if (f.kind === 'building') {
      grid.add(f.points, setback);
      for (const part of buildingParts(f))
        if (part.points !== f.points) grid.add(part.points, setback);
    }
    if (f.kind === 'road') grid.road(f.points, campusRoadWidth(f) / 2 + 1.2);
    if (f.kind === 'parking' || f.area) grid.add(f.points, 1.2);
    if (
      f.kind === 'pitch' ||
      ['Science Education Complex Field', 'Matteo Field', 'Cervini Field'].includes(f.name)
    )
      grid.add(f.points, 5);
  }
  const collegeLane = data.features.find((f) => f.id === COLLEGE_LANE);
  if (collegeLane) for (const p of redBrickRoad(collegeLane)) grid.add(p, 1.2);
  for (const p of [GYM_APRON, CERVINI_DRIVE, NORTH_PARKING, ...DORM_PATHS]) grid.add(p, 1.2);
  for (const p of [...OPEN_LAWNS, ...COLLEGE_APPROACHES, ...SEC_LINKS]) grid.add(p, 5);
  grid.add(GESU_PLAZA, 12);
  return grid;
}

export function campusTrees(data: CampusData, ground: GroundSampler): AcaciaTree[] {
  const trees = data.trees.map(([x, z]) => createAcacia(x, z, ground));
  const grid = campusGrid(data, 6);
  const collegeLane = data.features.find((f) => f.id === COLLEGE_LANE);
  for (const p of data.trees) grid.add([p], 14);
  const add = (x: number, z: number) => {
    if (!pointInPolygon(x, z, data.boundary) || grid.blocked(x, z)) return false;
    const tree = createAcacia(x, z, ground);
    if (blocksLaunch(tree, ground)) return false;
    trees.push(tree);
    grid.add([[x, z]], 14);
    return true;
  };
  if (collegeLane) {
    for (const [, , b, a] of redBrickRoad(collegeLane)) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let d = 7; d < length; d += 18)
        add(a[0] + ((b[0] - a[0]) * d) / length - 1.45, a[1] + ((b[1] - a[1]) * d) / length);
    }
  }
  plantPath(add, BELLARMINE_RING, 17.2, 8);
  for (const [x, z] of [...XAVIER_FRONT_TREES, ...XAVIER_FIELD_TREES, ...CERVINI_PERIMETER_TREES])
    add(x, z);
  // Plant roadside trunks first: canopies meet overhead while the road surface stays clear.
  for (const f of data.features.filter((f) => f.kind === 'road' && !f.area && !isWalk(f))) {
    for (let i = 1; i < f.points.length; i++) {
      const a = f.points[i - 1];
      const b = f.points[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const offset = campusRoadWidth(f) / 2 + 3;
      for (let d = 9; d < length; d += 22)
        for (const side of [-1, 1]) {
          const x = a[0] + ((b[0] - a[0]) * d) / length + ((b[1] - a[1]) / length) * offset * side;
          const z = a[1] + ((b[1] - a[1]) * d) / length - ((b[0] - a[0]) / length) * offset * side;
          if (SATELLITE_GROVES.some((g) => pointInPolygon(x, z, g.points))) add(x, z);
        }
    }
  }
  for (const [index, grove] of SATELLITE_GROVES.entries()) {
    const minX = Math.min(...grove.points.map((p) => p[0]));
    const maxX = Math.max(...grove.points.map((p) => p[0]));
    const minZ = Math.min(...grove.points.map((p) => p[1]));
    const maxZ = Math.max(...grove.points.map((p) => p[1]));
    for (let row = 0, z = minZ; z <= maxZ; row++, z += grove.spacing)
      for (let col = 0, x = minX; x <= maxX; col++, x += grove.spacing) {
        const seed = index * 1031 + row * 83 + col * 17;
        const px = x + (noise(seed) - 0.5) * grove.spacing * 0.7;
        const pz = z + (noise(seed + 1) - 0.5) * grove.spacing * 0.7;
        if (pointInPolygon(px, pz, grove.points)) add(px, pz);
      }
  }
  return trees;
}

// Smaller street trees and mixed broadleaf stands use one tapered trunk
// and overlapping crowns. The same ellipsoids drive flight and rendering.
function broadleaf(
  x: number,
  z: number,
  ground: GroundSampler,
  setting: NonNullable<AcaciaTree['setting']>,
  species?: 'palm' | 'narra',
): AcaciaTree {
  const seed = x * 3.1 + z * 0.89;
  const base = ground(x, z);
  const tall = setting === 'woodland' || setting === 'bank';
  const form =
    species ??
    (setting === 'terrace' ||
    ((setting === 'street' || setting === 'garden') && noise(seed + 7) < 0.15)
      ? 'palm'
      : !tall && noise(seed + 8) < 0.26
        ? 'mast'
        : 'narra');
  const height =
    setting === 'terrace'
      ? 3.1 + noise(seed) * 1.3
      : tall
        ? 9 + noise(seed) * 6
        : setting === 'garden'
          ? 6.5 + noise(seed) * 7
          : 7 + noise(seed) * 4;
  const width = height * (0.31 + noise(seed + 1) * 0.16);
  const shade = Math.floor(noise(seed + 2) * 5);
  const crowns: TreeCrown[] = [
    { center: [x, base + height * 0.74, z], radii: [width, height * 0.26, width * 0.92], shade },
  ];
  if (form === 'palm') {
    crowns[0].center[1] = base + height * 0.82;
    const r = Math.min(4.35, height * 0.395);
    crowns[0].radii = [r, height * 0.18, r];
  } else if (form === 'mast') {
    // Narrow, upright crowns with hanging lower tiers along the roads.
    const r = height * (0.12 + noise(seed + 9) * 0.046);
    crowns[0].radii = [r * 0.84, height * 0.26, r * 0.81];
    crowns.push({ center: [x, base + height * 0.47, z], radii: [r, height * 0.28, r], shade });
  } else if (tall || noise(seed + 3) > 0.4) {
    const angle = noise(seed + 4) * Math.PI * 2;
    crowns.push({
      center: [
        x + Math.cos(angle) * width * 0.59,
        base + height * 0.66,
        z + Math.sin(angle) * width * 0.59,
      ],
      radii: [width * 0.74, height * 0.22, width * 0.72],
      shade,
    });
  }
  const radius = height * (form === 'palm' ? 0.021 : 0.028);
  return {
    x,
    z,
    base,
    height,
    setting,
    form,
    crowns,
    limbs: [
      {
        from: [x, base - 0.2, z],
        to: [x, base + height * (form === 'palm' ? 0.84 : 0.66), z],
        bottomRadius: radius,
        topRadius: radius * 0.5,
      },
    ],
  };
}

// Add an uneven middle storey between the high rain trees. Protect the
// original launch corridors, open lawns, paved surfaces and the running oval.
export function gardenTrees(
  data: CampusData,
  ground: GroundSampler,
  trees: AcaciaTree[],
  approaches: MapPoint[][],
): AcaciaTree[] {
  const grid = campusGrid(data, 4);
  for (const path of approaches) grid.road(path, 6);
  for (const tree of trees) if (!tree.setting) grid.add([[tree.x, tree.z]], 5.6);
  const garden: AcaciaTree[] = [];
  for (const grove of SATELLITE_GROVES) {
    const { minX, minZ, maxX, maxZ } = boundedPolygon(grove.points, 0);
    const step = grove.spacing < 20 ? 11 : 16;
    for (let u = minX; u < maxX; u += step)
      for (let v = minZ; v < maxZ; v += step) {
        const seed = u * 1.135 + v * 7.86;
        const x = u + noise(seed) * step,
          z = v + noise(seed + 1) * step;
        if (
          grid.blocked(x, z) ||
          !pointInPolygon(x, z, grove.points) ||
          !pointInPolygon(x, z, data.boundary)
        )
          continue;
        garden.push(broadleaf(x, z, ground, 'garden'));
        grid.add([[x, z]], 7);
      }
  }
  return garden;
}

export function neighborhoodTrees(
  campus: CampusData,
  city: Neighborhood,
  ground: GroundSampler,
): AcaciaTree[] {
  const { data, buildings, decks, paths } = city;
  const grid = new PlantingGrid(),
    trees: AcaciaTree[] = [];
  grid.add(campus.boundary, 2);
  grid.add(POP_APRON, 1.3);
  for (const station of Object.values(STATIONS)) grid.add(station.apron, 1);
  grid.add(data.river, 3.5);
  for (const lot of data.buildings) if (lot.forecourt) grid.add(lot.forecourt, 1);
  for (const b of buildings) grid.add(b.footprint!, 4.7);
  for (const d of decks) grid.add(d.obstacle.footprint!, 5.5);
  for (const p of data.clearings) grid.add(p, 1.8);
  for (const { street, spans } of paths) {
    grid.road(street.points, street.width / 2 + 1.2);
    for (const span of spans) grid.add(span, 1.2);
  }
  for (const f of campus.features)
    if (f.kind === 'road') grid.road(f.points, campusRoadWidth(f) / 2 + 1.2);
  const plant = (x: number, z: number, setting: NonNullable<AcaciaTree['setting']>) => {
    if (x < -1100 || x > 1810 || Math.abs(z) > 1200 || grid.blocked(x, z)) return;
    trees.push(broadleaf(x, z, ground, setting));
    grid.add([[x, z]], setting === 'woodland' ? 8 : 9);
  };
  for (const p of data.trees) plant(...p, 'street');

  for (const [i, row] of avenueMedian(paths).entries()) {
    if (i % 2 === 0 && row.right[0] - row.left[0] > 2.7)
      plant(...between(row.left, row.right, 0.5), 'median');
  }
  // Follow the right-hand sidewalk in each direction, including the
  // surface lanes beside the flyover. Leave the stair approaches clear.
  for (const { spans, street } of paths) {
    if (street.bridge) continue;
    const avenue = street.avenue;
    if (!avenue && !street.arterial && street.width < 5) continue;
    for (const [a, b, c, d] of spans) {
      const length = Math.hypot(c[0] - d[0], c[1] - d[1]);
      for (let s = 6; s < length; s += avenue ? 13 : 38) {
        const t = s / length;
        const left = between(a, b, t),
          right = between(d, c, t);
        const seed = left[0] * 0.43 + left[1];
        if (!avenue && noise(seed) < 0.45) continue;
        const offset = (avenue ? 3.7 : 2.5) + noise(seed + 1) * 1.8;
        const side =
          avenue || noise(seed + 2) < 0.5 ? 1 + offset / street.width : -offset / street.width;
        plant(...between(left, right, side), 'street');
      }
    }
  }
  // Keep the channel open. Try both banks of each ring segment, letting
  // the water and lot masks reject the interior and built-up sections.
  for (let i = 1; i < data.river.length; i++) {
    const [x, z] = data.river[i - 1],
      [u, v] = data.river[i];
    const length = Math.hypot(u - x, v - z);
    for (let d = 3; d < length; d += 10)
      for (const side of [-1, 1]) {
        const reach = (5 + noise(d + i) * 10) * side;
        plant(
          x + ((u - x) * d - (v - z) * reach) / length,
          z + ((v - z) * d + (u - x) * reach) / length,
          'bank',
        );
      }
  }
  for (const points of data.groves) {
    const { minX, minZ, maxX, maxZ } = boundedPolygon(points, 0);
    for (let z = Math.max(-1200, minZ); z < Math.min(1200, maxZ); z += 11)
      for (let x = Math.max(-1100, minX); x < Math.min(1810, maxX); x += 11) {
        const seed = x + z * 8.13;
        const u = x + noise(seed) * 10,
          v = z + noise(seed + 1) * 10;
        if (pointInPolygon(u, v, points)) plant(u, v, 'woodland');
      }
  }
  // Small adjoining garden canopies break up the residential blocks
  // west of the avenue and south of the gym. Keep the retail strip open.
  for (let z = -1180; z < 1200; z += 28) {
    for (let x = -1100; x < (z > 620 ? 0 : -530); x += 28) {
      const seed = x * 1.13 + z * 3.79;
      const u = x + noise(seed) * 26,
        v = z + noise(seed + 1) * 26;
      if (u > -530 && u < -450) continue;
      plant(u, v, 'woodland');
      if (noise(seed + 2) < 0.45) plant(u + 9, v - 6, 'woodland');
    }
  }
  const terrace = buildings.find((b) => b.detail?.design === 'blue' && b.detail.kind === 'podium');
  if (terrace) {
    const atDeck = () => terrace.max[1] + 0.06;
    for (const u of [-18, -14, -9, 5, 10])
      trees.push(broadleaf(...BLUE_FRONT.point(u, 15.4), atDeck, 'terrace'));
    for (const u of [-36, -31, 31, 36, 40])
      trees.push(broadleaf(...BLUE_FRONT.point(u, 2), atDeck, 'terrace'));
  }
  return trees;
}

// The gym lot is mapped as one polygon. Estimate the beds between its
// service aisles without obstructing the open approach to the west doors.
export const GYM_PLANTERS: [number, number, 'acacia' | 'narra' | 'palm'][] = [
  [-455.9, 487, 'acacia'],
  [-456.5, 499, 'palm'],
  [-457.4, 509, 'narra'],
  [-458.1, 524, 'acacia'],
  [-459.4, 538, 'palm'],
  [-460.3, 550, 'acacia'],
  [-441.6, 484, 'palm'],
  [-440.5, 497, 'acacia'],
  [-439.6, 507, 'narra'],
  [-437.9, 534, 'palm'],
  [-437.1, 546, 'acacia'],
];

// Fill the narrow verges left between the roadside planting zones. The
// gate openings, bus bays and sightlines from the launch pads stay open.
export function roadsidePlanting(
  data: CampusData,
  city: Neighborhood,
  ground: GroundSampler,
  fixtures: CampusFixtures,
  trees: AcaciaTree[],
  approaches: MapPoint[][],
) {
  const reserved = campusGrid(data, 2);
  for (const path of approaches) reserved.road(path, 6);
  for (const s of fixtures.shelters) reserved.add(s.footprint, 1.6);
  for (const { point } of fixtures.poles) reserved.add([point], 1.1);
  for (const deck of city.decks) if (!deck.street) reserved.add(deck.obstacle.footprint!, 2.2);
  for (const { street, spans } of city.paths) {
    if (!street.avenue) reserved.road(street.points, street.width / 2 + 1.2);
    else for (const span of spans) reserved.add(span, 0.53);
  }
  const plants: AcaciaTree[] = [];
  for (const [x, z, form] of GYM_PLANTERS) {
    plants.push(
      form === 'acacia' ? createAcacia(x, z, ground) : broadleaf(x, z, ground, 'garden', form),
    );
    for (const offset of [-0.98, 0.91]) {
      const h = 0.92 + 0.52 * noise(z + offset),
        base = ground(x, z + offset);
      plants.push({
        x,
        z: z + offset,
        base,
        height: h,
        form: 'shrub',
        setting: 'garden',
        limbs: [],
        crowns: [
          {
            center: [x, base + h * 0.5, z + offset],
            radii: [1.19, h * 0.5, 0.98],
            shade: Math.floor(noise(x + offset) * 5),
          },
        ],
      });
    }
  }
  const trunks = new PlantingGrid();
  for (const tree of trees) trunks.add([[tree.x, tree.z]], tree.setting ? 5 : 8.5);
  function shrub(x: number, z: number, r: number, h: number, lift = 0) {
    if (reserved.blocked(x, z)) return;
    const base = ground(x, z);
    const seed = noise(x + 3.7 * z);
    plants.push({
      x,
      z,
      base,
      height: h,
      form: 'shrub',
      setting: 'garden',
      limbs: [],
      crowns: [
        {
          center: [x, base + lift + h * 0.38, z],
          radii: [r, h * 0.62, r * 0.94],
          shade: Math.floor(seed * 5),
        },
      ],
    });
  }
  // Keep the entrance axes clear while framing them with palms. All
  // foliage, including the low hedges, follows the campus tree switch.
  for (const b of city.buildings) if (b.detail?.kind === 'marker') trunks.add(b.footprint!, 4);
  for (const [a, b, width] of VENUE_BEDS) {
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const count = Math.floor(length / 1.17);
    for (let i = 0; i < count; i++) {
      const [x, z] = between(a, b, (i + 0.5) / count);
      shrub(x, z, width * 0.47, 0.75 + noise(z) * 0.62, 0.36);
    }
    const palms = Math.max(1, Math.floor(length / 11));
    for (let i = 0; i < palms; i++) {
      const [x, z] = between(a, b, (i + 0.45) / palms);
      if (!reserved.blocked(x, z) && !trunks.blocked(x, z))
        plants.push(broadleaf(x, z, ground, 'garden', 'palm'));
    }
  }
  for (const { street, spans } of city.paths) {
    if (
      !street.avenue ||
      street.bridge ||
      !street.cycleLane ||
      street.points[0][1] < street.points.at(-1)![1]
    )
      continue;
    for (const [a, b, c, d] of spans) {
      for (let z = Math.ceil(Math.max(-218, c[1])); z < Math.min(575, d[1]); z++) {
        const t = (z - d[1]) / (c[1] - d[1]);
        const [x] = between(
          between(a, b, t),
          between(d, c, t),
          1 + (4.9 + noise(z) * 0.77) / street.width,
        );
        if (z % 4 === 0 && !reserved.blocked(x, z) && !trunks.blocked(x, z)) {
          plants.push(createAcacia(x, z, ground));
          trunks.add([[x, z]], 12.5);
        }
        if (noise(z * 0.98) > 0.24)
          shrub(x - 0.96, z, 0.78 + noise(z) * 0.46, 0.7 + noise(z + 1) * 0.86);
      }
    }
  }
  const median = avenueMedian(city.paths);
  for (let i = 1; i < median.length; i++) {
    const a = median[i - 1],
      b = median[i];
    if (b.left[1] - a.left[1] > 6) continue;
    for (const t of [0.13, 0.38, 0.63, 0.88]) {
      const l = between(a.left, b.left, t),
        r = between(a.right, b.right, t);
      const width = r[0] - l[0];
      if (width < 1.66) continue;
      const [x, z] = between(l, r, 0.49 + 0.045 * Math.sin(l[1] * 0.65));
      shrub(x, z, Math.min(1.24, width * 0.37), 0.74 + noise(z) * 0.36, 0.19);
    }
  }
  return plants;
}

export function acaciaObstacle(tree: AcaciaTree): Obstacle {
  const { limbs, crowns } = tree;
  const min: Point3 = [Infinity, Infinity, Infinity];
  const max: Point3 = [-Infinity, -Infinity, -Infinity];
  for (const limb of limbs)
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(
        min[axis],
        limb.from[axis] - limb.bottomRadius,
        limb.to[axis] - limb.topRadius,
      );
      max[axis] = Math.max(
        max[axis],
        limb.from[axis] + limb.bottomRadius,
        limb.to[axis] + limb.topRadius,
      );
    }
  for (const crown of crowns)
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], crown.center[axis] - crown.radii[axis]);
      max[axis] = Math.max(max[axis], crown.center[axis] + crown.radii[axis]);
    }
  return {
    name:
      tree.form === 'shrub'
        ? 'shrub'
        : tree.form === 'palm' && tree.setting !== 'terrace'
          ? 'palm tree'
          : tree.setting
            ? 'broadleaf tree'
            : 'acacia tree',
    min,
    max,
    intersects(x, y, z, radius, halfHeight) {
      // Ellipsoid crowns leave genuine empty space underneath and between the lobes.
      if (
        crowns.some(
          (c) =>
            ((x - c.center[0]) / (c.radii[0] + radius)) ** 2 +
              ((y - c.center[1]) / (c.radii[1] + halfHeight)) ** 2 +
              ((z - c.center[2]) / (c.radii[2] + radius)) ** 2 <
            1,
        )
      )
        return true;
      return limbs.some((l) => {
        // Scale vertical distance to account for the much flatter aircraft envelope.
        const vertical = (l.bottomRadius + radius) / (l.bottomRadius + halfHeight);
        const dx = l.to[0] - l.from[0];
        const dy = (l.to[1] - l.from[1]) * vertical;
        const dz = l.to[2] - l.from[2];
        const px = x - l.from[0];
        const py = (y - l.from[1]) * vertical;
        const pz = z - l.from[2];
        const t = Math.max(
          0,
          Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)),
        );
        const r = l.bottomRadius + (l.topRadius - l.bottomRadius) * t + radius;
        return (px - t * dx) ** 2 + (py - t * dy) ** 2 + (pz - t * dz) ** 2 < r * r;
      });
    },
  };
}
