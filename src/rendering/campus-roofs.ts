import * as THREE from 'three';
import { pointInPolygon, type MapPoint } from '../flight/simulation';
import { frontFrame, longestWall } from '../maps/campus-architecture';
import {
  facadeFrame,
  roofHeight,
  type BuildingPart,
  type RoofFace,
  type Vertex,
} from '../maps/landmarks';
import { mix, triangleMesh } from './architectural-detail';
import type { DrawMesh } from './campus-buildings';
import { SOLAR, weatheredRoof } from './campus-surfaces';

// A roof sheet drains perpendicular to the horizontal contour of its plane.
// Start with the broadest triangles, then share their axes with nearly
// parallel triangles, including the two halves of a slightly skewed quad.
export function roofGeometry(part: BuildingPart) {
  const roof = triangleMesh(part.roof);
  if (part.kind === 'cupola' || part.kind === 'dome' || part.kind === 'ramp') return roof;
  const uv = roof.getAttribute('uv');
  const positions = roof.getAttribute('position');
  const planes = part.roof.map(([a, b, c], i) => {
    const origin = new THREE.Vector3(...a);
    const n = new THREE.Vector3(...b).sub(origin).cross(new THREE.Vector3(...c).sub(origin));
    return { i, area: Math.abs(n.y), axis: new THREE.Vector2(n.z, -n.x).normalize() };
  });
  const axes: THREE.Vector2[] = [];
  const frame = frontFrame(part.points, longestWall(part.points));
  const fallback = new THREE.Vector2(Math.cos(frame.yaw), -Math.sin(frame.yaw));
  for (const { i, axis } of planes.sort((a, b) => b.area - a.area)) {
    const aligned = axes.find((d) => Math.abs(d.dot(axis)) > 0.98);
    if (!aligned && axis.lengthSq()) axes.push(axis);
    const { x: u, y: v } = aligned ?? (axis.lengthSq() ? axis : (axes[0] ?? fallback));
    for (let j = 3 * i; j < 3 * i + 3; j++) {
      const x = positions.getX(j),
        z = positions.getZ(j);
      uv.setXY(j, x * u + z * v, z * u - x * v);
    }
  }
  return roof;
}

// Follow each ridge in the actual triangulation. Fit each lip to its own
// plane, even when several smaller faces meet a single long ridge edge.
export function ridgeCaps(part: BuildingPart, base: number, draw: DrawMesh) {
  if (
    !part.roof.length ||
    ['gym', 'arts', 'gesu', 'cupola', 'dome', 'crown', 'ramp', 'buttress'].includes(part.kind)
  )
    return;
  const caps: RoofFace[] = [];
  const peak = (p: Vertex) => Math.abs(p[1] - part.height) < 0.001;
  const lift = ([x, y, z]: Vertex, h: number): Vertex => [x, y + h, z];
  const lip = (a: Vertex, b: Vertex, c: Vertex) => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2];
    const width = Math.abs(dx * (c[2] - a[2]) - dz * (c[0] - a[0])) / Math.hypot(dx, dz);
    if (!(width > 0.01)) return;
    const t = Math.min(0.17 / width, 0.5);
    const p = lift(a, 0.09),
      q = lift(b, 0.09);
    const r = lift(mix(a, c, t), 0.02),
      s = lift(mix(b, c, t), 0.02);
    caps.push([p, q, r], [r, q, s]);
  };
  const hips = new Map<string, Vertex>();
  for (const face of part.roof) {
    for (let j = 0; j < 3; j++) {
      const a = face[j],
        b = face[(j + 1) % 3],
        c = face[(j + 2) % 3];
      if (peak(a) && peak(b)) {
        if (!peak(c)) lip(a, b, c);
      } else if (!part.edge && (peak(a) || peak(b))) {
        // A diagonal inside the broad slope joins near-coplanar faces.
        // Only fold a cap over a genuine change in pitch at the hip.
        const key = peak(a) ? a + '/' + b : b + '/' + a;
        const d = hips.get(key);
        if (!d) hips.set(key, c);
        else {
          const origin = new THREE.Vector3(...a);
          const edge = new THREE.Vector3(...b).sub(origin);
          const normal = (p: Vertex) => new THREE.Vector3(...p).sub(origin).cross(edge).normalize();
          if (Math.abs(normal(c).dot(normal(d))) < 0.98) {
            lip(a, b, c);
            lip(a, b, d);
          }
        }
      }
    }
  }
  if (!caps.length) return;
  const color = new THREE.Color(weatheredRoof[part.roofColor] ?? part.roofColor);
  draw(triangleMesh(caps), '#' + color.multiplyScalar(1.09).getHexString(), [0, base, 0]);
}

// Pale coping and a recessed drainage channel on the flat college roofs.
// Shared partitions and the interior of a joined wing have no exposed lip.
export function flatRoof(
  roof: THREE.BufferGeometry,
  part: BuildingPart,
  parts: BuildingPart[],
  base: number,
  draw: DrawMesh,
) {
  const frame = frontFrame(part.points, longestWall(part.points));
  const uv = roof.getAttribute('uv'),
    pos = roof.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, ...frame.local(pos.getX(i), pos.getZ(i)));
  }
  if (
    part.height < 7 ||
    frame.span < 12 ||
    ['residence', 'gallery', 'dormLink'].includes(part.kind)
  )
    return;
  const drains: RoofFace[] = [],
    coping: RoofFace[] = [];
  for (let i = 0; i < part.points.length; i++) {
    const { span, point, vertex } = frontFrame(part.points, i);
    if (
      span < 0.8 ||
      parts.some(
        (p) =>
          p !== part && p.height >= part.height && pointInPolygon(...point(0, -0.08), p.points),
      )
    )
      continue;
    const strip = (
      faces: RoofFace[],
      u: number,
      w: number,
      y: number,
      near: number,
      far: number,
    ) => {
      const a = vertex(u, y, near),
        b = vertex(u + w, y, near);
      const c = vertex(u, y, far),
        d = vertex(u + w, y, far);
      faces.push([a, b, c], [c, b, d]);
    };
    strip(drains, -span / 2, span, 0.04, 0, 0.38);
    const count = Math.ceil(span / 3.6),
      width = span / count;
    for (let j = 0; j < count; j++) {
      strip(coping, j * width - span / 2, width - 0.025, 0.081, -0.06, 0.22);
    }
  }
  if (coping.length) {
    draw(triangleMesh(coping), '#e6e4d9', [0, base + part.height, 0]);
    draw(triangleMesh(drains), '#857f73', [0, base + part.height, 0]);
  }
}

// Keep every framed module rectangular, even where the eaves and ridge
// differ in length. Only place full modules within the hip boundaries.
export function solarArray(part: BuildingPart, base: number, draw: DrawMesh) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const panel = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    const i = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    const reverse = (b[0] - a[0]) * (d[2] - a[2]) > (b[2] - a[2]) * (d[0] - a[0]);
    if (reverse) indices.push(i, i + 3, i + 1, i + 3, i + 2, i + 1);
    else indices.push(i, i + 1, i + 3, i + 3, i + 1, i + 2);
  };
  if (part.kind === 'innovation') {
    // Leave the aisle between the two banks on the Innovation Wing.
    const frame = frontFrame(part.points, part.sign![0]);
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 8; j++) {
        const u = -24.2 + i * 2.1;
        const d = 1.5 + 2.18 * j + (j >= 4 ? 1.12 : 0);
        const point = (x: number, z: number) =>
          frame.vertex(u + x, part.height + 0.09 + z * 0.082, d + z);
        for (const z of [0, 0.99])
          panel(point(0, z), point(2, z), point(2, z + 0.93), point(0, z + 0.93));
      }
    }
  } else {
    for (let i = 0; i < part.roof.length - 1; i++) {
      const [a, b, c] = part.roof[i],
        [start, end, d] = part.roof[i + 1];
      if (start !== c || end !== b) continue;
      const plan = ([x, , z]: Vertex): MapPoint => [x, z];
      const face = [a, b, d, c].map(plan);
      const frame = facadeFrame(plan(c), plan(d));
      const [x1, v1] = frame.local(...plan(a)),
        [x2, v2] = frame.local(...plan(b));
      const depth = Math.max(Math.abs(v1), Math.abs(v2));
      const pitch = depth / Math.hypot(depth, part.height - part.wallHeight);
      const point = (u: number, v: number) => frame.point(u, v * Math.sign(v1));
      const raised = ([x, z]: MapPoint): Vertex => [x, roofHeight(part, x, z) + 0.075, z];
      for (let v = 0.57; v + 1.03 * pitch < depth - 0.55; v += 1.12 * pitch) {
        const far = v + 1.03 * pitch;
        for (let x = x1 + 0.6; x + 2 < x2 - 0.6; x += 2.1) {
          const corners = [point(x, v), point(x + 2, v), point(x + 2, far), point(x, far)];
          if (corners.every((p) => pointInPolygon(...p, face)))
            panel(raised(corners[0]), raised(corners[1]), raised(corners[2]), raised(corners[3]));
        }
      }
    }
  }
  if (!positions.length) return;
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  draw(mesh, SOLAR, [0, base, 0]);
}
