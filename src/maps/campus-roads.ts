import type { MapPoint, Obstacle } from '../flight/simulation';
import type { CampusFeature } from './maps';
import type { GroundSampler } from './terrain';

export const COLLEGE_LANE = 25766798;

export const isWalk = (f: CampusFeature) =>
  ['footway', 'path', 'steps', 'pedestrian'].includes(f.type!);

// OSM supplies few measured widths here. Estimate the rest by use, allowing
// for the signed cycle lane on the main loop, separately from the sidewalks.
export function campusRoadWidth(f: CampusFeature): number {
  if (f.width) return f.width;
  if (f.id === 360820616) return 4.2; // SEC covered walk
  if (f.type === 'pedestrian') return f.id === COLLEGE_LANE ? 4.4 : 4;
  if (f.footway === 'sidewalk' || f.type === 'path') return 1.8;
  if (f.type === 'steps') return 2.1;
  if (isWalk(f)) return f.covered ? 3.2 : 2.5;
  if (f.cycleLane) return f.oneway ? 7.2 : 7.8;
  if (f.service === 'driveway' || f.service === 'alley') return 3.6;
  if (f.service === 'parking_aisle') return 4.6;
  if (f.name) return f.oneway ? 4.8 : 6.2;
  return f.oneway ? 4 : 5;
}

export type RoadSpan = [MapPoint, MapPoint, MapPoint, MapPoint];

// Share the same cross-section at each bend, including the seam of a loop.
// Cap the miter to keep a hairpin from projecting across a nearby building.
export function roadSpans(points: MapPoint[], width: number, offset = 0): RoadSpan[] {
  const path = points.filter(
    ([x, z], i) => !i || Math.hypot(x - points[i - 1][0], z - points[i - 1][1]) > 0.001,
  );
  if (path.length < 2) return [];
  const last = path.length - 1;
  const closed = path[0][0] === path[last][0] && path[0][1] === path[last][1];
  const normals = path.slice(1).map(([x, z], i): MapPoint => {
    const dx = x - path[i][0],
      dz = z - path[i][1],
      len = Math.hypot(dx, dz);
    return [-dz / len, dx / len];
  });
  const sections = path.map(([x, z], i) => {
    const before = normals[i - 1] ?? normals[closed ? last - 1 : 0];
    const after = normals[i] ?? normals[closed ? 0 : last - 1];
    const scale = 1 / Math.max(0.5, 1 + before[0] * after[0] + before[1] * after[1]);
    const nx = (before[0] + after[0]) * scale,
      nz = (before[1] + after[1]) * scale;
    const side = (d: number): MapPoint => [x + nx * d, z + nz * d];
    return [side(offset - width / 2), side(offset + width / 2)];
  });
  return sections.slice(1).map(([l, r], i) => [sections[i][0], l, r, sections[i][1]]);
}

// The mapped centerline runs north to south. The brick promenade lies east
// of the asphalt, separated by a strip of acacias from Old Rizal to Schmitt.
export function redBrickRoad(lane: CampusFeature): RoadSpan[] {
  return roadSpans(lane.points.slice(4), 6.5, -8.3);
}

// Entrance courts link the main pedestrian paths to the recessed lobbies.
export const COLLEGE_APPROACHES = [
  ...roadSpans(
    [
      [-315.28, -130.21],
      [-308.5, -147],
      [-318, -168],
      [-322, -181],
    ],
    7.6,
  ),
  ...roadSpans(
    [
      [-298, 119],
      [-283.4, 154.5],
    ],
    4.2,
  ),
  ...roadSpans(
    [
      [-282.9, -11.8],
      [-263, -12.5],
      [-252, -26],
    ],
    5.6,
  ),
];

// Short returns from the curved gallery to the brick stair cores and Escaler
// are visible from above but absent from the OSM pedestrian centerlines.
export const SEC_LINKS = [
  ...roadSpans(
    [
      [-204.8, 166.45],
      [-206.4, 176],
    ],
    4,
  ),
  ...roadSpans(
    [
      [-181.6, 170.5],
      [-180.85, 188],
    ],
    4,
  ),
  ...roadSpans(
    [
      [-145.5, 150.4],
      [-154, 164],
      [-147.8, 177.6],
    ],
    3.6,
  ),
];

// Compact light collars near the tops of alternating walkway posts.
// Share the positions with the nighttime pavement illumination.
export function walkLights(walk: CoveredWalk) {
  return walk.posts.filter((_, index) => index % 2 === 0);
}

export interface CoveredWalk {
  name: string;
  roofs: MapPoint[][];
  posts: MapPoint[];
  clearance: number;
  thickness: number;
  postWidth: number;
}

export function coveredWalks(features: CampusFeature[]): CoveredWalk[] {
  const paths = features
    .filter((f) => f.kind === 'road' && f.covered && isWalk(f))
    .map((f) => ({
      points: f.points,
      area: f.area,
      name: f.name,
      width: campusRoadWidth(f),
      sec: f.id === 360820616,
      dorm: false,
    }));
  DORM_WALKS.forEach((points, i) =>
    paths.push({
      points,
      name: i ? 'Eliazo walkway' : 'Cervini walkway',
      width: 2.6,
      sec: false,
      dorm: true,
      area: false,
    }),
  );
  return paths.map(({ points, area, name, width, sec, dorm }) => {
    const roofs = area ? [points] : roadSpans(points, width);
    if (sec) roofs.push(...SEC_LINKS);
    const posts: MapPoint[] = [];
    const row = (a: MapPoint, b: MapPoint) => {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.hypot(dx, dz);
      if (length < 3) return;
      const bays = Math.ceil(length / 7);
      for (let j = 0; j <= bays; j++) {
        const x = a[0] + (dx * j) / bays,
          z = a[1] + (dz * j) / bays;
        if (!posts.some(([u, v]) => Math.hypot(u - x, v - z) < 2)) posts.push([x, z]);
      }
    };
    if (area) points.forEach((p, i) => row(p, points[(i + 1) % points.length]));
    else
      for (const [a, b, c, d] of roofs) {
        row(a, b);
        row(d, c);
      }
    return {
      name: name || (sec ? 'SEC Walk' : 'Covered walkway'),
      roofs,
      posts,
      clearance: sec ? 3.55 : dorm ? 2.82 : 3.1,
      thickness: sec ? 0.58 : dorm ? 0.16 : 0.3,
      postWidth: sec ? 0.52 : dorm ? 0.13 : 0.24,
    };
  });
}

export function walkObstacles(walk: CoveredWalk, ground: GroundSampler): Obstacle[] {
  const { name, clearance, thickness, postWidth } = walk;
  const obstacles = walk.roofs.map((footprint): Obstacle => {
    const xs = footprint.map((p) => p[0]),
      zs = footprint.map((p) => p[1]);
    const heights = footprint.map(([x, z]) => ground(x, z) + clearance);
    return {
      name,
      footprint,
      min: [Math.min(...xs), Math.min(...heights) - 1, Math.min(...zs)],
      max: [Math.max(...xs), Math.max(...heights) + thickness + 1, Math.max(...zs)],
      topAt: (x, z) => ground(x, z) + clearance + thickness,
      intersects: (x, y, z, _radius, halfHeight) => y + halfHeight > ground(x, z) + clearance,
    };
  });
  const r = postWidth / 2;
  for (const [x, z] of walk.posts) {
    const y = ground(x, z);
    obstacles.push({
      name: name + ' column',
      min: [x - r, y - 0.1, z - r],
      max: [x + r, y + clearance, z + r],
    });
  }
  return obstacles;
}

// Dormitory Drive opens into a drop-off around a grass island at Cervini.
// The other two drop-offs already have OSM centerlines. Extend their paving
// to the entrances and reserve the approaches when scattering acacias.
export const CERVINI_DRIVE: MapPoint[] = [
  [104.5, 64],
  [116, 60],
  [128, 62],
  [130, 68],
  [137.7, 69],
  [137.9, 85],
  [132, 91],
  [120, 94],
  [110, 89],
];
export const NORTH_PARKING: MapPoint[] = [
  [208, 16],
  [222, 16],
  [231, 18],
  [244, 21],
  [228, 38],
  [217, 39],
  [212, 27],
];
const DORM_WALKS: MapPoint[][] = [
  [
    [135.9, 80],
    [136.1, 94.5],
  ],
  [
    [143.35, 121.9],
    [143.5, 127.9],
  ],
];
export const DORM_PATHS = [
  ...DORM_WALKS.flatMap((w) => roadSpans(w, 2.6)),
  ...roadSpans(
    [
      [136.1, 94.5],
      [136.2, 107.7],
      [143.35, 121.9],
    ],
    2.5,
  ),
  ...roadSpans(
    [
      [137.9, 76],
      [127, 76],
      [107, 76],
    ],
    3.2,
  ),
  ...roadSpans(
    [
      [146, 132.2],
      [141, 132.2],
    ],
    8.4,
  ),
  ...roadSpans(
    [
      [202, 57],
      [207, 54.5],
      [218, 57],
      [226, 59],
    ],
    2.4,
  ),
  ...roadSpans(
    [
      [222.4, 46.95],
      [218.2, 59.5],
    ],
    4.2,
  ),
  ...roadSpans(
    [
      [221.2, 63.5],
      [230.6, 49.5],
    ],
    5.4,
  ),
  ...roadSpans(
    [
      [202, 79],
      [211, 81],
      [215, 64],
    ],
    2.25,
  ),
  ...roadSpans(
    [
      [101.5, 130],
      [120, 130],
    ],
    2.5,
  ),
];
