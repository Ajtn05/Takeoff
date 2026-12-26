import * as THREE from 'three';
import { pointInPolygon, type MapPoint } from '../flight/simulation';
import { STATIONS, VENUE_BEDS } from '../maps/katipunan-venues';
import { roadSpans, type RoadSpan } from '../maps/campus-roads';
import { avenueMedian, between, markings, motorWidth, strip } from '../maps/streets';
import type { Street } from '../maps/surroundings';
import { campusTextures } from './campus-textures';
import type { Vertex } from '../maps/building-geometry';
import { triangleMesh } from './architectural-detail';
import { lettering } from './campus-facades';
import { RIVER } from './campus-surfaces';
import { appendTerrainSurface } from './terrain';
import type { TrainingEnvironment } from './training-environment';

const asphalt = '#656966',
  paint = '#edead9',
  concrete = '#979991',
  curb = '#c4c2ae';

// Resolve tyre wear in lane coordinates on the same clipped triangles as
// the pavement. Changes in lane count taper with the mitered road edges.
function appendRoadCoordinates(
  positions: number[],
  startIndex: number,
  coords: number[],
  span: RoadSpan,
  street: Street,
) {
  const [a, b, c, d] = span;
  const invDenom = 1 / (b[1] + c[1] - a[1] - d[1]);
  const laneScale = (street.width * street.lanes!) / motorWidth(street);
  for (let i = startIndex; i < positions.length; i += 3) {
    const x = positions[i];
    const z = positions[i + 2];
    const t = (2 * z - a[1] - d[1]) * invDenom;
    const left = a[0] + t * (b[0] - a[0]);
    const right = d[0] + t * (c[0] - d[0]);
    const ratio = (x - left) / (right - left);
    coords.push(ratio * laneScale, ratio);
  }
}

function avenueMaterial(south: boolean) {
  const color = new THREE.Color(south ? '#858682' : '#72767a').multiply(
    new THREE.Color(5.1, 5.6, 5.7),
  );
  const material = new THREE.MeshLambertMaterial({ map: campusTextures.asphalt, color });
  material.customProgramCacheKey = () => 'campus-avenue';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec2 lane; varying vec2 laneUv;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n laneUv=lane;');
    shader.fragmentShader =
      'varying vec2 laneUv;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      #include <map_fragment>
      float path = abs(abs(fract(laneUv.x)-0.5)-0.245);
      float tread = 1. - smoothstep(.015,.178,path);
      float edge = smoothstep(.421,.5,abs(laneUv.y-.5));
      float repair = texture2D(map, vMapUv * vec2(1.79,.39)).g;
      float wear = (0.5 - smoothstep(.07,.17,repair)) * 0.22;
      diffuseColor.rgb *= 1. + wear - (.17 + wear*.6)*tread - .24*edge;
    `,
      );
  };
  return material;
}

export function buildStreets(env: TrainingEnvironment) {
  const { data, paths } = env.map.surroundings!;
  const streetTrees = env.map.trees!.filter((t) => t.setting === 'street');
  const batches = new Map<
    string,
    { color: string; positions: number[]; uv: number[]; lane?: number[] }
  >();
  function pave(points: MapPoint[], color: string, height: number, thickness = 0) {
    const [x, z] = points[0];
    const key = color + Math.floor(x / 360) + ',' + Math.floor(z / 360);
    let cell = batches.get(key);
    if (!cell) {
      cell = {
        color,
        positions: [],
        uv: [],
        lane: color === 'southbound' || color === 'northbound' ? [] : undefined,
      };
      batches.set(key, cell);
    }
    const start = cell.positions.length;
    appendTerrainSurface(points, env.map, height, cell.positions, cell.uv, thickness);
    return { cell, start };
  }
  for (const lot of data.buildings) {
    if (lot.forecourt) pave(lot.forecourt, '#b6b1a2', 0.042);
  }
  for (const station of Object.values(STATIONS)) pave(station.apron, '#aaa9a1', 0.044);
  for (const [a, b, width] of VENUE_BEDS) {
    pave(roadSpans([a, b], width)[0], '#a3775e', 0.036, 0.32);
    pave(roadSpans([between(a, b, 0.02), between(b, a, 0.02)], width - 0.26)[0], '#624738', 0.367);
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
    const color = avenue ? (south ? 'southbound' : 'northbound') : asphalt;
    let distance = 0;
    for (const [i, span] of spans.entries()) {
      const { cell, start } = pave(span, color, arterial ? 0.088 : 0.068);
      if (avenue) appendRoadCoordinates(cell.positions, start, cell.lane!, span, street);
      if (!arterial) continue;
      if (avenue && cycleLane) {
        // Concrete forecourt between the southbound curb and the shopfronts.
        if (south && span[0][1] > -790 && span[0][1] < 655) {
          const forecourt = strip(span, 1, 1 + 22 / width);
          pave(forecourt, '#938e85', 0.036);
          for (const { x, z } of streetTrees) {
            if (!pointInPolygon(x, z, forecourt)) continue;
            // Open tree pits in the concrete, edged with a raised kerb.
            const bed = (r: number): MapPoint[] => [
              [x - r, z - r],
              [x + r, z - r],
              [x + r, z + r],
              [x - r, z + r],
            ];
            pave(bed(0.91), curb, 0.026, 0.094);
            pave(bed(0.756), '#584d3b', 0.127);
          }
        }
        pave(strip(span, 1, 1 + 2.4 / width), '#c9c2b1', 0.048);
        pave(strip(span, 1, 1 + 0.23 / width), curb, 0.052, 0.13);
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
      if (avenue) {
        const at = (forward: number, side: number): MapPoint => [
          x + u * forward - v * side,
          z + v * forward + u * side,
        ];
        const motor = motorWidth(street);
        pave(
          roadSpans([at(-2.8, -width / 2 + 0.35), at(-2.8, motor - width / 2 - 0.25)], 0.36)[0],
          paint,
          0.125,
        );
        for (let k = 0; k < street.lanes!; k++) {
          const lane = ((k + 0.5) * motor) / street.lanes! - width / 2;
          pave(roadSpans([at(-12.5, lane), at(-8.9, lane)], 0.26)[0], paint, 0.123);
          pave(
            [at(-7.5, lane), at(-9.45, lane - 0.75), at(-9.15, lane), at(-9.45, lane + 0.75)],
            paint,
            0.124,
          );
        }
      }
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
    pave(span, curb, 0.035, 0.16);
    if (width > 0.8) {
      pave(strip(span, 0.23 / width, 1 - 0.23 / width), '#50633f', 0.2);
      for (const edge of [0, 1]) {
        const side = edge ? -1 : 1;
        const t = edge + (side * 0.075) / width;
        pave(
          strip(span, t - 0.065 / width, t + 0.065 / width),
          i % 2 ? '#d3af51' : '#5b5a4f',
          0.204,
        );
      }
    }
  }
  for (const span of roadSpans([...data.river, data.river[0]], 2.6)) pave(span, '#9a9873', 0.05);
  pave(data.river, RIVER, 0.035);
  const northbound = avenueMaterial(false),
    southbound = avenueMaterial(true);
  for (const { color, positions, uv, lane } of batches.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (lane) geometry.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 2));
    geometry.computeVertexNormals();
    const avenue = color === 'southbound' || color === 'northbound';
    const mesh = env.mesh(geometry, avenue ? asphalt : color, [0, 0, 0]);
    if (avenue) {
      mesh.material = color === 'southbound' ? southbound : northbound;
      mesh.userData.ownedMaterial = true;
      mesh.userData.noBatch = true;
    }
    mesh.userData.ground = true;
    mesh.castShadow = false;
    mesh.raycast = () => {};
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
    env.mesh(surface, street ? asphalt : curb, [0, 0, 0]).userData.ground = true;
    const under = surface.clone();
    under.setIndex([0, 2, 1, 3, 5, 4]);
    under.computeVertexNormals();
    env.mesh(under, '#878a85', [0, -thickness, 0]);
    if (street) {
      for (const stripe of markings(span, street, distance).paint) {
        const [p, q, r, s] = stripe.map(([x, z]): Vertex => [x, top(x, z) + 0.03, z]);
        const stripeMesh = env.mesh(
          triangleMesh([
            [p, q, s],
            [s, q, r],
          ]),
          paint,
          [0, 0, 0],
        );
        stripeMesh.castShadow = false;
        stripeMesh.userData.ground = true;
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
        // Open painted-steel balustrades continue down the stair flights.
        rail(-thickness + 0.055, 0.085, 0.21, '#253c41');
        rail(0.095, 0.19, 0.12, concrete);
        rail(0.24, 0.064, 0.084, '#436363');
        rail(0.81, 0.045, 0.064, '#446464');
        rail(1, 0.098, 0.135, '#365252');
        rail(1.049, 0.022, 0.105, '#819b98');
        const yaw = Math.atan2(z - v, u - x);
        const posts = Math.ceil(length / 1.8);
        for (let i = 0; i <= 5 * posts; i++) {
          const p = between(start, end, i / (5 * posts));
          const size = i % 5 ? 0.033 : 0.092;
          env.box([size, 0.82, size], '#365252', [p[0], top(...p) + 0.58, p[1]]).rotation.y = yaw;
        }
        // Signs face oncoming traffic on both sides of the Gate 2.5 span.
        const [mx, mz] = between(start, end, 0.5);
        if (!stairs && length > 30 && mz > 320 && mz < 350) {
          const center = between(a, c, 0.5);
          const angle =
            yaw +
            ((mx - center[0]) * Math.sin(yaw) + (mz - center[1]) * Math.cos(yaw) < 0 ? Math.PI : 0);
          const at = (along: number, h: number, out: number): Vertex => [
            mx + along * Math.cos(angle) + out * Math.sin(angle),
            top(mx, mz) + h,
            mz - along * Math.sin(angle) + out * Math.cos(angle),
          ];
          env.box([8.4, 1.18, 0.095], '#162f50', at(0, 0.36, 0.118)).rotation.y = angle;
          env.box([8.43, 0.071, 0.112], '#dca943', at(0, -0.194, 0.12)).rotation.y = angle;
          for (const side of [-1, 1]) {
            env.box([0.095, 1.21, 0.108], '#89999b', at(side * 4.18, 0.36, 0.113)).rotation.y =
              angle;
            env.box([0.085, 1.23, 0.07], '#859495', at(side * 2.7, 0.35, 0.078)).rotation.y = angle;
          }
          lettering(
            'Ateneo  •  Gate 2.5',
            7.7,
            1,
            at(0, 0.39, 0.178),
            angle,
            (g, col, pos) => env.mesh(g, col, pos),
            true,
          );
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
    const w = max[0] - min[0],
      d = max[2] - min[2];
    env.box([w + 0.22, 0.34, d + 0.22], concrete, [
      (min[0] + max[0]) / 2,
      max[1] - 0.17,
      (min[2] + max[2]) / 2,
    ]);
  }
}
