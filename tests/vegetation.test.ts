import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { campusTrees, createAcacia, acaciaObstacle } from '../src/maps/vegetation';
import { campusRoadWidth, COLLEGE_LANE, redBrickRoad, SEC_LINKS } from '../src/maps/campus-roads';
import { buildingHeight, GESU_ID } from '../src/maps/landmarks';
import { buildingBase } from '../src/maps/residences';
import { buildCampusTrees } from '../src/rendering/trees';
import {
  initialState,
  stepFlight,
  GENERIC_PROFILE,
  pointInPolygon,
  overlapsFootprint,
  type MapPoint,
} from '../src/flight/simulation';
import { neutralControls } from '../shared/protocol';
import type { CampusData } from '../src/maps/maps';

const data = JSON.parse(
  readFileSync(new URL('../public/data/ateneo-campus.json', import.meta.url), 'utf8'),
) as CampusData;
const bounds = { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000, ceiling: 80 };
const feature = (id: number) => data.features.find((f) => f.id === id)!;
const plantedTrees = campusTrees(data, () => 0);

function distanceToSegment([x, z]: MapPoint, [ax, az]: MapPoint, [bx, bz]: MapPoint) {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}
function distanceToPath(point: MapPoint, path: MapPoint[]) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++)
    best = Math.min(best, distanceToSegment(point, path[i - 1], path[i]));
  return best;
}

test('shorter acacias retain a clear flight corridor beneath spreading branches', () => {
  const tree = createAcacia(0, 0, () => 0),
    obstacle = acaciaObstacle(tree);
  assert.ok(tree.height >= 13 && tree.height <= 19);
  const state = initialState({ x: -18, z: 4 });
  state.mode = 'flying';
  state.y = 5;
  state.vx = 5;
  for (let i = 0; i < 420; i++)
    stepFlight(
      state,
      { ...neutralControls(), right: 1 },
      1 / 60,
      { ...GENERIC_PROFILE, speed: 5 },
      [obstacle],
      bounds,
    );
  assert.equal(state.mode, 'flying');
  assert.ok(state.x > 16);
  const above = initialState({ x: 0, z: 0 });
  above.mode = 'flying';
  above.y = tree.height + 2;
  stepFlight(above, neutralControls(), 1 / 60, GENERIC_PROFILE, [obstacle], bounds);
  assert.equal(above.mode, 'flying');
});

test('tree trunks, raised branches and foliage still stop the aircraft at terrain-relative heights', () => {
  const tree = createAcacia(0, 0, () => 70),
    obstacle = acaciaObstacle(tree);
  for (const [x, y, z] of [[0, 72, 0], tree.limbs[2].to, tree.crowns[0].center]) {
    const state = initialState({ x, z }, 0, () => 70);
    state.mode = 'flying';
    state.y = y;
    stepFlight(state, neutralControls(), 1 / 60, GENERIC_PROFILE, [obstacle], bounds, () => 70);
    assert.equal(state.collision, 'acacia tree');
  }
  const below = initialState({ x: 6, z: 0 }, 0, () => 70);
  below.mode = 'flying';
  below.y = 75;
  stepFlight(below, neutralControls(), 1 / 60, GENERIC_PROFILE, [obstacle], bounds, () => 70);
  assert.equal(below.mode, 'flying');
});

test('satellite vegetation is deterministic and trunks leave buildings, fields and streets clear', () => {
  const trees = campusTrees(data, () => 0);
  assert.ok(trees.length > 700);
  assert.ok(trees.length < 1200);
  const heights = trees.map((t) => t.height),
    mean = heights.reduce((sum, h) => sum + h, 0) / heights.length;
  assert.ok(Math.min(...heights) >= 13 && Math.max(...heights) <= 19);
  assert.ok(Math.max(...heights) - Math.min(...heights) > 5.5);
  assert.ok(mean > 15 && mean < 17);
  assert.deepEqual(
    trees.map((t) => [t.x, t.z]),
    campusTrees(data, () => 0).map((t) => [t.x, t.z]),
  );
  const promenade = redBrickRoad(data.features.find((f) => f.id === COLLEGE_LANE)!);
  const extraPaving = [...promenade, ...SEC_LINKS];
  for (const tree of trees.slice(data.trees.length)) {
    for (const surface of extraPaving)
      assert.equal(overlapsFootprint(tree.x, tree.z, surface, 1.2), false);

    assert.ok(pointInPolygon(tree.x, tree.z, data.boundary));
    for (const feature of data.features) {
      if (feature.kind === 'building')
        assert.equal(overlapsFootprint(tree.x, tree.z, feature.points, 6), false, feature.name);
      if (feature.kind === 'parking' || feature.area)
        assert.equal(overlapsFootprint(tree.x, tree.z, feature.points, 1.2), false, feature.name);
      if (feature.kind === 'pitch')
        assert.equal(overlapsFootprint(tree.x, tree.z, feature.points, 5), false, feature.name);
      if (feature.kind === 'road')
        for (let i = 1; i < feature.points.length; i++) {
          const a = feature.points[i - 1],
            b = feature.points[i],
            dx = b[0] - a[0],
            dz = b[1] - a[1];
          const t = Math.max(
            0,
            Math.min(1, ((tree.x - a[0]) * dx + (tree.z - a[1]) * dz) / (dx * dx + dz * dz || 1)),
          );
          assert.ok(
            Math.hypot(tree.x - a[0] - t * dx, tree.z - a[1] - t * dz) >=
              campusRoadWidth(feature) / 2 + 1.2,
          );
        }
    }
  }
});

test('Bellarmine Field keeps its central lawn open inside a perimeter ring on all four sides', () => {
  const corners: MapPoint[] = [
    feature(795991882).points[0],
    feature(205611775).points[0],
    feature(25468791).points[0],
    feature(25468789).points[3],
  ];
  const sides = [
    { name: 'NW', path: feature(304158699).points.slice(3) },
    {
      name: 'NE',
      path: [...feature(795991872).points]
        .reverse()
        .concat([...feature(205611775).points].reverse().slice(1)),
    },
    { name: 'SE', path: feature(25468791).points },
    {
      name: 'SW',
      path: [...feature(25468789).points].reverse().concat([feature(795991882).points[0]]),
    },
  ];
  const sideCounts = new Map(sides.map(({ name }) => [name, 0]));
  const ring = plantedTrees.filter((tree) => {
    if (!pointInPolygon(tree.x, tree.z, corners)) return false;
    const nearest = sides
      .map((side) => ({ name: side.name, distance: distanceToPath([tree.x, tree.z], side.path) }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (nearest.distance > 25) return false;
    sideCounts.set(nearest.name, sideCounts.get(nearest.name)! + 1);
    return true;
  });
  assert.ok(ring.length >= 16, `Bellarmine perimeter trees: ${ring.length}`);
  for (const [name, count] of sideCounts)
    assert.ok(count >= 3, `Bellarmine ${name} side trees: ${count}`);

  const centerX = corners.reduce((sum, [x]) => sum + x, 0) / corners.length,
    centerZ = corners.reduce((sum, [, z]) => sum + z, 0) / corners.length;
  const nearestCenter = Math.min(
    ...plantedTrees.map((tree) => Math.hypot(tree.x - centerX, tree.z - centerZ)),
  );
  assert.ok(nearestCenter > 40, `nearest tree to Bellarmine centre: ${nearestCenter.toFixed(1)} m`);
});

test('trees stand in front of Xavier Hall along University Road', () => {
  const front = plantedTrees.filter(
    (tree) => tree.x >= -85 && tree.x <= -5 && tree.z >= -60 && tree.z <= -10,
  );
  assert.ok(front.length >= 4, `Xavier Hall front trees: ${front.length}`);
  const entrance: MapPoint = [-33.2, -15.6];
  assert.ok(
    front.filter((tree) => Math.hypot(tree.x - entrance[0], tree.z - entrance[1]) < 25).length >= 2,
    'trees beside the Xavier Hall entrance',
  );
});

test('trees fill the open field beside Xavier Hall toward Gonzaga Hall', () => {
  const field = plantedTrees.filter(
    (tree) => tree.x >= -58 && tree.x <= 32 && tree.z >= 2 && tree.z <= 90,
  );
  assert.ok(field.length >= 6, `Xavier Hall field trees: ${field.length}`);
  assert.ok(
    field.filter((tree) => tree.z >= 60).length >= 2,
    'trees extending through the field toward Gonzaga Hall',
  );
});

test('Cervini Field keeps its turf clear inside a perimeter tree ring', () => {
  const field = feature(608076945).points;
  const closed = [...field, field[0]];
  const centerX = field.reduce((sum, [x]) => sum + x, 0) / field.length,
    centerZ = field.reduce((sum, [, z]) => sum + z, 0) / field.length;
  const perimeter = plantedTrees.filter(
    (tree) =>
      !pointInPolygon(tree.x, tree.z, field) && distanceToPath([tree.x, tree.z], closed) <= 25,
  );
  assert.ok(perimeter.length >= 10, `Cervini Field perimeter trees: ${perimeter.length}`);
  for (const { name, count } of [
    { name: 'north', count: perimeter.filter((tree) => tree.z > centerZ).length },
    { name: 'south', count: perimeter.filter((tree) => tree.z < centerZ).length },
    { name: 'east', count: perimeter.filter((tree) => tree.x > centerX).length },
    { name: 'west', count: perimeter.filter((tree) => tree.x < centerX).length },
  ])
    assert.ok(count >= 3, `Cervini ${name} side trees: ${count}`);
  for (const tree of plantedTrees)
    assert.equal(overlapsFootprint(tree.x, tree.z, field, 5), false, 'Cervini Field turf');
  assert.equal(
    plantedTrees.some((tree) => pointInPolygon(tree.x, tree.z, field)),
    false,
    'no tree inside Cervini Field',
  );
});

test('campus trees keep the field-edge launch pads and their facade sightlines open', () => {
  const openings = [
    {
      name: 'Church of the Gesù',
      featureId: GESU_ID,
      pad: [38.413, -62.949] as MapPoint,
      clearance: 12,
      target: [121.877, -21.476] as MapPoint,
    },
    {
      name: 'Xavier Hall',
      featureId: 25766748,
      pad: [-12, -53] as MapPoint,
      clearance: 9,
      target: [-33.2, -15.6] as MapPoint,
    },
  ];
  const obstacles = plantedTrees.map((tree) => ({ tree, ...acaciaObstacle(tree) }));
  for (const { name, featureId, pad, clearance, target } of openings) {
    const [px, pz] = pad;
    for (const { tree, min, max } of obstacles)
      assert.ok(
        px <= min[0] - clearance ||
          px >= max[0] + clearance ||
          pz <= min[2] - clearance ||
          pz >= max[2] + clearance,
        `${name} pad blocked by tree at ${tree.x.toFixed(1)}, ${tree.z.toFixed(1)}`,
      );
    const facade = data.features.find((f) => f.id === featureId)!;
    const targetY = buildingBase(facade, () => 0) + buildingHeight(facade) / 2;
    const eyeY = 3.065,
      dx = target[0] - px,
      dz = target[1] - pz,
      steps = Math.ceil(Math.hypot(dx, dz) / 0.2);
    const corridor = obstacles.filter(
      (o) =>
        o.max[0] >= Math.min(px, target[0]) &&
        o.min[0] <= Math.max(px, target[0]) &&
        o.max[2] >= Math.min(pz, target[1]) &&
        o.min[2] <= Math.max(pz, target[1]),
    );
    for (let step = 1; step < steps; step++) {
      const t = step / steps,
        x = px + dx * t,
        z = pz + dz * t,
        y = eyeY + (targetY - eyeY) * t;
      const hit = corridor.find(
        (o) =>
          x > o.min[0] &&
          x < o.max[0] &&
          z > o.min[2] &&
          z < o.max[2] &&
          y > o.min[1] &&
          y < o.max[1] &&
          o.intersects?.(x, y, z, 0, 0),
      );
      assert.ok(
        !hit,
        `${name} sightline blocked by tree at ${hit?.tree.x.toFixed(1)}, ${hit?.tree.z.toFixed(1)}`,
      );
    }
  }
});

test('forest stays within its rendering budget and hidden trees are excluded from camera rays', () => {
  const trees = [createAcacia(0, 0, () => 0), createAcacia(40, 0, () => 12)],
    group = new THREE.Group(),
    material = new THREE.MeshStandardMaterial();
  const forest = buildCampusTrees(trees, group, () => material);
  group.updateMatrixWorld(true);
  assert.ok(forest.children.every((c) => c instanceof THREE.InstancedMesh));
  const canopy = forest.children.filter((c) => c.name === 'Raised acacia canopy');
  for (const c of canopy) {
    const box = new THREE.Box3().setFromObject(c);
    assert.ok(box.min.y > 7);
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(-10, 2, 0), new THREE.Vector3(1, 0, 0), 0, 20);
  assert.ok(ray.intersectObject(group, true).length > 0);
  forest.visible = false;
  assert.equal(ray.intersectObject(group, true).length, 0);
  forest.visible = true;
  assert.ok(ray.intersectObject(group, true).length > 0);
  const complete = buildCampusTrees(
    campusTrees(data, () => 0),
    group,
    () => material,
  );
  const triangles = complete.children.reduce((sum, child) => {
    const mesh = child as THREE.InstancedMesh;
    return (
      sum +
      (mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count)) /
        3
    );
  }, 0);
  assert.ok(triangles <= 175_000, `forest triangle budget: ${triangles}`);
  assert.ok(
    complete.children.length <= 80,
    `forest rendering batches: ${complete.children.length}`,
  );
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>();
  group.traverse((c) => {
    if (c instanceof THREE.InstancedMesh) {
      geometries.add(c.geometry);
      if (c.userData.ownedMaterial) materials.add(c.material as THREE.Material);
      c.dispose();
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  material.dispose();
});
