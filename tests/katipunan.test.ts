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
import {
  ARMY_NAVY,
  EVENTS_CENTER,
  MALL_ENTRANCE,
  PETRON_FLYOVER,
  PETRON_LA_VISTA,
  POP_UP,
  popUpFrame,
  SHELL,
  SOUTH_DROP_OFF,
  UPTC_CINEMA,
  UPTC_EAST,
  UPTC_NORTH,
  UPTC_WEST,
} from '../src/maps/katipunan-venues';
import { loadCampus, type TrainingMap } from '../src/maps/maps';
import { footprintCenter } from '../src/maps/building-geometry';
import { crownHeight } from '../src/maps/footbridges';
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

const venue = (way: number) =>
  map.surroundings!.buildings.filter((b) => b.detail && 'way' in b.detail && b.detail.way === way);

test('Crescent Bar sits over Blackbox and Army Navy with side stairs and an open sidewalk beneath the awning', () => {
  const blocks = venue(ARMY_NAVY);
  const diner = blocks.find((b) => b.detail!.kind === 'shops')!;
  const bar = blocks.find((b) => b.detail!.kind === 'bar')!;
  const crescent = blocks.find((b) => b.detail!.kind === 'crescent')!;
  const canopy = blocks.find((b) => b.detail!.kind === 'canopy')!;
  const stairs = blocks.find((b) => b.detail!.kind === 'stairs')!;
  const blade = blocks.find((b) => b.detail!.kind === 'blade')!;
  assert.equal(hit(footprintCenter(blade.footprint!), (blade.min[1] + blade.max[1]) / 2), blade);
  assert.equal(diner.footprint, bar.footprint);
  assert.equal(bar.footprint, crescent.footprint);
  assert.equal(diner.max[1], bar.min[1]);
  assert.equal(bar.max[1], crescent.min[1]);
  assert.equal(stairs.max[1], bar.min[1]);
  const center = footprintCenter(diner.footprint!);
  const walk = footprintCenter(canopy.footprint!);
  const step = footprintCenter(stairs.footprint!);
  for (const trees of [true, false]) {
    assert.equal(hit(center, diner.detail!.base + 1.5, trees)?.name, 'Army Navy');
    assert.equal(hit(center, bar.min[1] + 1.5, trees)?.name, 'Blackbox');
    assert.equal(hit(center, crescent.min[1] + 1.5, trees)?.name, 'Crescent Bar');
    assert.equal(hit(center, crescent.max[1] + 1, trees), undefined);
    assert.equal(hit(walk, diner.detail!.base + 2, trees), undefined);
    assert.equal(hit(walk, canopy.max[1] - 0.1, trees), canopy);
    assert.equal(hit(step, stairs.topAt!(...step) - 0.1, trees), stairs);
    assert.equal(hit(step, stairs.topAt!(...step) - 1, trees), undefined);
  }
  const { geometry, signs, panels } = avenueGeometry(blocks);
  assert.ok(signs.find((s) => s.text === 'Crescent Bar')!.position[1] > bar.max[1]);
  assert.ok(signs.find((s) => s.text === 'Blackbox')!.position[1] > bar.min[1]);
  assert.ok(signs.find((s) => s.text === 'Army Navy')!.position[1] < bar.min[1]);
  assert.ok(
    panels.some((p) => p.finish === 'venues' && p.tile === 0 && p.corners[0][1] > bar.min[1]),
  );
  geometry.dispose();
});

test('Katipunan fuel stations have open canopies and pump islands that clear the service roads', () => {
  const roads = map.surroundings!.paths.flatMap((p) => p.spans);
  for (const way of [SHELL, PETRON_LA_VISTA, PETRON_FLYOVER]) {
    const blocks = venue(way);
    const canopy = blocks.find((b) => b.detail!.kind === 'canopy')!;
    const pumps = blocks.filter((b) => b.detail!.kind === 'pump');
    assert.ok(pumps.length >= 3);
    for (const pump of pumps) {
      const center = footprintCenter(pump.footprint!);
      assert.ok(pump.footprint!.every((pt) => pointInPolygon(...pt, canopy.footprint!)));
      assert.ok(
        !pump.footprint!.some((pt) => roads.some((r) => overlapsFootprint(...pt, r, 0.15))),
      );
      assert.equal(hit(center, pump.detail!.base + 1), pump);
      assert.equal(hit(center, canopy.max[1] - 0.1), canopy);
    }
    const { geometry, signs } = avenueGeometry(blocks);
    assert.ok(signs.some((s) => s.text === canopy.name));
    geometry.dispose();
  }
});

test('Katipunan storefronts and roadside signs render named establishments along the avenue', () => {
  const avenue = map.surroundings!.buildings.filter((b) => b.detail);
  const { geometry, signs } = avenueGeometry(avenue);
  const names = new Set(signs.map((s) => s.text));
  const crowns = signs.filter((s) => s.text === 'Torre Lorenzo');
  assert.equal(crowns.length, 4);
  assert.ok(
    crowns.every(
      (s) => s.style === 'crown' && s.position[1] > map.ground(s.position[0], s.position[2]) + 100,
    ),
  );
  const { uv, color } = geometry.attributes;
  const lit = new Set<number>();
  for (let i = 0; i < uv.count; i++) {
    if (uv.getX(i) === -1 && uv.getY(i) > 0)
      lit.add(new THREE.Color().fromBufferAttribute(color, i).getHex());
  }
  for (const paint of [0xd51d33, 0xffca16, 0xbe1d21]) assert.ok(lit.has(paint), paint.toString(16));
  for (const expected of [
    'Crescent Bar',
    'Blackbox',
    'Army Navy',
    'Torre Lorenzo',
    'Jollibee',
    "McDonald's",
    'Starbucks',
    'Flaming Wings',
    'Santa Maria della Strada',
    'Shell',
    'Petron',
  ]) {
    assert.ok(names.has(expected), expected);
  }
  geometry.dispose();
});

test('The Pop Up has a flyable centre aisle and an arched roof that matches collision', () => {
  const blocks = venue(POP_UP);
  const hall = blocks.find((b) => b.detail!.kind === 'hall')!;
  const frame = popUpFrame(hall.footprint!);
  for (let u = -48; u <= 48; u++) {
    const p = frame.point(u, 15.5);
    for (const trees of [true, false])
      assert.equal(hit(p, map.ground(...p) + 2.2, trees), undefined);
  }
  for (const kind of ['column', 'kiosk', 'table', 'bunting', 'gallery', 'railing']) {
    const block = blocks.find((b) => b.detail!.kind === kind)!;
    const p = footprintCenter(block.footprint!);
    const y = block.topAt ? block.topAt(...p) - 0.1 : (block.min[1] + block.max[1]) / 2;
    assert.equal(hit(p, y), block, kind);
  }
  const { geometry } = avenueGeometry([hall]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const ridge = hall.topAt!(...frame.point(2.1, 14));
  for (const depth of [3, 14, 26]) {
    const p = frame.point(2.1, depth);
    const y = hall.topAt!(...p);
    if (depth !== 14) assert.ok(y < ridge - 1.5);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(p[0], 120, p[1]),
      new THREE.Vector3(0, -1, 0),
    );
    assert.ok(Math.abs(ray.intersectObject(mesh)[0].point.y - y) < 0.08);
    assert.equal(hit(p, y - 0.85), undefined);
    assert.equal(hit(p, y - 0.12), hall);
    assert.equal(hit(p, y + 0.25), undefined);
  }
  geometry.dispose();
  mesh.material.dispose();
});

test('U.P. Town Center wings share a level concourse and the canopy posts clear the roads', () => {
  const roads = map.surroundings!.paths.flatMap((p) => p.spans);
  const base = venue(UPTC_WEST).find((b) => b.detail!.kind === 'shops')!.detail!.base;
  for (const way of [UPTC_WEST, UPTC_EAST, UPTC_NORTH, UPTC_CINEMA]) {
    const blocks = venue(way);
    const wing = blocks.find((b) => b.detail!.kind === 'shops')!;
    assert.equal(wing.name, 'U.P. Town Center');
    if (way === UPTC_WEST || way === UPTC_EAST) {
      assert.equal(wing.detail!.base, base);
      const gallery = blocks.find((b) => b.detail!.kind === 'gallery')!;
      const p = footprintCenter(gallery.footprint!);
      assert.equal(hit(p, base + 2), undefined);
      assert.equal(hit(p, gallery.max[1] - 0.1), gallery);
    }
  }
  for (const way of [SOUTH_DROP_OFF, MALL_ENTRANCE, EVENTS_CENTER]) {
    const blocks = venue(way);
    const canopy = blocks.find((b) => b.detail!.kind === 'canopy')!;
    const p = footprintCenter(canopy.footprint!);
    assert.equal(hit(p, canopy.min[1] - 1.2), undefined);
    assert.equal(hit(p, canopy.max[1] - 0.1), canopy);
    const posts = blocks.filter((b) => b.detail!.kind === 'column');
    assert.ok(posts.length);
    for (const post of posts) {
      const center = footprintCenter(post.footprint!);
      assert.ok(pointInPolygon(...center, canopy.footprint!));
      assert.ok(!roads.some((span) => overlapsFootprint(...center, span, 0.25)));
      assert.equal(hit(center, base + 2), post);
    }
  }
});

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

test('covered footbridges preserve the flight corridor and open stair landings', () => {
  const { decks } = map.surroundings!;
  for (const { obstacle, street, canopy, stairs } of decks) {
    if (street) {
      assert.equal(canopy, undefined);
      continue;
    }
    assert.ok(canopy && canopy.posts.length > 0);
    const [a, b, c, d] = obstacle.footprint!;
    const start = between(a, d, 0.5),
      end = between(b, c, 0.5);
    for (const t of [0.1, 0.5, 0.9]) {
      const p = between(start, end, t);
      const y = obstacle.topAt!(...p);
      assert.equal(hit(p, y + 1.55, false), undefined, obstacle.name);
      assert.match(hit(p, y + crownHeight(0.5) - 0.04, false)?.name ?? '', /canopy/);
      assert.equal(hit(p, y + crownHeight(0.5) + 0.35, false), undefined, obstacle.name);
    }
    if (stairs) {
      const y = obstacle.topAt!(...start);
      assert.equal(hit(start, y + 0.7, false), undefined, 'no guardrail across the stair entrance');
    }
    for (const [x, y, z] of canopy.lights)
      assert.match(hit([x, z], y, false)?.name ?? '', /canopy light/);
    const [x, y, z] = canopy.posts[0];
    assert.match(hit([x, z], y + 1.73, false)?.name ?? '', /canopy post/);
  }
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
