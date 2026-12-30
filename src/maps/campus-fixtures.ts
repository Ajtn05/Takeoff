import { overlapsFootprint, type MapPoint, type Obstacle } from '../flight/simulation';
import { campusRoadWidth, isWalk, roadSpans } from './campus-roads';
import type { CampusData, PhotoSpot } from './maps';
import { GESU_FRONT, STATUE_OFFSET } from './landmarks';
import { masterson } from './masterson';
import { utilityLines } from './power-lines';
import { rectangle } from './building-geometry';
import { solid } from './katipunan';
import { avenueMedian, between, distanceToSegmentSq } from './streets';
import type { Neighborhood } from './surroundings';
import type { GroundSampler } from './terrain';
import { courtRafters, hoopObstacles, type Rafter } from './basketball';
import { COURTS, facilityParts } from './campus-facilities';
import { communicationTowers } from './communication-towers';
import { LS_POOL, poolObstacles } from './swimming';
import { waitingSheds, type WaitingShed } from './waiting-sheds';
import { PlantingGrid, type AcaciaTree } from './vegetation';

import {
  MORO_LORENZO,
  HS_FOOTBALL,
  LS_TENNIS,
  TRACK_EDGE,
  goalObstacles,
  pitchFrame,
  stadiumObstacles,
  tennisLayout,
  tennisObstacles,
  trackOutline,
} from './athletics';

interface Pole {
  point: MapPoint;
  height: number;
  yaw: number;
  type: 'stadium' | 'field' | 'avenue' | 'median' | 'campus' | 'street' | 'arterial';
  deckHeight?: number;
}

// Arm lengths are shared by the mesh, the collision box and the light footprint.
export function lampReach(type: Pole['type']) {
  return type === 'campus' ? 1.27 : type === 'street' ? 1.95 : 3.05;
}

export interface CampusFixtures {
  shelters: WaitingShed[];
  poles: Pole[];
  rafters: Rafter[];
  towers: ReturnType<typeof communicationTowers>;
  masterson: ReturnType<typeof masterson>;
  utility: ReturnType<typeof utilityLines>;
  fences: { a: MapPoint; b: MapPoint; height: number; perimeter: boolean }[];
  obstacles: Obstacle[];
}

// The lights and fence runs are estimates along mapped kerbs and the
// running track. Store them in metres so flight and rendering agree.
export function campusFixtures(
  data: CampusData,
  city: Neighborhood,
  ground: GroundSampler,
  trees: AcaciaTree[],
  spots: PhotoSpot[],
): CampusFixtures {
  const obstacles: Obstacle[] = [];
  const shelters = waitingSheds(data, ground, obstacles);
  const base = ground(...GESU_FRONT.point(0, -STATUE_OFFSET));
  obstacles.push(
    solid(
      rectangle(GESU_FRONT, 0, -STATUE_OFFSET, 1.6, 1.6),
      base,
      base + 4.75,
      'Sacred Heart statue',
    ),
  );
  for (const x of [-18, -12, 12, 18]) {
    const d = Math.abs(x) === 12 ? 7.35 : 0.65;
    obstacles.push(
      solid(rectangle(GESU_FRONT, x, -d, 0.24, 0.24), base, base + 3.48, 'plaza lamp'),
    );
  }
  const streets = data.features.filter((f) => f.kind === 'road' && !f.area);
  interface RoadEntry {
    a: MapPoint;
    b: MapPoint;
    r: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }
  const roadGrid = new Map<number, RoadEntry[]>();
  const ROAD_CELL = 48;
  const MAX_ROAD_MARGIN = 2.5;
  const gridKey = (cx: number, cz: number) => ((cx + 4096) << 14) | (cz + 4096);
  const addRoadEntry = (a: MapPoint, b: MapPoint, r: number) => {
    const pad = r + MAX_ROAD_MARGIN;
    const minX = (a[0] < b[0] ? a[0] : b[0]) - pad;
    const maxX = (a[0] > b[0] ? a[0] : b[0]) + pad;
    const minZ = (a[1] < b[1] ? a[1] : b[1]) - pad;
    const maxZ = (a[1] > b[1] ? a[1] : b[1]) + pad;
    const entry: RoadEntry = { a, b, r, minX, maxX, minZ, maxZ };
    const c0 = Math.floor(minX / ROAD_CELL);
    const c1 = Math.floor(maxX / ROAD_CELL);
    const r0 = Math.floor(minZ / ROAD_CELL);
    const r1 = Math.floor(maxZ / ROAD_CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const key = gridKey(cx, cz);
        let bucket = roadGrid.get(key);
        if (!bucket) {
          bucket = [];
          roadGrid.set(key, bucket);
        }
        bucket.push(entry);
      }
    }
  };
  for (const f of streets) {
    const r = campusRoadWidth(f) / 2;
    for (let i = 1; i < f.points.length; i++) addRoadEntry(f.points[i - 1], f.points[i], r);
  }
  for (const { street: s } of city.paths) {
    if (s.avenue || s.bridge) continue;
    const r = s.width / 2;
    for (let i = 1; i < s.points.length; i++) addRoadEntry(s.points[i - 1], s.points[i], r);
  }
  const footbridgeDecks = city.decks
    .filter((d) => !d.street)
    .map((d) => {
      const fp = d.obstacle.footprint!;
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;
      for (const [px, pz] of fp) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      return { fp, minX, maxX, minZ, maxZ };
    });
  const boundedShelters = shelters.map((s) => {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const [px, pz] of s.footprint) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    return { fp: s.footprint, minX, maxX, minZ, maxZ };
  });
  const treeGrid = new Map<number, AcaciaTree[]>();
  const TREE_CELL = 16;
  for (const t of trees) {
    const key = gridKey(Math.floor(t.x / TREE_CELL), Math.floor(t.z / TREE_CELL));
    let bucket = treeGrid.get(key);
    if (!bucket) {
      bucket = [];
      treeGrid.set(key, bucket);
    }
    bucket.push(t);
  }
  const nearTree = (x: number, z: number) => {
    const c0 = Math.floor((x - 1.5) / TREE_CELL);
    const c1 = Math.floor((x + 1.5) / TREE_CELL);
    const r0 = Math.floor((z - 1.5) / TREE_CELL);
    const r1 = Math.floor((z + 1.5) / TREE_CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const bucket = treeGrid.get(gridKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const t = bucket[i];
          const dx = t.x - x;
          const dz = t.z - z;
          if (dx * dx + dz * dz < 2.25) return true;
        }
      }
    }
    return false;
  };
  const blocked = (x: number, z: number, margin: number) => {
    const roadBucket = roadGrid.get(gridKey(Math.floor(x / ROAD_CELL), Math.floor(z / ROAD_CELL)));
    if (roadBucket) {
      for (let i = 0; i < roadBucket.length; i++) {
        const e = roadBucket[i];
        if (x < e.minX || x > e.maxX || z < e.minZ || z > e.maxZ) continue;
        const limit = e.r + margin;
        if (distanceToSegmentSq(x, z, e.a, e.b) < limit * limit) return true;
      }
    }
    for (let i = 0; i < footbridgeDecks.length; i++) {
      const d = footbridgeDecks[i];
      if (
        x >= d.minX - margin &&
        x <= d.maxX + margin &&
        z >= d.minZ - margin &&
        z <= d.maxZ + margin &&
        overlapsFootprint(x, z, d.fp, margin)
      )
        return true;
    }
    const sm = margin + 0.45;
    for (let i = 0; i < boundedShelters.length; i++) {
      const s = boundedShelters[i];
      if (
        x >= s.minX - sm &&
        x <= s.maxX + sm &&
        z >= s.minZ - sm &&
        z <= s.maxZ + sm &&
        overlapsFootprint(x, z, s.fp, sm)
      )
        return true;
    }
    for (let i = 0; i < spots.length; i++) {
      const pad = spots[i].pad;
      const dx = pad.x - x;
      const dz = pad.z - z;
      if (dx * dx + dz * dz < 25) return true;
    }
    return false;
  };

  const fixtures: CampusFixtures = {
    poles: [],
    fences: [],
    shelters,
    obstacles,
    rafters: [],
    towers: communicationTowers(data, ground, obstacles),
    masterson: masterson(data, ground, obstacles),
    utility: utilityLines(
      data,
      ground,
      obstacles,
      city,
      (x, z) => !blocked(x, z, 0.5) && !nearTree(x, z),
    ),
  };
  const { poles, fences } = fixtures;
  const spacing = new PlantingGrid();
  for (const pole of fixtures.utility.poles) spacing.add([pole.point], 1.65);
  function pole(
    point: MapPoint,
    yaw: number,
    type: Pole['type'],
    height: number,
    deckHeight?: number,
  ) {
    const [x, z] = point,
      y = deckHeight ?? ground(x, z),
      stadium = type === 'stadium',
      field = type === 'field';
    if (
      !stadium &&
      !field &&
      (spacing.blocked(x, z) ||
        (deckHeight === undefined && (blocked(x, z, 0.32) || nearTree(x, z))))
    )
      return false;
    spacing.add([point], type === 'street' ? 12 : 15);
    poles.push({ point, yaw, type, height, deckHeight });
    const r = stadium ? 0.27 : field ? 0.16 : 0.115;
    const name = stadium || field ? 'field floodlight' : 'street lamp';
    obstacles.push({ name, min: [x - r, y, z - r], max: [x + r, y + height, z + r] });
    const end = (u: number, v: number): MapPoint => [
      x + Math.cos(yaw) * u + Math.sin(yaw) * v,
      z - Math.sin(yaw) * u + Math.cos(yaw) * v,
    ];
    const w = stadium ? 2.3 : field ? 1.37 : 0.24,
      d = stadium || field ? 0.5 : lampReach(type) + 0.54;
    const back = stadium || field ? -0.5 : type === 'median' ? -d : 0;
    obstacles.push(
      solid(
        [end(-w, back), end(w, back), end(w, d), end(-w, d)],
        y + height - (stadium ? 1.18 : 0.68),
        y + height + (stadium ? 1.13 : field ? 0.46 : 0.23),
        name,
      ),
    );
    return true;
  }
  function fence(points: MapPoint[], type: 'perimeter' | 'track' | 'tennis') {
    const perimeter = type === 'perimeter';
    const height = perimeter ? 2.16 : type === 'tennis' ? 3.6 : 1.35;
    for (let i = 1; i < points.length; i++) {
      const u = points[i - 1],
        v = points[i];
      const n = Math.ceil(Math.hypot(u[0] - v[0], u[1] - v[1]) / 3.25);
      for (let j = 0; j < n; j++) {
        const a = between(u, v, j / n),
          b = between(u, v, (j + 1) / n);
        const [x, z] = between(a, b, 0.5);
        // Leave access to the gates, footbridges and both track straights.
        if (
          perimeter
            ? blocked(x, z, 2.1)
            : type === 'track' && (Math.abs(z - 301) < 2.6 || Math.abs(z - 396) < 2.4)
        )
          continue;
        fences.push({ a, b, height, perimeter });
        obstacles.push(
          solid(
            roadSpans([a, b], 0.12)[0],
            Math.min(ground(...a), ground(...b)),
            Math.max(ground(...a), ground(...b)) + height,
            'fence',
          ),
        );
      }
    }
  }
  const pitch = data.features.find((f) => f.id === MORO_LORENZO)!;
  const { at } = pitchFrame(pitch.points);
  const [cx, cz] = at(0, 0);
  for (const side of [-1, 1]) {
    // Keep both end towers at the tangents of the oval. Farther around
    // the curve the northeast tower would pass through an acacia crown.
    for (const z of [-44, 0, 44]) {
      const p = at(48.1 * side, z);
      pole(p, Math.atan2(cx - p[0], cz - p[1]), 'stadium', 22.5);
    }
  }
  const boundary = trackOutline(pitch.points, TRACK_EDGE + 0.82);
  fence([...boundary, boundary[0]], 'track');
  stadiumObstacles(pitch.points, ground(cx, cz), obstacles);
  for (const feature of data.features) {
    if (feature.kind === 'pitch' && feature.type === 'soccer')
      goalObstacles(feature, ground, obstacles);
    if (feature.id === HS_FOOTBALL) {
      // Smaller three-lamp banks in the verges outside the grass oval.
      const [x, z] = pitchFrame(feature.points).at(0, 0);
      for (const px of [356.3, 445.4])
        for (const pz of [-599, -519]) pole([px, pz], Math.atan2(x - px, z - pz), 'field', 15.4);
    }
    if (feature.kind === 'pool' || feature.id === LS_POOL)
      poolObstacles(feature, ground(...feature.points[0]), obstacles);
    if (COURTS.has(feature.id)) {
      const roof = facilityParts(feature)[0];
      const base = ground(...feature.points[0]);
      hoopObstacles(feature, roof, base, obstacles);
      fixtures.rafters.push(...courtRafters(feature, roof, base, obstacles));
    }
    if (feature.id === LS_TENNIS) {
      const { frame, fence: enclosure } = tennisLayout(feature.points);
      fence(enclosure, 'tennis');
      tennisObstacles(feature.points, ground(...frame.point(0, 0)), obstacles);
    }
  }
  for (const { street, spans } of city.paths) {
    if (!street.avenue || street.bridge || !street.cycleLane) continue;
    const north = street.points[0][1] > street.points.at(-1)![1];
    for (const [a, b, c, d] of spans) {
      // Chainage by northing keeps lamps aligned across split ways.
      const low = Math.min(c[1], d[1]),
        high = Math.max(c[1], d[1]);
      const offset = north ? 0 : 16;
      for (let z = 32 * Math.ceil((low - offset) / 32) + offset; z < high; z += 32) {
        const t = (z - d[1]) / (c[1] - d[1]);
        const l = between(a, b, t),
          r = between(d, c, t);
        pole(
          between(r, l, -0.68 / street.width),
          Math.atan2(l[0] - r[0], l[1] - r[1]),
          'avenue',
          10.4,
        );
      }
      if (north && low < 585 && high > -157) {
        const t = 1 + 2.62 / street.width;
        fence([between(a, d, t), between(b, c, t)], 'perimeter');
      }
    }
  }
  for (const [i, row] of avenueMedian(city.paths).entries())
    if (i % 7 === 0 && row.right[0] - row.left[0] > 1.1)
      pole(between(row.left, row.right, 0.5), Math.PI / 2, 'median', 11.8);

  // Fill the remaining streets from the kerb, carrying spacing through short
  // bends. Try the opposite verge when a doorway or a cross street intervenes.
  const occupied = new PlantingGrid();
  for (const building of city.buildings) occupied.add(building.footprint!, 0.55);
  for (const f of data.features) if (f.kind === 'building') occupied.add(f.points, 1.5);
  for (const { street, spans } of city.paths)
    if (street.avenue && !street.bridge) for (const span of spans) occupied.add(span, 0.28);
  for (const deck of city.decks) {
    if (!deck.street) continue;
    const [a, b, c, d] = deck.obstacle.footprint!;
    const length = Math.hypot(c[0] - d[0], c[1] - d[1]);
    const along = 14 + 32 * Math.ceil((deck.distance - 14) / 32) - deck.distance;
    if (along >= length) continue;
    const l = between(a, b, along / length),
      r = between(d, c, along / length);
    const p = between(r, l, 0.13 / deck.street.width);
    pole(
      p,
      Math.atan2(l[0] - r[0], l[1] - r[1]),
      'arterial',
      9.8,
      deck.obstacle.topAt!(...p) + 0.75,
    );
  }
  function lightVerge(points: MapPoint[], width: number, type: 'campus' | 'street' | 'arterial') {
    const major = type === 'arterial';
    const distance = major ? 27 : 23;
    let next = distance * 0.38;
    let side = 1;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1];
      const dx = points[i][0] - x,
        dz = points[i][1] - z;
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      for (; next < length; next += distance) {
        const center = between(points[i - 1], points[i], next / length);
        for (const sign of [side, -side]) {
          const offset = (sign * (width / 2 + 0.72)) / length;
          const p: MapPoint = [center[0] - dz * offset, center[1] + dx * offset];
          if (occupied.blocked(...p)) continue;
          if (pole(p, Math.atan2(sign * dz, -sign * dx), type, major ? 9.7 : 6.8)) break;
        }
        side *= -1;
      }
      next -= length;
    }
  }
  for (const f of streets)
    if (!isWalk(f) && !f.covered) lightVerge(f.points, campusRoadWidth(f), 'campus');
  for (const { street } of city.paths)
    if (!street.bridge && (!street.avenue || !street.cycleLane))
      lightVerge(
        street.points,
        street.width,
        street.arterial || street.avenue ? 'arterial' : 'street',
      );
  return fixtures;
}
