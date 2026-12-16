import assert from 'node:assert/strict';
import { test } from 'node:test';
import { neutralControls, type Controls } from '../shared/protocol';
import { FPV_CAMERA_ANGLE } from '../src/flight/aircraft';
import { DRONE_PRESETS } from '../src/flight/profiles';
import {
  aircraftEnvelope,
  initialState,
  land,
  stepFlight,
  takeoff,
  type DroneState,
} from '../src/flight/simulation';
import { stickInput } from '../src/flight/stick-modes';
import { FLAT_GROUND } from '../src/maps/terrain';

const envelope = aircraftEnvelope('fpv');
const profile = DRONE_PRESETS.find((preset) => preset.id === 'fpv')!.profile;
const step = (state: DroneState, frames: number, input: Partial<Controls> = {}) => {
  const controls = { ...neutralControls(), ...input };
  for (let i = 0; i < frames; i++)
    stepFlight(state, controls, 1 / 60, profile, [], undefined, FLAT_GROUND, envelope);
};
const airborne = (): DroneState => ({
  ...initialState({ x: 0, z: 0 }, 0, FLAT_GROUND, envelope),
  y: 30,
  mode: 'flying',
});

test('Mode 2 sticks command throttle, yaw and attitude rates in FPV', () => {
  const state = airborne();
  step(state, 30);
  assert.equal(state.y, 30);
  step(state, 10, stickInput('2', 'right', 0, 1));
  assert.ok(state.pitch < -0.6);
  const pitch = state.pitch;
  const forwardSpeed = -state.vz;
  step(state, 30);
  assert.equal(state.pitch, pitch);
  assert.ok(-state.vz > forwardSpeed + 2);
  assert.ok(state.vy < 0);
  step(state, 10, stickInput('2', 'right', 0, -1));
  assert.ok(Math.abs(state.pitch) < 1e-6);
  step(state, 10, stickInput('2', 'left', 1, 1));
  assert.ok(state.heading > 0.5);
  assert.ok(state.vy > 0);
  step(state, 30, stickInput('2', 'left', 0, -1));
  assert.ok(state.vy < 0);
});

test('FPV roll can go fully inverted and return to level', () => {
  const state = airborne();
  step(state, 45, { right: 1 });
  assert.ok(Math.abs(state.bank) > 3.13);
  step(state, 45, { right: 1 });
  assert.ok(Math.abs(state.bank) < 1e-6);
  assert.ok(state.y < 30);
});

test('FPV keeps fixed camera tilt through automatic takeoff and landing', () => {
  const state = initialState(undefined, undefined, FLAT_GROUND, envelope);
  assert.ok(takeoff(state));
  step(state, 200, { gimbal: -1 });
  assert.equal(state.mode, 'flying');
  assert.equal(state.y, envelope.restHeight + 3);
  step(state, 5, { right: 1 });
  assert.ok(land(state));
  step(state, 300, { gimbal: -1, climb: 1, forward: 1 });
  assert.equal(state.mode, 'grounded');
  assert.equal(state.y, envelope.restHeight);
  assert.equal(state.bank, 0);
  assert.equal(state.gimbal, FPV_CAMERA_ANGLE);
});
