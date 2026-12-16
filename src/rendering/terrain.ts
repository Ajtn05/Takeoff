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

// Scratch buffers for Sutherland-Hodgman polygon clipping (flat [x0, z0, x1, z1, ...]).
const clipBufA = new Float64Array(64);
const clipBufB = new Float64Array(64);

function clipTriangleToCell(
  p0x: number,
  p0z: number,
  p1x: number,
  p1z: number,
  p2x: number,
  p2z: number,
  t0x: number,
  t0z: number,
  t1x: number,
  t1z: number,
  t2x: number,
  t2z: number,
): number {
  const sign = Math.sign((t1x - t0x) * (t2z - t0z) - (t1z - t0z) * (t2x - t0x));
  let src = clipBufA;
  let dst = clipBufB;
  src[0] = p0x;
  src[1] = p0z;
  src[2] = p1x;
  src[3] = p1z;
  src[4] = p2x;
  src[5] = p2z;
  let count = 3;

  for (let edge = 0; edge < 3 && count > 0; edge++) {
    const ax = edge === 0 ? t0x : edge === 1 ? t1x : t2x;
    const az = edge === 0 ? t0z : edge === 1 ? t1z : t2z;
    const bx = edge === 0 ? t1x : edge === 1 ? t2x : t0x;
    const bz = edge === 0 ? t1z : edge === 1 ? t2z : t0z;
    const ex = bx - ax;
    const ez = bz - az;
    let outCount = 0;
    for (let i = 0; i < count; i++) {
      const px = src[i * 2];
      const pz = src[i * 2 + 1];
      const next = i + 1 === count ? 0 : i + 1;
      const qx = src[next * 2];
      const qz = src[next * 2 + 1];
      const dp = sign * (ex * (pz - az) - ez * (px - ax));
      const dq = sign * (ex * (qz - az) - ez * (qx - ax));
      const pIn = dp >= -1e-7;
      const qIn = dq >= -1e-7;
      if (pIn) {
        dst[outCount * 2] = px;
        dst[outCount * 2 + 1] = pz;
        outCount++;
      }
      if (pIn !== qIn) {
        const t = dp / (dp - dq);
        dst[outCount * 2] = px + t * (qx - px);
        dst[outCount * 2 + 1] = pz + t * (qz - pz);
        outCount++;
      }
    }
    const tmp = src;
    src = dst;
    dst = tmp;
    count = outCount;
  }
  if (src !== clipBufA) {
    for (let i = 0; i < count * 2; i++) clipBufA[i] = src[i];
  }
  return count;
}

function isConvexQuad(points: MapPoint[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i];
    const b = points[(i + 1) & 3];
    const c = points[(i + 2) & 3];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-10) return false;
    if (sign === 0) sign = cr > 0 ? 1 : -1;
    else if ((cr > 0 ? 1 : -1) !== sign) return false;
  }
  return true;
}

export function appendTerrainSurface(
  points: MapPoint[],
  map: TrainingMap,
  lift: number,
  positions: number[],
  uv: number[],
  thickness = 0,
): void {
  const grid = map.terrain!;
  const ground = map.ground;
  const invStep = 1 / grid.step;
  const maxColLimit = grid.columns - 2;
  const maxRowLimit = grid.rows - 2;
  const topOffset = lift + thickness;

  const pushVertex = (x: number, z: number, offset: number) => {
    positions.push(x, ground(x, z) + offset, z);
    // Keep surfaces in world metres, including where a road meets a bridge.
    uv.push(x, z);
  };

  const emitTri = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
    const cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(cr) < 1e-8) return;
    const v0x = cr > 0 ? cx : ax;
    const v0z = cr > 0 ? cz : az;
    const v2x = cr > 0 ? ax : cx;
    const v2z = cr > 0 ? az : cz;
    pushVertex(v0x, v0z, topOffset);
    pushVertex(bx, bz, topOffset);
    pushVertex(v2x, v2z, topOffset);
    if (!thickness) return;
    // Covered paths use the same clipped terrain triangles for the soffit
    // and roof. Close only the outer edges, leaving no internal walls.
    pushVertex(v2x, v2z, lift);
    pushVertex(bx, bz, lift);
    pushVertex(v0x, v0z, lift);
    const vx = [v0x, bx, v2x];
    const vz = [v0z, bz, v2z];
    const n = points.length;
    for (let j = 0; j < 3; j++) {
      const px = vx[j],
        pz = vz[j];
      const next = j === 2 ? 0 : j + 1;
      const qx = vx[next],
        qz = vz[next];
      let boundary = false;
      for (let k = 0; k < n; k++) {
        const a = points[k];
        const b = points[k + 1 === n ? 0 : k + 1];
        const ex = b[0] - a[0];
        const ez = b[1] - a[1];
        if (
          Math.abs(ex * (pz - a[1]) - ez * (px - a[0])) < 1e-6 &&
          Math.abs(ex * (qz - a[1]) - ez * (qx - a[0])) < 1e-6
        ) {
          boundary = true;
          break;
        }
      }
      if (!boundary) continue;
      pushVertex(qx, qz, topOffset);
      pushVertex(px, pz, topOffset);
      pushVertex(px, pz, lift);
      pushVertex(qx, qz, topOffset);
      pushVertex(px, pz, lift);
      pushVertex(qx, qz, lift);
    }
  };

  const processTriangle = (p0: MapPoint, p1: MapPoint, p2: MapPoint) => {
    const p0x = p0[0],
      p0z = p0[1];
    const p1x = p1[0],
      p1z = p1[1];
    const p2x = p2[0],
      p2z = p2[1];
    const minX = Math.min(p0x, p1x, p2x);
    const maxX = Math.max(p0x, p1x, p2x);
    const minZ = Math.min(p0z, p1z, p2z);
    const maxZ = Math.max(p0z, p1z, p2z);
    const rawMinCol = Math.floor((minX - grid.minX) * invStep);
    const rawMaxCol = Math.floor((maxX - grid.minX) * invStep);
    const rawMinRow = Math.floor((minZ - grid.minZ) * invStep);
    const rawMaxRow = Math.floor((maxZ - grid.minZ) * invStep);
    const minCol = rawMinCol < 0 ? 0 : rawMinCol;
    const maxCol = rawMaxCol > maxColLimit ? maxColLimit : rawMaxCol;
    const minRow = rawMinRow < 0 ? 0 : rawMinRow;
    const maxRow = rawMaxRow > maxRowLimit ? maxRowLimit : rawMaxRow;
    if (minCol > maxCol || minRow > maxRow) return;

    // Fast path: triangle lies completely inside a single terrain grid triangle (no clipping).
    if (
      rawMinCol === rawMaxCol &&
      rawMinRow === rawMaxRow &&
      rawMinCol >= 0 &&
      rawMinCol <= maxColLimit &&
      rawMinRow >= 0 &&
      rawMinRow <= maxRowLimit
    ) {
      const cellX = grid.minX + rawMinCol * grid.step;
      const cellZ = grid.minZ + rawMinRow * grid.step;
      const d0 = p0x - cellX - (p0z - cellZ);
      const d1 = p1x - cellX - (p1z - cellZ);
      const d2 = p2x - cellX - (p2z - cellZ);
      if ((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0)) {
        emitTri(p0x, p0z, p1x, p1z, p2x, p2z);
        return;
      }
    }

    const step = grid.step;
    for (let row = minRow; row <= maxRow; row++) {
      const z = grid.minZ + row * step;
      const z1 = z + step;
      for (let col = minCol; col <= maxCol; col++) {
        const x = grid.minX + col * step;
        const x1 = x + step;
        // Cell triangle 1: [a(x,z), d(x1,z1), b(x1,z)]
        let count = clipTriangleToCell(p0x, p0z, p1x, p1z, p2x, p2z, x, z, x1, z1, x1, z);
        for (let i = 1; i + 1 < count; i++) {
          emitTri(
            clipBufA[0],
            clipBufA[1],
            clipBufA[i * 2],
            clipBufA[i * 2 + 1],
            clipBufA[(i + 1) * 2],
            clipBufA[(i + 1) * 2 + 1],
          );
        }
        // Cell triangle 2: [a(x,z), c(x,z1), d(x1,z1)]
        count = clipTriangleToCell(p0x, p0z, p1x, p1z, p2x, p2z, x, z, x, z1, x1, z1);
        for (let i = 1; i + 1 < count; i++) {
          emitTri(
            clipBufA[0],
            clipBufA[1],
            clipBufA[i * 2],
            clipBufA[i * 2 + 1],
            clipBufA[(i + 1) * 2],
            clipBufA[(i + 1) * 2 + 1],
          );
        }
      }
    }
  };

  if (points.length === 3) {
    processTriangle(points[0], points[1], points[2]);
  } else if (points.length === 4 && isConvexQuad(points)) {
    processTriangle(points[0], points[1], points[2]);
    processTriangle(points[0], points[2], points[3]);
  } else {
    const faces = THREE.ShapeUtils.triangulateShape(
      points.map(([x, z]) => new THREE.Vector2(x, z)),
      [],
    );
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i];
      processTriangle(points[face[0]], points[face[1]], points[face[2]]);
    }
  }
}

export function terrainSurface(
  points: MapPoint[],
  map: TrainingMap,
  lift: number,
  thickness = 0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uv: number[] = [];
  appendTerrainSurface(points, map, lift, positions, uv, thickness);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}
