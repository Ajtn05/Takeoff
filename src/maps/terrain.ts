export interface TerrainGrid {
  minX: number;
  minZ: number;
  step: number;
  columns: number;
  rows: number;
  heights: number[];
}
export type GroundSampler = (x: number, z: number) => number;
export const FLAT_GROUND: GroundSampler = () => 0;
export function terrainHeight(grid: TerrainGrid, x: number, z: number): number {
  const u = Math.max(0, Math.min(grid.columns - 1, (x - grid.minX) / grid.step));
  const v = Math.max(0, Math.min(grid.rows - 1, (z - grid.minZ) / grid.step));
  const col = Math.min(grid.columns - 2, Math.floor(u));
  const row = Math.min(grid.rows - 2, Math.floor(v));
  const tx = u - col;
  const tz = v - row;
  const index = row * grid.columns + col;
  const a = grid.heights[index];
  const b = grid.heights[index + 1];
  const c = grid.heights[index + grid.columns];
  const d = grid.heights[index + grid.columns + 1];
  // Match the terrain mesh's a–d diagonal exactly, including the last grid edge.
  return tx >= tz ? a + tx * (b - a) + tz * (d - b) : a + tz * (c - a) + tx * (d - c);
}

// Subdivide the *graded* surface once, then diffuse the slope changes on
// the finer grid. Pin every flat source cell, including its shared edges,
// so a level court, entrance slab or pool stays exactly level. Convex
// weights cannot create peaks or depressions beyond the original samples.
export function smoothTerrain(source: TerrainGrid): TerrainGrid {
  const columns = source.columns * 2 - 1,
    rows = source.rows * 2 - 1;
  const step = source.step / 2;
  const pinned = new Uint8Array(columns * rows);
  let heights = new Array<number>(columns * rows);
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < columns; col++) {
      const i = row * columns + col;
      const h = terrainHeight(source, source.minX + col * step, source.minZ + row * step);
      heights[i] = h;
      if (col % 2 || row % 2 || !row || !col) continue;
      if (
        h === heights[i - 2] &&
        h === heights[i - 2 * columns] &&
        h === heights[i - 2 * columns - 2]
      ) {
        for (let k = 0; k < 3; k++) pinned.fill(1, i - k * columns - 2, i - k * columns + 1);
      }
    }
  // Weight the edge of a terrace twice so the first sloping cell
  // leaves it more gradually, especially on the east side of campus.
  const neighbors = [-1, 1, -columns, columns];
  for (let pass = 0; pass < 6; pass++) {
    const next = heights.slice();
    for (let i = columns + 1; i < heights.length - columns - 1; i++) {
      if (pinned[i] || i % columns === 0 || i % columns === columns - 1) continue;
      let sum = 4 * heights[i],
        total = 4;
      for (const offset of neighbors) {
        const weight = 1 + pinned[i + offset];
        sum += weight * heights[i + offset];
        total += weight;
      }
      next[i] = sum / total;
    }
    heights = next;
  }
  return { ...source, step, columns, rows, heights };
}
