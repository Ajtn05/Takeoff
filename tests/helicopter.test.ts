import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHelicopter } from '../src/rendering/helicopter';
import { sunShadowFrame } from '../src/rendering/world';
import { DRONE_PRESETS } from '../src/flight/profiles';
import {
  DRONE_ENVELOPE,
  GENERIC_PROFILE,
  HELICOPTER_ENVELOPE,
  aircraftEnvelope,
  initialState,
  land,
  stepFlight,
  takeoff,
} from '../src/flight/simulation';
import { SILVERSTONE_MAP } from '../src/maps/maps';
import { SILVERSTONE_CIRCUIT } from '../src/maps/silverstone';
import { neutralControls } from '../shared/protocol';

const profile = DRONE_PRESETS.find((preset) => preset.id === 'tracking-helicopter')!.profile;
const map = SILVERSTONE_MAP,
  envelope = HELICOPTER_ENVELOPE;

test('helicopter model has main and tail rotors, clears the ground and fits its collision envelope', () => {
  const { body, propellers } = createHelicopter();
  assert.deepEqual(
    propellers.map((rotor) => rotor.name),
    ['main-rotor', 'tail-rotor'],
  );
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    propellers[0].rotation.y = angle;
    propellers[1].rotation.x = angle;
    const box = new THREE.Box3().setFromObject(body);
    assert.ok(box.min.y + envelope.restHeight > 0);
    assert.ok(box.min.y >= -envelope.halfHeight && box.max.y <= envelope.halfHeight);
    assert.ok(
      Math.max(
        Math.abs(box.min.x),
        Math.abs(box.max.x),
        Math.abs(box.min.z),
        Math.abs(box.max.z),
      ) <= envelope.radius,
    );
  }
  const materials = new Set<THREE.Material>();
  body.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    materials.add(object.material as THREE.Material);
  });
  materials.forEach((material) => material.dispose());
});

test('tracking helicopter can exceed the F1 maximum and honor the 85 m/s matching cap', () => {
  const state = initialState(map.spots[0].pad, 0, map.ground, envelope);
  state.mode = 'flying';
  state.y += 50;
  for (let i = 0; i < 360; i++)
    stepFlight(
      state,
      { ...neutralControls(), forward: 1, right: 1 },
      1 / 60,
      profile,
      map.obstacles,
      map.bounds,
      map.ground,
      envelope,
    );
  assert.equal(state.mode, 'flying');
  assert.ok(Math.abs(Math.hypot(state.vx, state.vz) - 90) < 1e-6);
  const carMaximum = Math.max(
    ...SILVERSTONE_CIRCUIT.path.map(
      (_, i) => SILVERSTONE_CIRCUIT.pose((i / 4096) * SILVERSTONE_CIRCUIT.length).speed,
    ),
  );
  assert.ok(Math.hypot(state.vx, state.vz) > carMaximum);
  for (let i = 0; i < 120; i++)
    stepFlight(
      state,
      { ...neutralControls(), forward: 1, right: 1 },
      1 / 60,
      { ...profile, speed: 85 },
      map.obstacles,
      map.bounds,
      map.ground,
      envelope,
    );
  assert.ok(Math.abs(Math.hypot(state.vx, state.vz) - 85) < 1e-6);
});

test('helicopter takeoff and landing preserve local ground clearance and rotor-sized collisions', () => {
  const spot = map.spots[0],
    state = initialState(spot.pad, spot.heading, map.ground, envelope);
  assert.equal(state.y, envelope.restHeight);
  takeoff(state);
  for (let i = 0; i < 600; i++)
    stepFlight(
      state,
      neutralControls(),
      1 / 60,
      profile,
      map.obstacles,
      map.bounds,
      map.ground,
      envelope,
    );
  assert.equal(state.mode, 'flying');
  assert.equal(state.y, envelope.restHeight + 3);
  land(state);
  for (let i = 0; i < 600; i++)
    stepFlight(
      state,
      neutralControls(),
      1 / 60,
      profile,
      map.obstacles,
      map.bounds,
      map.ground,
      envelope,
    );
  assert.equal(state.mode, 'grounded');
  assert.equal(state.y, envelope.restHeight);
  const contact = initialState({ x: -6, z: 0 }, 0, map.ground, envelope);
  contact.y = 10;
  contact.mode = 'flying';
  contact.vx = 90;
  stepFlight(
    contact,
    { ...neutralControls(), right: 1 },
    0.05,
    profile,
    [{ name: 'thin wall', min: [-0.01, 0, -10], max: [0.01, 20, 10] }],
    map.bounds,
    map.ground,
    envelope,
  );
  assert.equal(contact.collision, 'thin wall');
  assert.ok(contact.x < -4);
});

test('helicopters carry realistic rotational, horizontal, and vertical momentum', () => {
  const hawkProfile = DRONE_PRESETS.find((preset) => preset.id === 'black-hawk')!.profile;
  const hawkEnvelope = aircraftEnvelope('black-hawk');
  const open = { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000, ceiling: 300 };

  // Spinning up and releasing yaw should coast smoothly instead of stopping instantly.
  const h125Yaw = initialState({ x: 0, z: 0 }, 0, map.ground, envelope);
  const hawkYaw = initialState({ x: 0, z: 0 }, 0, map.ground, hawkEnvelope);
  const quadYaw = initialState({ x: 0, z: 0 }, 0, map.ground, DRONE_ENVELOPE);
  for (const s of [h125Yaw, hawkYaw, quadYaw]) {
    s.mode = 'flying';
    s.y = 50;
  }
  for (let i = 0; i < 120; i++) {
    stepFlight(
      h125Yaw,
      { ...neutralControls(), yaw: 1 },
      1 / 60,
      profile,
      [],
      open,
      map.ground,
      envelope,
    );
    stepFlight(
      hawkYaw,
      { ...neutralControls(), yaw: 1 },
      1 / 60,
      hawkProfile,
      [],
      open,
      map.ground,
      hawkEnvelope,
    );
    stepFlight(
      quadYaw,
      { ...neutralControls(), yaw: 1 },
      1 / 60,
      GENERIC_PROFILE,
      [],
      open,
      map.ground,
      DRONE_ENVELOPE,
    );
  }
  assert.ok(Math.abs(h125Yaw.yawVelocity - profile.yawRate) < 1e-6);
  assert.ok(Math.abs(hawkYaw.yawVelocity - hawkProfile.yawRate) < 1e-6);

  const h125Counter = { ...h125Yaw };
  // After 0.35 s of neutral input, the quadcopter has stopped while both helicopters still coast.
  for (let i = 0; i < 21; i++) {
    stepFlight(h125Yaw, neutralControls(), 1 / 60, profile, [], open, map.ground, envelope);
    stepFlight(hawkYaw, neutralControls(), 1 / 60, hawkProfile, [], open, map.ground, hawkEnvelope);
    stepFlight(
      quadYaw,
      neutralControls(),
      1 / 60,
      GENERIC_PROFILE,
      [],
      open,
      map.ground,
      DRONE_ENVELOPE,
    );
    stepFlight(
      h125Counter,
      { ...neutralControls(), yaw: -1 },
      1 / 60,
      profile,
      [],
      open,
      map.ground,
      envelope,
    );
  }
  assert.equal(quadYaw.yawVelocity, 0);
  assert.ok(h125Yaw.yawVelocity > 0.6);
  assert.ok(hawkYaw.yawVelocity > 0.45);
  // Active counter-pedal arrests the rotation much faster than neutral coasting.
  assert.ok(h125Counter.yawVelocity < h125Yaw.yawVelocity * 0.5);
  // Black Hawk retains a higher share of its angular rate than the lighter H125.
  assert.ok(hawkYaw.yawVelocity / hawkProfile.yawRate > h125Yaw.yawVelocity / profile.yawRate);

  for (let i = 0; i < 120; i++) {
    stepFlight(h125Yaw, neutralControls(), 1 / 60, profile, [], open, map.ground, envelope);
    stepFlight(hawkYaw, neutralControls(), 1 / 60, hawkProfile, [], open, map.ground, hawkEnvelope);
  }
  assert.equal(h125Yaw.yawVelocity, 0);
  assert.equal(hawkYaw.yawVelocity, 0);

  // Neutral stick coasts smoothly while opposite stick flares nose-up and stops sooner.
  const coast = initialState({ x: 0, z: 0 }, 0, map.ground, envelope);
  coast.mode = 'flying';
  coast.y = 50;
  for (let i = 0; i < 60; i++)
    stepFlight(
      coast,
      { ...neutralControls(), forward: 1 },
      1 / 60,
      profile,
      [],
      open,
      map.ground,
      envelope,
    );
  assert.ok(coast.pitch < -0.1, 'accelerating forward should pitch nose down');
  const flare = { ...coast };
  const startZ = coast.z;
  for (let i = 0; i < 30; i++) {
    stepFlight(coast, neutralControls(), 1 / 60, profile, [], open, map.ground, envelope);
    stepFlight(
      flare,
      { ...neutralControls(), forward: -1 },
      1 / 60,
      profile,
      [],
      open,
      map.ground,
      envelope,
    );
  }
  assert.ok(flare.pitch > 0.1, 'active braking should flare the helicopter nose up');
  assert.ok(Math.abs(coast.vz) > Math.abs(flare.vz));
  for (let i = 0; i < 420; i++)
    stepFlight(coast, neutralControls(), 1 / 60, profile, [], open, map.ground, envelope);
  assert.equal(coast.vz, 0);
  assert.ok(startZ - coast.z > 20, 'neutral release should glide before hovering');

  // Releasing vertical climb coasts gently rather than stopping immediately.
  const climb = initialState({ x: 0, z: 0 }, 0, map.ground, hawkEnvelope);
  climb.mode = 'flying';
  climb.y = 40;
  climb.vy = hawkProfile.climbRate;
  for (let i = 0; i < 30; i++)
    stepFlight(climb, neutralControls(), 1 / 60, hawkProfile, [], open, map.ground, hawkEnvelope);
  assert.ok(climb.vy > 2);
  for (let i = 0; i < 240; i++)
    stepFlight(climb, neutralControls(), 1 / 60, hawkProfile, [], open, map.ground, hawkEnvelope);
  assert.equal(climb.vy, 0);
});

test('sun shadow frustum keeps the aircraft and its ground shadow centered across altitudes and slopes', () => {
  const valleyGround = (x: number) => (x > 60 ? 20 : 70);
  for (const [x, y, z, ground] of [
    [0, 2, 0, () => 0],
    [150, 120, -80, () => 0],
    [-40, 300, 210, () => 0],
    [20, 150, 0, valleyGround],
  ] as [number, number, number, (x: number, z: number) => number][]) {
    const frame = sunShadowFrame(x, y, z, ground);
    const sunPos = new THREE.Vector3(...frame.position);
    const target = new THREE.Vector3(...frame.target);
    const dir = sunPos.clone().sub(target).normalize();
    const expected = new THREE.Vector3(-60, 100, 45).normalize();
    assert.ok(dir.distanceTo(expected) < 1e-6);

    const forward = dir.clone().negate();
    const toAircraft = new THREE.Vector3(x, y, z).sub(sunPos);
    const aircraftDepth = toAircraft.dot(forward);
    const aircraftOffset = toAircraft.clone().addScaledVector(forward, -aircraftDepth).length();
    assert.ok(aircraftDepth > 1 && aircraftDepth < frame.far);
    assert.ok(aircraftOffset < 1e-6);

    const groundAtShadow = ground(frame.target[0], frame.target[2]);
    const drop = y - groundAtShadow;
    const shadowHit = new THREE.Vector3(x + 0.6 * drop, groundAtShadow, z - 0.45 * drop);
    const toShadow = shadowHit.sub(sunPos);
    const shadowDepth = toShadow.dot(forward);
    const shadowOffset = toShadow.clone().addScaledVector(forward, -shadowDepth).length();
    assert.ok(shadowDepth > aircraftDepth && shadowDepth < frame.far);
    assert.ok(shadowOffset < 1e-6);
  }
});
