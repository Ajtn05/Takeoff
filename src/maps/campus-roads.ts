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

export interface CoveredWalk {
  name: string;
  roofs: MapPoint[][];
  posts: MapPoint[];
  clearance: number;
  thickness: number;
  postWidth: number;
}

export function coveredWalks(features: CampusFeature[]): CoveredWalk[] {
  return features
    .filter((f) => f.kind === 'road' && f.covered && isWalk(f))
    .map((f) => {
      const sec = f.id === 360820616;
      const roofs = f.area ? [f.points] : roadSpans(f.points, campusRoadWidth(f));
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
      if (f.area) f.points.forEach((p, i) => row(p, f.points[(i + 1) % f.points.length]));
      else
        for (const [a, b, c, d] of roofs) {
          row(a, b);
          row(d, c);
        }
      return {
        name: f.name || (sec ? 'SEC Walk' : 'Covered walkway'),
        roofs,
        posts,
        clearance: sec ? 3.55 : 3.1,
        thickness: sec ? 0.58 : 0.3,
        postWidth: sec ? 0.52 : 0.24,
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
