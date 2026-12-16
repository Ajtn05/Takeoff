import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import { QUADS, type QuadModel } from '../flight/aircraft';
import { Parts, completeAircraft, hull, type Point } from './airframe';

const finishes = {
  generic: ['#eff3f4', '#334853', '#e99f36'],
  'mini-4-pro': ['#d6dade', '#99a4ac', '#b5c0c7'],
  'air-3': ['#a9afb7', '#747c87', '#9099a3'],
  'mavic-3-classic': ['#69727e', '#393f49', '#515966'],
};
const black = '#151a22',
  rubber = '#30343c',
  alloy = '#9097a1';
const sides = [-1, 1];

function lens(parts: Parts, y: number, z: number, r: number) {
  for (const [depth, size, color] of [
    [0, 1, '#5d6873'],
    [0.05, 0.93, black],
    [0.1, 0.81, '#29313e'],
    [0.15, 0.72, '#0c1425'],
    [0.18, 0.57, '#164858'],
    [0.21, 0.4, '#091428'],
  ] as const) {
    parts.tube(
      [0, y, z - r * depth],
      [0, y, z - r * (depth + 0.055)],
      r * size,
      color,
      r * size,
      'glass',
      32,
    );
  }
  parts.oval(
    [r * 0.14, r * 0.09, 0.15],
    [-0.29 * r, y + r * 0.32, z - 0.26 * r],
    '#93d7ed',
    'light',
  );
}

// Stabilized payload, modelled in millimetres about its pitch bearing.
type CameraDroneModel = Exclude<QuadModel, 'fpv'>;

function camera(model: CameraDroneModel) {
  const gimbal = new THREE.Group();
  const parts = new Parts();
  const { cameraForward, cameraHeight } = QUADS[model];
  gimbal.position.set(0, cameraHeight, -cameraForward);
  gimbal.scale.setScalar(0.001);
  const width = model === 'mini-4-pro' ? 23 : model === 'mavic-3-classic' ? 47 : 36;
  parts.tube([-width / 2 - 4, 0, 0], [width / 2 + 4, 0, 0], width * 0.32, rubber);
  if (model === 'air-3') {
    parts.box([36, 30, 35], [0, 9, 0], black, 6);
    parts.box([28, 24, 33], [0, -11, -1], black, 7);
    for (const [y, w, h, r] of [
      [10, 34, 26, 10.6],
      [-12, 24, 21, 8.2],
    ]) {
      parts.box([w, h, 4], [0, y, -17], '#56606b', 2);
      parts.box([w - 3, h - 3, 4], [0, y, -18], '#0e141c', 2);
      lens(parts, y, -20, r);
    }
  } else if (model === 'mavic-3-classic') {
    parts.box([width, 39, 36], [0, 0, 0], rubber, 6);
    parts.box([46, 38, 6], [0, 0, -17], alloy, 3);
    parts.box([43, 35, 6], [0, 0, -18], black, 3);
    lens(parts, 0, -21, 16.5);
  } else {
    const r = model === 'mini-4-pro' ? 10 : 14;
    parts.box([width, 2.1 * r, 2.3 * r], [0, 0, 0], black, 5);
    lens(parts, 0, -1.14 * r, r);
  }
  parts.build(gimbal);
  return gimbal;
}

function shell(model: CameraDroneModel) {
  const [top, lower, accent] = finishes[model];
  const mini = model === 'mini-4-pro',
    mavic = model === 'mavic-3-classic';
  const parts = new Parts();
  const { band, skin } = hull(
    parts,
    [
      [-105, 26, 68, 78],
      [-100, 35, 61, 85],
      [-83, 40, 53, 91],
      [-60, 41, 25, 96],
      [-32, 41, 15, 99],
      [15, 40, 12, 99],
      [68, 38, 12, 96],
      [91, 35, 18, 89],
      [103, 29, 28, 76],
    ],
    lower,
    mavic ? 3.8 : 3,
  );
  for (const s of sides) {
    band(
      s,
      [
        [-105, 0, 104],
        [-83, 0, 110],
        [-50, 0, 94],
        [24, 0, 87],
        [95, 0, 75],
        [103, 0, 71],
      ],
      top,
      0.6,
    );
    band(
      s,
      [
        [-90, 109, 111],
        [-50, 93, 96],
        [24, 86, 89],
        [97, 73, 76],
      ],
      rubber,
      0.9,
    );
    band(
      s,
      [
        [-40, 73, 78],
        [14, 64, 72],
        [84, 49, 51],
      ],
      accent,
      1.1,
    );
    parts.line(
      [
        skin(-23, s * 5, 1),
        skin(-21, s * 32, 1),
        skin(-8, s * 55, 1),
        skin(55, s * 55, 1),
        skin(87, s * 52, 1),
      ],
      0.65,
      lower,
    );
    // Wide-set forward and aft sensing cameras in integrated shoulders.
    for (const end of sides) {
      const y = end < 0 ? (mini ? 86 : 77) : 69;
      const z = end < 0 ? -96 : 85;
      const r = mini ? 12.8 : 10.5;
      parts.oval([r + 1, r + 1, 16], [s * 32, y, z], top);
      const axis = (d: number): Point => [s * (34 + 0.46 * d), y + 0.13 * d, z + end * (8 + d)];
      parts.tube(axis(0), axis(6), r * 0.89, accent, r * 0.75);
      parts.tube(axis(6), axis(7), r * 0.68, black, r * 0.68, 'glass');
      parts.tube(axis(7), axis(7.8), r * 0.4, '#1c3545', r * 0.4, 'glass');
    }
    if (mavic) {
      parts.tube([s * 26, 91, 4], [s * 26, 99, 4], 7, lower);
      parts.tube([s * 26, 99, 4], [s * 26, 100, 4], 5.6, black);
    }
    // Cooling slots, pitch yoke and the aft pair of rubber landing pads.
    for (let i = 0; i < 8; i++)
      parts.box([2.6, 13, 2.4], [s * 39.4, 45, 3 + i * 4.4], rubber, 0.9, [0.3, 0, 0]);
    parts.box([9, 33, 25], [s * 29, 45, -82], lower, 4, [-0.29, 0, 0]);
    parts.tube([s * 22, 35, -96], [s * 32, 35, -96], 12, black, 11, 'metal');
    parts.box([12, 17, 25], [s * 22, 12.5, 55], lower, 4);
    parts.box([11, 5, 21], [s * 22, 2.5, 55], rubber, 2);
    parts.tube([s * 14, 18, -28], [s * 14, 12, -28], 7, black);
  }
  parts.box([43, 17, 34], [0, 60, -83], rubber, 6);
  parts.box([51, 27, 5], [0, 51, 103], lower, 2);
  parts.box([20, 6, 2], [0, 45, 106], rubber, 1);
  const power = mini ? ([0, 57, 106] as Point) : ([0, 96.2, 56] as Point);
  parts.box([13, 3, 9], power, accent, 1.4, mini ? [Math.PI / 2, 0, 0] : [0, 0, 0]);
  for (let i = 0; i < 4; i++)
    parts.oval(
      [1.3, 1.5, 1.6],
      mini ? [i * 5 - 7.5, 66, 106] : [i * 5 - 7.5, 98.5, 42],
      '#50f3bc',
      'light',
    );
  const group = new THREE.Group();
  parts.build(group);
  group.scale.set(
    mini ? 0.00076 : mavic ? 0.00112 : 0.001,
    QUADS[model].height / 105.8,
    QUADS[model].cameraForward / 99,
  );
  group.position.y = -QUADS[model].height / 2;
  return group;
}

function propeller(radius: number, motor: number, spin: number) {
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(motor * 0.44, motor * 0.64, 4, 16),
    new THREE.MeshStandardMaterial({ color: black, metalness: 0.4 }),
  );
  const parts = new Parts();
  for (const sign of sides) {
    const blade = (points: [number, number][], color: string) =>
      parts.plate(
        points.map(([x, z]) => [sign * x * radius, sign * spin * z * radius]),
        1.65,
        [0, 0, 0],
        color,
      );
    blade(
      [
        [0, -0.04],
        [0.27, -0.106],
        [0.59, -0.11],
        [0.83, -0.067],
        [0.94, -0.017],
        [0.94, 0.057],
        [0.57, 0.085],
        [0.32, 0.08],
        [0, 0.04],
      ],
      '#282e36',
    );
    blade(
      [
        [0.94, -0.017],
        [0.999, 0.032],
        [0.999, 0.069],
        [0.94, 0.057],
      ],
      '#f4902c',
    );
    parts.tube([sign * motor * 0.34, 2, 0], [sign * motor * 0.34, 2.5, 0], 1.4, alloy);
  }
  parts.build(hub);
  hub.name = 'propeller';
  hub.userData.radiansPerSecond = spin * 68;
  hub.scale.setScalar(0.001);
  return hub;
}

function createFpvDrone() {
  const body = new THREE.Group();
  const frame = new THREE.Group();
  const parts = new Parts();
  const propellers: THREE.Mesh[] = [];
  const { width, length, motorRadius, rotorDiameter, cameraForward, cameraHeight } = QUADS.fpv;
  const motor = motorRadius * 1000;
  const carbon = '#20242b';
  const orange = '#ef732d';

  for (const side of sides)
    for (const end of sides) {
      const x = side * (width * 500 - motor);
      const z = end * (length * 500 - motor);
      parts.box([Math.hypot(x, z) + 4, 5, 13], [x / 2, -12, z / 2], carbon, 2, [
        0,
        -Math.atan2(z, x),
        0,
      ]);
      parts.tube([x, -15, z], [x, -9, z], motor, carbon);
      parts.tube([x, -9, z], [x, 9, z], motor - 1, orange, motor - 1, 'metal');
      parts.tube([x, 9, z], [x, 11, z], motor - 2, carbon);
      const rotor = propeller(rotorDiameter * 500, motor, side * end);
      rotor.position.set(x / 1000, 0.014, z / 1000);
      body.add(rotor);
      propellers.push(rotor);
    }

  parts.box([36, 4, 110], [0, -15, 0], carbon, 2);
  parts.box([30, 19, 69], [0, -3, 4], '#343940', 3);
  parts.box([36, 3, 110], [0, 8, 0], carbon, 1);
  parts.box([32, 17, 63], [0, 19, 10], '#222c38', 4);
  for (const z of [-7, 25]) parts.box([35, 19, 8], [0, 19, z], orange, 2);
  for (const side of sides) parts.box([7, 12, 60], [side * 12, -22.5, 0], '#353a40', 3);
  parts.box([23, 4, 3], [0, 0, 55], '#38ef88', 1, [0, 0, 0], 'light');
  parts.build(frame);
  frame.scale.setScalar(0.001);
  body.add(frame);

  const camera = new THREE.Group();
  camera.position.set(0, cameraHeight, -cameraForward);
  camera.scale.setScalar(0.001);
  parts.box([23, 22, 16], [0, 0, 3], orange, 3);
  lens(parts, 0, -6, 8);
  parts.build(camera);
  return completeAircraft(body, camera, propellers, true);
}

export function createDrone(model: QuadModel = 'generic') {
  if (model === 'fpv') return createFpvDrone();
  const body = new THREE.Group(),
    propellers: THREE.Mesh[] = [];
  const frame = new THREE.Group();
  const parts = new Parts();
  const dimensions = QUADS[model];
  const [top, lower, accent] = finishes[model];
  const r = dimensions.motorRadius * 1000,
    h = dimensions.height * 1000;
  const mini = model === 'mini-4-pro';
  const span = dimensions.width * 500 - r;
  const reach = dimensions.length * 500 - r;
  const arm = mini ? 0.73 : 1;
  for (const s of sides)
    for (const end of sides) {
      const fore = end < 0;
      const x = s * span * (fore ? 1 : model === 'mavic-3-classic' ? 0.98 : 0.88);
      const z = end * reach;
      const crown = fore ? h : h - 12;
      const base = crown - r * 1.45;
      const start: Point = [s * 36 * arm, fore ? 61 * arm : 38 * arm, (fore ? -61 : 43) * arm];
      const stop: Point = [x, base - 4 * arm, z];
      const delta = new THREE.Vector3(...stop).sub(new THREE.Vector3(...start));
      const beam = new RoundedBoxGeometry(20 * arm, 16 * arm, delta.length() + 6, 2, 5 * arm);
      beam.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), delta.normalize()),
      );
      parts.add(
        beam.translate((x + start[0]) / 2, (stop[1] + start[1]) / 2, (z + start[2]) / 2),
        fore ? top : lower,
      );
      parts.tube(
        [start[0], start[1] - 12 * arm, start[2]],
        [start[0], start[1] + 12 * arm, start[2]],
        14 * arm,
        accent,
      );
      parts.tube(
        [start[0], start[1] + 5 * arm, start[2]],
        [start[0], start[1] + 7 * arm, start[2]],
        14.3 * arm,
        rubber,
      );
      // Bell, copper stator, machined rim, and motor seat.
      const ring = (a: number, b: number, ra: number, rb: number, color: string) =>
        parts.tube([x, a, z], [x, b, z], r * ra, color, r * rb, 'metal', 24);
      ring(base - 16 * arm, base, 0.66, 1, top);
      ring(base, base + 3 * arm, 0.97, 0.97, black);
      ring(base + 3 * arm, base + 5 * arm, 0.87, 0.87, '#cc7746');
      ring(base + 5 * arm, crown - 3, 0.96, 0.96, rubber);
      ring(crown - 3, crown - 1, 0.98, 0.98, alloy);
      ring(crown - 1, crown, 0.94, 0.68, black);
      if (fore) {
        const footX = mini ? x : x * 0.86;
        parts.tube([x, base - 8 * arm, z], [footX, 5, z + 9 * arm], 8 * arm, top, 4.6 * arm);
        parts.tube([footX, 0, z + 9 * arm], [footX, 5, z + 9 * arm], 4.6 * arm, rubber);
      }
      parts.oval(
        [3.5 * arm, 4 * arm, 4 * arm],
        [x, base - 9 * arm, z + end * r * 0.72],
        fore ? '#ff4836' : '#26ff99',
        'light',
      );
      const rotor = propeller(dimensions.rotorDiameter * 500, r, s * end);
      rotor.position.set(x * 0.001, (crown + 3.4 - h / 2) * 0.001, z * 0.001);
      rotor.rotation.y = -s * end * (fore ? 0.76 : 0.56);
      propellers.push(rotor);
      body.add(rotor);
    }
  frame.scale.setScalar(0.001);
  frame.position.y = -dimensions.height / 2;
  parts.build(frame);
  body.add(frame, shell(model));
  return completeAircraft(body, camera(model), propellers);
}
