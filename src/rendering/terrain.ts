import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import type { MapPoint } from '../flight/simulation';
import type { TerrainGrid } from '../maps/terrain';

const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _vc = new THREE.Vector3();
const _vd = new THREE.Vector3();
const _hit = new THREE.Vector3();

// Exact DDA raycast against the terrain heightfield grid matching terrainGeometry triangles.
export function createTerrainRaycaster(grid: TerrainGrid) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < grid.heights.length; i++) {
    const h = grid.heights[i];
    if (h < minY) minY = h;
    if (h > maxY) maxY = h;
  }
  const maxX = grid.minX + (grid.columns - 1) * grid.step;
  const maxZ = grid.minZ + (grid.rows - 1) * grid.step;
  const invStep = 1 / grid.step;
  return function raycastTerrain(
    this: THREE.Object3D,
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
  ): void {
    const ray = raycaster.ray;
    const ox = ray.origin.x;
    const oy = ray.origin.y;
    const oz = ray.origin.z;
    const dx = ray.direction.x;
    const dy = ray.direction.y;
    const dz = ray.direction.z;
    let tMin = raycaster.near;
    let tMax = raycaster.far;
    if (dx !== 0) {
      const inv = 1 / dx;
      const t1 = (grid.minX - ox) * inv;
      const t2 = (maxX - ox) * inv;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
    } else if (ox < grid.minX || ox > maxX) return;
    if (dy !== 0) {
      const inv = 1 / dy;
      const t1 = (minY - oy) * inv;
      const t2 = (maxY - oy) * inv;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
    } else if (oy < minY || oy > maxY) return;
    if (dz !== 0) {
      const inv = 1 / dz;
      const t1 = (grid.minZ - oz) * inv;
      const t2 = (maxZ - oz) * inv;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
    } else if (oz < grid.minZ || oz > maxZ) return;
    if (tMin > tMax) return;

    const maxCol = grid.columns - 2;
    const maxRow = grid.rows - 2;
    const startX = ox + dx * tMin;
    const startZ = oz + dz * tMin;
    let col = Math.max(0, Math.min(maxCol, Math.floor((startX - grid.minX) * invStep)));
    let row = Math.max(0, Math.min(maxRow, Math.floor((startZ - grid.minZ) * invStep)));
    const stepCol = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepRow = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    const tDeltaX = dx !== 0 ? Math.abs(grid.step / dx) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(grid.step / dz) : Infinity;
    let tNextX =
      dx > 0
        ? (grid.minX + (col + 1) * grid.step - ox) / dx
        : dx < 0
          ? (grid.minX + col * grid.step - ox) / dx
          : Infinity;
    let tNextZ =
      dz > 0
        ? (grid.minZ + (row + 1) * grid.step - oz) / dz
        : dz < 0
          ? (grid.minZ + row * grid.step - oz) / dz
          : Infinity;
    const { heights, columns, step } = grid;
    let bestDistance = Infinity;
    let tCurrent = tMin;
    while (col >= 0 && col <= maxCol && row >= 0 && row <= maxRow && tCurrent <= tMax) {
      if (tCurrent > bestDistance) break;
      const x = grid.minX + col * step;
      const z = grid.minZ + row * step;
      const idx = row * columns + col;
      _va.set(x, heights[idx], z);
      _vb.set(x + step, heights[idx + 1], z);
      _vc.set(x, heights[idx + columns], z + step);
      _vd.set(x + step, heights[idx + columns + 1], z + step);
      if (ray.intersectTriangle(_va, _vd, _vb, true, _hit)) {
        const dist = ray.origin.distanceTo(_hit);
        if (dist >= raycaster.near && dist <= raycaster.far) {
          intersects.push({ distance: dist, point: _hit.clone(), object: this });
          if (dist < bestDistance) bestDistance = dist;
        }
      }
      if (ray.intersectTriangle(_va, _vc, _vd, true, _hit)) {
        const dist = ray.origin.distanceTo(_hit);
        if (dist >= raycaster.near && dist <= raycaster.far) {
          intersects.push({ distance: dist, point: _hit.clone(), object: this });
          if (dist < bestDistance) bestDistance = dist;
        }
      }
      if (stepCol === 0 && stepRow === 0) break;
      if (tNextX < tNextZ) {
        tCurrent = tNextX;
        tNextX += tDeltaX;
        col += stepCol;
      } else {
        tCurrent = tNextZ;
        tNextZ += tDeltaZ;
        row += stepRow;
      }
    }
  };
}

export function terrainGeometry(map: TrainingMap): THREE.BufferGeometry {
  const t = map.terrain!;
  const positions: number[] = [];
  const uv: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  // Extend just the outermost row beyond the flight area. This closes
  // the horizon from the east bank without increasing the simulation grid.
  const stride = t.columns + 2;
  function coordinate(i: number, n: number) {
    return i < 0 ? -3000 : i >= n ? (n - 1) * t.step + 3000 : i * t.step;
  }
  for (let row = -1; row <= t.rows; row++)
    for (let col = -1; col <= t.columns; col++) {
      const r = Math.min(t.rows - 1, Math.max(0, row)),
        c = Math.min(t.columns - 1, Math.max(0, col));
      const h = t.heights[r * t.columns + c];
      const worldX = t.minX + coordinate(col, t.columns);
      const worldZ = t.minZ + coordinate(row, t.rows);
      positions.push(worldX, h, worldZ);
      uv.push(worldX, worldZ);
      const x = c * t.step,
        z = r * t.step;
      const edge = Math.min(c, r, t.columns - 1 - c, t.rows - 1 - r) * t.step;
      // Vary the grass over broad patches and fade to a uniform horizon.
      const variation =
        Math.min(1, edge / 180) *
        (Math.sin(x / 58) * Math.cos(z / 93) * 0.018 +
          Math.sin((x + z) / 23) * Math.cos(z / 19) * 0.014 +
          Math.sin(x * 1.73 + z * 2.47) * 0.012);
      color.setHSL(0.234 - variation * 0.45, 0.46, 0.147 + h / 2850 + variation);
      colors.push(color.r, color.g, color.b);
      if (row < t.rows && col < t.columns) {
        const a = (row + 1) * stride + col + 1;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, d, b, a, c, d);
      }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Keep one set of positions and smooth normals across all seams. Each
// tile needs its own index and bounds so a camera can skip the other side
// of the valley. The long triangles at the horizon form a separate ring.
export function terrainTiles(map: TrainingMap): THREE.BufferGeometry[] {
  const grid = map.terrain!;
  const surface = terrainGeometry(map);
  const position = surface.getAttribute('position');
  const index = surface.index!.array;
  const cells = 52;
  const across = Math.ceil((grid.columns - 1) / cells);
  const tiles = new Map<number, { indices: number[]; bounds: THREE.Box3 }>();
  const corner = new THREE.Vector3();
  for (let r = 0; r <= grid.rows; r++)
    for (let c = 0; c <= grid.columns; c++) {
      const edge = r === 0 || c === 0 || r === grid.rows || c === grid.columns;
      const key = edge ? -1 : Math.floor((r - 1) / cells) * across + Math.floor((c - 1) / cells);
      let tile = tiles.get(key);
      if (!tile) {
        tile = { indices: [], bounds: new THREE.Box3() };
        tiles.set(key, tile);
      }
      const start = (r * (grid.columns + 1) + c) * 6;
      for (let i = start; i < start + 6; i++) {
        tile.indices.push(index[i]);
        tile.bounds.expandByPoint(corner.fromBufferAttribute(position, index[i]));
      }
    }
  return Array.from(tiles.entries(), ([key, { indices, bounds }]) => {
    const tile = new THREE.BufferGeometry();
    for (const attr of ['position', 'normal', 'color', 'uv'])
      tile.setAttribute(attr, surface.getAttribute(attr));
    tile.setIndex(indices);
    tile.boundingBox = bounds;
    tile.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    if (key === -1) tile.userData.horizon = true;
    return tile;
  });
}

export function terrainSurface(
  points: MapPoint[],
  map: TrainingMap,
  lift: number,
  thickness = 0,
): THREE.BufferGeometry {
  const grid = map.terrain!;
  const positions: number[] = [];
  const uv: number[] = [];
  const cross = (a: MapPoint, b: MapPoint, p: MapPoint) =>
    (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const vertex = ([x, z]: MapPoint, offset: number) => {
    positions.push(x, map.ground(x, z) + offset, z);
    // Keep surfaces in world metres, including where a road meets a bridge.
    uv.push(x, z);
  };
  const clip = (polygon: MapPoint[], triangle: MapPoint[]): MapPoint[] => {
    const sign = Math.sign(cross(triangle[0], triangle[1], triangle[2]));
    for (let edge = 0; edge < 3 && polygon.length; edge++) {
      const a = triangle[edge];
      const b = triangle[(edge + 1) % 3];
      const output: MapPoint[] = [];
      for (let i = 0; i < polygon.length; i++) {
        const p = polygon[i];
        const q = polygon[(i + 1) % polygon.length];
        const dp = sign * cross(a, b, p);
        const dq = sign * cross(a, b, q);
        if (dp >= -1e-7) output.push(p);
        if (dp >= -1e-7 !== dq >= -1e-7) {
          const t = dp / (dp - dq);
          output.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
        }
      }
      polygon = output;
    }
    return polygon;
  };
  for (const face of THREE.ShapeUtils.triangulateShape(
    points.map(([x, z]) => new THREE.Vector2(x, z)),
    [],
  )) {
    const p0 = points[face[0]];
    const p1 = points[face[1]];
    const p2 = points[face[2]];
    const triangle: MapPoint[] = [p0, p1, p2];
    const minCol = Math.max(0, Math.floor((Math.min(p0[0], p1[0], p2[0]) - grid.minX) / grid.step));
    const maxCol = Math.min(
      grid.columns - 2,
      Math.floor((Math.max(p0[0], p1[0], p2[0]) - grid.minX) / grid.step),
    );
    const minRow = Math.max(0, Math.floor((Math.min(p0[1], p1[1], p2[1]) - grid.minZ) / grid.step));
    const maxRow = Math.min(
      grid.rows - 2,
      Math.floor((Math.max(p0[1], p1[1], p2[1]) - grid.minZ) / grid.step),
    );
    for (let row = minRow; row <= maxRow; row++)
      for (let col = minCol; col <= maxCol; col++) {
        const x = grid.minX + col * grid.step;
        const z = grid.minZ + row * grid.step;
        const a: MapPoint = [x, z];
        const b: MapPoint = [x + grid.step, z];
        const c: MapPoint = [x, z + grid.step];
        const d: MapPoint = [x + grid.step, z + grid.step];
        for (const cell of [
          [a, d, b],
          [a, c, d],
        ]) {
          const polygon = clip(triangle, cell);
          for (let i = 1; i + 1 < polygon.length; i++) {
            const vertices = [polygon[0], polygon[i], polygon[i + 1]];
            if (Math.abs(cross(...(vertices as [MapPoint, MapPoint, MapPoint]))) < 1e-8) continue;
            if (cross(...(vertices as [MapPoint, MapPoint, MapPoint])) > 0) vertices.reverse();
            for (const p of vertices) vertex(p, lift + thickness);
            if (!thickness) continue;
            // Covered paths use the same clipped terrain triangles for the soffit
            // and roof. Close only the outer edges, leaving no internal walls.
            for (let j = 2; j >= 0; j--) vertex(vertices[j], lift);
            for (let j = 0; j < 3; j++) {
              const p = vertices[j],
                q = vertices[(j + 1) % 3];
              const boundary = points.some((a, k) => {
                const b = points[(k + 1) % points.length];
                return Math.abs(cross(a, b, p)) < 1e-6 && Math.abs(cross(a, b, q)) < 1e-6;
              });
              if (!boundary) continue;
              vertex(q, lift + thickness);
              vertex(p, lift + thickness);
              vertex(p, lift);
              vertex(q, lift + thickness);
              vertex(p, lift);
              vertex(q, lift);
            }
          }
        }
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}
