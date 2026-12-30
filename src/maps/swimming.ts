import type { MapPoint, Obstacle } from '../flight/simulation';
import { facadeFrame, rectangle, solid } from './building-geometry';
import { block, foldedRoof, frontFrame, ivory, post } from './campus-architecture';
import type { CampusFeature } from './core';

export const LS_POOL = 107394760;
export const WATER = 0.19;
export const POOL_LENGTH = 25;
export const LANES = 8;
export const TRUSSES = [-16.8, -11.2, -5.6, 0, 5.6, 11.2, 16.8];
export const POOL_EAVE = 7.6;
export const POOL_RISE = 3.3;
export const POOL_SPAN = 30.4;
export const POOL_LIGHTS = TRUSSES.filter((_, i) => i % 2).flatMap((u) =>
  [8, POOL_SPAN - 8].map((d) => [u, d]),
);
export const POOL_SHEET = 0.18;
export const TRUSS_DEPTH = 1.02;
export const POOL_SEATS = Array.from({ length: 5 }, (_, i) => ({
  d: 12.6 + i * 0.84,
  height: 1.04 + i * 0.37,
}));

// Along the swim direction and across the lanes, relative to the water's
// centre. The grade school outline includes the margins beside the water.
export function poolLayout(feature: CampusFeature) {
  const covered = feature.id === LS_POOL;
  const wall = frontFrame(feature.points, covered ? 11 : 0);
  const center = covered ? 13 : wall.local(...feature.points[2])[1] / 2;
  const frame = facadeFrame(wall.point(-1, center), wall.point(1, center));
  const width = covered ? 20 : 15;
  const lanes = Array.from({ length: LANES }, (_, i) => ((i + 0.5) / LANES - 0.5) * width);
  return { frame, covered, width, lanes };
}

export function poolCover(points: MapPoint[]) {
  const frame = frontFrame(points, 11);
  const plan = rectangle(frame, 0, POOL_SPAN / 2, 34.1, POOL_SPAN);
  const roof = foldedRoof(block(plan, 'canopy', 1, POOL_EAVE, '#dedfda', '#c7d0d3'), POOL_RISE, 0);
  roof.thickness = POOL_SHEET;
  roof.underside = POOL_EAVE - POOL_SHEET;
  const columns = TRUSSES.flatMap((u) =>
    [0.22, POOL_SPAN - 0.22].map((d) =>
      post(frame.point(u, d), trussTop(d), 0.42, ivory, frame.yaw),
    ),
  );
  return [roof, ...columns];
}

export function trussTop(d: number) {
  return POOL_EAVE - POOL_SHEET + POOL_RISE * (1 - Math.abs((2 * d) / POOL_SPAN - 1));
}

export function poolObstacles(feature: CampusFeature, base: number, obstacles: Obstacle[]) {
  const { frame, covered, width, lanes } = poolLayout(feature);
  obstacles.push(
    solid(
      rectangle(frame, 0, 0, POOL_LENGTH + 0.52, width + 0.52),
      base,
      base + WATER + 0.05,
      'swimming pool',
    ),
  );
  if (!covered) {
    obstacles.push(solid(rectangle(frame, 0, 0, 25.96, 19.1), base, base + 0.15, 'pool deck'));
    return;
  }
  for (const d of lanes)
    obstacles.push(
      solid(rectangle(frame, 12.84, d, 0.64, 0.55), base + 0.16, base + 0.86, 'starting block'),
    );
  for (const { d, height } of POOL_SEATS)
    obstacles.push(
      solid(rectangle(frame, 0, d, 24, 0.84), base + 0.16, base + height, 'pool bleachers'),
    );

  obstacles.push(solid(rectangle(frame, 0, 16.43, 25.4, 0.22), base, base + 4.3, 'pool wall'));
  const wall = frontFrame(feature.points, 11);
  for (const u of TRUSSES) {
    const truss = solid(
      rectangle(wall, u, POOL_SPAN / 2, 0.17, POOL_SPAN),
      base + trussTop(0) - TRUSS_DEPTH,
      base + trussTop(POOL_SPAN / 2),
      'pool roof truss',
    );
    truss.intersects = (x, y, z, r, hh) => {
      const d = wall.local(x, z)[1];
      const low = base + Math.min(trussTop(d - r), trussTop(d + r)) - TRUSS_DEPTH;
      const high = base + trussTop(Math.max(d - r, Math.min(POOL_SPAN / 2, d + r)));
      return y + hh > low && y - hh < high;
    };
    obstacles.push(truss);
  }
}
