import { Euler, Quaternion, Vector3, MathUtils } from 'three';
import type { Controls } from '../../shared/protocol';
import type { DroneState, FlightProfile } from './simulation';

const GRAVITY = 9.81;
const AIR_DRAG = 0.28;
const PITCH_ROLL_RATE = MathUtils.degToRad(240);
const euler = new Euler(0, 0, 0, 'YXZ');
const attitude = new Quaternion();
const previousAttitude = new Quaternion();
const delta = new Quaternion();
const axis = new Vector3();
const up = new Vector3();

function readAttitude(state: DroneState, target: Quaternion): Quaternion {
  return target.setFromEuler(euler.set(state.pitch, -state.heading, state.bank));
}

function writeAttitude(state: DroneState, rotation: Quaternion): void {
  euler.setFromQuaternion(rotation);
  state.pitch = euler.x;
  state.heading = MathUtils.euclideanModulo(-euler.y, Math.PI * 2);
  state.bank = euler.z;
}

export function interpolateFpvAttitude(
  target: DroneState,
  previous: DroneState,
  current: DroneState,
  alpha: number,
): void {
  readAttitude(previous, previousAttitude);
  readAttitude(current, attitude);
  writeAttitude(target, previousAttitude.slerp(attitude, alpha));
}

// Returns the vertical component of the thrust axis for rotor clearance.
export function stepFpvMotion(
  state: DroneState,
  input: Controls,
  profile: FlightProfile,
  dt: number,
): number {
  state.yawVelocity = input.yaw * profile.yawRate;
  readAttitude(state, attitude);
  axis.set(-input.forward * PITCH_ROLL_RATE, -state.yawVelocity, -input.right * PITCH_ROLL_RATE);
  const rate = axis.length();
  if (rate > 0) {
    delta.setFromAxisAngle(axis.divideScalar(rate), rate * dt);
    attitude.multiply(delta).normalize();
    writeAttitude(state, attitude);
  }

  // Center is trimmed to hover thrust when level. Below center, thrust can
  // reach zero. Above center, the preset controls how much extra lift is available.
  const throttleRange = input.climb < 0 ? GRAVITY : profile.acceleration;
  const thrust = GRAVITY + input.climb * throttleRange;
  up.set(0, 1, 0).applyQuaternion(attitude);
  const drag = Math.exp(-AIR_DRAG * dt);
  state.vx = state.vx * drag + up.x * thrust * dt;
  state.vz = state.vz * drag + up.z * thrust * dt;
  state.vy = MathUtils.clamp(
    state.vy * drag + (up.y * thrust - GRAVITY) * dt,
    -profile.descentRate,
    profile.climbRate,
  );
  const speed = Math.hypot(state.vx, state.vz);
  if (speed > profile.speed) {
    state.vx *= profile.speed / speed;
    state.vz *= profile.speed / speed;
  }
  return up.y;
}
