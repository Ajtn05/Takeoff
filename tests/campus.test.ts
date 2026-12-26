import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildCampusBuilding } from '../src/rendering/campus-buildings';
import { residenceDetail } from '../src/rendering/campus-residences';
import {
  CERVINI_SCREEN,
  ELIAZO_SCREEN,
  JALOUSIE,
  SASH,
  CASEMENT,
  GALLERY,
  SCREEN_BACKING,
} from '../src/rendering/residence-materials';
import {
  buildingParts,
  footprintCenter,
  roofHeight,
  facadeFrame,
  type Vertex,
} from '../src/maps/landmarks';
import { loadCampus, type CampusData, type TrainingMap } from '../src/maps/maps';
import { frontFrame } from '../src/maps/campus-architecture';
import { campusRoadWidth, roadSpans } from '../src/maps/campus-roads';
import {
  GENERIC_PROFILE,
  initialState,
  pointInPolygon,
  stepFlight,
  type MapPoint,
} from '../src/flight/simulation';
import { terrainSurface } from '../src/rendering/terrain';
import { neutralControls } from '../shared/protocol';

const read = (file: string) =>
  readFileSync(new URL('../public/data/' + file, import.meta.url), 'utf8');
const data: CampusData = JSON.parse(read('ateneo-campus.json'));
const feature = (id: number) => data.features.find((f) => f.id === id)!;
const area = (points: MapPoint[]) =>
  Math.abs(
    points.reduce((sum, [x, z], i) => {
      const [u, v] = points[(i + 1) % points.length];
      return sum + x * v - z * u;
    }, 0) / 2,
  );

test('academic wings match the campus footprints and pitched roofs cover them without folds', () => {
  for (const f of data.features.filter((f) => f.kind === 'building')) {
    const parts = buildingParts(f);
    // The church has a cutaway, cupola and freestanding tower. Faura has
    // an inner court, and the east SOM wing adds elevated connectors.
    if (![25766778, 25766621, 795964055].includes(f.id)) {
      const total = parts
        .filter(
          (p) =>
            ![
              'crown',
              'ramp',
              'canopy',
              'column',
              'dormLink',
              'dormStair',
              'basin',
              'planter',
            ].includes(p.kind),
        )
        .reduce((s, p) => s + area(p.points), 0);
      const plan =
        area(f.points) -
        (f.courtyard ? area(f.courtyard) : 0) -
        (f.secondCourtyard ? area(f.secondCourtyard) : 0);
      assert.ok(Math.abs(total - plan) < 0.01, f.name + ' ' + [total, plan]);
    }
    for (const p of parts) {
      assert.ok(p.points.length >= 3 && area(p.points) > 0, f.name);
      if (!p.roof.length) continue;
      let coverage = 0;
      for (const face of p.roof) {
        const triangle = face.map(([x, , z]): MapPoint => [x, z]);
        coverage += area(triangle);
        const [x, z] = footprintCenter(triangle);
        assert.ok(pointInPolygon(x, z, p.points), f.name);
        const y = face.reduce((s, v) => s + v[1], 0) / 3;
        assert.ok(Math.abs(roofHeight(p, x, z) - y) < 1e-5, f.name);
      }
      assert.ok(Math.abs(coverage - area(p.points)) < 0.01, f.name);
    }
  }
  assert.equal(buildingParts(feature(25766748))[0].floors, 2);
  assert.equal(buildingParts(feature(25766555))[0].floors, 5);
  assert.equal(buildingParts(feature(25766537))[0].floors, 4);
});

test('New Rizal Library main facade, tower and portico face west toward Katipunan', () => {
  const rizal = feature(160456354);
  const parts = buildingParts(rizal);
  const front = parts.find((p) => p.sign?.[1] === 'Rizal Library')!;
  assert.equal(front.sign![0], 4);
  const frame = frontFrame(front.points, front.sign![0]);
  assert.ok(Math.sin(frame.yaw) < -0.9);
  assert.ok(frame.point(0, -1)[0] < -317.5);
  const left = frame.point(-frame.span / 2, 0),
    right = frame.point(frame.span / 2, 0);
  assert.ok(left[1] < right[1]);
  const tower = parts.find((p) => p.kind === 'crown')!;
  assert.equal(tower.underside, 20.4);
  assert.equal(tower.height, 22.1);
  assert.ok(Math.min(...tower.points.map(([x]) => x)) < -316);
  assert.ok(footprintCenter(tower.points)[0] < -305);
  const canopy = parts.find((p) => p.kind === 'canopy')!;
  const canopyXs = canopy.points.map(([x]) => x);
  assert.ok(Math.max(...canopyXs) <= -316.8);
  assert.ok(Math.min(...canopyXs) < -322);
  const columns = parts.filter((p) => p.kind === 'column');
  assert.equal(columns.length, 2);
  for (const column of columns) assert.ok(footprintCenter(column.points)[0] < -320);
  const scene = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const colors = new Set<string>();
  let meshes = 0;
  buildCampusBuilding(
    rizal,
    { ground: () => 0 } as unknown as TrainingMap,
    scene,
    (geometry, color, position, parent) => {
      assert.ok(geometry.getAttribute('position').array.every(Number.isFinite), rizal.name);
      colors.add(color);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      parent.add(mesh);
      meshes++;
      return mesh;
    },
  );
  assert.ok(meshes > 0);
  assert.ok(colors.has('#ad5844'));
  assert.ok(colors.has('#dcd9ce'));
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.geometry.dispose();
  });
  material.dispose();
});

test('Gesù mirrors the field-facing shell, glazing, cross and seven supports about one axis', () => {
  const church = feature(25766778),
    [left, right] = church.points;
  const [cx, cz] = footprintCenter([left, right]);
  const dx = right[0] - left[0],
    dz = right[1] - left[1];
  const parts = buildingParts(church).filter((p) => p.kind !== 'belfry');
  assert.equal(parts.filter((p) => p.kind === 'buttress').length, 7);
  for (const part of parts) {
    const vertices = (p: typeof part) =>
      p.roof.length ? p.roof.flat() : p.points.map(([x, z]): Vertex => [x, p.height, z]);
    const matching = parts.filter((p) => p.kind === part.kind).flatMap(vertices);
    for (const [x, y, z] of vertices(part)) {
      const t = (2 * ((x - cx) * dx + (z - cz) * dz)) / (dx * dx + dz * dz);
      assert.ok(
        matching.some(([u, h, v]) => Math.hypot(u - x + t * dx, h - y, v - z + t * dz) < 1e-6),
        part.kind,
      );
    }
  }
});

test('the gym vault runs from the Katipunan facade to the east end above lower galleries', () => {
  const gym = feature(24911828),
    [a, b, c, d] = gym.points;
  const [hall] = buildingParts(gym);
  for (const [start, end] of [
    [a, d],
    [b, c],
  ]) {
    const [x, z] = footprintCenter([start, end]);
    assert.ok(Math.abs(roofHeight(hall, x, z) - hall.height) < 1e-6);
    assert.equal(roofHeight(hall, ...start), hall.wallHeight);
    assert.ok(hall.height - hall.wallHeight > 10);
  }
  assert.ok(Math.abs(roofHeight(hall, ...footprintCenter(gym.points)) - hall.height) < 1e-6);
});

test('joined paving preserves road width at right angles and closes loops', () => {
  const [a, b] = roadSpans(
    [
      [0, 0],
      [10, 0],
      [10, 0],
      [10, 10],
    ],
    4,
  );
  assert.deepEqual(a[1], b[0]);
  assert.deepEqual(a[2], b[3]);
  assert.equal(area(a) + area(b), 80);
  const ring = roadSpans(
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
    2,
  );
  assert.deepEqual(ring[0][0], ring.at(-1)![1]);
  assert.deepEqual(ring[0][3], ring.at(-1)![2]);
  assert.equal(campusRoadWidth(feature(316648675)), 1);
  assert.ok(campusRoadWidth(feature(304158699)) > campusRoadWidth(feature(25766798)));
  assert.ok(feature(304158699).crossings?.length);
  assert.equal(feature(316748192).area, true);
  assert.equal(feature(316747630).kind, 'parking');
});

test('wing roofs, Faura courtyard, elevated links and walks support flight at the modeled heights', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(read(String(url).split('/').at(-1)!));
  try {
    const map = await loadCampus();
    const zenGarden = feature(25849643);
    const gonzaga = map.spots.find((s) => s.featureId === 25766591)!;
    assert.ok(pointInPolygon(gonzaga.pad.x, gonzaga.pad.z, zenGarden.points));
    const matteo = feature(608204747);
    const sec = map.spots.find((s) => s.featureId === 25766486)!;
    assert.ok(pointInPolygon(sec.pad.x, sec.pad.z, matteo.points));
    const hit = (x: number, y: number, z: number) => {
      const state = initialState({ x, z }, 0, map.ground);
      state.mode = 'flying';
      state.y = y;
      stepFlight(
        state,
        neutralControls(),
        1 / 60,
        GENERIC_PROFILE,
        map.obstaclesWithoutTrees,
        map.bounds,
        map.ground,
      );
      return state.collision;
    };
    for (const id of [25766778, 24911828]) {
      const landmark = feature(id);
      const spot = map.spots.find((s) => s.featureId === id)!;
      const [left, right] = [landmark.points[0], landmark.points[id === 25766778 ? 1 : 3]];
      const frame = facadeFrame(left, right);
      const [fx, fz] = frame.point(0, 0);
      // The aircraft starts on the entrance axis on the field or Katipunan side.
      assert.ok(
        Math.abs(
          Math.hypot(spot.pad.x - left[0], spot.pad.z - left[1]) -
            Math.hypot(spot.pad.x - right[0], spot.pad.z - right[1]),
        ) < 1e-6,
      );
      assert.ok(
        spot.pad.x < fx &&
          Math.abs(
            Math.cos(spot.heading) * (fx - spot.pad.x) + Math.sin(spot.heading) * (fz - spot.pad.z),
          ) < 1e-6,
      );
      const scene = new THREE.Group();
      const material = new THREE.MeshBasicMaterial();
      buildCampusBuilding(landmark, map, scene, (geo, _, position, parent) => {
        const mesh = new THREE.Mesh(geo, material);
        mesh.position.set(...position);
        parent.add(mesh);
        return mesh;
      });
      scene.updateMatrixWorld(true);
      const base = map.ground(...footprintCenter(landmark.points));
      const samples =
        id === 25766778
          ? [
              [-18, 3],
              [0, 3],
              [18, 3],
              [-11, 15],
              [0, 24.2],
              [11, 15],
            ]
          : [
              [0, 12],
              [23, 40],
              [33, 60],
              [-27, -2],
              [0, -1],
              [0, -1.5],
              [2.3, -0.5],
            ];
      for (const [u, depth] of samples) {
        const [x, z] = frame.point(u, depth);
        const ray = new THREE.Raycaster(
          new THREE.Vector3(x, base + 50, z),
          new THREE.Vector3(0, -1, 0),
        );
        const y = ray.intersectObject(scene)[0].point.y;
        assert.ok(hit(x, y - 0.12, z), landmark.name + ' ' + [u, depth]);
        // The rotors can touch a higher feather off the ray. Compare the
        // relief to a point probe, and the broad roofs to the full aircraft.
        if (id === 24911828 && depth < 0 && y > base + 10) {
          const relief = map.obstaclesWithoutTrees!.find(
            (o) => o.name === landmark.name && o.intersects,
          )!;
          assert.ok(relief.intersects!(x, y - 0.06, z, 0, 0));
          assert.ok(!relief.intersects!(x, y + 0.12, z, 0, 0));
        } else assert.ok(!hit(x, y + 0.22, z), landmark.name + ' ' + [u, depth]);
      }
      if (id === 24911828) {
        const [x, z] = frame.point(0, -1);
        assert.ok(!hit(x, base + 2, z));
      }
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      material.dispose();
    }
    assert.ok(!hit(-230, map.ground(-230, 42) + 4, 42));
    assert.equal(hit(-230, map.ground(-230, 28) + 4, 28), 'Faura Hall');
    const f = feature(25766555);
    const base = map.ground(...footprintCenter(f.points));
    const roof = buildingParts(f)[0];
    const [x, y, z] = roof.roof[0][2];
    assert.equal(hit(x, base + y - 0.2, z), f.name);
    assert.ok(!hit(x, base + y + 0.25, z));
    const [ax, az] = f.points[0];
    assert.ok(!hit(ax, base + y - 0.2, az));
    const link = buildingParts(feature(795964055)).find((p) => p.underside)!;
    const [bx, bz] = footprintCenter(link.points);
    assert.ok(!hit(bx, map.ground(bx, bz) + 1, bz));
    assert.ok(hit(bx, map.ground(bx, bz) + 6, bz));
    const walk = map.walks!.find((w) => w.name === 'SEC Walk')!;
    const [px, pz] = walk.posts[5];
    assert.equal(hit(px, map.ground(px, pz) + 1, pz), 'SEC Walk column');
    for (const [name, u, v] of [
      ['SEC Walk', -204.28, 166.68],
      ['EDSA Walk', -65, 52],
    ] as const) {
      const w = map.walks!.find((w) => w.name === name)!;
      const polygon = w.roofs.find((p) => pointInPolygon(u, v, p))!;
      const ground = map.ground(u, v);
      assert.ok(!hit(u, ground + 2, v));
      assert.equal(hit(u, ground + w.clearance + 0.1, v), name);
      const geo = terrainSurface(polygon, map, w.clearance, w.thickness);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
      for (const direction of [-1, 1]) {
        const ray = new THREE.Raycaster(
          new THREE.Vector3(u, ground + (direction < 0 ? 10 : 1), v),
          new THREE.Vector3(0, direction, 0),
        );
        const height = ray.intersectObject(mesh)[0].point.y;
        assert.ok(
          Math.abs(height - ground - w.clearance - (direction < 0 ? w.thickness : 0)) < 0.001,
        );
      }
      geo.dispose();
      mesh.material.dispose();
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('URH views frame each hall and the rendered courts, roofs and porticos match flight', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(read(String(url).split('/').at(-1)!));
  const map = await loadCampus().finally(() => {
    globalThis.fetch = original;
  });
  const scene = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const halls = [3812734, 133805064, 11034659, 11034660, 1363092068];
  const lobby = 795991876;
  const hit = ([x, z]: MapPoint, y: number) => {
    const state = initialState({ x, z }, 0, map.ground);
    state.mode = 'flying';
    state.y = y;
    stepFlight(
      state,
      neutralControls(),
      1 / 60,
      GENERIC_PROFILE,
      map.obstacles,
      map.bounds,
      map.ground,
    );
    return state.collision;
  };
  const down = ([x, z]: MapPoint) =>
    new THREE.Raycaster(new THREE.Vector3(x, 140, z), new THREE.Vector3(0, -1, 0)).intersectObject(
      scene,
    )[0];
  for (const id of [...halls, lobby, 160456350, 160456355]) {
    const f = feature(id);
    buildCampusBuilding(f, map, scene, (geometry, _, position, parent) => {
      assert.ok(geometry.getAttribute('position').array.every(Number.isFinite), f.name);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.userData.featureId = id;
      parent.add(mesh);
      return mesh;
    });
  }
  scene.updateMatrixWorld(true);
  for (const id of halls) {
    const spot = map.spots.find((s) => s.featureId === id)!;
    const { x, z } = spot.pad;
    const eye = new THREE.Vector3(x, map.ground(x, z) + 3.065, z);
    const toTarget = new THREE.Vector3(...spot.target).sub(eye);
    const ray = new THREE.Raycaster(eye, toTarget.clone().normalize(), 0, toTarget.length() + 1);
    const first = ray.intersectObject(scene)[0];
    assert.equal(first?.object.userData.featureId, id, spot.name);
    assert.ok(spot.initialGimbal! > 0 && spot.initialGimbal! <= GENERIC_PROFILE.gimbalMax);
    assert.ok(toTarget.length() < 50, spot.name);
  }
  for (const [id, floors] of [
    [3812734, 3],
    [11034659, 7],
    [11034660, 7],
  ]) {
    const hall = feature(id);
    const center = footprintCenter(hall.courtyard!);
    assert.equal(down(center), undefined);
    for (const h of [1, 6, 12, 20]) assert.ok(!hit(center, map.ground(...center) + h), hall.name);
    const wings = buildingParts(hall).filter((p) => p.kind === 'residence' && p.roof.length);
    assert.equal(wings.length, 4);
    for (const wing of wings) {
      assert.equal(wing.floors, floors);
      const [a, b, c] = wing.roof[0];
      const point: MapPoint = [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3];
      const roof = down(point).point.y;
      assert.equal(hit(point, roof - 0.12), hall.name);
      assert.ok(!hit(point, roof + 0.22), hall.name);
    }
  }
  for (const id of [3812734, 133805064, lobby]) {
    const parts = buildingParts(feature(id));
    const canopy = parts.find((p) => p.kind === 'canopy')!;
    const center = footprintCenter(canopy.points);
    const top = down(center).point.y;
    assert.ok(!hit(center, map.ground(...center) + 2));
    assert.ok(hit(center, top - 0.12));
    assert.ok(!hit(center, top + 0.22));
    const posts = parts.filter((p) => p.kind === 'column');
    assert.equal(posts.length, 2);
    for (const post of posts) {
      const point = footprintCenter(post.points);
      assert.ok(hit(point, map.ground(...point) + 1.5));
    }
  }
  const irh = feature(1363092068);
  const recess = facadeFrame(irh.points[36], irh.points[37]).point(0, -1.2);
  assert.ok(!hit(recess, map.ground(...recess) + 2));
  assert.equal(hit(recess, map.ground(...recess) + 5), irh.name);
  assert.equal(Math.max(...buildingParts(irh).map((p) => p.floors)), 5);
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.geometry.dispose();
  });
  material.dispose();
});

test('residence windows map separate room tiles while pierced screens span lit backing tiles', () => {
  const windows = new Set([JALOUSIE, SASH, CASEMENT, GALLERY]);
  const screens = new Set([CERVINI_SCREEN, ELIAZO_SCREEN]);
  const material = new THREE.MeshBasicMaterial();
  for (const id of [3812734, 133805064, 11034659, 11034660, 795991876, 1363092068]) {
    const f = feature(id);
    const panels: { mesh: THREE.Mesh; color: string }[] = [];
    residenceDetail(f, buildingParts(f), 24, (geometry, color, position) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      panels.push({ mesh, color });
      return mesh;
    });
    const rooms = new Set<string>();
    let screenPanels = 0,
      backing = 0;
    for (const { mesh, color } of panels) {
      if (!windows.has(color) && !screens.has(color) && color !== SCREEN_BACKING) continue;
      const uv = mesh.geometry.getAttribute('uv');
      let minU = Infinity,
        maxU = -Infinity,
        minV = Infinity,
        maxV = -Infinity;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i),
          v = uv.getY(i);
        assert.ok(Number.isInteger(u) && Number.isInteger(v), `${f.name} ${color} UV alignment`);
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
        minV = Math.min(minV, v);
        maxV = Math.max(maxV, v);
      }
      if (windows.has(color)) rooms.add(`${minU},${minV}`);
      else if (screens.has(color)) screenPanels++;
      else {
        backing++;
        // Several room cells behind each screen keep the backlight uneven.
        assert.ok(maxU - minU > 1 && maxV - minV > 1, `${f.name} screen backing tiles`);
      }
    }
    assert.ok(rooms.size > 1, `${f.name} window room cells`);
    assert.equal(backing, screenPanels, `${f.name} backing panels`);
    if (id === 3812734 || id === 133805064)
      assert.ok(screenPanels > 0, `${f.name} pierced screens`);
  }
  material.dispose();
});
