// Metres, +Y up, nose facing -Z. Quads are measured across the open arms,
// excluding propellers. DJI quotes the Mini with propellers, so recover the
// motor centres from the published 373 × 298 mm swept footprint.
export const DRONE_DIMENSIONS = {
  length: 0.2588,
  width: 0.326,
  height: 0.1058,
  motorRadius: 0.015,
  rotorDiameter: 0.221,
};
export const FPV_CAMERA_ANGLE = 20;
export const QUADS = {
  generic: { ...DRONE_DIMENSIONS, cameraForward: 0.105, cameraHeight: -0.025 },
  fpv: {
    length: 0.174,
    width: 0.192,
    height: 0.057,
    motorRadius: 0.013,
    rotorDiameter: 0.127,
    cameraForward: 0.061,
    cameraHeight: 0.006,
  },
  'air-3': { ...DRONE_DIMENSIONS, cameraForward: 0.099, cameraHeight: -0.019 },
  'mini-4-pro': {
    length: 0.298 - 0.1524 + 0.022,
    width: 0.373 - 0.1524 + 0.022,
    height: 0.095,
    motorRadius: 0.011,
    rotorDiameter: 0.1524,
    cameraForward: 0.069,
    cameraHeight: -0.017,
  },
  'mavic-3-classic': {
    length: 0.3475,
    width: 0.283,
    height: 0.1077,
    motorRadius: 0.016,
    rotorDiameter: 0.239,
    cameraForward: 0.103,
    cameraHeight: -0.018,
  },
};
export interface FlightMomentum {
  yawAccel: number;
  yawDamping: number;
  yawSettle: number;
  coastBraking: number;
  linearDamping: number;
  linearSettle: number;
  climbAccel: number;
  climbDamping: number;
  climbSettle: number;
  attitudeResponse: number;
}
export const HELICOPTERS = {
  'tracking-helicopter': {
    mainDiameter: 10.69,
    tailDiameter: 1.86,
    tailZ: 6.665,
    stabilizerZ: 5.24,
    stabilizerRadius: 1.31,
    height: 3.14,
    cameraForward: 2.61,
    cameraHeight: -1.24,
    momentum: {
      yawAccel: 2.8,
      yawDamping: 2.2,
      yawSettle: 0.3,
      coastBraking: 0.42,
      linearDamping: 0.36,
      linearSettle: 1.1,
      climbAccel: 7.5,
      climbDamping: 1.5,
      climbSettle: 1.0,
      attitudeResponse: 3.4,
    },
  },
  'black-hawk': {
    mainDiameter: 16.3576,
    tailDiameter: 3.3528,
    tailZ: 9.88,
    stabilizerZ: 9.3,
    stabilizerRadius: 2.29,
    height: 5.235,
    cameraForward: 3.58,
    cameraHeight: -2.21,
    momentum: {
      yawAccel: 1.4,
      yawDamping: 1.5,
      yawSettle: 0.16,
      coastBraking: 0.36,
      linearDamping: 0.28,
      linearSettle: 0.8,
      climbAccel: 4.8,
      climbDamping: 1.1,
      climbSettle: 0.65,
      attitudeResponse: 2.4,
    },
  },
};
export type QuadModel = keyof typeof QUADS;
export type HelicopterModel = keyof typeof HELICOPTERS;
export type AircraftModel = QuadModel | HelicopterModel;
export type AircraftType = 'quadcopter' | 'helicopter' | 'fpv';
export const isHelicopter = (model: AircraftModel): model is HelicopterModel =>
  model in HELICOPTERS;

export interface AircraftEnvelope {
  radius: number;
  halfHeight: number;
  restHeight: number;
  sections?: { aft: number; radius: number }[];
  cameraForward: number;
  cameraHeight: number;
  momentum?: FlightMomentum;
  fpv?: true;
}
function clearance(model: AircraftModel): AircraftEnvelope {
  const dimensions = isHelicopter(model) ? HELICOPTERS[model] : QUADS[model];
  const { height, cameraForward, cameraHeight } = dimensions;
  // Cover the entire sweep at every heading, including the tail rotor.
  if ('tailDiameter' in dimensions)
    return {
      radius: dimensions.tailZ + dimensions.tailDiameter / 2 + 0.04,
      sections: [
        { aft: 0, radius: dimensions.mainDiameter / 2 },
        { aft: dimensions.stabilizerZ, radius: dimensions.stabilizerRadius },
        { aft: dimensions.tailZ, radius: dimensions.tailDiameter / 2 + 0.04 },
      ],
      halfHeight: height / 2,
      restHeight: height / 2 + 0.02,
      cameraForward,
      cameraHeight,
      momentum: dimensions.momentum,
    };
  const { width, length, motorRadius, rotorDiameter } = dimensions;
  return {
    radius: Math.hypot(width / 2 - motorRadius, length / 2 - motorRadius) + rotorDiameter / 2,
    halfHeight: height / 2 + 0.006,
    restHeight: height / 2 + 0.0121,
    cameraForward,
    cameraHeight,
    ...(model === 'fpv' && { fpv: true }),
  };
}
const envelopes = {
  generic: clearance('generic'),
  fpv: clearance('fpv'),
  'air-3': clearance('air-3'),
  'mini-4-pro': clearance('mini-4-pro'),
  'mavic-3-classic': clearance('mavic-3-classic'),
  'tracking-helicopter': clearance('tracking-helicopter'),
  'black-hawk': clearance('black-hawk'),
};
export const DRONE_ENVELOPE = envelopes.generic;
export const DRONE_RADIUS = DRONE_ENVELOPE.radius;
export const DRONE_HALF_HEIGHT = DRONE_ENVELOPE.halfHeight;
export const HELICOPTER_ENVELOPE = envelopes['tracking-helicopter'];
export const aircraftEnvelope = (model: AircraftModel): AircraftEnvelope => envelopes[model];
