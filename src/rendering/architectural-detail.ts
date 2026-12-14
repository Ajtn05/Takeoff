import * as THREE from 'three';
import { facadeFrame, type RoofFace, type Vertex } from '../maps/landmarks';
import type { MapPoint } from '../flight/simulation';
import type { DrawMesh } from './campus-buildings';

export function triangleMesh(faces: RoofFace[]): THREE.BufferGeometry {
  const positions: number[] = [],
    uv: number[] = [];
  for (const [a, b, c] of faces) {
    // Upward winding on horizontal and sloped faces, independent of the OSM way direction.
    const reverse = (b[0] - a[0]) * (c[2] - a[2]) > (b[2] - a[2]) * (c[0] - a[0]);
    const vertical =
      Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) < 0.00001;
    const axis =
      Math.abs(a[0] - b[0]) + Math.abs(c[0] - a[0]) > Math.abs(a[2] - b[2]) + Math.abs(c[2] - a[2])
        ? 0
        : 2;
    for (const v of reverse ? [a, c, b] : [a, b, c]) {
      positions.push(...v);
      if (vertical) uv.push(v[axis], v[1]);
      else uv.push(v[0], v[2]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function mix(a: Vertex, b: Vertex, t: number): Vertex {
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}

export function beam(
  draw: DrawMesh,
  base: number,
  a: Vertex,
  b: Vertex,
  width: number,
  color: string,
) {
  const axis = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const mid = mix(a, b, 0.5);
  mid[1] += base;
  const obj = draw(new THREE.BoxGeometry(width, axis.length(), width), color, mid);
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
}

// Lay out a facade in local metres. Positive offsets project toward the viewer.
export function elevation(left: MapPoint, right: MapPoint, base: number, draw: DrawMesh) {
  const { span, vertex, yaw } = facadeFrame(left, right);
  const at = (u: number, y: number, offset: number) => vertex(u, base + y, -offset);
  const place = (
    geo: THREE.BufferGeometry,
    color: string,
    u: number,
    y: number,
    offset: number,
  ) => {
    const mesh = draw(geo, color, at(u, y, offset));
    mesh.rotation.y = yaw;
    return mesh;
  };
  const panel = (
    u: number,
    y: number,
    w: number,
    h: number,
    depth: number,
    color: string,
    offset = depth / 2,
  ) => {
    const mesh = place(
      depth ? new THREE.BoxGeometry(w, h, depth) : new THREE.PlaneGeometry(w, h),
      color,
      u,
      y,
      offset,
    );
    if (!depth) mesh.castShadow = false;
    return mesh;
  };
  return { span, at, place, panel };
}
