import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapPoint } from '../flight/simulation';
import { roadSpans, type RoadSpan } from '../maps/campus-roads';
import { avenueMedian, between, markings, strip } from '../maps/streets';
import type { Vertex } from '../maps/building-geometry';
import { triangleMesh } from './architectural-detail';
import { RIVER } from './campus-surfaces';
import { terrainSurface } from './terrain';
import type { TrainingEnvironment } from './training-environment';

const asphalt = '#656966',
  paint = '#edead9',
  concrete = '#979991',
  curb = '#c4c2ae';

export function buildStreets(env: TrainingEnvironment) {
  const { data, paths } = env.map.surroundings!;
  const batches = new Map<string, { color: string; geometries: THREE.BufferGeometry[] }>();
  function pave(points: MapPoint[], color: string, height: number) {
    const [x, z] = points[0];
    const key = color + Math.floor(x / 480) + ',' + Math.floor(z / 480);
    const cell = batches.get(key) ?? { color, geometries: [] };
    cell.geometries.push(terrainSurface(points, env.map, height));
    batches.set(key, cell);
  }
  for (const lot of data.buildings) {
    if (lot.forecourt) pave(lot.forecourt, '#b6b1a2', 0.042);
  }
  // Shared nodes on separate OSM ways can have different end tangents.
  // Join the pavement there and leave openings in the shoulder markings.
  const junctions = new Map<
    string,
    { point: MapPoint; count: number; width: number; sideRoad: number }
  >();
  for (const s of data.streets) {
    if (s.bridge) continue;
    for (const point of s.points) {
      const key = point.join(',');
      const j = junctions.get(key) ?? { point, count: 0, width: 0, sideRoad: 0 };
      j.width = Math.max(j.width, s.width);
      if (!s.avenue) j.sideRoad = Math.max(j.sideRoad, s.width);
      j.count++;
      junctions.set(key, j);
    }
  }
  for (const { street, spans } of paths) {
    const { points, width, avenue, arterial, bridge, cycleLane } = street;
    if (bridge) continue;
    const south = points[0][1] < points.at(-1)![1];
    const color = avenue && south && width > 10 ? concrete : asphalt;
    let distance = 0;
    for (const [i, span] of spans.entries()) {
      pave(span, color, arterial ? 0.088 : 0.068);
      if (!arterial) continue;
      if (avenue && cycleLane) {
        // Concrete forecourt between the southbound curb and the shopfronts.
        if (south && span[0][1] > -570 && span[0][1] < 535)
          pave(strip(span, 1, 1 + 11 / width), '#a49f93', 0.036);
        pave(strip(span, 1, 1 + 2.4 / width), curb, 0.048);
        pave(strip(span, 1 - 1.35 / width, 1), '#697e73', 0.095);
      }
      const gap = (p: MapPoint) => {
        const j = junctions.get(p.join(','))!;
        return avenue && j.count > 1 && j.sideRoad ? j.sideRoad / 2 + 0.65 : 0;
      };
      const m = markings(span, street, distance, gap(points[i]), gap(points[i + 1]));
      distance += m.length;
      for (const stripe of m.paint) pave(stripe, paint, 0.116);
    }
    for (const i of street.crossings ?? []) {
      const a = points[Math.max(i - 1, 0)],
        b = points[Math.min(i + 1, points.length - 1)];
      const [x, z] = points[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!length) continue;
      const u = (b[0] - a[0]) / length,
        v = (b[1] - a[1]) / length;
      for (let d = -width / 2 + 0.52; d < width / 2 - 0.25; d += 0.85) {
        const at = (s: number): MapPoint => [x + u * s - v * d, z + v * s + u * d];
        pave(roadSpans([at(-1.6), at(1.6)], 0.43)[0], paint, 0.124);
      }
    }
  }
  for (const {
    point: [x, z],
    count,
    width,
    sideRoad,
  } of junctions.values()) {
    if (count < 2 || !sideRoad) continue;
    pave(
      Array.from({ length: 10 }, (_, i) => [
        x + (width / 2) * Math.cos((i * Math.PI) / 5),
        z + (width / 2) * Math.sin((i * Math.PI) / 5),
      ]),
      asphalt,
      0.064,
    );
  }
  const median = avenueMedian(paths);
  for (let i = 1; i < median.length; i++) {
    const a = median[i - 1],
      b = median[i];
    if (b.left[1] - a.left[1] > 6) continue;
    const span: RoadSpan = [a.left, b.left, b.right, a.right];
    const width = a.right[0] - a.left[0];
    pave(span, curb, 0.046);
    if (width > 0.8) pave(strip(span, 0.23 / width, 1 - 0.23 / width), '#69834c', 0.053);
  }
  for (const span of roadSpans([...data.river, data.river[0]], 2.6)) pave(span, '#9a9873', 0.05);
  pave(data.river, RIVER, 0.035);
  for (const { color, geometries } of batches.values()) {
    const mesh = env.mesh(mergeGeometries(geometries), color, [0, 0, 0]);
    mesh.userData.noBatch = true;
    mesh.castShadow = false;
    mesh.raycast = () => {};
    for (const g of geometries) g.dispose();
  }
  buildBridges(env);
}

function buildBridges(env: TrainingEnvironment) {
  const { decks, piers } = env.map.surroundings!;
  for (const { roof, rails, obstacle, thickness, street, stairs, distance } of decks) {
    const span = obstacle.footprint! as RoadSpan;
    const [a, b, c, d] = span,
      top = obstacle.topAt!;
    const surface = triangleMesh(roof);
    env.mesh(surface, street ? asphalt : curb, [0, 0, 0]);
    const under = surface.clone();
    under.setIndex([0, 2, 1, 3, 5, 4]);
    under.computeVertexNormals();
    env.mesh(under, '#878a85', [0, -thickness, 0]);
    if (street) {
      for (const stripe of markings(span, street, distance).paint) {
        const [p, q, r, s] = stripe.map(([x, z]): Vertex => [x, top(x, z) + 0.03, z]);
        env.mesh(
          triangleMesh([
            [p, q, s],
            [s, q, r],
          ]),
          paint,
          [0, 0, 0],
        ).castShadow = false;
      }
    }
    for (const [p, q, r, s] of rails) {
      const start = between(p, s, 0.5),
        end = between(q, r, 0.5);
      const [x, z] = start,
        [u, v] = end;
      const length = Math.hypot(u - x, v - z),
        delta = top(u, v) - top(x, z);
      const rail = (offset: number, h: number, w: number, color: string) => {
        const mesh = env.box([Math.hypot(length, delta), h, w], color, [
          (x + u) / 2,
          (top(x, z) + top(u, v)) / 2 + offset,
          (z + v) / 2,
        ]);
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = Math.atan2(z - v, u - x);
        mesh.rotation.z = Math.atan2(delta, length);
      };
      rail(-thickness / 2, thickness, street ? 0.27 : 0.14, street ? '#babbb4' : '#325456');
      if (street) rail(0.39, 0.78, 0.26, '#b6b3a8');
      else {
        rail(0.3, 0.6, 0.12, '#476768');
        rail(1, 0.12, 0.12, '#365252');
        const posts = Math.ceil(length / 1.8);
        for (let i = 0; i <= posts; i++) {
          const p = between(start, end, i / posts);
          env.box([0.09, 0.55, 0.09], '#365252', [p[0], top(...p) + 0.78, p[1]]);
        }
      }
    }
    if (stairs) {
      const start = between(a, d, 0.5),
        end = between(b, c, 0.5);
      const dx = end[0] - start[0],
        dz = end[1] - start[1];
      const n = Math.ceil(Math.abs(top(...start) - top(...end)) / 0.18);
      for (let i = 0; i < n; i++) {
        const [x, z] = between(start, end, (i + 0.5) / n);
        const tread = env.box([Math.hypot(dx, dz) / n, 0.2, 2.04], concrete, [x, top(x, z), z]);
        tread.rotation.y = Math.atan2(-dz, dx);
      }
    }
  }
  for (const { min, max } of piers) {
    env.box([max[0] - min[0], max[1] - min[1], max[2] - min[2]], '#bbb9ac', [
      (max[0] + min[0]) / 2,
      (max[1] + min[1]) / 2,
      (max[2] + min[2]) / 2,
    ]);
  }
}
