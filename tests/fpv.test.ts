import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { neutralControls, type Controls } from '../shared/protocol';
import { FPV_CAMERA_ANGLE } from '../src/flight/aircraft';
import {
  fpvTargetRate,
  interpolateFpvAttitude,
  readFpvAttitude,
  setFpvAttitude,
  stepFpvMotion,
} from '../src/flight/fpv';
import { DRONE_PRESETS } from '../src/flight/profiles';
import {
  aircraftEnvelope,
  initialState,
  land,
  stepFlight,
  takeoff,
  type DroneState,
  type FlightProfile,
} from '../src/flight/simulation';
import { stickInput } from '../src/flight/stick-modes';
import { FLAT_GROUND } from '../src/maps/terrain';

const envelope = aircraftEnvelope('fpv');
const profile = DRONE_PRESETS.find((preset) => preset.id === 'fpv')!.profile;
const dt = 1 / 240;
const close = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const rotation = (pitch = 0, heading = 0, bank = 0) =>
  new Quaternion().setFromEuler(new Euler(pitch, -heading, bank, 'YXZ'));
const attitude = (state: DroneState) => readFpvAttitude(state, new Quaternion());
const up = (state: DroneState) => new Vector3(0, 1, 0).applyQuaternion(attitude(state));
const forward = (state: DroneState) => new Vector3(0, 0, -1).applyQuaternion(attitude(state));
const step = (
  state: DroneState,
  frames: number,
  input: Partial<Controls> = {},
  hz = 60,
  settings: FlightProfile = profile,
) => {
  const controls = { ...neutralControls(), ...input };
  for (let i = 0; i < frames; i++)
    stepFlight(state, controls, 1 / hz, settings, [], undefined, FLAT_GROUND, envelope);
};
const airborne = (heading = 0): DroneState => ({
  ...initialState({ x: 0, z: 0 }, heading, FLAT_GROUND, envelope),
  y: 30,
  mode: 'flying',
});

test('level hover is stationary at any heading for ten seconds with no wash', () => {
  for (const heading of [0, 0.73, Math.PI / 2, Math.PI, 6.28]) {
    const state = airborne(heading);
    const expected = { ...state, fpvMotor: 1 };
    step(state, 600);
    assert.deepEqual(state, expected);
  }
});

test('Actual rates have a soft center, odd symmetry and full stick authority', () => {
  const rate = (x: number) => fpvTargetRate(x, 120, 600, 0.55);
  assert.equal(rate(0), 0);
  close(rate(1e-7) / 1e-7, 120, 0.001);
  for (const x of [0.25, 0.5, 0.75, 1]) {
    assert.equal(rate(-x), -rate(x));
    assert.ok(rate(x) > rate(x - 0.25));
  }
  close(rate(0.5), 118.125);
  close(rate(0.75), 258.5, 0.1);
  close(rate(1), 600);
});

test('Mode 2 pitch ramps up, coasts on release, holds tilt and responds to counter-stick', () => {
  const state = airborne();
  const down = stickInput('2', 'right', 0, 1);
  const max = MathUtils.degToRad(600);
  step(state, 1, down);
  close(state.fpvPitchRate!, max * (1 - Math.exp(-1 / 60 / 0.03)));
  step(state, 5, down);
  assert.ok(state.fpvPitchRate! > 0.95 * max);
  const pitch = state.pitch;
  assert.ok(pitch < -0.7);
  const reverse = { ...state };
  step(state, 2);
  step(reverse, 2, stickInput('2', 'right', 0, -1));
  assert.ok(state.fpvPitchRate! > 0 && reverse.fpvPitchRate! < 0);
  assert.ok(state.pitch < pitch && reverse.pitch > state.pitch);
  step(state, 35);
  close(state.fpvPitchRate!, 0, 1e-7);
  close(state.pitch, -max * 0.1, 1e-7);
  const held = attitude(state);
  const speed = -state.vz;
  step(state, 30);
  close(attitude(state).angleTo(held), 0, 1e-7);
  assert.ok(-state.vz > speed + 2 && state.vy < 0);
});

test('Mode 2 yaw respects its acceleration ceiling and profile maximum', () => {
  const state = airborne();
  const turn = stickInput('2', 'left', 1, 1);
  step(state, 1, turn);
  close(state.yawVelocity, 65 / 60);
  close(state.heading, (0.5 * 65) / 60 ** 2);
  step(state, 29, turn);
  close(state.yawVelocity, profile.yawRate, 0.002);
  assert.ok(state.heading > 2 && state.vy > 0);
  const idle = stickInput('2', 'left', 0, -1);
  const peakClimb = state.vy;
  step(state, 30, idle);
  assert.ok(state.vy > 0 && state.vy < peakClimb);
  step(state, 90, idle);
  assert.ok(state.vy < 0);
});

test('airmode retains pitch and roll control with the motors at armed idle', () => {
  const state = airborne();
  step(state, 30, { climb: -1 });
  close(state.fpvMotor!, 0.255, 1e-7);
  const before = state.vy;
  step(state, 1, { climb: -1 });
  assert.ok(state.vy > before - 9.81 / 60);
  step(state, 6, { climb: -1, right: 1, forward: 1 });
  assert.ok(state.fpvPitchRate! > 9 && state.fpvRollRate! > 9);
  assert.ok(up(state).y < 0.7);
  close(state.fpvMotor!, 0.255, 1e-7);
});

test('pitch loops pass both verticals and inversion continuously, and rolls complete 360 degrees', () => {
  for (const input of [{ forward: 1 }, { right: 1 }]) {
    const state = airborne(0.8);
    const initial = attitude(state);
    let previous = initial;
    let minUp = 1;
    let minNose = 1;
    let maxNose = -1;
    for (let frame = 0; frame < 240; frame++) {
      step(state, 1, frame < 144 ? input : {}, 240);
      const q = attitude(state);
      close(Math.hypot(state.fpvQx!, state.fpvQy!, state.fpvQz!, state.fpvQw!), 1);
      assert.ok(previous.angleTo(q) < MathUtils.degToRad(2.51));
      previous = q;
      minUp = Math.min(minUp, up(state).y);
      minNose = Math.min(minNose, forward(state).y);
      maxNose = Math.max(maxNose, forward(state).y);
    }
    assert.ok(minUp < -0.999);
    if (input.forward) assert.ok(minNose < -0.999 && maxNose > 0.999);
    close(attitude(state).angleTo(initial), 0, 1e-5);
    assert.ok(state.y < 30);
  }
});

test('a Split-S reverses heading and compound rates rotate around body axes', () => {
  const state = airborne();
  step(state, 18, { right: 1 });
  step(state, 24);
  close(up(state).y, -1, 1e-6);
  step(state, 18, { forward: -1 });
  step(state, 24);
  close(up(state).y, 1, 1e-6);
  close(state.heading, Math.PI, 1e-5);
  assert.ok(state.y < 30);
  const input = { ...neutralControls(), forward: 1, right: -1, yaw: 1 };
  step(state, 30, input);
  const before = attitude(state);
  const omega = new Vector3(-state.fpvPitchRate!, -state.yawVelocity, -state.fpvRollRate!);
  const angle = omega.length() * dt;
  const expected = before.multiply(new Quaternion().setFromAxisAngle(omega.normalize(), angle));
  step(state, 1, input, 240);
  close(attitude(state).angleTo(expected), 0, 1e-5);
  assert.equal(state.mode, 'flying');
});

test('vertical attitudes retain heading and SLERP uses immutable quaternion snapshots', () => {
  for (const sign of [-1, 1]) {
    const vertical = (sign * Math.PI) / 2;
    const previous = airborne(1.2);
    setFpvAttitude(previous, rotation(vertical, 2, 0.5));
    assert.equal(previous.heading, 1.2);
    const current = { ...previous };
    setFpvAttitude(current, rotation(vertical + 0.02, 2, 0.5));
    const target = { ...current };
    const snapshots = [{ ...previous }, { ...current }];
    interpolateFpvAttitude(target, previous, current, 0.25);
    close(attitude(target).angleTo(rotation(vertical + 0.005, 2, 0.5)), 0, 1e-7);
    assert.deepEqual([previous, current], snapshots);
  }
});

test('missing or invalid quaternion data falls back to YXZ telemetry', () => {
  const state = { ...initialState(), pitch: 0.2, heading: 1.1, bank: -0.4 };
  const expected = rotation(state.pitch, state.heading, state.bank);
  for (const w of [undefined, 0, NaN, Infinity]) {
    const q = attitude({ ...state, fpvQx: 0, fpvQy: 0, fpvQz: 0, fpvQw: w });
    close(q.angleTo(expected), 0, 1e-7);
  }
  close(attitude({ ...state, fpvQx: 0, fpvQy: 0, fpvQz: 0, fpvQw: 2 }).w, 1);
});

test('motor spool lags throttle changes, with faster spin-down and midpoint thrust', () => {
  const state = airborne();
  delete state.fpvMotor;
  const max = Math.sqrt(1 + profile.acceleration / 9.81);
  step(state, 1, { climb: 1 }, 240);
  const first = max + (1 - max) * Math.exp(-dt / 0.035);
  close(state.fpvMotor!, first);
  close(state.vy, 9.81 * (((1 + first) / 2) ** 2 - 1) * dt);
  step(state, 30, { climb: 1 });
  close(state.fpvMotor!, max, 1e-5);
  const peak = state.fpvMotor!;
  step(state, 1, { climb: -1 }, 240);
  close(state.fpvMotor!, 0.255 + (peak - 0.255) * Math.exp(-dt / 0.025));
});

test('axial inflow reduces available thrust in a fast climb after accounting for drag', () => {
  const thrust = (vy: number) => {
    const state = { ...airborne(), vy };
    stepFpvMotion(state, neutralControls(), profile, dt);
    return (state.vy - vy) / dt + 9.81 + 0.014 * vy * vy;
  };
  close(thrust(0), 9.81);
  assert.ok(thrust(10) > 0 && thrust(10) < 0.8 * thrust(0));
  close(thrust(20.1), 0);
});

test('ground effect follows local terrain, fades out by five radii and vanishes inverted', () => {
  const lift = (height: number, inverted = false) => {
    const state = { ...airborne(), y: 12 + height };
    if (inverted) setFpvAttitude(state, rotation(0, 0, Math.PI));
    stepFlight(state, neutralControls(), dt, profile, [], undefined, () => 12, envelope);
    return state.vy;
  };
  assert.ok(lift(0.08) > lift(0.18) && lift(0.18) > 0);
  assert.equal(lift(0.32), 0);
  assert.equal(lift(0.08, true), lift(10, true));
});

test('body drag depends on exposed area and rotor-plane drag increases with power', () => {
  const flat = { ...airborne(), vy: -30, fpvMotor: 0.255 };
  const dive = { ...flat };
  setFpvAttitude(dive, rotation(-Math.PI / 2));
  step(flat, 6, { climb: -1 });
  step(dive, 6, { climb: -1 });
  assert.ok(flat.vy > dive.vy + 0.5);
  const idle = { ...airborne(), vx: 15, vz: 15, fpvMotor: 0.255 };
  const powered = { ...idle, fpvMotor: 1 };
  step(idle, 6, { climb: -1 });
  step(powered, 6);
  assert.ok(powered.vx < idle.vx && powered.vz < idle.vz);
  assert.ok(powered.vx < powered.vz);
  step(powered, 18, { right: 1, climb: -1 });
  assert.ok(powered.vx > 12 && powered.vz > 12);
});

test('propwash is a small deterministic disturbance confined to powered upright descents', () => {
  const sample = (vy: number, vx = 0, idle = false, inverted = false) => {
    const state = { ...airborne(), vy, vx, fpvMotor: idle ? 0.255 : 1 };
    if (inverted) setFpvAttitude(state, rotation(0, 0, Math.PI));
    stepFpvMotion(state, { ...neutralControls(), climb: idle ? -1 : 0 }, profile, dt);
    return state;
  };
  const descent = sample(-7);
  assert.deepEqual(descent, sample(-7));
  assert.equal(descent.fpvWashPhase, dt);
  const buffet = (descent.vy + 7) / dt - 0.014 * 7 ** 2;
  assert.ok(buffet > 0 && buffet < 0.03 * 9.81);
  for (const state of [
    sample(0),
    sample(-1),
    sample(-17),
    sample(-7, 8),
    sample(-7, 0, true),
    sample(7, 0, false, true),
  ])
    assert.equal(state.fpvWashPhase, 0);
});

test('a 40 m/s dive hits a 1 mm slab and contact freezes orientation and stops motors', () => {
  const state = { ...airborne(), vy: -40, fpvWashPhase: 1 };
  setFpvAttitude(state, rotation(0, 0.9, Math.PI));
  const input = { ...neutralControls(), forward: 0.3, right: -0.3, yaw: 0.5 };
  stepFlight(
    state,
    input,
    0.05,
    profile,
    [{ name: 'slab', min: [-1, 29.01, -1], max: [1, 29.011, 1] }],
    undefined,
    FLAT_GROUND,
    envelope,
  );
  assert.equal(state.mode, 'collided');
  assert.equal(state.collision, 'slab');
  assert.ok(state.y > 29.011 && state.y < 29.1 && up(state).y < -0.99);
  for (const value of [
    state.vx,
    state.vy,
    state.vz,
    state.fpvPitchRate,
    state.fpvRollRate,
    state.yawVelocity,
    state.fpvMotor,
    state.fpvWashPhase,
  ])
    assert.equal(value, 0);
  const impact = { ...state };
  step(state, 60, input);
  assert.deepEqual(state, impact);
});

test('tilted rotors reach terrain and overhead obstacles while leveling for landing', () => {
  const state = { ...airborne(), y: 0.12 };
  setFpvAttitude(state, rotation(0, 0, Math.PI / 2));
  const landing = { ...state, y: 2 };
  step(state, 1);
  assert.equal(state.collision, 'ground');
  assert.ok(land(landing));
  stepFlight(
    landing,
    neutralControls(),
    1 / 60,
    profile,
    [{ name: 'beam', min: [-1, 2.12, -1], max: [1, 2.13, 1] }],
    undefined,
    FLAT_GROUND,
    envelope,
  );
  assert.equal(landing.collision, 'beam');
});

test('a new 5 m/s speed limit slows overspeed smoothly and caps acceleration from below', () => {
  const settings = { ...profile, speed: 5 };
  const fast = { ...airborne(), vx: 25 };
  setFpvAttitude(fast, rotation(0, 0, -Math.PI / 4));
  const slow = { ...fast, vx: 0 };
  step(fast, 1, { climb: 1 }, 60, settings);
  close(fast.vx, 25 - 25 / 60);
  step(fast, 120, { climb: 0.3 }, 60, settings);
  assert.ok(fast.vx > 5 && fast.vx < 5.3);
  step(slow, 60, { climb: 1 }, 60, settings);
  assert.ok(slow.vx > 4.9 && slow.vx <= 5);
});

test('asymmetric climb and descent limits ease in and preserve existing momentum', () => {
  const settings = { ...profile, climbRate: 4, descentRate: 6 };
  for (const sign of [1, -1]) {
    const state = airborne();
    step(state, 90, { climb: sign }, 60, settings);
    const limit = sign > 0 ? 4 : 6;
    assert.ok(state.vy * sign > limit - 0.1 && state.vy * sign <= limit);
    state.vy = sign * 12;
    step(state, 1, { climb: sign }, 60, settings);
    assert.ok(state.vy * sign < 12 && state.vy * sign > 11.5);
  }
});

test('compound flight converges at 30, 60 and 120 Hz', () => {
  const maneuver = (hz: number) => {
    const state = airborne(1.5);
    step(state, hz / 2, { forward: 0.25, right: 0.4, yaw: -0.6, climb: 0.85 }, hz);
    step(state, hz / 2, { forward: -0.45, right: -0.3, yaw: 0.7, climb: -0.6 }, hz);
    step(state, hz / 2, {}, hz);
    assert.equal(state.mode, 'flying');
    return state;
  };
  const reference = maneuver(120);
  for (const hz of [30, 60]) {
    const state = maneuver(hz);
    close(attitude(state).angleTo(attitude(reference)), 0, 0.002);
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const)
      close(state[key], reference[key], 0.03);
  }
});

test('automatic takeoff, inverted recovery, touchdown and relaunch preserve fixed camera tilt', () => {
  const state = initialState(undefined, 1.3, FLAT_GROUND, envelope);
  assert.ok(takeoff(state));
  step(state, 1);
  assert.ok(state.fpvMotor! > 0 && state.fpvMotor! < 1);
  step(state, 200, { gimbal: -1 });
  assert.equal(state.mode, 'flying');
  assert.equal(state.fpvMotor, 1);
  assert.equal(state.y, envelope.restHeight + 3);
  step(state, 18, { right: 1 });
  assert.ok(up(state).y < -0.95);
  const inverted = attitude(state);
  assert.ok(land(state));
  step(state, 1);
  close(inverted.angleTo(attitude(state)), (Math.PI * 3) / 60);
  assert.equal(state.fpvMotor, 0.95);
  assert.equal(state.fpvRollRate, 0);
  step(state, 30);
  close(up(state).y, 1);
  assert.equal(state.mode, 'landing');
  step(state, 300, { gimbal: -1, climb: 1, forward: 1 });
  assert.equal(state.mode, 'grounded');
  assert.equal(state.y, envelope.restHeight);
  assert.equal(state.bank, 0);
  assert.equal(state.pitch, 0);
  assert.equal(state.gimbal, FPV_CAMERA_ANGLE);
  assert.equal(state.fpvMotor, 0);
  assert.ok(takeoff(state));
  step(state, 210);
  assert.equal(state.mode, 'flying');
  close(attitude(state).angleTo(rotation(0, 1.3)), 0, 1e-7);
  assert.equal(state.fpvMotor, 1);
  assert.equal(state.vy, 0);
});

test('high-speed landing respects thin slabs, inverted ground impact and stable heading recovery', () => {
  // Fast descent after land() must not tunnel through a 1 mm slab.
  const diving = { ...airborne(), y: 30, vy: -40 };
  assert.ok(land(diving));
  stepFlight(
    diving,
    neutralControls(),
    1 / 60,
    profile,
    [{ name: 'slab', min: [-2, 29.958, -2], max: [2, 29.959, 2] }],
    undefined,
    FLAT_GROUND,
    envelope,
  );
  assert.equal(diving.collision, 'slab');

  // Inverted fast descent close to ground beneath an overhead beam must collide rather than ground.
  const lowInverted = { ...airborne(), y: 0.12, vy: -30 };
  setFpvAttitude(lowInverted, rotation(0, 0, Math.PI));
  assert.ok(land(lowInverted));
  stepFlight(
    lowInverted,
    neutralControls(),
    1 / 60,
    profile,
    [{ name: 'beam', min: [-2, 0.32, -2], max: [2, 0.4, 2] }],
    undefined,
    FLAT_GROUND,
    envelope,
  );
  assert.equal(lowInverted.mode, 'collided');

  // Automatic leveling from near-vertical pitch keeps the same recovered heading regardless of speed.
  const still = airborne(0);
  const fast = { ...airborne(0), vx: 40 };
  const nearVertical = rotation(MathUtils.degToRad(89), 0, Math.PI);
  setFpvAttitude(still, nearVertical);
  setFpvAttitude(fast, nearVertical);
  const targetHeading = still.heading;
  assert.ok(land(still));
  assert.ok(land(fast));
  step(still, 45);
  step(fast, 45);
  close(still.heading, targetHeading, 1e-6);
  close(fast.heading, targetHeading, 1e-6);

  // Corrupted non-finite body rate cannot stall subdivision count.
  const corrupted = { ...airborne(), fpvPitchRate: Infinity };
  step(corrupted, 1);
  assert.equal(corrupted.mode, 'flying');
});
