import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { neutralControls } from '../shared/protocol';
import { aircraftEnvelope, isHelicopter, QUADS, HELICOPTERS } from '../src/flight/aircraft';
import { setFpvAttitude } from '../src/flight/fpv';
import {
  DRONE_PRESETS,
  parseDroneSettings,
  selectedAircraft,
  tunedAircraft,
} from '../src/flight/profiles';
import {
  findObstacle,
  initialState,
  stepFlight,
  takeoff,
  type Obstacle,
} from '../src/flight/simulation';
import { launchSpot } from '../src/maps/launch';
import { loadCampus, PRACTICE_MAP, RALLY_MAP, SILVERSTONE_MAP } from '../src/maps/maps';
import { poseAircraft } from '../src/rendering/airframe';
import { createDrone } from '../src/rendering/drone';
import { createHelicopter } from '../src/rendering/helicopter';

const close = (a: number, b: number, tolerance = 0.0001) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

test('each preset has a scale model, its own camera mount and an independent saved identity', () => {
  for (const preset of DRONE_PRESETS) {
    const id = preset.id;
    const edited = tunedAircraft(preset, { ...preset.profile, speed: 9 });
    const restored = parseDroneSettings(JSON.stringify(edited));
    assert.equal(selectedAircraft(restored).id, id);
    assert.equal(restored.presetId, 'custom');
    const model = isHelicopter(id) ? createHelicopter(id) : createDrone(id);
    const { body, propellers, gimbal } = model;
    body.traverse((part) => assert.equal(part.layers.mask, 2));
    const envelope = aircraftEnvelope(id);
    const state = initialState(undefined, undefined, undefined, envelope);
    const angle = () => propellers.map((r) => r.rotation.toArray());
    const parked = angle();
    poseAircraft(model, state, 0.05);
    assert.deepEqual(angle(), parked);
    state.mode = 'flying';
    for (let i = 0; i < 5; i++) {
      poseAircraft(model, state, 1 / 60);
      const box = new THREE.Box3().setFromObject(body, true);
      assert.ok(box.min.y + envelope.restHeight > 0, id);
      assert.ok(Math.max(-box.min.y, box.max.y) <= envelope.halfHeight + 1e-6, id);
      assert.ok(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) <= envelope.radius, id);
    }
    assert.notDeepEqual(angle(), parked);
    const moving = angle();
    const expectedBody = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-0.45, -1.2, 0.7, 'YXZ'),
    );
    if (id === 'fpv') {
      const drone = new THREE.Group();
      drone.rotation.set(0, 0, 0);
      drone.add(body);
      setFpvAttitude(state, expectedBody);
      // Stale telemetry must not override the full world attitude.
      state.pitch = state.bank = state.heading = 0;
    } else Object.assign(state, { bank: 0.21, pitch: -0.11, gimbal: -43 });
    poseAircraft(model, state, 0);
    assert.deepEqual(angle(), moving);
    const view = gimbal.getWorldQuaternion(new THREE.Quaternion());
    const tilt = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      THREE.MathUtils.degToRad(state.gimbal),
    );
    if (id === 'fpv') {
      close(body.quaternion.angleTo(expectedBody), 0);
      tilt.premultiply(expectedBody);
    }
    close(view.angleTo(tilt), 0);
    if (!isHelicopter(id)) {
      assert.equal(propellers.length, 4);
      body.rotation.set(0, 0, 0);
      gimbal.rotation.set(0, 0, 0);
      body.remove(...propellers);
      const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
      const d = QUADS[id];
      close(size.x, d.width);
      close(size.z, d.length);
      close(size.y, d.height);
      if (id === 'mini-4-pro') {
        close(2 * Math.abs(propellers[0].position.x) + d.rotorDiameter, 0.373);
        close(2 * Math.abs(propellers[0].position.z) + d.rotorDiameter, 0.298);
      }
    }
  }
});

test('FPV propellers track motor speed and freeze when paused, grounded or collided', () => {
  const model = createDrone('fpv');
  const state = initialState(undefined, 0, undefined, aircraftEnvelope('fpv'));
  const spin = (motor: number, seconds = 1 / 120) => {
    state.fpvMotor = motor;
    const before = model.propellers.map((rotor) => rotor.rotation.y);
    poseAircraft(model, state, seconds);
    return model.propellers.map((rotor, i) => Math.abs(rotor.rotation.y - before[i]));
  };
  const stopped = [0, 0, 0, 0];
  assert.deepEqual(spin(1), stopped);
  state.mode = 'flying';
  const idle = spin(0.255);
  const hover = spin(1);
  const full = spin(2.55);
  for (let i = 0; i < 4; i++) assert.ok(idle[i] > 0 && idle[i] < hover[i] && hover[i] < full[i]);
  assert.deepEqual(spin(1, 0), stopped);
  state.mode = 'collided';
  assert.deepEqual(spin(1), stopped);
});

test('S-70 has a canted tail and clearance follows its heading', () => {
  const {
    propellers: [main, tail],
  } = createHelicopter('black-hawk');
  const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(
    tail.getWorldQuaternion(new THREE.Quaternion()),
  );
  close(THREE.MathUtils.radToDeg(Math.asin(axis.y)), 20);
  const rotorBox = new THREE.Box3();
  for (const [rotor, diameter] of [
    [main, 16.3576],
    [tail, 3.3528],
  ] as const) {
    rotor.rotation.set(0, 0, 0);
    const size = rotorBox.setFromObject(rotor, true).getSize(new THREE.Vector3());
    close(size.z, diameter, diameter * 0.004);
  }
  const envelope = aircraftEnvelope('black-hawk');
  const wall: Obstacle = { min: [-0.1, 0, 10.96], max: [0.1, 6, 11], name: 'wall' };
  const origin = { x: 0, y: 3, z: 0 };
  assert.equal(findObstacle([wall], origin, envelope, 0), wall);
  assert.equal(findObstacle([wall], origin, envelope, Math.PI / 2), undefined);
});

test('both helicopter presets can take off at all locations with trees enabled', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async (url) =>
    new Response(await readFile(new URL('../public' + url, import.meta.url)));
  try {
    const maps = [PRACTICE_MAP, RALLY_MAP, SILVERSTONE_MAP, await loadCampus()];
    for (const preset of DRONE_PRESETS) {
      if (!(preset.id in HELICOPTERS)) continue;
      const envelope = aircraftEnvelope(preset.id);
      for (const map of maps)
        for (const spot of map.spots) {
          const launch = launchSpot(map, spot, envelope, map.obstacles);
          const state = initialState(launch.pad, launch.heading, map.ground, envelope);
          takeoff(state);
          for (let i = 0; i < 360 && state.mode === 'taking-off'; i++) {
            stepFlight(
              state,
              neutralControls(),
              1 / 60,
              preset.profile,
              map.obstacles,
              map.bounds,
              map.ground,
              envelope,
            );
          }
          assert.equal(state.mode, 'flying', `${preset.id} ${spot.name} ${state.collision}`);
        }
    }
  } finally {
    globalThis.fetch = previous;
  }
});
