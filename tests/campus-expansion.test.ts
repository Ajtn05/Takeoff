import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { neutralControls } from '../shared/protocol';
import {
  DRONE_ENVELOPE,
  findObstacle,
  GENERIC_PROFILE,
  initialState,
  pointInPolygon,
  stepFlight,
  type MapPoint,
} from '../src/flight/simulation';
import { buildingParts, footprintCenter, roofHeight } from '../src/maps/landmarks';
import { buildingBase } from '../src/maps/residences';
import { loadCampus, type TrainingMap } from '../src/maps/maps';
import { buildCampusBuilding } from '../src/rendering/campus-buildings';
import { buildRiver } from '../src/rendering/river';
import { applyDistrictGround } from '../src/rendering/district-ground';
import { campusTextures } from '../src/rendering/campus-textures';
import { TrainingEnvironment } from '../src/rendering/training-environment';
import { districtGeometry, type DistrictBuilding } from '../src/rendering/surroundings';
import { COURTS, LS_POOL } from '../src/maps/campus-facilities';
import { DECK_THICKNESS } from '../src/maps/surroundings';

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
const hit = ([x, z]: MapPoint, y: number) =>
  findObstacle(map.obstacles, { x, y, z }, DRONE_ENVELOPE, 0);

test('the hover camera faces the chosen building at every campus launch', () => {
  const buildings = map.data!.features.filter((f) => f.kind === 'building');
  assert.equal(buildings.length, 165);
  const scene = new THREE.Group(),
    material = new THREE.MeshBasicMaterial();
  for (const f of buildings) {
    if (!map.spots.some((s) => s.featureId === f.id)) continue;
    buildCampusBuilding(f, map, scene, (geometry, _, position, parent) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.userData.featureId = f.id;
      parent.add(mesh);
      return mesh;
    });
  }
  scene.updateMatrixWorld(true);
  for (const spot of map.spots) {
    const { x, z } = spot.pad;
    const eye = new THREE.Vector3(x, map.ground(x, z) + 3.065, z);
    const delta = new THREE.Vector3(...spot.target).sub(eye);
    const ray = new THREE.Raycaster(eye, delta.clone().normalize(), 0, delta.length() + 1);
    assert.equal(
      ray.intersectObject(scene)[0]?.object.userData.featureId,
      spot.featureId,
      spot.name,
    );
    assert.ok(spot.initialGimbal! <= GENERIC_PROFILE.gimbalMax, spot.name);
  }
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.geometry.dispose();
  });
  material.dispose();
});

test('courtyards, college galleries and covered courts are open below their roofs', () => {
  let courts = 0,
    galleries = 0;
  for (const f of map.data!.features.filter((f) => f.kind === 'building')) {
    const base = buildingBase(f, map.ground);
    if (COURTS.has(f.id) || f.id === LS_POOL) {
      for (const p of f.points) assert.ok(Math.abs(map.ground(...p) - base) < 0.001, f.name);
    }
    for (const ring of [f.courtyard, f.secondCourtyard]) {
      if (!ring) continue;
      const p = footprintCenter(ring);
      for (const h of [4, 8, 12]) assert.equal(hit(p, base + h), undefined, f.name);
      courts++;
    }
    for (const part of buildingParts(f)) {
      if (!part.underside) continue;
      if (['quad', 'xavier', 'oldLibrary'].includes(part.kind)) {
        const p = footprintCenter(part.points);
        assert.equal(hit(p, base + 2), undefined, f.name);
        assert.equal(hit(p, base + part.underside + 0.4)?.name, f.name);
        galleries++;
      }
      if (part.thickness && COURTS.has(f.id)) {
        const p = footprintCenter(part.points);
        const peak = base + roofHeight(part, ...p);
        assert.ok(peak > base + part.wallHeight + 1, f.name);
        assert.equal(hit(p, peak - part.thickness - 0.25), undefined, f.name);
        assert.ok(hit(p, peak - 0.14), f.name);
        assert.equal(hit(p, peak + 0.25), undefined, f.name);
      }
    }
  }
  assert.equal(courts, 8);
  assert.equal(galleries, 5);
});

test('the enlarged flight area spans Katipunan and the Marikina River and ends inside the terrain', () => {
  const { bounds, ground, terrain } = map;
  assert.equal(bounds.maxX - bounds.minX, 2650);
  assert.equal(bounds.maxZ - bounds.minZ, 2200);
  for (const [x, z] of bounds.footprint!) {
    assert.ok(x > terrain!.minX && x < terrain!.minX + (terrain!.columns - 1) * terrain!.step);
    assert.ok(z > terrain!.minZ && z < terrain!.minZ + (terrain!.rows - 1) * terrain!.step);
  }
  for (const x of [-820, 1400, 1650]) {
    assert.ok(!pointInPolygon(x, 0, map.data!.boundary));
    const state = initialState({ x, z: 0 }, 0, ground);
    state.mode = 'flying';
    state.y += 210;
    stepFlight(state, neutralControls(), 1 / 60, GENERIC_PROFILE, map.obstacles, bounds, ground);
    assert.equal(state.mode, 'flying', state.collision);
  }
  const { data, decks, piers } = map.surroundings!;
  assert.ok(pointInPolygon(1400, 0, data.river));
  assert.equal(ground(1400, 0), ground(1530, 422));
  assert.equal(hit([1400, 0], ground(1400, 0) + 1), undefined);
  for (const point of [
    [1530, 422.5],
    [-503, 760],
  ] as MapPoint[]) {
    const deck = decks.find((d) => pointInPolygon(...point, d.obstacle.footprint!))!.obstacle;
    const top = deck.topAt!(...point);
    assert.ok(top - ground(...point) > 5);
    assert.equal(hit(point, top + 0.2), undefined);
    assert.equal(hit(point, top - 0.25), deck);
    assert.equal(hit(point, top - DECK_THICKNESS - 0.35), undefined);
  }
  for (const pier of piers) {
    const [x, y, z] = pier.min;
    assert.ok(hit([x + 1.2, z + 1.2], (y + pier.max[1]) / 2));
  }
});

test('the river surface follows both clipped bends and clears the bridge deck', () => {
  const env = new TrainingEnvironment();
  env.map = map;
  buildRiver(env);
  const water = env.group.getObjectByName('Marikina River');
  assert.ok(water instanceof THREE.Mesh);
  // The visual overlay normally leaves picking to the terrain.
  const probe = new THREE.Mesh(water.geometry, water.material);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const height = (x: number, z: number) => {
    ray.ray.origin.set(x, 100, z);
    return ray.intersectObject(probe)[0]?.point.y;
  };
  const level = height(1400, 0);
  assert.ok(level > map.ground(1400, 0) && level < map.ground(1400, 0) + 0.05);
  for (const [x, z] of [
    [570, 1060],
    [1530, 422.5],
    [1630, 1240],
  ])
    assert.ok(Math.abs(height(x, z) - level) < 1e-4);
  // The map extract connects the bends along its crop line only.
  assert.equal(height(1100, 1275), undefined);
  const bridge = map.surroundings!.decks.find((d) =>
    pointInPolygon(1530, 422.5, d.obstacle.footprint!),
  )!;
  assert.ok(bridge.obstacle.min[1] > level + 5);
  for (const mesh of env.group.children as THREE.Mesh[]) {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  water.material.map.dispose();
});

test('district ground overlays paved lots around surrounding buildings while keeping campus greens clear', () => {
  const prevConcrete = campusTextures.concrete;
  const dummyConcrete = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  campusTextures.concrete = dummyConcrete;
  try {
    const material = new THREE.MeshLambertMaterial();
    applyDistrictGround(map, material);
    assert.ok(material.customProgramCacheKey().includes(':district-lots'));
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <color_fragment>',
    };
    material.onBeforeCompile(shader as never, {} as never);
    const mask = shader.uniforms.districtMask.value as THREE.DataTexture;
    const bounds = shader.uniforms.districtBounds.value as THREE.Vector4;
    assert.ok(mask instanceof THREE.DataTexture);
    const data = mask.image.data as Uint8Array;
    const sample = (x: number, z: number) => {
      const i = Math.floor(((x - bounds.x) / bounds.z) * mask.image.width);
      const j = Math.floor(((z - bounds.y) / bounds.w) * mask.image.height);
      const k = (j * mask.image.width + i) * 2;
      return [data[k], data[k + 1]];
    };
    // Open campus ground inside the Ateneo boundary stays unmasked turf.
    assert.deepEqual(sample(0, 0), [0, 0]);
    // Surrounding neighborhood buildings receive paved lot coverage along their yards.
    const { buildings, groves, clearings } = map.surroundings!.data;
    const building = buildings.find(
      (b) =>
        b.points[0][0] > 700 &&
        b.points[0][0] < 1200 &&
        b.points[0][1] > -400 &&
        b.points[0][1] < 400 &&
        !groves.some((g) => pointInPolygon(...b.points[0], g)) &&
        !clearings.some((c) => pointInPolygon(...b.points[0], c)),
    )!;
    const [bx, bz] = building.points[0];
    assert.ok(sample(bx, bz)[0] > 0);
    let disposed = false;
    mask.addEventListener('dispose', () => {
      disposed = true;
    });
    material.dispose();
    assert.equal(disposed, true);
  } finally {
    campusTextures.concrete = prevConcrete;
    dummyConcrete.dispose();
  }
});

test('near and distant city meshes retain mapped roof positions and solid obstacles', () => {
  const { buildings } = map.surroundings!;
  assert.ok(buildings.length > 10000);
  assert.ok(
    buildings.every((b) => !pointInPolygon(...footprintCenter(b.footprint!), map.data!.boundary)),
  );
  const material = new THREE.MeshBasicMaterial();
  for (const side of [-1, 1]) {
    const b = buildings.find(
      (b) =>
        b.footprint!.length === 4 &&
        b.min[0] * side > 550 &&
        b.max[0] < 1650 &&
        Math.abs(b.min[2]) < 900,
    )!;
    const [x, z] = footprintCenter(b.footprint!);
    const { geometry, skylineCount } = districtGeometry([b]);
    const mesh = new THREE.Mesh(geometry, material);
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 300, z), new THREE.Vector3(0, -1, 0));
    for (const count of [geometry.index!.count, skylineCount]) {
      geometry.setDrawRange(0, count);
      assert.ok(Math.abs(ray.intersectObject(mesh)[0].point.y - b.max[1]) < 0.001);
    }
    assert.equal(hit([x, z], b.max[1] - 0.2), b);
    assert.equal(
      findObstacle(map.obstaclesWithoutTrees!, { x, y: b.max[1] - 0.2, z }, DRONE_ENVELOPE, 0),
      b,
    );
    geometry.dispose();
  }
  material.dispose();
});

test('neighborhood roofs and facades stay inside collision heights and keep skyline range', () => {
  const house: DistrictBuilding = {
    name: 'test house',
    footprint: [
      [0, 0],
      [10, 0],
      [10, 8],
      [0, 8],
    ],
    min: [0, 0, 0],
    max: [10, 6.7, 8],
    storeys: 2,
    nominalHeight: 6.7,
  };
  const walkup: DistrictBuilding = {
    name: 'test walk-up',
    footprint: [
      [100, 0],
      [112, 0],
      [112, 9],
      [100, 9],
    ],
    min: [100, 0, 0],
    max: [112, 10.1, 9],
    storeys: 3,
    nominalHeight: 10.1,
  };
  const apartment: DistrictBuilding = {
    name: 'test apartment',
    footprint: [
      [200, 0],
      [214, 0],
      [214, 12],
      [200, 12],
    ],
    min: [200, 0, 0],
    max: [214, 33.5, 12],
    storeys: 10,
    nominalHeight: 33.5,
  };
  const material = new THREE.MeshBasicMaterial();
  for (const [building, topV, pitched] of [
    [house, 0.25, true],
    [walkup, 0.625, true],
    [apartment, 0, false],
  ] as const) {
    const { geometry, skylineCount } = districtGeometry([building]);
    const positions = geometry.getAttribute('position'),
      surfaces = geometry.getAttribute('aSurface'),
      uv = geometry.getAttribute('uv');
    let maxY = -Infinity,
      wallVMax = -Infinity,
      wallVMin = Infinity,
      roofTop = false,
      gableOrTrim = false;
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i),
        surface = surfaces.getX(i);
      assert.ok(Number.isFinite(y) && y <= building.max[1] + 1e-4);
      maxY = Math.max(maxY, y);
      if (surface === 1 && Math.abs(y - building.max[1]) < 0.001) roofTop = true;
      if (surface === 3) gableOrTrim = true;
      if (surface === 0 || surface === 4) {
        assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)));
        if (surface === 0) {
          wallVMax = Math.max(wallVMax, uv.getY(i));
          wallVMin = Math.min(wallVMin, uv.getY(i));
        }
      }
    }
    assert.ok(Math.abs(maxY - building.max[1]) < 0.001, building.name);
    assert.equal(geometry.boundingBox!.max.y, maxY);
    if (pitched) {
      assert.ok(roofTop, building.name);
      assert.ok(wallVMax > 0 && wallVMax <= topV + 1e-4, building.name);
      assert.ok(wallVMin < wallVMax, building.name);
      assert.ok(geometry.index!.count > skylineCount, building.name);
      assert.ok(surfaces.array.includes(1), building.name);
    } else {
      assert.equal(roofTop, false, building.name);
      assert.ok(surfaces.array.includes(2), building.name);
      assert.ok(surfaces.array.includes(4), building.name);
      assert.equal(surfaces.array.includes(1), false, building.name);
      assert.equal(gableOrTrim, false, building.name);
      assert.equal(geometry.index!.count, skylineCount, building.name);
    }
    const mesh = new THREE.Mesh(geometry, material);
    const [x, z] = building.footprint!.reduce(
      ([sx, sz], [px, pz]) => [sx + px / 4, sz + pz / 4],
      [0, 0],
    );
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
    assert.ok(
      Math.abs(ray.intersectObject(mesh)[0].point.y - building.max[1]) < 0.001,
      building.name,
    );
    geometry.dispose();
  }
  material.dispose();
});
