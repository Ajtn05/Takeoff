import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GYM_SHUTTLE, shuttlePose } from '../maps/waiting-sheds';
import type { Vertex } from '../maps/building-geometry';
import { lettering } from './campus-facades';
import { terrainSurface } from './terrain';
import { contactMaterial } from './traffic';
import type { TrainingEnvironment } from './training-environment';

const navy = '#102853',
  blue = '#104b9e',
  white = '#f5f5f0',
  vinyl = '#234579';
const steel = '#b8c4c6',
  rubber = '#171b20';

// Open-sided electric shuttle in the gym lay-by. The local X axis points
// towards the driver. One static batch holds the seats, frame and running gear.
export function buildGymShuttle(env: TrainingEnvironment) {
  const { point, yaw, vertex } = GYM_SHUTTLE;
  const { base, grade } = shuttlePose(env.map.ground);
  const bay = [point(-5.15, 1.66), point(3.2, 1.66), point(3.2, -1.42), point(-3.05, -1.42)];
  const road = env.mesh(terrainSurface(bay, env.map, 0.046), '#656966', [0, 0, 0]);
  road.userData.ground = true;
  road.castShadow = false;
  const body = new THREE.Group();
  body.name = 'Blue Eagle Gym • electric shuttle';
  body.position.set(...vertex(0, base, 0));
  body.rotation.set(0, yaw, Math.atan(grade), 'YXZ');
  env.group.add(body);
  const mesh = (g: THREE.BufferGeometry, c: string, p: Vertex) => env.mesh(g, c, p, body);
  function box(p: Vertex, w: number, h: number, d: number, c: string, tilt = 0) {
    const m = env.box([w, h, d], c, p, body);
    m.rotation.z = tilt;
    return m;
  }
  function rounded(p: Vertex, w: number, h: number, d: number, c: string, r: number, tilt = 0) {
    mesh(new RoundedBoxGeometry(w, h, d, 1, r), c, p).rotation.z = tilt;
  }
  function tube(a: Vertex, b: Vertex, r: number, c: string) {
    const delta = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const cylinder = new THREE.CylinderGeometry(r, r, delta.length(), 7, 1, true);
    const m = mesh(cylinder, c, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  }
  box([0, 0.43, 0], 5.45, 0.142, 1.5, blue);
  box([0, 0.51, 0], 5.4, 0.041, 1.49, '#838b8a');
  box([0.13, 0.335, 0], 4.3, 0.125, 1.23, rubber);
  // Driver's dashboard, steering column, wheel, windscreen and wiper.
  rounded([2.49, 0.813, 0], 0.32, 0.66, 1.42, white, 0.093, -0.128);
  rounded([2.31, 1.113, 0], 0.53, 0.081, 1.32, navy, 0.037);
  rounded([2.692, 0.455, 0], 0.18, 0.177, 1.53, navy, 0.067);
  box([2.668, 0.799, 0], 0.058, 0.17, 0.58, blue, -0.128);
  for (let i = 0; i < 3; i++)
    box([2.691 + 0.005 * i, 0.75 + 0.044 * i, 0], 0.013, 0.014, 0.493, steel, -0.128);
  tube([2.251, 0.954, -0.375], [2.035, 1.284, -0.375], 0.036, rubber);
  const steering = mesh(
    new THREE.TorusGeometry(0.179, 0.017, 5, 16),
    rubber,
    [2.035, 1.284, -0.375],
  );
  steering.rotation.set(-Math.PI / 2, -0.58, 0, 'ZXY');
  tube([2.035, 1.284, -0.55], [2.035, 1.284, -0.2], 0.014, rubber);
  const windscreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.37, 1.06),
    new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      color: '#7897ad',
      metalness: 0.28,
      roughness: 0.17,
    }),
  );
  windscreen.position.set(2.275, 1.666, 0);
  windscreen.rotation.set(0, Math.PI / 2, 0.268, 'ZYX');
  windscreen.userData.ownedMaterial = true;
  windscreen.material.forceSinglePass = true;
  body.add(windscreen);
  tube([2.438, 1.177, 0.36], [2.35, 1.54, -0.252], 0.011, rubber);
  tube([2.373, 1.443, -0.541], [2.332, 1.608, 0.016], 0.016, rubber);
  // Three forward benches and a back-to-back pair above the rear axle.
  for (const x of [1.45, 0.45, -0.55, -1.55, -2.11]) {
    const facing = x < -2 ? -1 : 1;
    box([x, 0.711, 0], 0.493, 0.409, 1.36, white);
    box([x, 0.54, 0], 0.5, 0.045, 1.365, navy);
    rounded([x, 0.932, 0], 0.51, 0.094, 1.386, vinyl, 0.041);
    rounded([x - 0.258 * facing, 1.279, 0], 0.095, 0.353, 1.32, vinyl, 0.046, 0.09 * facing);
    rounded([x - 0.309 * facing, 1.268, 0], 0.016, 0.302, 1.27, '#82909c', 0.008, 0.09 * facing);
    for (const s of [-1, 1]) {
      const z = 0.678 * s;
      tube([x - 0.205 * facing, 0.913, z], [x - 0.274 * facing, 1.457, z], 0.017, steel);
      tube([x - 0.244 * facing, 1.157, z], [x + 0.19 * facing, 1.157, z], 0.016, steel);
      tube([x + 0.19 * facing, 1.157, z], [x + 0.19 * facing, 0.97, z], 0.016, steel);
    }
  }
  // Thin roof, rolled edges, luggage rails and a two-sided destination board.
  rounded([0, 2.182, 0], 5.48, 0.1, 1.614, blue, 0.05);
  box([0, 2.119, 0], 5.296, 0.036, 1.46, white);
  box([0, 2.49, 0], 3.78, 0.405, 0.114, navy);
  for (const x of [-1.7, 0, 1.7]) box([x, 2.258, 0], 0.062, 0.142, 0.069, steel);
  for (const s of [-1, 1]) {
    lettering(
      'ATENEO   •   E-JEEP',
      3.66,
      0.326,
      [0, 2.49, s * 0.06],
      s === 1 ? 0 : Math.PI,
      mesh,
      true,
    );
    tube([-2.738, 2.176, 0.8 * s], [2.738, 2.176, 0.8 * s], 0.06, navy);
    tube([-2.38, 2.057, 0.652 * s], [2.22, 2.057, 0.652 * s], 0.027, steel);
    for (const x of [-1.86, -0.81, 0.218, 1.31]) {
      const grip = mesh(new THREE.TorusGeometry(0.068, 0.012, 5, 10), rubber, [
        x,
        1.924,
        s * 0.652,
      ]);
      grip.rotation.y = 0.32;
      tube([x, 2.06, s * 0.652], [x, 1.992, s * 0.652], 0.015, rubber);
    }
    for (const x of [-1.82, 0.21, 2.48]) {
      const start = x === 2.48 ? 1.126 : 0.923;
      tube([x, start, s * 0.705], [x - 0.285, 2.155, s * 0.705], 0.032, steel);
    }
    rounded([2.667, 0.891, 0.495 * s], 0.058, 0.206, 0.293, navy, 0.026, -0.128);
    rounded([2.697, 0.891, 0.495 * s], 0.046, 0.146, 0.237, '#fff5cb', 0.022, -0.128);
    box([2.698, 0.892, 0.646 * s], 0.028, 0.129, 0.037, '#ffb242', -0.128);
    box([-2.709, 0.49, 0.56 * s], 0.054, 0.111, 0.225, '#c92926');
    for (const x of [-1.59, 1.79]) {
      for (const [radius, depth, offset, c] of [
        [0.312, 0.216, 0.63, rubber],
        [0.187, 0.028, 0.747, steel],
        [0.153, 0.022, 0.764, '#42474b'],
        [0.062, 0.022, 0.785, steel],
      ] as const) {
        mesh(new THREE.CylinderGeometry(radius, radius, depth, 16), c, [
          x,
          0.312,
          s * offset,
        ]).rotation.x = Math.PI / 2;
      }
      for (let i = 0; i < 3; i++)
        box([x, 0.312, s * 0.784], 0.033, 0.311, 0.016, steel, (i * Math.PI) / 3);
      mesh(new THREE.TorusGeometry(0.364, 0.053, 6, 14, Math.PI), blue, [x, 0.312, 0.73 * s]);
    }
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 6.58), contactMaterial());
  shadow.position.y = 0.052;
  shadow.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  shadow.userData.ownedMaterial = shadow.userData.ownedTexture = true;
  shadow.raycast = () => {};
  body.add(shadow);
  env.batchStaticMeshes(body);
  for (const part of body.children) {
    if (!(part instanceof THREE.Mesh) || !part.material.vertexColors || part.material.map) continue;
    part.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.28,
      roughness: 0.37,
    });
    part.userData.ownedMaterial = true;
  }
}
