import * as THREE from 'three';
import {
  buildingParts,
  GYM_ID,
  roofHeight,
  type BuildingPart,
  type RoofFace,
  type Vertex,
} from '../maps/landmarks';
import type { CampusFeature, TrainingMap } from '../maps/maps';
import { buildingBase } from '../maps/residences';
import { buildFacades } from './campus-facades';
import { triangleMesh } from './architectural-detail';
import { churchDetail } from './campus-church';
import { residenceDetail } from './campus-residences';
import { gymDetail } from './campus-gym';

export type DrawMesh = (
  geometry: THREE.BufferGeometry,
  color: string,
  position: Vertex,
) => THREE.Mesh;

// Follow the actual slope of each of the two long roof planes. Narrow gaps
// expose the red metal roofing between banks of photovoltaic modules.
function roofDetails(part: BuildingPart, base: number, draw: DrawMesh) {
  const panels: RoofFace[] = [],
    ribs: RoofFace[] = [];
  const lerp = (a: Vertex, b: Vertex, t: number): Vertex => [
    a[0] + (b[0] - a[0]) * t,
    0,
    a[2] + (b[2] - a[2]) * t,
  ];
  for (let i = 0; i < part.roof.length - 1; i++) {
    const [a, b, c] = part.roof[i];
    const [start, end, d] = part.roof[i + 1];
    if (start !== c || end !== b) continue;
    const length = Math.hypot(a[0] - b[0], a[2] - b[2]);
    if (length < 22) continue;
    const point = (u: number, v: number): Vertex => {
      const [x, , z] = lerp(lerp(a, b, u), lerp(c, d, u), v);
      return [x, roofHeight(part, x, z) + 0.055, z];
    };
    const strip = (target: RoofFace[], u: number, w: number, v: number, h: number) => {
      const p = point(u, v),
        q = point(u + w, v),
        r = point(u + w, v + h),
        s = point(u, v + h);
      target.push([p, q, s], [s, q, r]);
    };
    if (part.solar) {
      const columns = Math.round(length / 2.15);
      for (let col = 1; col < columns - 1; col++)
        for (let row = 0; row < 3; row++)
          strip(panels, col / columns, 0.95 / columns, 0.17 + row * 0.25, 0.238);
    } else if (part.kind === 'science') {
      const bays = Math.round(length / 6);
      for (let j = 1; j < bays; j++) strip(ribs, j / bays - 0.11 / length, 0.22 / length, 0, 1);
    }
  }
  if (panels.length) draw(triangleMesh(panels), '#354357', [0, base, 0]);
  if (ribs.length) draw(triangleMesh(ribs), '#e8e7df', [0, base, 0]);
}

// Custom profiled buildings carry the actual eave line in perimeter order.
// Close it down to the foundation, including the two curved gym end walls.
function profiledWalls(edge: Vertex[], bottom: number) {
  const faces: RoofFace[] = [];
  const area = edge.reduce((sum, a, i) => {
    const b = edge[(i + 1) % edge.length];
    return sum + a[0] * b[2] - a[2] * b[0];
  }, 0);
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i],
      b = edge[(i + 1) % edge.length];
    const c: Vertex = [a[0], bottom, a[2]],
      d: Vertex = [b[0], bottom, b[2]];
    if (area < 0) faces.push([a, c, b], [b, c, d]);
    else faces.push([a, b, c], [b, d, c]);
  }
  return triangleMesh(faces);
}

export function buildCampusBuilding(
  feature: CampusFeature,
  map: TrainingMap,
  parent: THREE.Object3D,
  mesh: (
    geometry: THREE.BufferGeometry,
    color: string,
    position: Vertex,
    parent: THREE.Object3D,
  ) => THREE.Mesh,
  facades: THREE.Object3D = parent,
): void {
  const base = buildingBase(feature, map.ground);
  const draw: DrawMesh = (geometry, color, position) => mesh(geometry, color, position, parent);
  const detail: DrawMesh = (geometry, color, position) => mesh(geometry, color, position, facades);
  const parts = buildingParts(feature);
  if (parts[0].kind === 'residence') residenceDetail(feature, parts, base, detail);
  for (const model of parts) {
    const lowest = model.underside
      ? base + model.underside
      : Math.min(base, ...model.points.map(([x, z]) => map.ground(x, z))) - 0.4;
    if (model.edge || model.kind === 'cupola') {
      if (model.edge) draw(profiledWalls(model.edge, lowest - base), model.color, [0, base, 0]);
      draw(triangleMesh(model.roof), model.roofColor, [0, base, 0]);
      if (model.underside) {
        const soffit = new THREE.ShapeGeometry(
          new THREE.Shape(model.points.map(([x, z]) => new THREE.Vector2(x, z))),
        );
        soffit.rotateX(Math.PI / 2);
        draw(soffit, model.color, [0, lowest, 0]);
      }
      if (model.kind === 'gesu' || model.kind === 'cupola') churchDetail(model, base, detail);
      if (feature.id === GYM_ID && (model.kind === 'gym' || model.kind === 'ramp'))
        gymDetail(model, base, detail);
      continue;
    }
    const shape = new THREE.Shape(model.points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const walls = new THREE.ExtrudeGeometry(shape, {
      depth: base + model.wallHeight - lowest,
      bevelEnabled: false,
    });
    walls.rotateX(-Math.PI / 2);
    draw(walls, model.color, [0, lowest, 0]);
    if (model.roof.length) {
      draw(triangleMesh(model.roof), model.roofColor, [0, base, 0]);
      if (model.solar || model.kind === 'science') roofDetails(model, base, draw);
    } else {
      const roof = new THREE.ShapeGeometry(shape);
      roof.rotateX(-Math.PI / 2);
      draw(roof, model.roofColor, [0, base + model.height + 0.025, 0]);
    }
    if (model.kind !== 'cross' && parts[0].kind !== 'residence')
      buildFacades(model, parts, base, detail);
  }
}
