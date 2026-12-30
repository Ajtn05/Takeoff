import * as THREE from 'three';
import {
  buildingParts,
  GYM_ID,
  GESU_ID,
  type BuildingPart,
  type RoofFace,
  type Vertex,
} from '../maps/landmarks';
import type { CampusFeature, TrainingMap } from '../maps/maps';
import { buildingBase } from '../maps/residences';
import { ivory } from '../maps/campus-architecture';
import { flatRoof, ridgeCaps, roofGeometry, solarArray } from './campus-roofs';
import { buildFacades } from './campus-facades';
import { beam, mix, triangleMesh } from './architectural-detail';
import { churchDetail, churchPlaza } from './campus-church';
import { residenceDetail } from './campus-residences';
import { sportsDetail } from './campus-sports';
import { COURTS } from '../maps/campus-facilities';
import { gymDetail } from './campus-gym';

export type DrawMesh = (
  geometry: THREE.BufferGeometry,
  color: string,
  position: Vertex,
) => THREE.Mesh;

// SEC's paired ribs meet at corresponding stations along each ridge.
function scienceRibs(part: BuildingPart, base: number, draw: DrawMesh) {
  const ribs: RoofFace[] = [];
  for (let i = 0; i < part.roof.length - 1; i++) {
    const [a, b, c] = part.roof[i];
    const [start, end, d] = part.roof[i + 1];
    if (start !== c || end !== b) continue;
    const length = Math.hypot(a[0] - b[0], a[2] - b[2]);
    if (length < 22) continue;
    // Each hip-to-hip band spans two slightly twisted triangles. Split
    // each side of the rib where it crosses their shared diagonal b–c.
    const side = (u: number) => {
      const low = mix(a, b, u),
        high = mix(c, d, u);
      const offset = (p: Vertex) =>
        (high[0] - low[0]) * (p[2] - low[2]) - (high[2] - low[2]) * (p[0] - low[0]);
      return [low, mix(b, c, offset(b) / (offset(b) - offset(c))), high];
    };
    const bays = Math.round(Math.hypot(c[0] - d[0], c[2] - d[2]) / 6);
    for (let j = 1; j < bays; j++) {
      const [p, q, r] = side(j / bays - 0.09 / length);
      const [s, t, u] = side(j / bays + 0.09 / length);
      ribs.push([p, s, q], [q, s, t], [q, t, r], [r, t, u]);
    }
  }
  if (ribs.length) draw(triangleMesh(ribs), '#e8e7df', [0, base + 0.055, 0]);
}

// Thin trim follows the same eaves as the solid roofs. Keep these in the
// nearby detail group, including the exposed edges of the covered courts.
function roofTrim(part: BuildingPart, base: number, draw: DrawMesh) {
  const { kind, edge } = part;
  if (edge && (kind === 'arts' || kind === 'court' || kind === 'crown')) {
    for (const [i, a] of edge.entries()) {
      const b = edge[(i + 1) % edge.length];
      if (kind === 'court') {
        beam(draw, base - 0.18, a, b, 0.32, ivory);
      } else {
        beam(draw, base, a, b, 0.2, kind === 'arts' ? '#aaa89e' : '#879398');
      }
    }
  }
  if (kind === 'stair' && part.roof.length && part.height > 14) {
    const peak = part.roof.flat().filter(([, y]) => Math.abs(y - part.height) < 0.01);
    if (peak.length) {
      const [x, y, z] = peak[Math.floor(peak.length / 2)];
      beam(draw, base, [x, y, z], [x, y + 0.95, z], 0.074, '#595d5d');
    }
  }
}

// Custom profiled buildings carry the actual eave line in perimeter order.
// Close it down to the foundation, including the two curved gym end walls.
function profiledWalls(edge: Vertex[], bottom: number, thickness?: number) {
  const faces: RoofFace[] = [];
  const area = edge.reduce((sum, a, i) => {
    const b = edge[(i + 1) % edge.length];
    return sum + a[0] * b[2] - a[2] * b[0];
  }, 0);
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i],
      b = edge[(i + 1) % edge.length];
    const c: Vertex = [a[0], thickness ? a[1] - thickness : bottom, a[2]],
      d: Vertex = [b[0], thickness ? b[1] - thickness : bottom, b[2]];
    if (area < 0) faces.push([a, c, b], [b, c, d]);
    else faces.push([a, b, c], [b, d, c]);
  }
  const wall = triangleMesh(faces);
  const uv = wall.getAttribute('uv'),
    positions = wall.getAttribute('position');
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i];
    for (let j = i * 6; j < (i + 1) * 6; j++) {
      const distance = Math.hypot(positions.getX(j) - a[0], positions.getZ(j) - a[2]);
      uv.setXY(j, distance, positions.getY(j));
    }
  }
  return wall;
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
  if (feature.id === GESU_ID) churchPlaza(base, draw, parent);
  if (parts[0].kind === 'residence') residenceDetail(feature, parts, base, detail);
  if (COURTS.has(feature.id)) sportsDetail(feature, parts[0], base, draw);
  for (const model of parts) {
    ridgeCaps(model, base, detail);
    if (model.solar || model.kind === 'innovation') solarArray(model, base, draw);
    if (parts[0].kind !== 'residence') {
      buildFacades(model, parts, base, detail);
      roofTrim(model, base, detail);
    }
    const lowest = model.underside
      ? base + model.underside
      : Math.min(base, ...model.points.map(([x, z]) => map.ground(x, z))) - 0.4;
    if (model.edge || model.kind === 'cupola') {
      if (model.edge)
        draw(profiledWalls(model.edge, lowest - base, model.thickness), model.color, [0, base, 0]);
      draw(roofGeometry(model), model.roofColor, [0, base, 0]);
      if (model.thickness) {
        const soffit = triangleMesh(model.roof);
        // Reverse the winding for the underside, keeping the sloping
        // clearance identical to the aircraft's collision sampler.
        const indices: number[] = [];
        for (let i = 0; i < model.roof.length * 3; i += 3) indices.push(i, i + 2, i + 1);
        soffit.setIndex(indices);
        soffit.computeVertexNormals();
        draw(soffit, model.color, [0, base - model.thickness, 0]);
      } else if (model.underside) {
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
    // ExtrudeGeometry chooses X or Z globally for each edge. Project onto
    // the actual tangent so oblique classroom wings retain the brick scale.
    const pos = walls.getAttribute('position'),
      n = walls.getAttribute('normal'),
      uv = walls.getAttribute('uv');
    for (let j = 0; j < pos.count; j++) {
      if (Math.abs(n.getY(j)) < 0.01)
        uv.setXY(j, pos.getX(j) * n.getZ(j) - pos.getZ(j) * n.getX(j), pos.getY(j));
    }
    draw(walls, model.color, [0, lowest, 0]);
    if (model.roof.length) {
      draw(roofGeometry(model), model.roofColor, [0, base, 0]);
      if (model.kind === 'science') scienceRibs(model, base, draw);
    } else {
      const roof = new THREE.ShapeGeometry(shape);
      roof.rotateX(-Math.PI / 2);
      flatRoof(roof, model, parts, base, detail);
      draw(roof, model.roofColor, [0, base + model.height + 0.025, 0]);
    }
  }
}
