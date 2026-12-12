import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInPolygon, type MapPoint } from '../flight/simulation';
import {
  campusRoadWidth,
  COLLEGE_LANE,
  isWalk,
  redBrickRoad,
  roadSpans,
  SEC_LINKS,
  type CoveredWalk,
} from '../maps/campus-roads';
import type { TrainingEnvironment } from './training-environment';
import { GESU_PLAZA, GYM_APRON } from '../maps/landmarks';
import { terrainSurface } from './terrain';

const asphalt = '#656966',
  paint = '#e4e0cb';
type Pave = (points: MapPoint[], color: string, lift: number) => void;

function parking(points: MapPoint[], pave: Pave) {
  pave(points, '#898981', 0.036);
  // Estimate bay spacing along straight edges, within the mapped lot.
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i],
      [u, v] = points[(i + 1) % points.length];
    const length = Math.hypot(u - x, v - z);
    if (length < 17) continue;
    const dx = (u - x) / length,
      dz = (v - z) / length;
    const side = pointInPolygon((x + u) / 2 - dz, (z + v) / 2 + dx, points) ? 1 : -1;
    for (let d = 4.5; d < length - 4; d += 2.6) {
      const at = (s: number): MapPoint => [x + d * dx - s * dz * side, z + d * dz + s * dx * side];
      if (!pointInPolygon(...at(5), points) || !pointInPolygon(...at(2.5), points)) continue;
      pave(roadSpans([at(0.65), at(4.9)], 0.085)[0], '#c4c1ac', 0.041);
    }
  }
}

function canopy(environment: TrainingEnvironment, walk: CoveredWalk) {
  const { clearance, thickness, postWidth: w } = walk;
  const sec = walk.name === 'SEC Walk';
  const { ground } = environment.map;
  for (const points of walk.roofs) {
    const roof = terrainSurface(points, environment.map, clearance, thickness);
    environment.mesh(roof, sec ? '#d8d3bf' : '#b1b3ac', [0, 0, 0]);
  }
  for (const [x, z] of walk.posts) {
    const y = ground(x, z);
    environment.box([w, clearance + 0.1, w], sec ? '#ad5844' : '#eee9dc', [
      x,
      y + clearance / 2 - 0.05,
      z,
    ]);
    if (sec) environment.box([w + 0.26, 0.32, w + 0.26], '#eee9dc', [x, y + clearance - 0.16, z]);
  }
}

export function buildPaving(environment: TrainingEnvironment) {
  const surfaces = new Map<string, THREE.BufferGeometry[]>();
  const pave: Pave = (points, color, lift) => {
    const batch = surfaces.get(color) ?? [];
    batch.push(terrainSurface(points, environment.map, lift));
    surfaces.set(color, batch);
  };
  pave(GESU_PLAZA, '#bdafa0', 0.062);
  pave(GYM_APRON, '#898981', 0.036);
  for (const link of SEC_LINKS) pave(link, '#c9c2b1', 0.05);
  const junctions = new Map<string, { point: MapPoint; width: number; count: number }>();
  for (const f of environment.map.data!.features) {
    if (f.kind === 'parking') {
      parking(f.points, pave);
      continue;
    }
    if (f.kind !== 'road') continue;
    const path = isWalk(f);
    if (f.id === COLLEGE_LANE) {
      for (const span of redBrickRoad(f)) pave(span, '#ae7258', 0.055);
    }
    let color = path ? '#c9c2b1' : asphalt;
    if (f.id === COLLEGE_LANE || f.surface === 'asphalt') color = asphalt;
    if (f.type === 'steps') color = '#a7a59a';
    if (f.surface === 'gravel') color = '#ac9c81';
    if (f.surface?.startsWith('brick')) color = '#ae7258';
    if (f.area) {
      pave(f.points, color, 0.05);
      continue;
    }
    const width = campusRoadWidth(f);
    for (const span of roadSpans(f.points, width)) pave(span, color, path ? 0.05 : 0.065);
    if (path) continue;
    for (const point of f.points) {
      const key = point.join(',');
      const join = junctions.get(key) ?? { point, width, count: 0 };
      join.width = Math.max(join.width, width);
      join.count++;
      junctions.set(key, join);
    }
    if (f.cycleLane) {
      // The direction of each one-way OSM way defines the right-hand lane.
      for (const side of f.oneway ? [1] : [-1, 1])
        for (const stripe of roadSpans(f.points, 0.12, side * (width / 2 - 1.35)))
          pave(stripe, paint, 0.076);
    }
    for (const i of f.crossings ?? []) {
      const [x, z] = f.points[i],
        a = f.points[Math.max(i - 1, 0)],
        b = f.points[Math.min(i + 1, f.points.length - 1)];
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const dx = Math.cos(angle),
        dz = Math.sin(angle);
      for (let d = 0.48 - width / 2; d < width / 2 - 0.15; d += 0.75) {
        const at = (s: number): MapPoint => [x + dx * s - dz * d, z + dz * s + dx * d];
        pave(roadSpans([at(-1.45), at(1.45)], 0.39)[0], paint, 0.082);
      }
    }
  }
  // Meet adjacent OSM ways even when a bend falls on a way boundary.
  for (const {
    point: [x, z],
    width,
    count,
  } of junctions.values()) {
    if (count < 2) continue;
    pave(
      Array.from({ length: 12 }, (_, i) => [
        x + (width / 2) * Math.cos((i * Math.PI) / 6),
        z + (width / 2) * Math.sin((i * Math.PI) / 6),
      ]),
      asphalt,
      0.065,
    );
  }
  for (const [color, batch] of surfaces) {
    const surface = environment.mesh(mergeGeometries(batch), color, [0, 0, 0]);
    surface.castShadow = false;
    surface.userData.noBatch = true;
    batch.forEach((g) => g.dispose());
  }
  for (const walk of environment.map.walks!) canopy(environment, walk);
}
