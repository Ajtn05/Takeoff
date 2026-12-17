import { Euler, Quaternion, Vector3, MathUtils } from 'three';
import type { Controls } from '../../shared/protocol';
import { QUADS } from './aircraft';
import type { DroneState, FlightProfile } from './simulation';

const GRAVITY = 9.81;
const ROTOR_RADIUS = QUADS.fpv.rotorDiameter / 2;
const ROTOR_HEIGHT = 0.014;
const IDLE_RPM_RATIO = 0.255;
const CENTER_RATE = MathUtils.degToRad(120);
const MAX_RATE = MathUtils.degToRad(600);
const YAW_CENTER_RATE = MathUtils.degToRad(100);

// Scratch values stay out of the shallow-copied flight snapshots.
const euler = new Euler(0, 0, 0, 'YXZ');
const attitude = new Quaternion();
const previousAttitude = new Quaternion();
const normalized = new Quaternion();
const delta = new Quaternion();
const axis = new Vector3();
const forward = new Vector3();
const up = new Vector3();
const bodyVelocity = new Vector3();
const acceleration = new Vector3();

export function readFpvAttitude(state: DroneState, target: Quaternion): Quaternion {
  const { fpvQx: x, fpvQy: y, fpvQz: z, fpvQw: w } = state;
  if (
    typeof x === 'number' &&
    typeof y === 'number' &&
    typeof z === 'number' &&
    typeof w === 'number'
  ) {
    const norm = Math.hypot(x, y, z, w);
    if (Number.isFinite(norm) && norm > 0)
      return target.set(x / norm, y / norm, z / norm, w / norm);
  }
  return target.setFromEuler(euler.set(state.pitch, -state.heading, state.bank));
}

export function setFpvAttitude(state: DroneState, rotation: Quaternion): void {
  normalized.copy(rotation).normalize();
  state.fpvQx = normalized.x;
  state.fpvQy = normalized.y;
  state.fpvQz = normalized.z;
  state.fpvQw = normalized.w;
  euler.setFromQuaternion(normalized);
  state.pitch = euler.x;
  state.bank = euler.z;
  forward.set(0, 0, -1).applyQuaternion(normalized);
  if (Math.hypot(forward.x, forward.z) >= 1e-4)
    state.heading = MathUtils.euclideanModulo(Math.atan2(forward.x, -forward.z), 2 * Math.PI);
}

export function syncFpvLevelAttitude(state: DroneState): void {
  state.fpvQx = state.fpvQz = state.pitch = state.bank = 0;
  state.fpvQy = -Math.sin(state.heading / 2);
  state.fpvQw = Math.cos(state.heading / 2);
}

export function levelFpvAttitude(
  state: DroneState,
  maxRate: number,
  dt: number,
  targetHeading = state.heading,
): number {
  readFpvAttitude(state, attitude);
  delta.set(0, -Math.sin(targetHeading / 2), 0, Math.cos(targetHeading / 2));
  attitude.rotateTowards(delta, maxRate * dt);
  setFpvAttitude(state, attitude);
  return up.set(0, 1, 0).applyQuaternion(attitude).y;
}

export function resetFpvDynamics(state: DroneState, motor = 0): void {
  state.fpvPitchRate = state.fpvRollRate = state.yawVelocity = state.fpvWashPhase = 0;
  state.fpvMotor = motor;
}

export function interpolateFpvAttitude(
  target: DroneState,
  previous: DroneState,
  current: DroneState,
  alpha: number,
): void {
  readFpvAttitude(previous, previousAttitude);
  readFpvAttitude(current, attitude);
  setFpvAttitude(target, previousAttitude.slerp(attitude, alpha));
}

// Betaflight Actual rates, in radians per second.
export function fpvTargetRate(
  stick: number,
  centerRate: number,
  maxRate: number,
  expo: number,
): number {
  return (
    centerRate * stick +
    (maxRate - centerRate) * Math.abs(stick) * ((1 - expo) * stick + expo * stick ** 5)
  );
}

const tiltRate = (stick: number) => fpvTargetRate(stick, CENTER_RATE, MAX_RATE, 0.55);
const yawRate = (stick: number, max: number) =>
  fpvTargetRate(stick, Math.min(YAW_CENTER_RATE, max), max, 0.4);

export function fpvMaxCommandRate(input: Controls, profile: FlightProfile): number {
  return Math.hypot(
    tiltRate(input.forward),
    tiltRate(input.right),
    yawRate(input.yaw, profile.yawRate),
  );
}

const pitch = { rate: 0, angle: 0 };
const roll = { rate: 0, angle: 0 };
const yaw = { rate: 0, angle: 0 };

// Integrate the first-order rate response analytically, except while torque limited.
function trackRate(
  result: typeof pitch,
  current: number,
  target: number,
  tau: number,
  maxAccel: number,
  dt: number,
): void {
  const decay = Math.exp(-dt / tau);
  result.rate = target + (current - target) * decay;
  if (Math.abs(result.rate - current) > maxAccel * dt) {
    result.rate = current + Math.sign(target - current) * maxAccel * dt;
    result.angle = 0.5 * (current + result.rate) * dt;
  } else {
    result.angle = target * dt + (current - target) * tau * (1 - decay);
  }
}

function rotateBody(
  state: DroneState,
  input: Controls,
  profile: FlightProfile,
  motor: number,
  dt: number,
): void {
  const authority = 0.6 + 0.4 * Math.min(1, motor);
  trackRate(pitch, state.fpvPitchRate ?? 0, tiltRate(input.forward), 0.03 / authority, 550, dt);
  trackRate(roll, state.fpvRollRate ?? 0, tiltRate(input.right), 0.026 / authority, 650, dt);
  trackRate(yaw, state.yawVelocity, yawRate(input.yaw, profile.yawRate), 0.05 / authority, 65, dt);
  state.fpvPitchRate = pitch.rate;
  state.fpvRollRate = roll.rate;
  state.yawVelocity = yaw.rate;
  readFpvAttitude(state, attitude);
  axis.set(-pitch.angle, -yaw.angle, -roll.angle);
  const angle = axis.length();
  if (angle > 0) {
    delta.setFromAxisAngle(axis.divideScalar(angle), angle);
    attitude.multiply(delta).normalize();
    setFpvAttitude(state, attitude);
  }
  up.set(0, 1, 0).applyQuaternion(attitude);
}

function motorCommand(climb: number, maxAccel: number): number {
  const max = Math.sqrt(1 + maxAccel / GRAVITY);
  // Match the slope on either side of the hover trim.
  const slope = Math.min(1 - IDLE_RPM_RATIO, max - 1);
  const u = MathUtils.clamp(climb, -1, 1);
  const curvature = u < 0 ? slope - 1 + IDLE_RPM_RATIO : max - 1 - slope;
  return 1 + slope * u + curvature * u * u;
}

function thrustAcceleration(
  state: DroneState,
  motor: number,
  groundHeight: number,
  dt: number,
): number {
  const { x, y, z } = bodyVelocity;
  const advance = MathUtils.clamp(y / Math.max(1e-3, 20.1 * motor), 0, 1);
  const inflow = 1 - 0.45 * advance - 0.55 * advance * advance;
  const height = Math.max(0.5 * ROTOR_RADIUS, state.y - groundHeight + ROTOR_HEIGHT * up.y);
  const boost = 1 / (1 - (ROTOR_RADIUS / (4 * height)) ** 2) - 1;
  const upright = Math.max(0, up.y);
  const groundEffect =
    1 +
    MathUtils.clamp(boost, 0, 0.18) *
      upright ** 2 *
      (1 - MathUtils.smoothstep(height, 2 * ROTOR_RADIUS, 5 * ROTOR_RADIUS));
  let thrust = GRAVITY * motor * motor * inflow * groundEffect;

  // Descending back through the rotor wake produces a small, repeatable buffet.
  const wash =
    MathUtils.smoothstep(-y, 2, 6) *
    (1 - MathUtils.smoothstep(-y, 9, 16)) *
    (1 - MathUtils.smoothstep(Math.hypot(x, z), 2, 7)) *
    MathUtils.smoothstep(motor, 0.35, 0.9) *
    upright;
  if (wash > 0) {
    state.fpvWashPhase = (state.fpvWashPhase ?? 0) + dt;
    const phase = 2 * Math.PI * state.fpvWashPhase;
    thrust *= 1 + wash * 0.03 * (0.65 * Math.sin(13 * phase) + 0.35 * Math.sin(19 * phase));
  }
  return thrust;
}

function limitSpeed(previous: number, candidate: number, limit: number, dt: number): number {
  if (previous > limit) {
    // A newly lowered limit bleeds off momentum without an instantaneous stop.
    const reduction = Math.min((previous - limit) * (1 - Math.exp(-dt / 0.4)), 25 * dt);
    return Math.min(candidate, previous - reduction);
  }
  if (candidate <= previous) return candidate;
  const gain = 1 - MathUtils.smoothstep(previous, 0.9 * limit, limit);
  return Math.min(limit, previous + (candidate - previous) * gain);
}

// Returns the vertical component of the thrust axis for rotor clearance.
export function stepFpvMotion(
  state: DroneState,
  input: Controls,
  profile: FlightProfile,
  dt: number,
  groundHeight = 0,
): number {
  const initial = state.fpvMotor === undefined || state.fpvMotor <= 0 ? 1 : state.fpvMotor;
  rotateBody(state, input, profile, initial, dt);
  const command = motorCommand(input.climb, profile.acceleration);
  const tau = command >= initial ? 0.035 : 0.025;
  state.fpvMotor = command + (initial - command) * Math.exp(-dt / tau);
  const motor = 0.5 * (initial + state.fpvMotor);

  bodyVelocity.set(state.vx, state.vy, state.vz).applyQuaternion(delta.copy(attitude).invert());
  const thrust = thrustAcceleration(state, motor, groundHeight, dt);
  const { x, y, z } = bodyVelocity;
  const speed = Math.hypot(x, y, z);
  // The frame presents more area vertically. Spinning rotors add in-plane drag.
  acceleration
    .set(
      -(speed * 0.008 + 0.1764 * motor) * x,
      thrust - speed * 0.014 * y,
      -(speed * 0.006 + 0.1764 * motor) * z,
    )
    .applyQuaternion(attitude);
  const horizontal = Math.hypot(state.vx, state.vz);
  state.vx += acceleration.x * dt;
  state.vz += acceleration.z * dt;
  const candidate = Math.hypot(state.vx, state.vz);
  if (candidate > 0) {
    const scale = limitSpeed(horizontal, candidate, profile.speed, dt) / candidate;
    state.vx *= scale;
    state.vz *= scale;
  }
  const vertical = state.vy + (acceleration.y - GRAVITY) * dt;
  const direction = Math.sign(vertical);
  const limit = vertical >= 0 ? profile.climbRate : profile.descentRate;
  state.vy =
    direction * limitSpeed(Math.max(0, direction * state.vy), Math.abs(vertical), limit, dt);
  return up.y;
}
