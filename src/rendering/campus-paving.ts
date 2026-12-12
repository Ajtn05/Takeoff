import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInPolygon, type MapPoint } from '../flight/simulation';
import {
  campusRoadWidth,
  COLLEGE_LANE,
  COLLEGE_APPROACHES,
  CERVINI_DRIVE,
  DORM_PATHS,
  NORTH_PARKING,
  isWalk,
  redBrickRoad,
  roadSpans,
  SEC_LINKS,
  type CoveredWalk,
} from '../maps/campus-roads';
import type { TrainingEnvironment } from './training-environment';
import { DORM_CIRCLE } from '../maps/residences';
import { buildingParts, GESU_PLAZA, GYM_APRON } from '../maps/landmarks';
import { terrainSurface } from './terrain';

const asphalt = '#656966',
  paint = '#e4e0cb';
type Pave = (points: MapPoint[], color: string, lift: number) => void;

function dormitoryDrives(pave: Pave) {
  const loop = (center: MapPoint, r: number) =>
    Array.from({ length: 48 }, (_, i): MapPoint => [
      center[0] + r * Math.cos((i * Math.PI) / 24),
      center[1] + r * Math.sin((i * Math.PI) / 24),
    ]);
  parking(NORTH_PARKING, pave);
  pave(CERVINI_DRIVE, asphalt, 0.062);
  for (const path of DORM_PATHS) pave(path, '#c9c2b1', 0.055);
  for (const [center, r] of [
    [[121, 76], 8.05],
    [[131.25, 129.5], 8.7],
    [[170.3, 43.95], 3.9],
  ] as const) {
    pave(loop([...center], r), '#d4ac50', 0.077);
    pave(loop([...center], r - 0.21), '#789250', 0.085);
  }
  for (const span of roadSpans(
    [
      [107, 75.75],
      [131.2, 75.15],
    ],
    3.1,
  ))
    pave(span, '#bdafa0', 0.092);
  // Concrete turning circle, brick inset, traffic arrows and planted basin.
  pave(loop(DORM_CIRCLE, 10.35), '#aaa89e', 0.072);
  pave(loop(DORM_CIRCLE, 4.35), paint, 0.078);
  pave(loop(DORM_CIRCLE, 4.21), '#ae7258', 0.085);
  pave(loop(DORM_CIRCLE, 2.76), '#d4ac50', 0.092);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const at = (angle: number, r: number): MapPoint => [
      DORM_CIRCLE[0] + r * Math.cos(a + angle),
      DORM_CIRCLE[1] + r * Math.sin(a + angle),
    ];
    const arc = (r: number) => Array.from({ length: 6 }, (_, k) => at(-0.13 + k * 0.052, r));
    for (const strip of roadSpans(arc(7.25), 0.12)) pave(strip, paint, 0.087);
    if (i % 2) continue;
    for (const strip of roadSpans(arc(5.42), 0.17)) pave(strip, paint, 0.087);
    pave([at(-0.26, 5.42), at(-0.13, 5.06), at(-0.13, 5.78)], paint, 0.087);
  }
}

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

// The straights follow the slight rotation of the mapped football pitch.
function runningTrack(pitch: MapPoint[], pave: Pave) {
  const [a, b, c, d] = pitch;
  const dx = d[0] - a[0],
    dz = d[1] - a[1],
    length = Math.hypot(dx, dz);
  const cx = (a[0] + c[0]) / 2,
    cz = (a[1] + c[1]) / 2;
  const at = (x: number, z: number): MapPoint => [
    cx + (dz * x + dx * z) / length,
    cz + (-dx * x + dz * z) / length,
  ];
  const oval: MapPoint[] = [];
  for (const sign of [1, -1])
    for (let i = 0; i <= 24; i++) {
      const angle = (i * Math.PI) / 24;
      oval.push(at(sign * 41 * Math.cos(angle), sign * (44 + 41 * Math.sin(angle))));
    }
  oval.push(oval[0]);
  for (const span of roadSpans(oval, 7.2)) pave(span, '#44779b', 0.058);
  for (let lane = -3; lane <= 3; lane++)
    for (const span of roadSpans(oval, 0.085, lane * 1.18)) pave(span, paint, 0.072);
  const line = (p: MapPoint[]) => {
    for (const span of roadSpans(p, 0.13)) pave(span, paint, 0.048);
  };
  line([a, b, c, d, a]);
  line([at(-32.35, 0), at(32.35, 0)]);
  const center = Array.from({ length: 32 }, (_, i) =>
    at(9.15 * Math.cos((i * Math.PI) / 16), 9.15 * Math.sin((i * Math.PI) / 16)),
  );
  line([...center, center[0]]);
  for (const sign of [-1, 1])
    for (const [w, l] of [
      [20.16, 16.5],
      [9.16, 5.5],
    ]) {
      const end = (sign * length) / 2,
        inner = end - sign * l;
      line([at(-w, end), at(-w, inner), at(w, inner), at(w, end)]);
    }
}

export function buildPaving(environment: TrainingEnvironment) {
  const surfaces = new Map<string, THREE.BufferGeometry[]>();
  const pave: Pave = (points, color, lift) => {
    const batch = surfaces.get(color) ?? [];
    batch.push(terrainSurface(points, environment.map, lift));
    surfaces.set(color, batch);
  };
  dormitoryDrives(pave);
  for (const approach of COLLEGE_APPROACHES) pave(approach, '#c9c2b1', 0.059);
  pave(GESU_PLAZA, '#bdafa0', 0.062);
  pave(GYM_APRON, '#898981', 0.036);
  for (const link of SEC_LINKS) pave(link, '#c9c2b1', 0.05);
  const junctions = new Map<string, { point: MapPoint; width: number; count: number }>();
  for (const f of environment.map.data!.features) {
    if (f.id === 25775205) runningTrack(f.points, pave);
    if (f.kind === 'building') {
      for (const part of buildingParts(f))
        if (part.underside && (part.sign || part.kind === 'canopy' || part.kind === 'gallery'))
          pave(part.points, '#bdafa0', 0.049);
    }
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
    // Paving sits 3–9 cm above terrain; terrain handles ground raycasting.
    surface.raycast = () => {};
    batch.forEach((g) => g.dispose());
  }
  for (const walk of environment.map.walks!) canopy(environment, walk);
}
