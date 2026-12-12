import { overlapsFootprint, type MapPoint, type Obstacle } from '../flight/simulation';
import { roadSpans } from './campus-roads';
import { footprintCenter, roofHeight, type RoofFace, type Vertex } from './building-geometry';
import type { GroundSampler, TerrainGrid } from './terrain';

interface Street {
  points: MapPoint[];
  width: number;
  arterial?: boolean;
  bridge?: string;
}
export interface NeighborhoodData {
  streets: Street[];
  river: MapPoint[];
  buildings: { points: MapPoint[]; height: number; name?: string }[];
}
export interface Neighborhood {
  data: NeighborhoodData;
  buildings: Obstacle[];
  decks: { roof: RoofFace[]; obstacle: Obstacle }[];
  piers: Obstacle[];
}

// Leave a skirt of scenery beyond the practice boundary on all four sides.
// The university perimeter still controls campus tree placement and launches.
export const FLIGHT_AREA: MapPoint[] = [
  [-950, -980],
  [-830, -1100],
  [1580, -1100],
  [1700, -980],
  [1700, 980],
  [1580, 1100],
  [-830, 1100],
  [-950, 980],
];

export function gradeRiver(grid: TerrainGrid, river: MapPoint[]) {
  // SRTM blends the banks with the channel. Set all vertices touching the
  // water to one local level so the ground sampler and river agree.
  const west = Math.min(...river.map(([x]) => x)) - 45;
  grid.heights.forEach((_, i) => {
    const x = grid.minX + (i % grid.columns) * grid.step;
    if (x < west) return;
    const z = grid.minZ + Math.floor(i / grid.columns) * grid.step;
    if (overlapsFootprint(x, z, river, grid.step * Math.SQRT2)) grid.heights[i] = 5.1;
  });
}

function solid(footprint: MapPoint[], bottom: number, top: number, name: string): Obstacle {
  const xs = footprint.map((p) => p[0]),
    zs = footprint.map((p) => p[1]);
  return {
    name,
    footprint,
    min: [Math.min(...xs), bottom, Math.min(...zs)],
    max: [Math.max(...xs), top, Math.max(...zs)],
  };
}

export const DECK_THICKNESS = 1.15;
export function neighborhood(data: NeighborhoodData, ground: GroundSampler): Neighborhood {
  const buildings = data.buildings.map(({ points, height, name }) => {
    const levels = points.map((p) => ground(...p));
    const base = ground(...footprintCenter(points));
    return solid(
      points,
      Math.min(base, ...levels) - 0.5,
      Math.max(base + height, Math.max(...levels) + 0.8),
      name ?? (points[0][0] < 0 ? 'Loyola Heights building' : 'Marikina building'),
    );
  });
  const decks: Neighborhood['decks'] = [],
    piers: Obstacle[] = [];
  for (const street of data.streets) {
    if (!street.bridge) continue;
    const flyover = street.bridge === 'Katipunan Avenue';
    const name = flyover ? 'Katipunan flyover' : 'Marikina river bridge';
    const points = street.points;
    const level = (p: MapPoint) => {
      if (flyover) return ground(...p) + Math.min(8.5, Math.max(0, (p[1] - 582) * 0.061)) + 0.14;
      const a = points[0],
        b = points.at(-1)!;
      const t = (p[0] - a[0]) / (b[0] - a[0]);
      return ground(...a) * (1 - t) + ground(...b) * t + Math.sin(t * Math.PI) * 2.1 + 0.14;
    };
    for (const span of roadSpans(points, street.width)) {
      const [a, b, c, d] = span.map((p): Vertex => [p[0], level(p), p[1]]);
      const roof: RoofFace[] = [
        [a, b, d],
        [d, b, c],
      ];
      const heights = [a[1], b[1], c[1], d[1]];
      const obstacle = solid(
        span,
        Math.min(...heights) - DECK_THICKNESS,
        Math.max(...heights),
        name,
      );
      const surface = { roof, wallHeight: obstacle.max[1], height: obstacle.max[1] };
      const top = (x: number, z: number) => roofHeight(surface, x, z);
      obstacle.topAt = top;
      obstacle.intersects = (x, y, z, _r, h) => y + h > top(x, z) - DECK_THICKNESS;
      decks.push({ roof, obstacle });
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 34);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const x = ((a[0] + d[0]) * (1 - t)) / 2 + ((b[0] + c[0]) * t) / 2;
        const z = ((a[2] + d[2]) * (1 - t)) / 2 + ((b[2] + c[2]) * t) / 2;
        const high = top(x, z) - DECK_THICKNESS + 0.06;
        if (high < ground(x, z) + 1) continue;
        piers.push({
          name: name + ' pier',
          min: [x - 1.2, ground(x, z) - 0.4, z - 1.2],
          max: [x + 1.2, high, z + 1.2],
        });
      }
    }
  }
  return { data, buildings, decks, piers };
}
