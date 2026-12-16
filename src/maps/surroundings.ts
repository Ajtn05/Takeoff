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
  const pad = margin + 65;
  const padSq = pad * pad;
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < river.length; i++) {
    const [rx, rz] = river[i];
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (rz < minZ) minZ = rz;
    if (rz > maxZ) maxZ = rz;
  }
  const west = minX - pad;
  const east = maxX + pad;
  const north = minZ - pad;
  const south = maxZ + pad;
  const bank = river.map((a, j) => {
    const b = river[(j + 1) % river.length];
    return {
      a,
      b,
      minX: (a[0] < b[0] ? a[0] : b[0]) - pad,
      maxX: (a[0] > b[0] ? a[0] : b[0]) + pad,
      minZ: (a[1] < b[1] ? a[1] : b[1]) - pad,
      maxZ: (a[1] > b[1] ? a[1] : b[1]) + pad,
    };
  });
  const colStart = Math.max(0, Math.ceil((west - grid.minX) / grid.step));
  const colEnd = Math.min(grid.columns - 1, Math.floor((east - grid.minX) / grid.step));
  const rowStart = Math.max(0, Math.ceil((north - grid.minZ) / grid.step));
  const rowEnd = Math.min(grid.rows - 1, Math.floor((south - grid.minZ) / grid.step));
  const { heights, columns, step } = grid;
  for (let row = rowStart; row <= rowEnd; row++) {
    const z = grid.minZ + row * step;
    const rowOffset = row * columns;
    const inRiverZ = z >= minZ && z <= maxZ;
    for (let col = colStart; col <= colEnd; col++) {
      const x = grid.minX + col * step;
      let distanceSq = Infinity;
      if (inRiverZ && x >= minX && x <= maxX && pointInPolygon(x, z, river)) {
        distanceSq = 0;
      } else {
        for (let bi = 0; bi < bank.length; bi++) {
          const seg = bank[bi];
          if (z < seg.minZ || z > seg.maxZ || x < seg.minX || x > seg.maxX) continue;
          const d = distanceToSegmentSq(x, z, seg.a, seg.b);
          if (d < distanceSq) distanceSq = d;
        }
      }
      if (distanceSq > padSq) continue;
      const i = rowOffset + col;
      heights[i] = 5.1 + (heights[i] - 5.1) * ease(Math.sqrt(distanceSq) - margin, 65);
    }
  }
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
  const roads = paths
    .filter((p) => !p.street.bridge)
    .flatMap((p) => p.spans)
    .map((span) => {
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;
      for (let i = 0; i < span.length; i++) {
        const [sx, sz] = span[i];
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sz < minZ) minZ = sz;
        if (sz > maxZ) maxZ = sz;
      }
      return { span, minX, maxX, minZ, maxZ };
    });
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
    const pad = r * Math.SQRT2;
    for (let i = 0; i < roads.length; i++) {
      const road = roads[i];
      if (
        x >= road.minX - pad &&
        x <= road.maxX + pad &&
        z >= road.minZ - pad &&
        z <= road.maxZ + pad &&
        overlapsFootprint(x, z, road.span, pad)
      )
        return;
    }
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
