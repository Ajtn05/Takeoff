import type { MapPoint, Obstacle } from '../flight/simulation';
import { SILVERSTONE_CIRCUIT, silverstoneRoad as road } from './silverstone';

// Apex, length on either side, inside direction, paved escape and gravel
// in metres. The wide traps are on the outside of the faster corners.
const bends = [
  [275, 122, 1, 12, 17],
  [420, 95, -1, 7, 9],
  [712, 110, 1, 14, 13],
  [862, 105, -1, 6, 12],
  [1080, 105, -1, 6, 12],
  [1805, 170, -1, 13, 20],
  [2030, 207, 1, 10, 22],
  [2390, 156, 1, 6, 10],
  [2930, 195, 1, 17, 22],
  [3463, 92, -1, 6, 8],
  [3563, 115, 1, 10, 14],
  [3740, 124, -1, 10, 11],
  [3895, 148, 1, 9, 13],
  [4052, 106, -1, 5, 10],
  [4925, 230, 1, 15, 20],
  [5384, 110, -1, 11, 17],
  [5478, 103, 1, 9, 14],
  [5600, 129, 1, 9, 13],
];

export function verge(distance: number, side: number) {
  let paving = 0,
    gravel = 0,
    kerb = 0;
  for (const [apex, span, inside, escape, trap] of bends) {
    const t = (distance - apex) / span;
    if (Math.abs(t) > 1) continue;
    const extent = (1 + Math.cos(Math.PI * t)) * 0.5;
    if (side !== inside) {
      paving = Math.max(paving, escape * extent);
      gravel = Math.max(gravel, trap * extent);
    }
    // Apex kerbs and shorter exit kerbs. Leave the straights bare.
    const edge = side === inside ? Math.abs(t) : Math.abs(t - 0.65) * 1.7;
    kerb = Math.max(kerb, Math.min(1, (0.64 - edge) * 9));
  }
  const paved = SILVERSTONE_CIRCUIT.roadWidth;
  const shoulder = paved / 2 + 0.5 + kerb * 2.45;
  return { kerb, shoulder, apron: shoulder + paving, trap: shoulder + paving + gravel };
}

const bridge = road.pose(27);
export const gantry = [
  { offset: 0, bottom: 6.15, width: 24, height: 2.35 },
  { offset: -11.5, bottom: 0, width: 0.85, height: 8.5 },
  { offset: 11.5, bottom: 0, width: 0.85, height: 8.5 },
].map(({ offset, bottom, width, height }) => ({
  name: 'Start light gantry',
  point: [
    bridge.x + offset * Math.cos(bridge.heading),
    bridge.z + offset * Math.sin(bridge.heading),
  ] as MapPoint,
  heading: bridge.heading,
  size: [width, bottom + height, 1.28],
  bottom,
}));

export type Barrier = { points: MapPoint[]; pit: boolean };
function makeBarriers() {
  const rows: Barrier[] = [];
  for (const side of [-1, 1]) {
    let run: MapPoint[] = [];
    for (let d = -282; d < road.length - 275; d += 6) {
      const { x, z, heading } = road.pose(d);
      const { trap } = verge(d < 0 ? d + road.length : d, side);
      const turn = Math.sin(road.pose(d + 16).heading - road.pose(d - 16).heading) * side;
      // Break the inside rail at hairpins where the offset would fold
      // back on itself. Leave room for the pit entry, exit and garages.
      if ((side === 1 && d < 341) || turn > 0.72) {
        if (run.length > 1) rows.push({ points: run, pit: false });
        run = [];
        continue;
      }
      const mainStraight = Math.max(0, Math.min(1, (d + 282) / 80, (258 - d) / 60));
      const offset = side * Math.max(trap + 6, side < 0 ? 20 + 13 * mainStraight : 20);
      run.push([x + offset * Math.cos(heading), z + offset * Math.sin(heading)]);
    }
    if (run.length > 1) rows.push({ points: run, pit: false });
  }
  const points: MapPoint[] = [];
  for (let d = -180; d <= 186; d += 6) {
    const { x, z, heading } = road.pose(d);
    points.push([x + 11.8 * Math.cos(heading), z + 11.8 * Math.sin(heading)]);
  }
  rows.push({ points, pit: true });
  return rows;
}

export const barriers = makeBarriers();
export const barrierObstacles: Obstacle[] = barriers.flatMap(({ points, pit }) => {
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < points.length - 1; i += 12) {
    const section = points.slice(i, i + 13);
    const edge = (side: number) =>
      section.map(([x, z], j): MapPoint => {
        const [ax, az] = section[Math.max(j - 1, 0)],
          [bx, bz] = section[Math.min(j + 1, section.length - 1)];
        const k = (side * 0.25) / Math.hypot(bx - ax, bz - az);
        return [x + (bz - az) * k, z - (bx - ax) * k];
      });
    const footprint = [...edge(1), ...edge(-1).reverse()];
    const xs = footprint.map((p) => p[0]),
      zs = footprint.map((p) => p[1]);
    obstacles.push({
      name: pit ? 'Pit wall' : 'Catch fence',
      footprint,
      min: [Math.min(...xs), 0, Math.min(...zs)],
      max: [Math.max(...xs), pit ? 1.15 : 3.5, Math.max(...zs)],
    });
  }
  return obstacles;
});
