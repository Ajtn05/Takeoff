import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';
import {
  DRONE_ENVELOPE,
  findObstacle,
  pointInPolygon,
  type MapPoint,
} from '../src/flight/simulation';
import {
  FIELD_LIFT,
  GOAL,
  HS_TRACK,
  LS_TENNIS,
  MORO_LORENZO,
  TRACK,
  TRACK_EDGE,
  footballEnds,
  pitchFrame,
  stadiumLayout,
  tennisLayout,
  trackOutline,
} from '../src/maps/athletics';
import { basketballCourts, RAFTER_DEPTH } from '../src/maps/basketball';
import { rectangle } from '../src/maps/building-geometry';
import { frontFrame } from '../src/maps/campus-architecture';
import { COURTS, LS_COURTS } from '../src/maps/campus-facilities';
import { buildingParts, roofHeight } from '../src/maps/landmarks';
import { loadCampus, type TrainingMap } from '../src/maps/maps';
import { LS_POOL, POOL_SPAN, poolLayout, TRUSS_DEPTH, trussTop } from '../src/maps/swimming';

let map: TrainingMap;
before(async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) =>
    new Response(await readFile(new URL('../public' + String(url), import.meta.url), 'utf8'));
  try {
    map = await loadCampus();
  } finally {
    globalThis.fetch = original;
  }
});

const feature = (id: number) => map.data!.features.find((f) => f.id === id)!;
function expectAt([x, z]: MapPoint, y: number, expected?: string) {
  for (const obstacles of [map.obstacles, map.obstaclesWithoutTrees!]) {
    const hit = findObstacle(obstacles, { x, y, z }, DRONE_ENVELOPE, 0);
    assert.equal(hit?.name, expected, 'at ' + [x, y, z].map((v) => v.toFixed(2)).join(', '));
  }
}

test('the eight-lane Moro Lorenzo oval measures 400 m and stays level across the turns', () => {
  const { points } = feature(MORO_LORENZO);
  assert.equal(TRACK.lanes, 8);
  const lap = trackOutline(points, TRACK.radius + 0.3);
  const distance = lap.reduce((length, [x, z], i) => {
    const [a, b] = lap[(i + 1) % lap.length];
    return length + Math.hypot(a - x, b - z);
  }, 0);
  assert.ok(Math.abs(distance - 400) < 0.05);
  const base = map.ground(...points[0]);
  for (const p of trackOutline(points, TRACK_EDGE)) {
    assert.ok(Math.abs(map.ground(...p) - base) < 0.001);
    expectAt(p, base + 1);
  }
  const { scoreboard, stands } = stadiumLayout(points);
  expectAt(scoreboard.point(0, 0), base + 1);
  expectAt(scoreboard.point(-1.45, 0), base + 1, 'scoreboard support');
  expectAt(scoreboard.point(0, 0), base + 4, 'Moro Lorenzo scoreboard');
  expectAt(scoreboard.point(0, 0), base + 6.8);
  for (const frame of stands) {
    expectAt(frame.point(0, 0.4), base + 0.73);
    expectAt(frame.point(0, 3.45), base + 1.4, 'track bleachers');
    expectAt(frame.point(0, 4), base + 2.25, 'bleacher railing');
  }
});

test('all six goals align with the touchlines and allow entry below the crossbar', () => {
  const pitches = map.data!.features.filter((f) => f.kind === 'pitch' && f.type === 'soccer');
  assert.equal(pitches.length, 3);
  assert.equal(feature(HS_TRACK).kind, 'track');
  for (const f of pitches) {
    const { at, length } = pitchFrame(f.points);
    const turf = map.ground(...at(0, 0));
    const base = turf + FIELD_LIFT;
    for (const p of f.points) assert.ok(Math.abs(map.ground(...p) - turf) < 0.001);
    for (const frame of footballEnds(f)) {
      assert.ok(Math.abs(frame.local(...at(0, 0))[1] + length / 2) < 0.001);
      expectAt(frame.point(0, 0.2), base + 1);
      expectAt(frame.point(0, 0), base + GOAL.bar, 'goal net');
      expectAt(frame.point(GOAL.halfWidth, 0), base + 1, 'goal net');
      expectAt(frame.point(0, (GOAL.depth + GOAL.topDepth) / 2), base + GOAL.bar / 2, 'goal net');
      expectAt(frame.point(0, 1.84), base + 2.22);
      expectAt(frame.point(0, 0), base + 2.76);
      for (const side of [-1, 1])
        expectAt(frame.point((side * frame.span) / 2, 0), base + 1, 'corner flag');
    }
  }
  const lights = map.fixtures!.poles.filter((p) => p.type === 'field');
  assert.equal(lights.length, 4);
  for (const { point, height } of lights) {
    assert.ok(!pointInPolygon(...point, feature(HS_TRACK).points));
    expectAt(point, map.ground(...point) + height, 'field floodlight');
    expectAt(point, map.ground(...point) + height + 1);
  }
});

test('both tennis nets dip to the middle and leave the shared entrance clear', () => {
  const { frame, depth } = tennisLayout(feature(LS_TENNIS).points);
  const base = map.ground(...frame.point(0, 0));
  for (const center of [-8, 8]) {
    expectAt(frame.point(center, depth / 2), base + 0.8, 'tennis net');
    expectAt(frame.point(center, depth / 2), base + 1.06);
    expectAt(frame.point(center + 6.32, depth / 2), base + 1.06, 'tennis net');
    expectAt(frame.point(center, depth), base + 3.3, 'fence');
  }
  expectAt(frame.point(0, depth), base + 1.5);
});

test('Loyola pool has an open hall below the pitched trusses, AGS has open sky', () => {
  for (const id of [LS_POOL, 25775066]) {
    const f = feature(id);
    const { frame, lanes, covered } = poolLayout(f);
    const base = map.ground(...f.points[0]);
    for (const p of f.points) assert.ok(Math.abs(map.ground(...p) - base) < 0.001);
    expectAt(frame.point(0, 0), base + 0.22, 'swimming pool');
    for (const d of lanes) expectAt(frame.point(0, d), base + 2.2);
    if (!covered) {
      assert.equal(f.kind, 'pool');
      for (let h = 1; h < 14; h++) expectAt(frame.point(0, 0), base + h);
      continue;
    }
    assert.equal(lanes.length, 8);
    for (const d of lanes) expectAt(frame.point(12.84, d), base + 0.7, 'starting block');
    expectAt(frame.point(0, 13), base + 0.95, 'pool bleachers');
    expectAt(frame.point(0, 16.43), base + 3.8, 'pool wall');
    const roof = buildingParts(f).find((p) => p.thickness)!;
    const wall = frontFrame(f.points, 11);
    for (const d of [3, POOL_SPAN / 2, POOL_SPAN - 3]) {
      const p = wall.point(0, d);
      const top = base + roofHeight(roof, ...p);
      const low = base + trussTop(d) - TRUSS_DEPTH;
      assert.ok(Math.abs(base + trussTop(d) + roof.thickness! - top) < 0.001);
      expectAt(p, low - 0.3);
      expectAt(p, low + 0.22, 'pool roof truss');
      expectAt(wall.point(2.8, d), low + 0.22);
      expectAt(p, top - 0.08, f.name);
      expectAt(p, top + 0.25);
    }
  }
});

test('covered court lines, hoops and trusses fit under their mapped roof sections', () => {
  for (const id of COURTS.keys()) {
    const f = feature(id);
    const courts = basketballCourts(f);
    if (id === LS_COURTS) assert.equal(courts.length, 8);
    if (id === 25775192) assert.equal(courts.length, 4);
    const base = map.ground(...f.points[0]);
    for (const { frame, length, width, hoops } of courts) {
      for (const p of rectangle(frame, 0, 0, length, width))
        assert.ok(pointInPolygon(...p, f.points), f.name);
      expectAt(frame.point(0, 0), base + 4);
      for (const hoop of hoops) {
        expectAt(hoop.point(0, -0.38), base + 2.4);
        expectAt(hoop.point(0, -0.38), base + 3, 'basketball net');
        expectAt(hoop.point(0, 0), base + 3.7, 'backboard');
        expectAt(hoop.point(0.56, 0.58), base + 5, 'backboard support');
      }
    }
  }
  for (const {
    a,
    b,
    light: [x, y, z],
  } of map.fixtures!.rafters) {
    assert.ok(Math.abs((a[1] + b[1]) / 2 - RAFTER_DEPTH - y) < 0.001);
    expectAt([x, z], y + 0.38, 'court roof truss');
    expectAt([x, z], y - 0.31);
  }
});

test('Manila Observatory has four lab floors and open lattice towers to the east', () => {
  const [west, main, east] = buildingParts(feature(25850724));
  assert.equal(main.floors, 4);
  assert.ok(west.roof.length && main.roof.length);
  assert.equal(east.roof.length, 0);
  assert.equal(map.data!.communicationTowers.length, 2);
  for (const p of map.data!.communicationTowers) expectAt(p, map.ground(...p) + 1.45);
  assert.equal(map.fixtures!.obstacles.filter((o) => o.name === 'communications tower').length, 4);
  for (const { a, b } of map.fixtures!.towers.struts)
    expectAt([(a[0] + b[0]) / 2, (a[2] + b[2]) / 2], (a[1] + b[1]) / 2, 'communications tower');
  for (const {
    center: [x, y, z],
  } of map.fixtures!.towers.aerials)
    expectAt([x, z], y + 0.51, 'communications tower');
});
