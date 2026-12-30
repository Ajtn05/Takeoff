import { overlapsFootprint } from '../flight/simulation';
import { COURTS, LS_COURTS, LS_POOL, HS_COURTS } from './campus-facilities';
import {
  LS_TENNIS,
  MORO_LORENZO,
  OCAMPO,
  HS_FOOTBALL,
  HS_TRACK,
  TRACK_EDGE,
  trackOutline,
} from './athletics';
import { GESU_ID, GYM_ID } from './landmarks';
import type { CampusFeature } from './maps';
import { residenceParts } from './residences';
import { terrainHeight, type TerrainGrid } from './terrain';

// The radar survey includes tree tops and buildings. Fit each entrance to
// its perimeter, blending adjacent halls at shared grid nodes. The courts
// and pool need level playing surfaces, including the far side of each cell.
export function gradeCampus(grid: TerrainGrid, features: CampusFeature[]) {
  const levels = new Float64Array(grid.heights.length),
    weights = new Float64Array(levels.length);
  const fixed: CampusFeature[] = [];
  const mean = (points: CampusFeature['points']) =>
    points.reduce((sum, q) => sum + terrainHeight(grid, ...q), 0) / points.length;
  // Adjacent playing areas share survey cells. Give the entire group the
  // same height, independent of the order of the ways in the extract.
  const terraces = new Map<number, number>();
  const shareLevel = (ids: number[]) => {
    const sites = features.filter((f) => ids.includes(f.id));
    if (!sites.length) return;
    const level = mean(sites.flatMap((f) => f.points));
    for (const site of sites) terraces.set(site.id, level);
  };
  shareLevel([LS_POOL, LS_COURTS, LS_TENNIS]);
  shareLevel([MORO_LORENZO, OCAMPO]);
  shareLevel([HS_COURTS, HS_FOOTBALL, HS_TRACK]);
  for (const feature of features) {
    const flat = COURTS.has(feature.id) || terraces.has(feature.id) || feature.kind === 'pool';
    if (feature.kind !== 'building' && !flat) continue;
    if (feature.id === GESU_ID || feature.id === GYM_ID || residenceParts(feature)) {
      fixed.push(feature);
      continue;
    }
    const p =
      feature.id === MORO_LORENZO ? trackOutline(feature.points, TRACK_EDGE + 1) : feature.points;
    const level = terraces.get(feature.id) ?? mean(p);
    const xs = p.map((q) => q[0]),
      zs = p.map((q) => q[1]);
    const firstCol = Math.floor((Math.min(...xs) - grid.minX) / grid.step);
    const lastCol = Math.ceil((Math.max(...xs) - grid.minX) / grid.step);
    const firstRow = Math.floor((Math.min(...zs) - grid.minZ) / grid.step);
    const lastRow = Math.ceil((Math.max(...zs) - grid.minZ) / grid.step);
    for (let j = firstRow; j <= lastRow; j++)
      for (let i = firstCol; i <= lastCol; i++) {
        const x = grid.minX + i * grid.step,
          z = grid.minZ + j * grid.step;
        const index = j * grid.columns + i;
        if (!flat && !overlapsFootprint(x, z, p, grid.step * 0.77)) continue;
        if (flat) {
          weights[index] = -1;
          levels[index] = level;
        } else if (weights[index] >= 0) {
          const w = overlapsFootprint(x, z, p, 6) ? 4 : 1;
          weights[index] += w;
          levels[index] += level * w;
        }
      }
  }
  weights.forEach((w, i) => {
    if (!w) return;
    const x = grid.minX + (i % grid.columns) * grid.step,
      z = grid.minZ + Math.floor(i / grid.columns) * grid.step;
    if (fixed.some((f) => overlapsFootprint(x, z, f.points, grid.step))) return;
    grid.heights[i] = w < 0 ? levels[i] : levels[i] / w;
  });
}
