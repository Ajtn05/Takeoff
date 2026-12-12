import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import type { MapPoint } from '../flight/simulation';

export function terrainGeometry(map: TrainingMap): THREE.BufferGeometry {
  const t = map.terrain!;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  for (let row = 0; row < t.rows; row++)
    for (let col = 0; col < t.columns; col++) {
      const h = t.heights[row * t.columns + col];
      positions.push(t.minX + col * t.step, h, t.minZ + row * t.step);
      const variation = Math.sin(col * 13.12 + row * 7.73) * 0.015;
      color.setHSL(0.245 + variation, 0.33, 0.177 + h / 1600 + variation);
      colors.push(color.r, color.g, color.b);
      if (row < t.rows - 1 && col < t.columns - 1) {
        const a = row * t.columns + col;
        const b = a + 1;
        const c = a + t.columns;
        const d = c + 1;
        indices.push(a, d, b, a, c, d);
      }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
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
    uv.push(x / 10, z / 10);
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
    const triangle = face.map((i) => points[i]);
    const minCol = Math.max(
      0,
      Math.floor((Math.min(...triangle.map(([x]) => x)) - grid.minX) / grid.step),
    );
    const maxCol = Math.min(
      grid.columns - 2,
      Math.floor((Math.max(...triangle.map(([x]) => x)) - grid.minX) / grid.step),
    );
    const minRow = Math.max(
      0,
      Math.floor((Math.min(...triangle.map(([, z]) => z)) - grid.minZ) / grid.step),
    );
    const maxRow = Math.min(
      grid.rows - 2,
      Math.floor((Math.max(...triangle.map(([, z]) => z)) - grid.minZ) / grid.step),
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
