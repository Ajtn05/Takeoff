import {
  overlapsFootprint,
  pointInPolygon,
  type MapPoint,
  type Obstacle,
} from '../flight/simulation';
import { cityBlocks, solid, type CityBlock } from './katipunan';
import { between, distanceToSegmentSq, streetSpans, strip } from './streets';
import { roadSpans, type RoadSpan } from './campus-roads';
import { roofHeight, type RoofFace, type Vertex } from './building-geometry';
import { terrainHeight, type GroundSampler, type TerrainGrid } from './terrain';

export interface Street {
  avenue?: boolean;
  lanes?: number;
  cycleLane?: boolean;
  crossings?: number[];
  points: MapPoint[];
  width: number;
  arterial?: boolean;
  bridge?: string;
}
export interface CityBuilding {
  points: MapPoint[];
  forecourt?: MapPoint[];
  height: number;
  id?: number;
  name?: string;
  levels?: number;
  parts?: { points: MapPoint[]; height: number; levels: number }[];
}
export interface NeighborhoodData {
  trees: MapPoint[];
  groves: MapPoint[][];
  clearings: MapPoint[][];
  footbridges: { points: MapPoint[]; stairs: [MapPoint, MapPoint][]; link?: MapPoint[] }[];
  streets: Street[];
  river: MapPoint[];
  buildings: CityBuilding[];
}
export interface Neighborhood {
  data: NeighborhoodData;
  buildings: CityBlock[];
  paths: ReturnType<typeof streetSpans>;
  decks: Deck[];
  railings: Obstacle[];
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

function ease(distance: number, span: number) {
  const t = Math.min(1, Math.max(0, distance / span));
  return t * t * (3 - 2 * t);
}

// Trace both carriageways through the radar grid. Give them one gradual
// longitudinal grade and blend the verges back into the hillside.
export function gradeAvenue(grid: TerrainGrid, streets: Street[]) {
  const roads = streets.filter((s) => s.avenue);
  const rows = Array.from({ length: grid.rows }, (_, r) => {
    const z = grid.minZ + r * grid.step;
    const xs: number[] = [];
    for (const { points } of roads)
      for (let i = 1; i < points.length; i++) {
        const [x0, z0] = points[i - 1],
          [x1, z1] = points[i];
        if (z0 > z === z1 > z) continue;
        xs.push(x0 + ((x1 - x0) * (z - z0)) / (z1 - z0));
      }
    if (!xs.length) return;
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    return { x, h: terrainHeight(grid, x, z) };
  });
  rows.forEach((row, r) => {
    if (!row) return;
    let sum = 0,
      total = 0;
    for (let k = -3; k <= 3; k++) {
      const q = rows[r + k];
      if (!q) continue;
      const weight = 4 - Math.abs(k);
      sum += q.h * weight;
      total += weight;
    }
    for (let c = 0; c < grid.columns; c++) {
      const dx = Math.abs(grid.minX + c * grid.step - row.x);
      const i = r * grid.columns + c;
      grid.heights[i] += (sum / total - grid.heights[i]) * (1 - ease(dx - 22, 54));
    }
  });
}

export function gradeRiver(grid: TerrainGrid, river: MapPoint[]) {
  // Keep every triangle touching water level. Outside it, ease into the
  // survey instead of cutting a one-cell cliff through the banks.
  const margin = grid.step * Math.SQRT2;
  const west = Math.min(...river.map(([x]) => x)) - margin - 65;
  const east = Math.max(...river.map(([x]) => x)) + margin + 65;
  const bank = river.map((a, j) => ({ a, b: river[(j + 1) % river.length] }));
  grid.heights.forEach((h, i) => {
    const x = grid.minX + (i % grid.columns) * grid.step;
    if (x < west || x > east) return;
    const z = grid.minZ + Math.floor(i / grid.columns) * grid.step;
    let distanceSq = Infinity;
    if (pointInPolygon(x, z, river)) distanceSq = 0;
    else
      for (const { a, b } of bank) {
        if (z < Math.min(a[1], b[1]) - margin - 65 || z > Math.max(a[1], b[1]) + margin + 65)
          continue;
        distanceSq = Math.min(distanceSq, distanceToSegmentSq(x, z, a, b));
      }
    if (distanceSq > (margin + 65) ** 2) return;
    grid.heights[i] = 5.1 + (h - 5.1) * ease(Math.sqrt(distanceSq) - margin, 65);
  });
}

export const DECK_THICKNESS = 1.15;
interface Deck {
  roof: RoofFace[];
  rails: RoadSpan[];
  obstacle: Obstacle;
  thickness: number;
  street?: Street;
  stairs?: boolean;
  distance: number;
}

// Deck, soffit, and parapets share an elevation function for rendering
// and collision. The space between supports is open beneath each slab.
function slab(name: string, span: RoadSpan, level: (p: MapPoint) => number, thickness: number) {
  const [a, b, c, d] = span.map((p): Vertex => [p[0], level(p), p[1]]);
  const roof: RoofFace[] = [
    [a, b, d],
    [d, b, c],
  ];
  const heights = [a[1], b[1], c[1], d[1]];
  const obstacle = solid(span, Math.min(...heights) - thickness, Math.max(...heights), name);
  const surface = { roof, wallHeight: obstacle.max[1], height: obstacle.max[1] };
  const top = (x: number, z: number) => roofHeight(surface, x, z);
  obstacle.topAt = top;
  obstacle.intersects = (x, y, z, _r, h) => y + h > top(x, z) - thickness;
  return { roof, obstacle, thickness };
}

export function neighborhood(data: NeighborhoodData, ground: GroundSampler): Neighborhood {
  const paths = streetSpans(data.streets);
  const roads = paths.filter((p) => !p.street.bridge).flatMap((p) => p.spans);
  const buildings = data.buildings.flatMap((lot) => cityBlocks(lot, ground));
  const decks: Deck[] = [],
    piers: Obstacle[] = [],
    railings: Obstacle[] = [];
  function add(
    span: RoadSpan,
    name: string,
    level: (p: MapPoint) => number,
    distance: number,
    street?: Street,
    stairs = false,
  ) {
    const deck = slab(name, span, level, street ? DECK_THICKNESS : 0.46);
    const w = (street ? 0.26 : 0.12) / (street?.width ?? (stairs ? 2.1 : 2.8));
    const h = street ? 0.78 : 1.06;
    const rails = [strip(span, 0, w), strip(span, 1 - w, 1)];
    decks.push({ ...deck, rails, street, stairs, distance });
    for (const edge of rails)
      railings.push(
        slab(name + ' railing', edge, (p) => deck.obstacle.topAt!(...p) + h, h).obstacle,
      );
    return deck;
  }
  function pier(name: string, [x, z]: MapPoint, top: number, r: number) {
    const bottom = ground(x, z) - 0.4;
    if (top < bottom + 1.4) return;
    if (roads.some((span) => overlapsFootprint(x, z, span, r * Math.SQRT2))) return;
    piers.push({
      name: name + ' pier',
      min: [x - r, bottom, z - r],
      max: [x + r, top + 0.06, z + r],
    });
  }
  for (const street of data.streets) {
    if (!street.bridge) continue;
    const flyover = street.bridge === 'Katipunan Avenue';
    const name = flyover ? 'Katipunan flyover' : 'Marikina river bridge';
    const start = street.points[0],
      end = street.points.at(-1)!;
    const level = (p: MapPoint) => {
      if (flyover) {
        const run = Math.min(p[1] - 582, 1262 - p[1]);
        return ground(...p) + 8.5 * ease(run, 177) + 0.1;
      }
      const t = (p[0] - start[0]) / (end[0] - start[0]);
      const arch = ground(...start) * (1 - t) + ground(...end) * t + Math.sin(t * Math.PI) * 2.1;
      return Math.max(ground(...p), arch) + 0.1;
    };
    // Short chords describe the two vertical curves without adding a
    // new pier at every sampling point.
    const path: MapPoint[] = [start];
    for (let i = 1; i < street.points.length; i++) {
      const p = street.points[i - 1],
        q = street.points[i];
      const length = Math.hypot(p[0] - q[0], p[1] - q[1]);
      const n = Math.ceil(length / 17);
      for (let j = 1; j <= n; j++) path.push(between(p, q, j / n));
    }
    let distance = 0;
    for (const [i, span] of roadSpans(path, street.width).entries()) {
      const deck = add(span, name, level, distance, street);
      const a = path[i],
        b = path[i + 1];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = (17 + 34 * Math.ceil((distance - 17) / 34) - distance) / length;
      if (t >= 0 && t < 1) {
        const p = between(a, b, t);
        pier(name, p, deck.obstacle.topAt!(...p) - deck.thickness, 1.2);
      }
      distance += length;
    }
  }
  for (const { points, stairs, link } of data.footbridges) {
    const name = 'Katipunan footbridge';
    const level = Math.max(...points.map((p) => ground(...p))) + 6.2;
    for (const span of roadSpans(points, 2.8)) add(span, name, () => level, 0);
    if (link) {
      for (const span of roadSpans(link, 2.8)) add(span, name, () => level, 0);
      pier(name, link[1], level - 0.46, 0.52);
    }
    for (const p of [points[0], points.at(-1)!]) pier(name, p, level - 0.46, 0.52);
    for (const [a, b] of stairs) {
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const y = ground(...b) + 0.11;
      const ramp = ([x, z]: MapPoint) =>
        level + ((y - level) * ((x - a[0]) * dx + (z - a[1]) * dz)) / (dx * dx + dz * dz);
      add(roadSpans([a, b], 2.1)[0], name + ' stairs', ramp, 0, undefined, true);
    }
  }
  return { data, paths, buildings, decks, piers, railings };
}
