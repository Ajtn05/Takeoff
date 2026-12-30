import type { Obstacle } from '../flight/simulation';
import {
  facadeFrame,
  rectangle,
  roofHeight,
  solid,
  type Vertex,
  type BuildingPart,
} from './building-geometry';
import { frontFrame } from './campus-architecture';
import { COURTS, HS_COURTS, LS_COURTS } from './campus-facilities';
import type { CampusFeature } from './core';

export const COURT_FLOOR = 0.052;
export const RIM = 3.05;

// The venue lists specify eight courts at Loyola and four at AGS. Fit
// practice courts and their runoffs inside the mapped eaves and columns.
export function basketballCourts(feature: CampusFeature) {
  const wall = frontFrame(feature.points, COURTS.get(feature.id)![0]);
  function court(u: number, d: number, length = 28, width = 15, crosswise = false) {
    const end = (s: number) => (crosswise ? wall.point(u, d + s) : wall.point(u + s, d));
    const frame = facadeFrame(end(-1), end(1));
    const hoops = [-1, 1].map((side) => {
      const x = side * (length / 2 - 1.2);
      return facadeFrame(frame.point(x, side), frame.point(x, -side));
    });
    return { frame, length, width, hoops };
  }
  switch (feature.id) {
    case LS_COURTS:
      return [-14.6, 14.6].flatMap((u) =>
        [7.7, 22.3, 36.9, 51.5].map((d) => court(u, d, 26, 13.2)),
      );
    case 25775192:
      return [-29.95, -16.7, -3.45, 9.8].map((u) => court(u, 16.5, 27, 12.3, true));
    case HS_COURTS:
      return [-30, 0, 30].map((u) => court(u, 20));
    default:
      return [court(0, 12.6)];
  }
}

export function hoopObstacles(
  f: CampusFeature,
  roof: BuildingPart,
  base: number,
  obstacles: Obstacle[],
) {
  const floor = base + COURT_FLOOR;
  for (const { hoops } of basketballCourts(f)) {
    for (const frame of hoops) {
      obstacles.push(
        solid(rectangle(frame, 0, 0, 1.8, 0.1), floor + 2.9, floor + 4.02, 'backboard'),
        solid(
          rectangle(frame, 0, -0.38, 0.48, 0.48),
          floor + RIM - 0.42,
          floor + RIM + 0.03,
          'basketball net',
        ),
      );
      for (const u of [-0.56, 0.56]) {
        const top = base + roofHeight(roof, ...frame.point(u, 0.58)) - roof.thickness!;
        obstacles.push(
          solid(rectangle(frame, u, 0.32, 0.092, 0.63), floor + 3.29, top, 'backboard support'),
        );
      }
    }
  }
}

export interface Rafter {
  a: Vertex;
  b: Vertex;
  light: Vertex;
}
export const RAFTER_DEPTH = 0.83;

// Run the trusses from eave to eave. Clip at the projecting AGS wing and
// split the two Loyola roof bays at their shared valley.
export function courtRafters(
  f: CampusFeature,
  roof: BuildingPart,
  base: number,
  obstacles: Obstacle[],
) {
  const [edge, bays] = COURTS.get(f.id)!;
  const frame = frontFrame(roof.points, edge);
  const outline = roof.points.map((p) => frame.local(...p));
  const depth = Math.max(...outline.map((p) => p[1]));
  const n = 2 * Math.round(frame.span / 16);
  const rafters: Rafter[] = [];
  for (let j = 0; j < n; j++) {
    const u = frame.span * ((j + 0.5) / n - 0.5);
    let end = 0;
    for (const [i, [x, d]] of outline.entries()) {
      const [x2, d2] = outline[(i + 1) % outline.length];
      if (x <= u !== x2 <= u) end = Math.max(end, d + ((d2 - d) * (u - x)) / (x2 - x));
    }
    const top = (d: number) => base + roofHeight(roof, ...frame.point(u, d)) - roof.thickness!;
    for (let i = 0; i < 2 * bays; i++) {
      const left = (depth * i) / (2 * bays),
        right = Math.min(end, (depth * (i + 1)) / (2 * bays));
      if (right - left < 0.5) break;
      const a = frame.vertex(u, top(left), left),
        b = frame.vertex(u, top(right), right);
      const d = (left + right) / 2;
      const light = frame.vertex(u, top(d) - RAFTER_DEPTH, d);
      rafters.push({ a, b, light });
      const stop = solid(
        rectangle(frame, u, d, 0.15, right - left),
        Math.min(a[1], b[1]) - RAFTER_DEPTH,
        Math.max(a[1], b[1]),
        'court roof truss',
      );
      const slope = (b[1] - a[1]) / (right - left);
      stop.intersects = (x, y, z, r, hh) => {
        const h = a[1] + slope * (frame.local(x, z)[1] - left);
        return Math.abs(y - h + RAFTER_DEPTH / 2) < RAFTER_DEPTH / 2 + hh + Math.abs(slope) * r;
      };
      obstacles.push(
        stop,
        solid(rectangle(frame, u, d, 0.48, 0.48), light[1] - 0.07, light[1] + 0.07, 'court lamp'),
      );
    }
  }
  return rafters;
}
