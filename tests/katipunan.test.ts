import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';
import * as THREE from 'three';
import {
  DRONE_ENVELOPE,
  findObstacle,
  overlapsFootprint,
  pointInPolygon,
  type MapPoint,
} from '../src/flight/simulation';
import { BLUE_FRONT, BLUE_RESIDENCES } from '../src/maps/katipunan';
import { loadCampus, type TrainingMap } from '../src/maps/maps';
import { footprintCenter } from '../src/maps/building-geometry';
import { between, markings } from '../src/maps/streets';
import { smoothTerrain, terrainHeight } from '../src/maps/terrain';
import { avenueGeometry } from '../src/rendering/katipunan';
import { createTerrainRaycaster, terrainTiles } from '../src/rendering/terrain';

let map: TrainingMap;
before(async () => {
  const fetch = globalThis.fetch;
  globalThis.fetch = async (url) =>
    new Response(await readFile(new URL('../public' + String(url), import.meta.url), 'utf8'));
  try {
    map = await loadCampus();
  } finally {
    globalThis.fetch = fetch;
  }
});
const hit = ([x, z]: MapPoint, y: number, trees = true) =>
  findObstacle(trees ? map.obstacles : map.obstaclesWithoutTrees!, { x, y, z }, DRONE_ENVELOPE, 0);

test('Blue retains the 41-level outline, pool terrace, open drop-off and stepped roof', () => {
  const city = map.surroundings!;
  const lot = city.data.buildings.find((b) => b.id === BLUE_RESIDENCES)!;
  const blocks = city.buildings.filter((b) => b.detail?.design === 'blue');
  const tower = blocks.find((b) => b.detail!.kind === 'tower')!;
  const podium = blocks.find((b) => b.detail!.kind === 'podium')!;
  const base = map.ground(...footprintCenter(lot.points));
  assert.equal(lot.name, 'SMDC Blue Residences');
  assert.equal(tower.footprint, lot.points);
  assert.equal(
    blocks.reduce((sum, b) => sum + b.detail!.floors, 0),
    41,
  );
  assert.equal(Math.max(...blocks.map((b) => b.max[1])), base + 132.2);
  const driveway = BLUE_FRONT.point(0, 6.8);
  assert.equal(hit(driveway, base + 2), undefined);
  // Trace both entrances and the parking aisle through the mapped property.
  for (const { street, spans } of city.paths) {
    if (!street.points.some((p) => pointInPolygon(...p, lot.forecourt!))) continue;
    for (const [a, b, c, d] of spans) {
      for (const t of [0, 0.5, 1]) {
        const p = between(between(a, d, 0.5), between(b, c, 0.5), t);
        if (pointInPolygon(...p, lot.forecourt!))
          assert.equal(hit(p, map.ground(...p) + 1.5), undefined);
      }
    }
  }
  const column = hit(BLUE_FRONT.point(0, 1.2), base + 2);
  assert.ok(blocks.some((b) => b === column && b.detail?.kind === 'column'));
  assert.ok(pointInPolygon(...driveway, lot.forecourt!));
  const garden = map.trees!.filter((t) => t.setting === 'terrace');
  assert.ok(garden.length);
  for (const { x, z, base } of garden) {
    assert.ok(pointInPolygon(x, z, podium.footprint!));
    assert.equal(base, podium.max[1] + 0.06);
    assert.equal(hit([x, z], base + 1)?.name, 'broadleaf tree');
    assert.equal(hit([x, z], base + 1, false), undefined);
  }
  for (const trees of [true, false]) {
    assert.equal(hit(driveway, base + 5, trees), podium);
    assert.equal(hit(driveway, podium.max[1] + 1, trees), undefined);
    assert.equal(hit(BLUE_FRONT.point(6, 28), base + 95, trees), tower);
  }
  const { geometry, signs } = avenueGeometry(blocks);
  assert.ok(signs.some((s) => s.text === 'Blue Residences'));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const crown = blocks.reduce((a, b) => (a.max[1] > b.max[1] ? a : b));
  for (const [block, [x, z]] of [
    [tower, BLUE_FRONT.point(6, 28)],
    [podium, driveway],
    [crown, footprintCenter(crown.footprint!)],
  ] as const) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 300, z), new THREE.Vector3(0, -1, 0));
    assert.ok(Math.abs(ray.intersectObject(mesh)[0].point.y - block.max[1]) < 0.1);
    assert.equal(hit([x, z], block.max[1] - 0.2), block);
    assert.equal(hit([x, z], block.max[1] + 0.2), undefined);
  }
  geometry.dispose();
  mesh.material.dispose();
});

test('mapped upper floors begin at the matching podium and remain solid in both tree modes', () => {
  const city = map.surroundings!;
  const lots = city.data.buildings.filter((lot) => lot.parts);
  assert.deepEqual(lots.map((lot) => lot.name).sort(), [
    'Hawthorne Heights',
    'Torre Lorenzo Loyola',
    'Vista Pointe Katipunan',
    'Vista Residences',
  ]);
  for (const lot of lots) {
    const stack = city.buildings.filter((b) => b.name === lot.name && b.detail?.kind !== 'crown');
    const tower = stack.at(-1)!;
    assert.deepEqual(tower.footprint, lot.parts!.at(-1)!.points);
    for (let i = 1; i < stack.length; i++) assert.equal(stack[i].min[1], stack[i - 1].max[1]);
    assert.equal(
      tower.max[1],
      map.ground(...footprintCenter(lot.points)) + lot.parts!.at(-1)!.height,
    );
    const p = between(tower.footprint![0], tower.footprint![1], 0.5);
    for (const trees of [true, false]) assert.equal(hit(p, tower.max[1] - 1, trees), tower);
  }
});

test('street decks clear the banks and pavement, including the elevated gate crossings', () => {
  const { decks, piers, paths, data } = map.surroundings!;
  const roads = paths.filter((p) => !p.street.bridge).flatMap((p) => p.spans);
  for (const pier of piers) {
    const x = (pier.max[0] + pier.min[0]) / 2,
      z = (pier.max[2] + pier.min[2]) / 2;
    assert.ok(
      !roads.some((s) => overlapsFootprint(x, z, s, (pier.max[0] - pier.min[0]) / 2)),
      pier.name,
    );
  }
  for (const { obstacle: o, street } of decks) {
    if (!street) continue;
    for (const p of o.footprint!) assert.ok(o.topAt!(...p) >= map.ground(...p) + 0.08, o.name);
  }
  for (const { street, spans } of paths) {
    if (!street.avenue || street.bridge) continue;
    for (const [a, b, c, d] of spans)
      for (const lane of [0.15, 0.5, 0.85]) {
        const p = between(between(a, b, 0.5), between(d, c, 0.5), lane);
        if (pointInPolygon(...p, map.bounds.footprint!))
          assert.equal(hit(p, map.ground(...p) + 1.5), undefined);
      }
  }
  assert.equal(data.footbridges.length, 5);
  for (const { points } of data.footbridges) {
    const p = between(points[0], points.at(-1)!, 0.5),
      y = map.ground(...p);
    const bridge = decks.find(
      (d) => !d.street && !d.stairs && pointInPolygon(...p, d.obstacle.footprint!),
    )!;
    const roof = bridge.obstacle.topAt!(...p);
    assert.ok(roof - y > 5);
    assert.equal(hit(p, y + 3), undefined);
    assert.equal(hit(p, roof - 0.15), bridge.obstacle);
    assert.equal(hit(p, roof + 0.3), undefined);
  }
  assert.equal(
    decks.filter((d) => d.stairs).length,
    data.footbridges.flatMap((b) => b.stairs).length,
  );
});

test('lane stripes follow the measured carriageway and leave room for the cycle lane', () => {
  const { paths } = map.surroundings!;
  const south = paths.find((p) => p.street.avenue && p.street.lanes === 7)!;
  assert.equal(south.street.width, 23.1);
  assert.ok(south.street.cycleLane);
  const { paint } = markings(
    [
      [0, 0],
      [0, 9],
      [-23.1, 9],
      [-23.1, 0],
    ],
    south.street,
    0,
  );
  assert.equal(paint.length, 9);
  assert.ok(paint.every((s) => s.every(([x, z]) => x < 0 && x > -23.1 && z >= 0 && z <= 9)));
  const last = south.spans.at(-1)!;
  const split = paths
    .filter(
      (p) => p.street.avenue && p.street.points[0].join() === south.street.points.at(-1)!.join(),
    )
    .sort((a, b) => b.street.width - a.street.width);
  assert.equal(split.length, 2);
  assert.deepEqual(split[0].spans[0][0], last[1]);
  assert.deepEqual(split[0].spans[0][3], split[1].spans[0][0]);
  assert.deepEqual(split[1].spans[0][3], last[2]);
  const merge = paths
    .filter((p) => p.street.avenue && p.street.points.at(-1)![1] === 354.7)
    .sort((a, b) => b.street.width - a.street.width);
  for (const i of [1, 2]) assert.deepEqual(merge[0].spans.at(-i)![3], merge[1].spans.at(-i)![0]);
});

test('subdivision smooths a break in grade without moving flat terraces or separating ground from camera rays', () => {
  const survey = {
    minX: 0,
    minZ: 0,
    step: 30,
    columns: 5,
    rows: 3,
    heights: Array(3).fill([0, 0, 2, 10, 10]).flat(),
  };
  const grid = smoothTerrain(survey);
  assert.equal(grid.step, 15);
  for (let x = 0; x <= 30; x += 5) {
    assert.equal(terrainHeight(grid, x, 15), 0);
    assert.equal(terrainHeight(grid, x + 90, 15), 10);
  }
  const bend = (g: typeof survey) =>
    Math.abs(terrainHeight(g, 45, 30) + terrainHeight(g, 75, 30) - 2 * terrainHeight(g, 60, 30));
  assert.ok(bend(grid) < bend(survey));
  assert.ok(grid.heights.every((y) => y >= 0 && y <= 10));
  const ground = new THREE.Group(),
    material = new THREE.MeshBasicMaterial();
  const tiles = terrainTiles(map);
  const { columns, rows, minX, minZ, step } = map.terrain!;
  assert.equal(
    tiles.reduce((n, g) => n + g.index!.count, 0),
    6 * (columns + 1) * (rows + 1),
  );
  for (const tile of tiles) {
    assert.equal(tile.getAttribute('normal'), tiles[0].getAttribute('normal'));
    ground.add(new THREE.Mesh(tile, material));
  }
  const raycast = createTerrainRaycaster(map.terrain!);
  for (const [x, z] of [
    [minX + 52 * step, minZ + 104 * step],
    [-488, 462.1],
    [-462.2, -141.9],
    [210.4, 71.2],
    [1394.3, 456.7],
    [1563.7, 401.5],
  ]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 300, z), new THREE.Vector3(0, -1, 0));
    const hits: THREE.Intersection[] = [];
    raycast.call(ground, ray, hits);
    assert.ok(Math.abs(hits[0].point.y - map.ground(x, z)) < 1e-6);
    assert.ok(Math.abs(ray.intersectObject(ground)[0].point.y - map.ground(x, z)) < 0.001);
  }
  tiles.forEach((tile) => tile.dispose());
  material.dispose();
});

test('street, median, woodland and river trees clear traffic and disappear from collision when hidden', () => {
  const { paths, data } = map.surroundings!;
  const streets = paths.flatMap((p) => p.spans);
  for (const setting of ['street', 'median', 'woodland', 'bank']) {
    const trees = map.trees!.filter((t) => t.setting === setting);
    assert.ok(trees.length > 50);
    for (const { x, z, base } of trees) {
      assert.equal(base, map.ground(x, z));
      assert.ok(!pointInPolygon(x, z, map.data!.boundary));
      assert.ok(!pointInPolygon(x, z, data.river));
      assert.ok(!streets.some((s) => overlapsFootprint(x, z, s, 1)));
    }
    const { x, z, base } = trees[0];
    assert.equal(hit([x, z], base + 2)?.name, 'broadleaf tree');
    assert.equal(hit([x, z], base + 2, false), undefined);
  }
});
