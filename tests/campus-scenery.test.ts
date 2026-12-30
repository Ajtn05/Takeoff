import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';
import * as THREE from 'three';
import {
  DRONE_ENVELOPE,
  findObstacle,
  pointInPolygon,
  type MapPoint,
} from '../src/flight/simulation';
import { GESU_FRONT, STATUE_OFFSET } from '../src/maps/landmarks';
import { loadCampus, type TrainingMap } from '../src/maps/maps';
import { motorWidth, strip } from '../src/maps/streets';
import { avenueLanes, trafficPose } from '../src/maps/traffic';
import { GYM_SHUTTLE, shuttlePose } from '../src/maps/waiting-sheds';
import { avenueGeometry } from '../src/rendering/katipunan';
import { CampusShadows, CAMPUS_SHADOW_RADIUS } from '../src/rendering/campus-shadows';
import { vehicles, vehicleGeometry, type Vehicle } from '../src/rendering/road-vehicles';
import { buildCampusTrees } from '../src/rendering/trees';
import { CampusTraffic } from '../src/rendering/traffic';

let map: TrainingMap;
before(async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url) =>
      new Response(await readFile(new URL('../public' + url, import.meta.url)));
    map = await loadCampus();
  } finally {
    globalThis.fetch = original;
  }
});

test('the gym launch and initial climb stay visible from the avenue overlook', () => {
  const spot = map.spots.find(({ name }) => name === 'Blue Eagle Gym')!;
  const target = new THREE.Vector3(...spot.observerTarget!);
  const camera = new THREE.PerspectiveCamera(47, 1, 0.1, 3000);
  camera.position.set(...spot.observerOffset!).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const { x, z } = spot.pad;
  const ray = new THREE.Vector3();
  for (const height of [0, 3, 6, 12, 24]) {
    const aircraft = new THREE.Vector3(x, map.ground(x, z) + height, z);
    const ndc = aircraft.clone().project(camera);
    assert.ok(Math.abs(ndc.x) < 0.96 && Math.abs(ndc.y) < 0.96 && Math.abs(ndc.z) < 1);
    const steps = Math.ceil(aircraft.distanceTo(camera.position) * 4);
    for (let i = 0; i < steps; i++) {
      ray.lerpVectors(camera.position, aircraft, i / steps);
      assert.equal(findObstacle(map.obstacles, ray, DRONE_ENVELOPE, 0), undefined);
    }
  }
});

test('traffic stays inside the motor lanes, follows the flyover and recycles outside the flight area', () => {
  const city = map.surroundings!;
  const lanes = avenueLanes(city, map.ground);
  assert.equal(lanes.length, 6);
  for (const [index, lane] of lanes.entries()) {
    const direction = index < 3 ? -1 : 1;
    const spans = city.paths
      .filter(
        ({ street: s }) =>
          s.avenue && Math.sign(s.points.at(-1)![1] - s.points[0][1]) === direction,
      )
      .flatMap(({ street, spans }) =>
        spans.map((span) => strip(span, 0, motorWidth(street) / street.width)),
      );
    const decks = city.decks.filter(({ street }) => street?.avenue);
    const pose = { ...lane.poses[0] };
    assert.deepEqual(trafficPose(lane, lane.length, pose), lane.poses[0]);
    assert.ok(Math.abs(pose.z) > map.bounds.maxZ);
    assert.ok(Math.abs(lane.poses.at(-1)!.z) > map.bounds.maxZ);
    const p = trafficPose(lane, 100.5, pose);
    assert.equal(p.z, lane.poses[0].z + direction * 100.5);
    let maxHeight = 0;
    for (const [i, p] of lane.poses.entries()) {
      const { x, y, z, yaw, pitch } = p;
      assert.ok(-Math.cos(yaw) * direction > 0.96);
      assert.ok(Math.abs(pitch) < 0.16);
      if (i) assert.ok(Math.abs(yaw - lane.poses[i - 1].yaw) < 0.07);
      for (const offset of [-0.96, 0, 0.96])
        assert.ok(
          spans.some((s) => pointInPolygon(x + offset, z, s)),
          'Lane ' + index + ' at ' + z,
        );
      const height = y - map.ground(x, z);
      maxHeight = Math.max(maxHeight, height);
      assert.ok(
        Math.abs(height - 0.088) < 0.02 ||
          decks.some(
            ({ obstacle: o }) =>
              pointInPolygon(x, z, o.footprint!) && Math.abs(y - o.topAt!(x, z)) < 0.001,
          ),
      );
      if (index % 3 !== 2) assert.ok(Math.abs(x - lanes[index + 1].poses[i].x) > 2.7);
    }
    if (index % 3 === 2) assert.ok(maxHeight < 0.1);
    else assert.ok(maxHeight > 8);
  }
});

test('traffic motion is time based, stationary while paused and independent of parked vehicles', () => {
  const group = new THREE.Group();
  const traffic = new CampusTraffic(map, [{ x: -435, y: 55, z: 398, yaw: 0, pitch: 0 }], group);
  const eye = new THREE.Vector3(-465, 66, 400);
  const models = group.children.filter((c) =>
    c.name.startsWith('Katipunan'),
  ) as THREE.InstancedMesh[];
  function sample(seconds: number) {
    traffic.update(seconds, eye, eye);
    const positions: number[][] = [];
    for (const mesh of models) {
      const m = new THREE.Matrix4();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        positions.push(m.elements.slice(12, 15));
      }
    }
    return positions;
  }
  const start = sample(0);
  assert.ok(start.length > 200);
  assert.deepEqual(sample(0), start);
  const moving = sample(0.5);
  assert.notDeepEqual(moving, start);
  assert.deepEqual(sample(0), moving);
  assert.ok(moving.some(([x, y, z]) => x === -435 && y === 55 && z === 398));
  for (const mesh of group.children as THREE.InstancedMesh[]) {
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
    mesh.geometry.dispose();
    mesh.dispose();
  }
});

test('near and distant traffic keep the same silhouettes and valid wheel geometry', () => {
  for (const kind of Object.keys(vehicles) as Vehicle[]) {
    const near = vehicleGeometry(kind, true);
    const far = vehicleGeometry(kind, false);
    const [width, height, length] = vehicles[kind];
    for (const mesh of [near, far]) {
      for (const attribute of Object.values(mesh.attributes)) {
        assert.equal(attribute.count, mesh.attributes.position.count);
        assert.ok(attribute.array.every(Number.isFinite), kind);
      }
      assert.ok(mesh.index!.array.every((i) => i < mesh.attributes.position.count));
      mesh.computeBoundingBox();
      const size = mesh.boundingBox!.getSize(new THREE.Vector3());
      assert.ok(Math.abs(size.x - width) < 0.5 && Math.abs(size.z - length) < 0.3, kind);
      assert.ok(Math.abs(mesh.boundingBox!.max.y - height) < 0.12, kind);
    }
    // Each rotating wheel face must have its hub on the corresponding
    // axle. The distant shell never animates spokes.
    const hubs = new Set<string>();
    const { uv, position } = near.attributes;
    for (let i = 0; i < uv.count; i++) {
      if (uv.getY(i) >= 0) continue;
      const radius = uv.getX(i),
        z = uv.getY(i) + 4;
      assert.ok(radius > 0.25 && radius < 0.5);
      assert.ok(Math.hypot(position.getY(i) - radius, position.getZ(i) - z) < radius);
      hubs.add(Math.sign(position.getX(i)) + ',' + Math.sign(z));
    }
    assert.equal(hubs.size, 4, kind);
    const farWheels = new Set<string>();
    for (let i = 0; i < far.attributes.uv.count; i++) {
      if (far.attributes.uv.getY(i) < 5) continue;
      const p = far.attributes.position;
      farWheels.add(Math.sign(p.getX(i)) + ',' + Math.sign(p.getZ(i)));
    }
    assert.deepEqual(farWheels, hubs, kind);
    assert.equal(far.boundingBox!.min.y, 0, kind);
    assert.ok(far.index!.count < near.index!.count / 5);
    near.dispose();
    far.dispose();
  }
});

test('the park can render crowns with only shared leaves or with a missing texture', () => {
  const tree = map.trees!.find((t) => !t.setting)!;
  const leaves = new THREE.Texture();
  const acacia = new THREE.Texture();
  for (const [textures, expected] of [
    [{ leaves }, leaves],
    [{ leaves, acacia }, acacia],
    [{}, null],
  ] as const) {
    const forest = buildCampusTrees(
      [tree],
      new THREE.Group(),
      () => new THREE.MeshLambertMaterial(),
      textures,
    );
    const crown = forest.getObjectByName('Raised acacia canopy');
    assert.ok(crown instanceof THREE.InstancedMesh);
    assert.equal(crown.material.map, expected);
    // With no map, Three omits vMapUv. The leaf shader must be skipped too.
    if (!expected)
      assert.equal(crown.material.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
    for (const mesh of forest.children as THREE.InstancedMesh[]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
  leaves.dispose();
  acacia.dispose();
});

test('the far observer cannot simplify the next drone view or a shadow pass', () => {
  const trees = [map.trees!.find((t) => !t.setting)!, map.trees!.find((t) => t.form === 'palm')!];
  const group = new THREE.Group();
  const forest = buildCampusTrees(trees, group, () => new THREE.MeshLambertMaterial());
  const camera = new THREE.PerspectiveCamera();
  const scene = new THREE.Scene();
  for (const mesh of forest.children as THREE.InstancedMesh[]) {
    const count = mesh.count;
    const indices = mesh.geometry.index!.count;
    const material = mesh.material as THREE.Material;
    const draw = (far: boolean) => {
      mesh.boundingBox!.getCenter(camera.position);
      if (far) camera.position.x += 2000;
      const args = [
        null as unknown as THREE.WebGLRenderer,
        scene,
        camera,
        mesh.geometry,
        material,
        null as unknown as THREE.Group,
      ] as const;
      mesh.onBeforeRender(...args);
      const triangles = (mesh.count * Math.min(indices, mesh.geometry.drawRange.count)) / 3;
      mesh.onAfterRender(...args);
      assert.equal(mesh.count, count);
      assert.equal(mesh.geometry.drawRange.count, indices);
      return triangles;
    };
    const distant = draw(true);
    const close = draw(false);
    assert.equal(close, (count * indices) / 3);
    if (mesh.name !== 'Tree trunks and swept branches') assert.ok(distant < close);
    mesh.geometry.dispose();
    material.dispose();
    mesh.dispose();
  }
});

test('static shadows refresh after travel and tree changes, and release cleanly between maps', () => {
  const shadows = new CampusShadows();
  const sun = new THREE.DirectionalLight();
  const radius = CAMPUS_SHADOW_RADIUS;
  Object.assign(sun.shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
    far: 1100,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  const material = new THREE.MeshLambertMaterial();
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  mesh.userData.tree = true;
  mesh.castShadow = mesh.receiveShadow = true;
  const car = new THREE.Mesh(mesh.geometry, material);
  car.castShadow = car.userData.moving = true;
  const forest = new THREE.Group();
  forest.add(mesh);
  group.add(car, forest);
  const passes: number[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const capabilities = { maxTextureSize: 4096, reversedDepthBuffer: false };
  const compile = material.onBeforeCompile,
    key = material.customProgramCacheKey;
  const renderer = {
    capabilities,
    shadowMap: { enabled: true },
    getRenderTarget: () => target,
    setRenderTarget: (value: THREE.WebGLRenderTarget | null) => {
      target = value;
    },
    clear: () => {},
    render: (casters: THREE.Scene, camera: THREE.Camera) => {
      assert.ok(!casters.children.includes(car));
      assert.equal(camera.reversedDepth, capabilities.reversedDepthBuffer);
      assert.equal(
        target?.depthTexture?.compareFunction,
        capabilities.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare,
      );
      passes.push(casters.children.length);
    },
  } as unknown as THREE.WebGLRenderer;
  for (let visit = 0; visit < 2; visit++) {
    capabilities.reversedDepthBuffer = visit === 1;
    passes.length = 0;
    forest.visible = true;
    shadows.positionSun(sun, 2, 45, 7);
    shadows.bake(renderer, group, sun);
    assert.deepEqual(passes, [1, 1]);
    assert.equal(mesh.castShadow, false);
    assert.equal(car.castShadow, true);
    assert.notEqual(material.onBeforeCompile, compile);
    assert.equal(mesh.material, material);
    const anchor = new THREE.Vector3(1, 0, 5).applyMatrix4(sun.shadow.matrix);
    shadows.positionSun(sun, 8, 46, 4);
    shadows.bake(renderer, group, sun);
    assert.deepEqual(passes, [1, 1]);
    shadows.positionSun(sun, 39, 46, 4);
    shadows.bake(renderer, group, sun);
    assert.deepEqual(passes, [1, 1, 1]);
    // A fixed point should move by whole texels at each cache refresh.
    const delta = new THREE.Vector3(1, 0, 5)
      .applyMatrix4(sun.shadow.matrix)
      .sub(anchor)
      .multiplyScalar(2048);
    for (const d of [delta.x, delta.y]) assert.ok(Math.abs(Math.round(d) - d) < 1e-5);
    forest.visible = false;
    shadows.dirty = true;
    shadows.bake(renderer, group, sun);
    assert.deepEqual(passes, [1, 1, 1, 0, 0]);
    shadows.dispose();
    assert.equal(mesh.castShadow, true);
    assert.equal(material.onBeforeCompile, compile);
    assert.equal(material.customProgramCacheKey, key);
  }
  mesh.geometry.dispose();
  material.dispose();
});

test('both tree settings preserve the statue, shelter roofs, seats, lamps and open aisles', () => {
  const fixtures = map.fixtures!;
  assert.equal(fixtures.poles.filter((p) => p.type === 'stadium').length, 6);
  // The first collision at a mast can hide a second one with a tree.
  const trees = map.obstacles.slice(map.obstaclesWithoutTrees!.length);
  for (const {
    point: [x, z],
    type,
  } of fixtures.poles) {
    if (type !== 'stadium') continue;
    for (let h = 1; h <= 22; h++)
      assert.equal(
        findObstacle(trees, { x, y: map.ground(x, z) + h, z }, DRONE_ENVELOPE, 0),
        undefined,
      );
  }
  assert.ok(fixtures.shelters.length >= 5);
  for (const obstacles of [map.obstacles, map.obstaclesWithoutTrees!]) {
    const hit = ([x, z]: MapPoint, y: number) =>
      findObstacle(obstacles, { x, y, z }, DRONE_ENVELOPE, 0)?.name;
    const statue = GESU_FRONT.point(0, -STATUE_OFFSET);
    assert.equal(hit(statue, map.ground(...statue) + 3.8), 'Sacred Heart statue');
    assert.equal(hit(statue, map.ground(...statue) + 5.2), undefined);
    for (const shed of fixtures.shelters) {
      const { frame, name, base, eave, rise, seats, benchDepth, boardX, signHeight, depth } = shed;
      const middle = frame.point(0, 0);
      assert.equal(hit(middle, base + 1.7), undefined, name);
      const entrance = frame.point(0, -depth / 2 + 0.105);
      assert.equal(hit(entrance, base + 1.7), undefined, name);
      assert.match(hit(entrance, base + signHeight) ?? '', /sign/, name);
      assert.match(
        hit(frame.point(boardX, depth / 2 - 0.34), base + 1.82) ?? '',
        /route map/,
        name,
      );
      assert.ok(hit(middle, base + eave + rise - 0.085), name);
      assert.match(hit(frame.point(seats[0], benchDepth), base + 0.48) ?? '', /bench/, name);
    }
    for (const { point, type } of fixtures.poles.filter((p) => p.type === 'stadium'))
      assert.equal(hit(point, map.ground(...point) + 16), 'field floodlight', type);
  }
});

test('the gym shuttle follows the bay grade and leaves the drive and shelter entrance clear', () => {
  const { base, grade } = shuttlePose(map.ground);
  for (const u of [-1.59, 1.79]) {
    const p = GYM_SHUTTLE.point(u, 0);
    assert.ok(Math.abs(base + u * grade - map.ground(...p) - 0.057) < 1e-6);
  }
  const shelter = map.fixtures!.shelters.find((s) => s.name === 'Blue Eagle Gym')!;
  assert.ok(shelter.steps.length >= 3);
  for (let i = 1; i < shelter.steps.length; i++) {
    const previous = shelter.steps[i - 1],
      step = shelter.steps[i];
    assert.ok(previous.top > step.top && previous.top - step.top <= 0.155);
    assert.ok(Math.abs(previous.z - previous.depth / 2 - step.z - step.depth / 2) < 1e-6);
  }
  for (const obstacles of [map.obstacles, map.obstaclesWithoutTrees!]) {
    const hit = ([x, z]: MapPoint, h: number) =>
      findObstacle(obstacles, { x, y: map.ground(x, z) + h, z }, DRONE_ENVELOPE, 0)?.name;
    assert.equal(hit(GYM_SHUTTLE.point(0, 0), 1.2), 'parked e-jeep');
    assert.equal(hit(GYM_SHUTTLE.point(0, 0), 3.2), undefined);
    for (let u = -3; u <= 3; u += 0.5) {
      assert.equal(hit(GYM_SHUTTLE.point(u, 3.85), 1.6), undefined);
      assert.equal(hit(shelter.frame.point(u, -2.36), 1.6), undefined);
    }
  }
});

test('overhead wire collisions follow the sag and leave room between runs', () => {
  const { poles, cables } = map.fixtures!.utility;
  assert.ok(poles.filter((p) => p.kind !== 'distribution').length >= 50);
  assert.ok(poles.filter((p) => p.kind === 'distribution').length >= 10);
  assert.ok(cables.length > 0);
  const hit = (x: number, y: number, z: number) =>
    findObstacle(map.obstaclesWithoutTrees!, { x, y, z }, DRONE_ENVELOPE, 0)?.name;
  for (const [a, b] of cables) {
    const x = (a[0] + b[0]) * 0.5,
      y = (a[1] + b[1]) * 0.5,
      z = (a[2] + b[2]) * 0.5;
    assert.equal(hit(x, y, z), 'overhead cable', [x, y, z].join(', '));
    assert.notEqual(hit(x, y - 0.9, z), 'overhead cable');
    assert.notEqual(hit(x, y + 0.9, z), 'overhead cable');
  }
});

test('Father Masterson Drive gantries leave traffic clearance below the signs and protect posts, cabinets and cones', () => {
  const { north, south, cabinets, cones } = map.fixtures!.masterson;
  for (const obstacles of [map.obstacles, map.obstaclesWithoutTrees!]) {
    const hit = ([x, z]: MapPoint, y: number) =>
      findObstacle(obstacles, { x, y, z }, DRONE_ENVELOPE, 0)?.name;
    for (const gantry of [north, south]) {
      const center = gantry.frame.point(0, 0);
      assert.equal(hit(center, gantry.base + 2.5), undefined);
      assert.equal(hit(center, gantry.bottom + 0.7), 'direction sign');
      assert.equal(hit(center, gantry.bottom + 2.2), undefined);
      for (const { u, y } of gantry.supports)
        assert.equal(hit(gantry.frame.point(u, 0), y + 2), 'sign post');
    }
    assert.equal(cabinets.length, 2);
    for (const p of cabinets) {
      const y = map.ground(...p);
      assert.equal(hit(p, y + 0.9), 'electrical cabinet');
      assert.equal(hit(p, y + 2.3), undefined);
    }
    assert.equal(cones.length, 5);
    for (const p of cones) {
      const y = map.ground(...p);
      assert.equal(hit(p, y + 0.4), 'traffic cone');
      assert.equal(hit(p, y + 1.3), undefined);
    }
  }
});

test('commercial frontages include the landmark signs, four mounted campaigns and twelve shop interiors', () => {
  const { panels, geometry, signs } = avenueGeometry(
    map.surroundings!.buildings.filter((b) => b.detail),
  );
  for (const name of [
    'National Book Store',
    'Army Navy',
    'Blackbox',
    'The Pop Up',
    'U.P. Town Center',
    'Center for Culinary Arts',
  ])
    assert.ok(
      signs.some((s) => s.text === name),
      name,
    );
  for (const finish of ['billboards', 'shops', 'retail', 'venues']) {
    const faces = panels.filter((p) => p.finish === finish);
    assert.deepEqual(new Set(faces.map((p) => p.tile)), new Set([0, 1, 2, 3]));
    for (const {
      corners: [a, b, c, d],
    } of faces) {
      assert.ok(a.every(Number.isFinite) && b.every(Number.isFinite));
      assert.ok(c[1] > a[1] && c[1] === d[1]);
      assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.5);
    }
  }
  assert.ok(geometry.attributes.position.array.every(Number.isFinite));
  geometry.dispose();
});
