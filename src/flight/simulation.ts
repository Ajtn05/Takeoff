import { MathUtils } from 'three';
import { neutralControls, type Controls, type Telemetry } from '../../shared/protocol';
import { FLAT_GROUND, type GroundSampler } from '../maps/terrain';
import { DRONE_ENVELOPE, DRONE_RADIUS, FPV_CAMERA_ANGLE, type AircraftEnvelope } from './aircraft';
import {
  fpvMaxCommandRate,
  levelFpvAttitude,
  resetFpvDynamics,
  stepFpvMotion,
  syncFpvLevelAttitude,
} from './fpv';
export {
  DRONE_DIMENSIONS,
  DRONE_RADIUS,
  DRONE_HALF_HEIGHT,
  DRONE_ENVELOPE,
  HELICOPTER_ENVELOPE,
  aircraftEnvelope,
  type AircraftEnvelope,
  type AircraftType,
  type FlightMomentum,
} from './aircraft';

export interface FlightProfile {
  speed: number;
  climbRate: number;
  descentRate: number;
  yawRate: number;
  acceleration: number;
  braking: number;
  gimbalRate: number;
  gimbalMin: number;
  gimbalMax: number;
  fov: number;
}
export const GENERIC_PROFILE: FlightProfile = {
  speed: 20,
  climbRate: 5,
  descentRate: 5,
  yawRate: Math.PI / 2,
  acceleration: 5,
  braking: 8,
  gimbalRate: 35,
  gimbalMin: -90,
  gimbalMax: 20,
  fov: 64,
};
export type MapPoint = [number, number];
export interface Obstacle {
  moving?: boolean;
  name: string;
  min: [number, number, number];
  max: [number, number, number];
  footprint?: MapPoint[];
  topAt?: GroundSampler;
  intersects?: (x: number, y: number, z: number, radius: number, halfHeight: number) => boolean;
}
export interface FlightBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceiling: number;
  footprint?: MapPoint[];
}
export const FLIGHT_CEILING = 300;
export const TAKEOFF_HEIGHT = 3;
export const PRACTICE_BOUNDS: FlightBounds = {
  minX: -120,
  maxX: 120,
  minZ: -120,
  maxZ: 120,
  ceiling: FLIGHT_CEILING,
};
export const OBSTACLES: Obstacle[] = [
  { name: 'studio building', min: [-19, 0, -19], max: [-9, 7, -7] },
  { name: 'photo sculpture', min: [-1.3, 0, -14.3], max: [1.3, 5.3, -11.7] },
  ...[
    [12, -15],
    [17, -5],
    [-16, 8],
    [11, 16],
    [-5, -25],
  ].map(([x, z], i) => ({
    name: `tree ${i + 1}`,
    min: [x - 2, 0, z - 2] as [number, number, number],
    max: [x + 2, 8, z + 2] as [number, number, number],
  })),
  { name: 'west pavilion', min: [-83, 0, -62], max: [-57, 12, -44] },
  { name: 'east studio', min: [52, 0, -75], max: [76, 9, -55] },
  { name: 'garden hall', min: [48, 0, 54], max: [68, 8, 70] },
];
export interface DroneState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  yawVelocity: number;
  gimbal: number;
  bank: number;
  pitch: number;
  mode: Telemetry['mode'];
  collision: string | null;
  takeoffY?: number;
  fpvQx?: number;
  fpvQy?: number;
  fpvQz?: number;
  fpvQw?: number;
  fpvPitchRate?: number;
  fpvRollRate?: number;
  fpvMotor?: number; // RPM relative to hover, with zero for stopped motors.
  fpvWashPhase?: number;
  fpvLevelHeading?: number;
}
export const PAD = { x: 0, z: 9 };
export const GROUND_HEIGHT = DRONE_ENVELOPE.restHeight;
export const initialState = (
  pad = PAD,
  heading = 0,
  ground: GroundSampler = FLAT_GROUND,
  envelope = DRONE_ENVELOPE,
): DroneState => {
  const state: DroneState = {
    x: pad.x,
    y: ground(pad.x, pad.z) + envelope.restHeight,
    z: pad.z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    yawVelocity: 0,
    gimbal: envelope.fpv ? FPV_CAMERA_ANGLE : -12,
    bank: 0,
    pitch: 0,
    mode: 'grounded',
    collision: null,
  };
  if (envelope.fpv) {
    syncFpvLevelAttitude(state);
    resetFpvDynamics(state);
  }
  return state;
};
const approach = (value: number, target: number, amount: number) =>
  value + Math.max(-amount, Math.min(amount, target - value));
function inertialApproach(
  value: number,
  target: number,
  accel: number,
  damping: number,
  settle: number,
  dt: number,
): number {
  const diff = Math.abs(target - value);
  if (diff === 0) return value;
  const coasting =
    target === 0 || (Math.sign(target) === Math.sign(value) && Math.abs(target) < Math.abs(value));
  const reversing = target * value < 0;
  const minRate = Math.min(settle, accel);
  const rate = coasting
    ? Math.min(accel, damping * diff + minRate)
    : reversing
      ? accel + damping * Math.abs(value)
      : Math.min(accel, damping * diff + Math.min(settle * 2, accel));
  return approach(value, target, rate * dt);
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export function headingVelocity(forward: number, right: number, heading: number): [number, number] {
  // Heading 0 faces -Z. Positive yaw turns clockwise when viewed from above.
  return [
    Math.sin(heading) * forward + Math.cos(heading) * right,
    -Math.cos(heading) * forward + Math.sin(heading) * right,
  ];
}
export function takeoff(s: DroneState): boolean {
  if (s.mode !== 'grounded') return false;
  if (s.fpvQw !== undefined) {
    resetFpvDynamics(s);
    syncFpvLevelAttitude(s);
    delete s.fpvLevelHeading;
  }
  s.takeoffY = s.y + TAKEOFF_HEIGHT;
  s.mode = 'taking-off';
  return true;
}
export function land(s: DroneState): boolean {
  if (s.mode !== 'flying') return false;
  if (s.fpvQw !== undefined) {
    resetFpvDynamics(s, 0.95);
    s.fpvLevelHeading = s.heading;
  }
  s.mode = 'landing';
  return true;
}
const NEUTRAL_CONTROLS: Controls = Object.freeze(neutralControls());
const SPATIAL_THRESHOLD = 32;
const SPATIAL_CELL_SIZE = 28;
interface ObstacleGrid {
  length: number;
  minX: number;
  minZ: number;
  cols: number;
  rows: number;
  invCell: number;
  cells: (number[] | undefined)[];
  large: number[];
  stamps: Uint32Array;
  stamp: number;
}
const obstacleGrids = new WeakMap<Obstacle[], ObstacleGrid | null>();

function buildObstacleGrid(obstacles: Obstacle[]): ObstacleGrid | null {
  const n = obstacles.length;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const maxSpan = SPATIAL_CELL_SIZE * 16;
  for (let i = 0; i < n; i++) {
    const o = obstacles[i];
    const x0 = o.min[0];
    const x1 = o.max[0];
    const z0 = o.min[2];
    const z1 = o.max[2];
    if (
      o.moving ||
      !Number.isFinite(x0) ||
      !Number.isFinite(x1) ||
      !Number.isFinite(z0) ||
      !Number.isFinite(z1) ||
      x1 - x0 > maxSpan ||
      z1 - z0 > maxSpan
    )
      continue;
    if (x0 < minX) minX = x0;
    if (x1 > maxX) maxX = x1;
    if (z0 < minZ) minZ = z0;
    if (z1 > maxZ) maxZ = z1;
  }
  if (!Number.isFinite(minX)) return null;
  const invCell = 1 / SPATIAL_CELL_SIZE;
  const cols = Math.floor((maxX - minX) * invCell) + 1;
  const rows = Math.floor((maxZ - minZ) * invCell) + 1;
  if (cols * rows > 65536) return null;
  const cells: (number[] | undefined)[] = new Array(cols * rows);
  const large: number[] = [];
  for (let i = 0; i < n; i++) {
    const o = obstacles[i];
    const x0 = o.min[0];
    const x1 = o.max[0];
    const z0 = o.min[2];
    const z1 = o.max[2];
    if (
      o.moving ||
      !Number.isFinite(x0) ||
      !Number.isFinite(x1) ||
      !Number.isFinite(z0) ||
      !Number.isFinite(z1) ||
      x1 - x0 > maxSpan ||
      z1 - z0 > maxSpan
    ) {
      large.push(i);
      continue;
    }
    const c0 = Math.max(0, Math.floor((x0 - minX) * invCell));
    const c1 = Math.min(cols - 1, Math.floor((x1 - minX) * invCell));
    const r0 = Math.max(0, Math.floor((z0 - minZ) * invCell));
    const r1 = Math.min(rows - 1, Math.floor((z1 - minZ) * invCell));
    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * cols;
      for (let c = c0; c <= c1; c++) {
        const index = rowOffset + c;
        let bucket = cells[index];
        if (!bucket) {
          bucket = [];
          cells[index] = bucket;
        }
        bucket.push(i);
      }
    }
  }
  return {
    length: n,
    minX,
    minZ,
    cols,
    rows,
    invCell,
    cells,
    large,
    stamps: new Uint32Array(n),
    stamp: 0,
  };
}

function getObstacleGrid(obstacles: Obstacle[]): ObstacleGrid | null {
  let grid = obstacleGrids.get(obstacles);
  if (grid !== undefined && (grid === null || grid.length === obstacles.length)) return grid;
  grid = buildObstacleGrid(obstacles);
  obstacleGrids.set(obstacles, grid);
  return grid;
}

export function pointInPolygon(x: number, z: number, polygon: MapPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const az = a[1];
    const bz = b[1];
    if (az > z !== bz > z && x < ((b[0] - a[0]) * (z - az)) / (bz - az) + a[0]) inside = !inside;
  }
  return inside;
}
export function overlapsFootprint(
  x: number,
  z: number,
  polygon: MapPoint[],
  radius = DRONE_RADIUS,
): boolean {
  if (pointInPolygon(x, z, polygon)) return true;
  const radiusSq = radius * radius;
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[i + 1 === n ? 0 : i + 1];
    const abx = b[0] - a[0];
    const abz = b[1] - a[1];
    const lengthSq = abx * abx + abz * abz;
    const t = lengthSq ? clamp(((x - a[0]) * abx + (z - a[1]) * abz) / lengthSq, 0, 1) : 0;
    const dx = x - a[0] - t * abx;
    const dz = z - a[1] - t * abz;
    if (dx * dx + dz * dz < radiusSq) return true;
  }
  return false;
}
function obstacleIntersectsPoint(
  o: Obstacle,
  cx: number,
  y: number,
  cz: number,
  r: number,
  halfHeight: number,
): boolean {
  return (
    (!o.topAt || y - halfHeight < o.topAt(cx, cz)) &&
    (!o.footprint || overlapsFootprint(cx, cz, o.footprint, r)) &&
    (!o.intersects || o.intersects(cx, y, cz, r, halfHeight))
  );
}
function obstacleMatches(
  o: Obstacle,
  x: number,
  y: number,
  z: number,
  radius: number,
  halfHeight: number,
  sections: AircraftEnvelope['sections'],
  dx: number,
  dz: number,
): boolean {
  if (
    x + radius <= o.min[0] ||
    x - radius >= o.max[0] ||
    z + radius <= o.min[2] ||
    z - radius >= o.max[2] ||
    y + halfHeight <= o.min[1] ||
    y - halfHeight >= o.max[1]
  )
    return false;
  if (!sections) return obstacleIntersectsPoint(o, x, y, z, radius, halfHeight);
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const cx = x + dx * section.aft;
    const cz = z + dz * section.aft;
    const distanceX = cx - clamp(cx, o.min[0], o.max[0]);
    const distanceZ = cz - clamp(cz, o.min[2], o.max[2]);
    if (
      distanceX * distanceX + distanceZ * distanceZ < section.radius * section.radius &&
      obstacleIntersectsPoint(o, cx, y, cz, section.radius, halfHeight)
    )
      return true;
  }
  return false;
}
// A tail extends behind the mast, so a helicopter can pass a wall to
// its side without needing the full nose-to-tail distance in every direction.
export function findObstacle(
  obstacles: Obstacle[],
  { x, y, z }: { x: number; y: number; z: number },
  { radius, halfHeight: levelHalfHeight, sections }: AircraftEnvelope,
  heading: number,
  halfHeight = levelHalfHeight,
) {
  const dx = sections ? -Math.sin(heading) : 0;
  const dz = sections ? Math.cos(heading) : 0;
  if (obstacles.length <= SPATIAL_THRESHOLD) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (obstacleMatches(o, x, y, z, radius, halfHeight, sections, dx, dz)) return o;
    }
    return undefined;
  }
  const grid = getObstacleGrid(obstacles);
  if (!grid) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (obstacleMatches(o, x, y, z, radius, halfHeight, sections, dx, dz)) return o;
    }
    return undefined;
  }
  for (let i = 0; i < grid.large.length; i++) {
    const o = obstacles[grid.large[i]];
    if (obstacleMatches(o, x, y, z, radius, halfHeight, sections, dx, dz)) return o;
  }
  const c0 = Math.floor((x - radius - grid.minX) * grid.invCell);
  const c1 = Math.floor((x + radius - grid.minX) * grid.invCell);
  const r0 = Math.floor((z - radius - grid.minZ) * grid.invCell);
  const r1 = Math.floor((z + radius - grid.minZ) * grid.invCell);
  if (c1 < 0 || c0 >= grid.cols || r1 < 0 || r0 >= grid.rows) return undefined;
  const minC = Math.max(0, c0);
  const maxC = Math.min(grid.cols - 1, c1);
  const minR = Math.max(0, r0);
  const maxR = Math.min(grid.rows - 1, r1);
  let stamp = (grid.stamp + 1) >>> 0;
  if (stamp === 0) {
    grid.stamps.fill(0);
    stamp = 1;
  }
  grid.stamp = stamp;
  const { cells, cols, stamps } = grid;
  for (let r = minR; r <= maxR; r++) {
    const rowOffset = r * cols;
    for (let c = minC; c <= maxC; c++) {
      const bucket = cells[rowOffset + c];
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k++) {
        const idx = bucket[k];
        if (stamps[idx] === stamp) continue;
        stamps[idx] = stamp;
        const o = obstacles[idx];
        if (obstacleMatches(o, x, y, z, radius, halfHeight, sections, dx, dz)) return o;
      }
    }
  }
  return undefined;
}
function stepAssistedMotion(
  s: DroneState,
  controls: Controls,
  dt: number,
  profile: FlightProfile,
  ground: GroundSampler,
  envelope: AircraftEnvelope,
): void {
  const automatic = s.mode === 'taking-off' || s.mode === 'landing';
  const input = automatic ? NEUTRAL_CONTROLS : controls;
  const momentum = envelope.momentum;
  const targetYaw = input.yaw * profile.yawRate;
  s.yawVelocity = momentum
    ? inertialApproach(
        s.yawVelocity,
        targetYaw,
        momentum.yawAccel,
        momentum.yawDamping,
        momentum.yawSettle,
        dt,
      )
    : approach(s.yawVelocity, targetYaw, Math.PI * 3 * dt);
  s.heading = (s.heading + s.yawVelocity * dt + Math.PI * 2) % (Math.PI * 2);
  const sinH = Math.sin(s.heading);
  const cosH = Math.cos(s.heading);
  const length = Math.max(1, Math.hypot(input.forward, input.right));
  const fwd = (input.forward / length) * profile.speed;
  const right = (input.right / length) * profile.speed;
  const tx = sinH * fwd + cosH * right;
  const tz = -cosH * fwd + sinH * right;
  const dx = tx - s.vx;
  const dz = tz - s.vz;
  const distance = Math.hypot(dx, dz);
  let rate: number;
  if (momentum) {
    const neutralHorizontal = tx === 0 && tz === 0;
    const opposing = tx * s.vx + tz * s.vz < 0;
    const coastCap = profile.braking * momentum.coastBraking;
    if (neutralHorizontal) {
      rate = Math.min(
        coastCap,
        momentum.linearDamping * distance + Math.min(momentum.linearSettle, coastCap),
      );
    } else if (opposing) {
      rate = profile.braking;
    } else if (tx * tx + tz * tz < s.vx * s.vx + s.vz * s.vz) {
      rate = Math.min(
        profile.braking,
        Math.max(coastCap, momentum.linearDamping * distance + momentum.linearSettle),
      );
    } else {
      rate = profile.acceleration;
    }
  } else {
    rate = tx * tx + tz * tz < s.vx * s.vx + s.vz * s.vz ? profile.braking : profile.acceleration;
  }
  const scale = distance === 0 ? 0 : Math.min(1, (rate * dt) / distance);
  s.vx += dx * scale;
  s.vz += dz * scale;
  let targetClimb = input.climb * (input.climb >= 0 ? profile.climbRate : profile.descentRate);
  const rest = ground(s.x, s.z) + envelope.restHeight;
  if (s.mode === 'taking-off')
    targetClimb = clamp(((s.takeoffY ?? rest + TAKEOFF_HEIGHT) - s.y) * 2, 0, 1.5);
  if (s.mode === 'landing') targetClimb = -Math.min(1, (s.y - rest) * 2 + 0.15);
  s.vy =
    momentum && !automatic
      ? inertialApproach(
          s.vy,
          targetClimb,
          Math.min(profile.acceleration, momentum.climbAccel),
          momentum.climbDamping,
          momentum.climbSettle,
          dt,
        )
      : approach(s.vy, targetClimb, profile.acceleration * dt);
}

function updateGimbal(s: DroneState, controls: Controls, profile: FlightProfile, dt: number): void {
  s.gimbal = clamp(
    s.gimbal + controls.gimbal * profile.gimbalRate * dt,
    profile.gimbalMin,
    profile.gimbalMax,
  );
}

function fpvSubdivisions(
  s: DroneState,
  controls: Controls,
  profile: FlightProfile,
  dt: number,
  halfHeight: number,
  landing: boolean,
): number {
  const speed = Math.hypot(s.vx, s.vy, s.vz);
  const maxAccel = landing
    ? Math.max(profile.acceleration, profile.braking) + 9.81
    : 1.18 * (9.81 + profile.acceleration) + 9.81;
  const travel = (Number.isFinite(speed) ? speed : 0) * dt + maxAccel * dt * dt;
  const currentRate = Math.hypot(s.fpvPitchRate ?? 0, s.fpvRollRate ?? 0, s.yawVelocity);
  const maxBodyRate = Math.max(
    Number.isFinite(currentRate) ? currentRate : 0,
    landing ? Math.PI * 3 : fpvMaxCommandRate(controls, profile),
  );
  const steps = Math.max(
    1,
    Math.ceil(dt / (1 / 240)),
    Math.ceil(travel / halfHeight),
    Math.ceil((maxBodyRate * dt) / MathUtils.degToRad(5)),
  );
  return Number.isFinite(steps) ? Math.min(1024, steps) : 1024;
}

const nextPosition = { x: 0, y: 0, z: 0 };
export function stepFlight(
  s: DroneState,
  controls: Controls,
  dt: number,
  profile = GENERIC_PROFILE,
  obstacles = OBSTACLES,
  bounds = PRACTICE_BOUNDS,
  ground: GroundSampler = FLAT_GROUND,
  envelope = DRONE_ENVELOPE,
): void {
  if (dt <= 0 || dt > 0.05 || s.mode === 'collided') return;
  if (s.mode === 'grounded') {
    if (!envelope.fpv) updateGimbal(s, controls, profile, dt);
    return;
  }
  const subdivisions =
    envelope.fpv && (s.mode === 'flying' || s.mode === 'landing')
      ? fpvSubdivisions(s, controls, profile, dt, envelope.halfHeight, s.mode === 'landing')
      : Math.max(
          1,
          Math.ceil(
            (Math.hypot(s.vx, s.vy, s.vz) * dt + profile.acceleration * dt * dt) /
              (Math.min(envelope.radius, DRONE_RADIUS) / 2),
          ),
        );
  const stepDt = dt / subdivisions;
  for (let step = 0; step < subdivisions; step++) {
    if (!envelope.fpv) updateGimbal(s, controls, profile, stepDt);
    if (s.mode === 'grounded') return;
    const prevVx = s.vx;
    const prevVz = s.vz;
    const manualFpv = envelope.fpv && s.mode === 'flying';
    let upY = 1;
    if (manualFpv) {
      upY = stepFpvMotion(s, controls, profile, stepDt, ground(s.x, s.z));
    } else {
      stepAssistedMotion(s, controls, stepDt, profile, ground, envelope);
      if (envelope.fpv) {
        if (s.mode === 'taking-off') {
          s.fpvMotor = approach(s.fpvMotor ?? 0, 1, stepDt * 4);
          syncFpvLevelAttitude(s);
        } else {
          resetFpvDynamics(s, 0.95);
          s.fpvLevelHeading ??= s.heading;
          upY = levelFpvAttitude(s, Math.PI * 3, stepDt, s.fpvLevelHeading);
        }
      }
    }
    const halfHeight = envelope.fpv
      ? envelope.halfHeight * Math.abs(upY) +
        envelope.radius * Math.sqrt(Math.max(0, 1 - upY * upY))
      : envelope.halfHeight;
    const nx = s.x + s.vx * stepDt;
    const ny = s.y + s.vy * stepDt;
    const nz = s.z + s.vz * stepDt;
    const nextGround = ground(nx, nz);
    const nextRest = nextGround + envelope.restHeight;
    const groundClearance = envelope.fpv
      ? Math.max(envelope.restHeight, halfHeight)
      : envelope.restHeight;
    const groundHit =
      ny < nextGround + groundClearance &&
      (s.mode !== 'landing' || (Boolean(envelope.fpv) && (upY < 0.85 || s.vy < -3)));
    const resolvedY =
      s.mode === 'landing' && !groundHit ? Math.max(nextGround + groundClearance, ny) : ny;
    nextPosition.x = nx;
    nextPosition.y = resolvedY;
    nextPosition.z = nz;
    const hit = findObstacle(obstacles, nextPosition, envelope, s.heading, halfHeight);
    const boundary =
      nx < bounds.minX ||
      nx > bounds.maxX ||
      nz < bounds.minZ ||
      nz > bounds.maxZ ||
      resolvedY - nextRest > bounds.ceiling ||
      (bounds.footprint && !pointInPolygon(nx, nz, bounds.footprint));
    if (hit || boundary || groundHit) {
      s.mode = 'collided';
      s.collision = hit?.name ?? (groundHit ? 'ground' : 'practice boundary');
      s.vx = s.vy = s.vz = s.yawVelocity = 0;
      if (envelope.fpv) {
        resetFpvDynamics(s);
        delete s.fpvLevelHeading;
      }
      return;
    }
    s.x = nx;
    s.y = Math.max(nextGround + groundClearance, resolvedY);
    s.z = nz;
    if (s.mode === 'taking-off' && s.y >= (s.takeoffY ?? nextRest + TAKEOFF_HEIGHT) - 0.03) {
      s.y = s.takeoffY ?? nextRest + TAKEOFF_HEIGHT;
      s.vy = 0;
      s.mode = 'flying';
      if (envelope.fpv) {
        resetFpvDynamics(s, 1);
        syncFpvLevelAttitude(s);
        delete s.fpvLevelHeading;
      }
    }
    if (s.mode === 'landing' && s.y <= nextRest + 0.01 && upY >= 1 - 1e-10) {
      s.y = nextRest;
      s.vx = s.vy = s.vz = s.yawVelocity = s.bank = s.pitch = 0;
      s.mode = 'grounded';
      if (envelope.fpv) {
        resetFpvDynamics(s);
        syncFpvLevelAttitude(s);
        delete s.fpvLevelHeading;
      }
      continue;
    }
    if (envelope.fpv) continue;
    const sinH = Math.sin(s.heading);
    const cosH = Math.cos(s.heading);
    const momentum = envelope.momentum;
    if (momentum) {
      const ax = (s.vx - prevVx) / stepDt;
      const az = (s.vz - prevVz) / stepDt;
      const fwdAccel = ax * sinH - az * cosH;
      const rightAccel = ax * cosH + az * sinH;
      const fwdVel = s.vx * sinH - s.vz * cosH;
      const rightVel = s.vx * cosH + s.vz * sinH;
      const accelScale = 0.42 / Math.max(8, profile.acceleration * 0.85);
      const targetPitch = clamp(
        -(fwdAccel * accelScale + (fwdVel / profile.speed) * 0.22),
        -0.42,
        0.42,
      );
      const targetBank = clamp(
        -(rightAccel * accelScale + (rightVel / profile.speed) * 0.22),
        -0.42,
        0.42,
      );
      const blend = 1 - Math.exp(-momentum.attitudeResponse * stepDt);
      s.pitch += (targetPitch - s.pitch) * blend;
      s.bank += (targetBank - s.bank) * blend;
      if (targetPitch === 0 && Math.abs(s.pitch) < 1e-5) s.pitch = 0;
      if (targetBank === 0 && Math.abs(s.bank) < 1e-5) s.bank = 0;
    } else {
      s.bank = approach(
        s.bank,
        clamp(-(s.vx * cosH + s.vz * sinH) / profile.speed, -1, 1) * 0.42,
        stepDt * 0.9,
      );
      s.pitch = approach(
        s.pitch,
        clamp(-(s.vx * sinH - s.vz * cosH) / profile.speed, -1, 1) * 0.42,
        stepDt * 0.9,
      );
    }
  }
}
