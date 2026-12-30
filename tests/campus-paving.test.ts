import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CampusFeature } from '../src/maps/core';
import { campusRoadWidth, roadSpans } from '../src/maps/campus-roads';
import { loopDetail, roadCoordinates, type Junctions } from '../src/rendering/campus-road-detail';

test('walkway slabs meet along both sides of a mitered corner', () => {
  const road: CampusFeature = {
    id: 1,
    kind: 'road',
    name: '',
    type: 'footway',
    points: [
      [0, 0],
      [10, 0],
      [10, 7],
    ],
  };
  const spans = roadSpans(road.points, campusRoadWidth(road));
  let distance = 0;
  const uv: number[] = [];
  const positions: number[] = [];
  for (const span of spans) {
    const start = positions.length;
    for (const [x, z] of span) positions.push(x, 0, z);
    distance += roadCoordinates(road, span, distance, { positions, uv, color: '' }, start);
  }
  assert.equal(distance, 17);
  assert.deepEqual(uv, [0, 0, 0, 10, 2, 10, 2, 0, 0, 10, 0, 17, 2, 17, 2, 10]);
});

test('one-way loop keeps cycle wear on the right and opens both kerbs at the zebra crossing', () => {
  const road: CampusFeature = {
    id: 2,
    kind: 'road',
    name: '',
    type: 'service',
    cycleLane: true,
    oneway: true,
    crossings: [1],
    points: [
      [0, 0],
      [32, 0],
      [72, 0],
    ],
  };
  const width = campusRoadWidth(road);
  const spans = roadSpans(road.points, width);
  const lanes: number[] = [];
  const positions = spans[0].map(([x, z]) => [x, 0, z]).flat();
  roadCoordinates(road, spans[0], 0, { positions, uv: [], color: '', lanes }, 0);
  assert.deepEqual(lanes.slice(8, 12), [width, width, 0, 1.35]);
  const junctions: Junctions = new Map(
    road.points.map((point) => [point.join(','), { point, width, count: 1, walk: 0 }]),
  );
  let kerbs = 0;
  loopDetail(road, spans, junctions, (points, _color, _lift, thickness) => {
    if (!thickness) return;
    kerbs++;
    assert.ok(points.every(([x]) => x <= 30) || points.every(([x]) => x >= 34));
  });
  assert.equal(kerbs, 4);
});
