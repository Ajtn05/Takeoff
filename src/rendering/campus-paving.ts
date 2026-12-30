import * as THREE from 'three';
import { pointInPolygon, overlapsFootprint, type MapPoint } from '../flight/simulation';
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
import { MASTERSON_NORTHBOUND, MASTERSON_TWO_WAY, MASTERSON_JUNCTION } from '../maps/masterson';
import { DORM_CIRCLE } from '../maps/residences';
import { buildingParts, GESU_PLAZA, GYM_APRON } from '../maps/landmarks';
import type { RoadPose } from '../maps/traffic';
import { GYM_PLANTERS, PlantingGrid } from '../maps/vegetation';
import { POP_UP, POP_APRON, POP_BAYS, popUpFrame } from '../maps/katipunan-venues';
import { appendTerrainSurface, terrainSurface } from './terrain';
import {
  asphalt,
  campusAsphalt,
  loopDetail,
  paint,
  parkingConcrete,
  roadCoordinates,
  type Pave,
  type PavingBatch,
  type Junctions,
} from './campus-road-detail';
import { LAWN } from './campus-surfaces';

function dormitoryDrives(pave: Pave) {
  const loop = (center: MapPoint, r: number) =>
    Array.from({ length: 48 }, (_, i): MapPoint => [
      center[0] + r * Math.cos((i * Math.PI) / 24),
      center[1] + r * Math.sin((i * Math.PI) / 24),
    ]);

  pave(CERVINI_DRIVE, asphalt, 0.062);
  for (const path of DORM_PATHS) pave(path, '#c9c2b1', 0.055);
  for (const [center, r] of [
    [[121, 76], 8.05],
    [[131.25, 129.5], 8.7],
    [[170.3, 43.95], 3.9],
  ] as const) {
    pave(loop([...center], r), '#d4ac50', 0.077);
    pave(loop([...center], r - 0.21), LAWN, 0.085);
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

type Bay = (x: number, z: number, dx: number, dz: number, interior?: boolean) => boolean;

// Estimate stalls along straight edges. Test all four corners and reserve
// the footprint before painting either side, including for an empty bay.
function parkingRow(
  lot: MapPoint[],
  a: MapPoint,
  b: MapPoint,
  side: number,
  setback: number,
  pave: Pave,
  park: Bay,
) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / len,
    dz = (b[1] - a[1]) / len;
  const interior = setback > 0;
  let previous = false;
  for (let s = 5.8; s < len - 5.3; s += 2.6) {
    const at = (along: number, depth: number): MapPoint => [
      a[0] + (s + along) * dx - (setback + depth) * dz * side,
      a[1] + (s + along) * dz + (setback + depth) * dx * side,
    ];
    const near = interior ? 0 : 0.4;
    const bay = [at(-1.3, near), at(-1.3, 4.95), at(1.3, 4.95), at(1.3, near)];
    if (
      !bay.every((p) => pointInPolygon(...p, lot)) ||
      !park(...at(0, interior ? 2.5 : 2.7), -dz * side, dx * side, interior)
    ) {
      previous = false;
      continue;
    }
    if (!previous) pave(roadSpans([bay[0], bay[1]], 0.085)[0], '#c4c1ac', 0.044);
    pave(roadSpans([bay[2], bay[3]], 0.085)[0], '#c4c1ac', 0.044);
    previous = true;
  }
}

// On large lots the perimeter alone misses most of the parking. Lay out
// the interior rows from the surveyed aisles, keeping junctions clear.
function aisleParking(environment: TrainingEnvironment, pave: Pave, park: Bay) {
  const features = environment.map.data!.features;
  const lots = features.filter((f) => f.kind === 'parking');
  for (const road of features) {
    if (
      road.kind !== 'road' ||
      road.type !== 'service' ||
      road.area ||
      road.name ||
      road.cycleLane ||
      (road.service && road.service !== 'parking_aisle')
    )
      continue;
    const setback = campusRoadWidth(road) / 2 + 0.36;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1],
        b = road.points[i];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 19) continue;
      const lot = lots.find((f) => pointInPolygon((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, f.points));
      if (!lot) continue;
      for (const side of [-1, 1]) parkingRow(lot.points, a, b, side, setback, pave, park);
    }
  }
}

function parking(points: MapPoint[], pave: Pave, park: Bay) {
  pave(points, '#898981', 0.036);
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 17) continue;
    const dx = (b[0] - a[0]) / length,
      dz = (b[1] - a[1]) / length;
    const side = pointInPolygon((a[0] + b[0]) / 2 - dz, (a[1] + b[1]) / 2 + dx, points) ? 1 : -1;
    parkingRow(points, a, b, side, 0, pave, park);
  }
}

// Short rows along the shops. Break them up at the bridge approaches,
// existing drives, trees and poles rather than striping the entire frontage.
function shopParking(env: TrainingEnvironment, pave: Pave, park: Bay) {
  const rows = [
    // First stall X/Z, slope in plan and number of bays.
    [-502.87, 306.1, 0.044, 4],
    [-509.16, 356.85, 0, 5],
    [-507.41, 372.79, 0.009, 4],
    [-507.58, 387.15, 0.009, 4],
    [-509.33, 432.7, 0.12, 3],
    [-509.9, 445.62, 0.104, 5],
    [-510.96, 475.28, 0.03, 3],
  ];
  for (const [x, z, slope, count] of rows) {
    const at = (across: number, along: number): MapPoint => [
      x + across - slope * along,
      z + along + across * slope,
    ];
    const pitch = 2.66;
    for (let i = 0; i <= count; i++) {
      const edge = (i - 0.5) * pitch;
      pave(roadSpans([at(-2.55, edge), at(2.55, edge)], 0.088)[0], paint, 0.057);
      if (i === count) break;
      park(...at(0, i * pitch), 1, slope);
      // Low concrete wheel stop with two yellow reflectors.
      const [u, v] = at(-2.05, i * pitch);
      const yaw = -Math.atan(slope);
      env.box([0.184, 0.136, 1.55], '#797974', [u, env.map.ground(u, v) + 0.108, v]).rotation.y =
        yaw;
      for (const side of [-1, 1]) {
        const [a, b] = at(-2.05, i * pitch + side * 0.56);
        env.box([0.193, 0.144, 0.228], '#d1a438', [a, env.map.ground(u, v) + 0.108, b]).rotation.y =
          yaw;
      }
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
  const surfaces = new Map<string, PavingBatch>();
  function pave(points: MapPoint[], color: string, lift: number, thickness = 0) {
    const [x, z] = points[0];
    const key = `${color}|${Math.floor(x / 360)},${Math.floor(z / 360)}`;
    let batch = surfaces.get(key);
    if (!batch) {
      batch = { color, positions: [], uv: [], lanes: color === asphalt ? [] : undefined };
      surfaces.set(key, batch);
    }
    const start = batch.positions.length;
    appendTerrainSurface(points, environment.map, lift, batch.positions, batch.uv, thickness);
    if (batch.lanes)
      for (let i = start; i < batch.positions.length; i += 3) batch.lanes.push(0, 0, 0, 0);
    return { batch, start };
  }
  const { ground, spots, data } = environment.map;
  const cars: RoadPose[] = [];
  // Several lots overlap drive aisles or have two marked edges facing
  // one another. Reserve space along the length of each accepted car.
  const occupied = new PlantingGrid();
  for (const { pad } of spots) occupied.add([[pad.x, pad.z]], 2.48);
  for (const { point } of environment.map.fixtures!.poles) occupied.add([point], 1.38);
  for (const pole of environment.map.fixtures!.utility.poles) occupied.add([pole.point], 0.95);
  for (const [x, z] of GYM_PLANTERS) {
    const bed = (r: number): MapPoint[] =>
      Array.from({ length: 12 }, (_, k) => [
        x + 1.34 * r * Math.cos((k * Math.PI) / 6),
        z + 2.21 * r * Math.sin((k * Math.PI) / 6),
      ]);
    for (const t of [-1, 0, 1]) occupied.add([[x, z + t]], 2.48);
    pave(bed(1), '#b6b1a2', 0.123);
    pave(bed(0.9), '#554c35', 0.129);
  }
  const junctions: Junctions = new Map();
  for (const road of data!.features) {
    if (road.kind !== 'road' || road.area) continue;
    const width = campusRoadWidth(road);
    occupied.road(road.points, width / 2 + 1);
    for (const point of road.points) {
      const key = point.join(',');
      const join = junctions.get(key) ?? { point, width: 0, count: 0, walk: 0 };
      if (isWalk(road)) join.walk = Math.max(join.walk, width);
      else {
        join.width = Math.max(join.width, width);
        join.count++;
      }
      junctions.set(key, join);
    }
  }
  for (const street of environment.map.surroundings!.data.streets)
    if (street.avenue && !street.bridge) occupied.road(street.points, street.width / 2 + 3.5);
  const park: Bay = (x, z, dx, dz, interior = false) => {
    const seed = Math.sin(19.91 * x + 3.77 * z) * 42391.09;
    if (environment.map.fixtures!.shelters.some((s) => overlapsFootprint(x, z, s.footprint, 3)))
      return false;
    const footprint: MapPoint[] = [-1.48, 0, 1.48].map((t) => [x + t * dx, z + t * dz]);
    if (footprint.some(([u, v]) => occupied.blocked(u, v))) return false;
    // Reserve empty stalls as well so a crossing row cannot be painted on top.
    for (const point of footprint) occupied.add([point], 2.48);
    if (Math.abs(seed % 1) > (interior ? 0.57 : 0.69)) return true;
    const sign = seed > 0 ? -1 : 1;
    const pitch = Math.atan((ground(x + dx * 2, z + dz * 2) - ground(x - dx * 2, z - dz * 2)) / 4);
    cars.push({
      x,
      z,
      y: ground(x, z) + 0.036,
      yaw: Math.atan2(-dx * sign, -dz * sign),
      pitch: sign * pitch,
    });
    return true;
  };
  parking(NORTH_PARKING, pave, park);
  for (let z = 485; z < 551; z += 2.65) {
    if (Math.abs(z - 518) < 4.2) continue;
    const x = -443.2 + 0.067 * (z - 485);
    park(x, z, 1, -0.067);
    if (GYM_PLANTERS.some(([u, v]) => Math.hypot(u - x, v - z) < 2.7)) continue;
    pave(
      roadSpans(
        [
          [x - 2.4, z - 1.16],
          [x + 2.4, z - 1.48],
        ],
        0.085,
      )[0],
      '#c4c1ac',
      0.048,
    );
  }
  dormitoryDrives(pave);
  for (const approach of COLLEGE_APPROACHES) pave(approach, '#c9c2b1', 0.059);
  pave(GESU_PLAZA, '#bdafa0', 0.062);
  pave(GYM_APRON, '#898981', 0.036);
  for (const link of SEC_LINKS) pave(link, '#c9c2b1', 0.05);
  for (const f of environment.map.data!.features) {
    if (f.kind === 'building') {
      for (const part of buildingParts(f))
        if (part.underside && (part.sign || part.kind === 'canopy' || part.kind === 'gallery'))
          pave(part.points, '#bdafa0', 0.049);
    }
    if (f.kind === 'parking') {
      parking(f.points, pave, park);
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
    if ([287491043, 287491045, 608098333, 338434370, 795991875, 608098351].includes(f.id))
      color = '#955b46';
    if (f.area) {
      pave(f.points, color, 0.05);
      continue;
    }
    const width = campusRoadWidth(f);
    const spans = roadSpans(f.points, width);
    let distance = 0;
    for (const span of spans) {
      const { batch, start } = pave(span, color, path ? 0.05 : 0.065);
      distance += roadCoordinates(f, span, distance, batch, start);
    }
    if (path) continue;
    if (f.cycleLane) {
      loopDetail(f, spans, junctions, pave);
      // The direction of each one-way OSM way defines the right-hand lane.
      const masterson = [MASTERSON_NORTHBOUND, MASTERSON_TWO_WAY, MASTERSON_JUNCTION].includes(
        f.id,
      );
      for (const side of f.oneway ? [1] : [-1, 1]) {
        if (masterson) {
          for (const stripe of roadSpans(f.points, 0.102, side * (width / 2 - 0.18)))
            pave(stripe, paint, 0.078);
        } else {
          for (const stripe of roadSpans(f.points, 0.12, side * (width / 2 - 1.35)))
            pave(stripe, paint, 0.076);
        }
      }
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
      0.068,
    );
  }
  // Keep-clear box at the Parade Loop turn.
  const { frame } = environment.map.fixtures!.masterson.north;
  const corners = [
    frame.point(-3.44, 19.2),
    frame.point(3.44, 19.2),
    frame.point(3.44, 27.1),
    frame.point(-3.44, 27.1),
  ];
  for (const span of roadSpans([...corners, corners[0]], 0.14)) pave(span, '#d4ac50', 0.088);
  for (let i = 0; i < 2; i++)
    pave(roadSpans([corners[i], corners[i + 2]], 0.12)[0], '#d4ac50', 0.088);
  aisleParking(environment, pave, park);
  shopParking(environment, pave, park);
  const city = environment.map.surroundings!.data;
  const popUp = city.buildings.find((b) => b.id === POP_UP);
  if (popUp) {
    const frame = popUpFrame(popUp.points);
    // The parking lot south of the hall is OSM way 197152379. Preserve
    // the access drives when filling the marked stalls along its edges.
    const lot = city.clearings.find((p) => pointInPolygon(...frame.point(0, -10), p));
    if (lot) {
      for (const street of city.streets) {
        if (!street.points.some((p) => pointInPolygon(...p, lot))) continue;
        occupied.road(street.points, street.width / 2 + 0.7);
      }
      parking(lot, pave, park);
    }
    pave(POP_APRON, '#c4bcac', 0.045);
    // Expansion joints in the concrete slab follow the portal frames.
    for (let i = -POP_BAYS; i <= POP_BAYS; i++) {
      const u = (i * frame.span) / (2 * POP_BAYS);
      pave(roadSpans([frame.point(u, 0), frame.point(u, frame.depth)], 0.036)[0], '#978e80', 0.055);
    }
    for (let i = 0; i <= 10; i++) {
      const v = (frame.depth * i) / 10;
      pave(
        roadSpans([frame.point(-frame.span / 2, v), frame.point(frame.span / 2, v)], 0.036)[0],
        '#978e80',
        0.055,
      );
    }
  }
  const roadMaterial = campusAsphalt();
  const carPark = parkingConcrete();
  for (const { color, positions, uv, lanes } of surfaces.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    const surface = environment.mesh(geometry, color, [0, 0, 0]);
    if (lanes) {
      geometry.setAttribute('lane', new THREE.Float32BufferAttribute(lanes, 4));
      surface.material = roadMaterial;
      surface.userData.ownedMaterial = true;
    } else if (color === '#898981') {
      surface.material = carPark;
      surface.userData.ownedMaterial = true;
    }
    surface.castShadow = false;
    surface.userData.ground = true;
    // Kerbs and paint follow the terrain, which handles ground raycasting.
    surface.raycast = () => {};
  }
  for (const walk of environment.map.walks!) canopy(environment, walk);
  return cars;
}
