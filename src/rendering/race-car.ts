import * as THREE from 'three';
import type { TrainingEnvironment } from './training-environment';
import { lampLens } from './night-lighting';

type Point = [number, number, number];
type Section = [z: number, halfWidth: number, bottom: number, top: number, center?: number];
const carbon = '#15191e',
  satin = '#30363c',
  ivory = '#f5f3e9',
  gold = '#ffce42';
const axles = [-1.69, 1.83];

// Rounded rectangular sections, ordered nose to tail. Changing the centre
// as well as the width lets the sidepods sweep in around the gearbox.
function bodywork(sections: Section[]) {
  const xyz: number[] = [],
    indices: number[] = [];
  const n = 20;
  const round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.61;
  for (const [z, w, lo, hi, x = 0] of sections) {
    const start = xyz.length / 3;
    for (let k = 0; k < n; k++) {
      const a = (k * 2 * Math.PI) / n;
      xyz.push(x + w * round(Math.cos(a)), (lo + hi + (hi - lo) * round(Math.sin(a))) / 2, z);
      const i = start + k,
        j = start + ((k + 1) % n);
      if (start) indices.push(i - n, j - n, i, i, j - n, j);
    }
  }
  const last = xyz.length / 3 - n;
  for (let k = 1; k < n - 1; k++) indices.push(0, k + 1, k, last, last + k, last + k + 1);
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function buildChassis(env: TrainingEnvironment) {
  const root = env.subject;
  const paint = new THREE.MeshStandardMaterial({
    color: '#e31523',
    roughness: 0.24,
    metalness: 0.24,
  });
  const part = (geometry: THREE.BufferGeometry, position: Point, color?: string) => {
    const mesh = env.mesh(geometry, color ?? ivory, position, root);
    if (!color) mesh.material = paint;
    return mesh;
  };
  const box = (size: Point, position: Point, color?: string) =>
    part(new THREE.BoxGeometry(...size), position, color);
  const skin = (sections: Section[], color?: string) => part(bodywork(sections), [0, 0, 0], color);
  const tube = (points: Point[], radius: number, color = carbon) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    part(new THREE.TubeGeometry(curve, points.length > 2 ? 28 : 1, radius, 7), [0, 0, 0], color);
  };
  // Floor, diffuser, survival cell, raised nose and engine cover.
  skin(
    [
      [-1.33, 0.32, 0.095, 0.15],
      [-0.7, 0.79, 0.08, 0.15],
      [0.86, 0.8, 0.08, 0.16],
      [1.56, 0.5, 0.08, 0.21],
      [2.22, 0.51, 0.21, 0.31],
    ],
    carbon,
  );
  for (let i = -3; i <= 3; i++)
    box([0.018, 0.15, 0.54], [i * 0.15, 0.18, 1.99], satin).rotation.x = -0.19;
  skin([
    [-2.68, 0.055, 0.19, 0.235],
    [-2.59, 0.113, 0.18, 0.29],
    [-2.26, 0.135, 0.24, 0.365],
    [-1.45, 0.203, 0.33, 0.55],
    [-0.72, 0.31, 0.16, 0.694],
    [-0.43, 0.36, 0.13, 0.735],
    [0.27, 0.365, 0.13, 0.744],
    [0.68, 0.32, 0.14, 0.69],
    [1.62, 0.16, 0.17, 0.47],
    [2.16, 0.102, 0.24, 0.4],
  ]);
  skin([
    [0.21, 0.095, 0.68, 0.85],
    [0.32, 0.175, 0.6, 1.104],
    [0.48, 0.163, 0.53, 1.112],
    [0.95, 0.132, 0.38, 0.91],
    [1.56, 0.074, 0.32, 0.59],
    [1.97, 0.052, 0.32, 0.44],
  ]);
  skin(
    [
      [0.288, 0.082, 0.921, 1.02],
      [0.328, 0.125, 0.87, 1.07],
      [0.4, 0.1, 0.92, 1.01],
    ],
    carbon,
  );
  box([0.26, 0.041, 0.055], [0, 1.126, 0.41], gold);
  box([0.028, 0.031, 0.061], [0, 1.13, 0.38], carbon);
  skin(
    [
      [-2.55, 0.029, 0.291, 0.306],
      [-2.25, 0.045, 0.364, 0.377],
      [-1.45, 0.065, 0.55, 0.563],
      [-0.72, 0.11, 0.69, 0.708],
    ],
    ivory,
  );
  for (const s of [-1, 1]) {
    skin([
      [-0.49, 0.168, 0.48, 0.598, s * 0.526],
      [-0.36, 0.226, 0.34, 0.666, s * 0.544],
      [-0.08, 0.24, 0.235, 0.67, s * 0.547],
      [0.39, 0.235, 0.18, 0.6, s * 0.539],
      [0.94, 0.22, 0.155, 0.432, s * 0.462],
      [1.36, 0.135, 0.157, 0.32, s * 0.32],
      [1.73, 0.07, 0.16, 0.24, s * 0.244],
    ]);
    skin(
      [
        [-0.514, 0.156, 0.47, 0.579, s * 0.526],
        [-0.475, 0.176, 0.435, 0.596, s * 0.526],
        [-0.41, 0.165, 0.45, 0.58, s * 0.526],
      ],
      carbon,
    );
    // Follow the outside contour of the actual sidepod sections.
    skin(
      [
        [-0.36, 0.009, 0.434, 0.46, s * 0.768],
        [-0.08, 0.009, 0.36, 0.428, s * 0.787],
        [0.39, 0.009, 0.305, 0.38, s * 0.774],
        [0.94, 0.009, 0.273, 0.315, s * 0.682],
        [1.36, 0.006, 0.234, 0.24, s * 0.455],
      ],
      ivory,
    );
    for (let i = 0; i < 5; i++) {
      box(
        [0.13, 0.014, 0.034],
        [s * 0.522, 0.65 - i * 0.012, -0.032 + i * 0.081],
        carbon,
      ).rotation.set(0.142, s * 0.22, 0);
    }
    // Slotted floor edges and rear diffuser fences.
    for (let i = 0; i < 4; i++)
      box(
        [0.018, 0.086, 0.192],
        [s * (0.686 + i * 0.024), 0.199, 0.52 + i * 0.13],
        satin,
      ).rotation.y = s * 0.14;
    tube(
      [
        [s * 0.33, 0.62, -0.51],
        [s * 0.57, 0.744, -0.43],
      ],
      0.015,
    );
    box([0.17, 0.068, 0.075], [s * 0.564, 0.748, -0.434]);
    box([0.13, 0.043, 0.01], [s * 0.564, 0.751, -0.393], '#8cabbc');
    box([0.043, 0.094, 1.57], [s * 0.78, 0.176, 0.163], carbon);
    for (const z of axles) {
      for (const y of [0.244, 0.45]) {
        for (const dz of [-0.33, 0.35])
          tube(
            [
              [s * 0.143, y, z + dz],
              [s * 0.73, y - 0.034, z],
            ],
            0.024,
          );
      }
      tube(
        [
          [s * 0.18, 0.58, z + 0.22],
          [s * 0.71, 0.23, z],
        ],
        0.022,
        satin,
      );
    }
    // Front flaps rise and sweep back toward the endplates.
    for (let i = 0; i < 4; i++) {
      const flap = box(
        [0.935, 0.034, 0.156],
        [s * 0.484, 0.149 + i * 0.05, -2.62 + i * 0.14],
        i === 2 ? ivory : carbon,
      );
      flap.rotation.set(-0.22, -s * 0.095, s * 0.058);
    }
    box([0.04, 0.243, 0.61], [s * 0.957, 0.221, -2.395]).rotation.x = -0.12;
    box([0.038, 0.037, 0.53], [s * 0.974, 0.121, -2.417], carbon);
    for (let i = 0; i < 3; i++)
      box([0.006, 0.124, 0.032], [s * 0.979, 0.226, -2.54 + i * 0.065], ivory).rotation.x = 0.42;
    box([0.034, 0.42, 0.526], [s * 0.779, 0.864, 2.343]).rotation.x = -0.19;
    box([0.01, 0.067, 0.52], [s * 0.799, 0.846, 2.343], ivory).rotation.x = -0.19;
    tube(
      [
        [s * 0.113, 0.326, 2.1],
        [s * 0.124, 0.74, 2.243],
        [s * 0.168, 0.94, 2.42],
      ],
      0.034,
    );
    box([0.016, 0.197, 0.04], [s * 0.777, 0.825, 2.622], satin);
  }
  box([1.53, 0.048, 0.227], [0, 0.591, 2.282], carbon).rotation.x = -0.24;
  box([1.55, 0.079, 0.307], [0, 0.917, 2.27], carbon).rotation.x = -0.145;
  box([1.55, 0.06, 0.218], [0, 1.025, 2.492]).rotation.x = -0.45;
  lampLens(box([0.109, 0.174, 0.025], [0, 0.411, 2.243], carbon), '#ff1807', 3);
  // Recessed cockpit, helmet, visor and the three halo attachment points.
  const sphere = (p: Point, scale: Point, color: string) =>
    part(new THREE.SphereGeometry(1, 24, 14), p, color).scale.set(...scale);
  sphere([0, 0.735, -0.084], [0.287, 0.048, 0.435], carbon);
  sphere([0, 0.873, 0.01], [0.158, 0.172, 0.183], gold);
  sphere([0, 0.899, -0.037], [0.161, 0.069, 0.172], '#142e42');
  sphere([0, 0.91, -0.057], [0.148, 0.023, 0.159], '#376078');
  sphere([0, 0.814, 0.003], [0.152, 0.023, 0.174], '#1e3654');
  sphere([0, 0.987, 0.01], [0.12, 0.06, 0.135], ivory);
  tube(
    [
      [-0.29, 0.775, 0.258],
      [-0.308, 1.025, 0.135],
      [-0.295, 1.064, -0.248],
      [0, 1.045, -0.498],
      [0.295, 1.064, -0.248],
      [0.308, 1.025, 0.135],
      [0.29, 0.775, 0.258],
    ],
    0.033,
  );
  tube(
    [
      [0, 0.71, -0.562],
      [0, 1.042, -0.503],
    ],
    0.027,
  );
  env.batchStaticMeshes(root);
  for (const child of root.children)
    if (child instanceof THREE.Mesh && child.material === paint) {
      child.name = 'Body paint';
      child.userData.ownedMaterial = true;
    }
}

// The rounded shoulder, asymmetric paint marks and hub spokes all rotate
// about the axle. Steering happens on the outer (unspun) Y axis.
function wheel(env: TrainingEnvironment, side: number, front: boolean) {
  const group = new THREE.Group();
  const w = front ? 0.154 : 0.195;
  const profile = [
    [0.202, -w],
    [0.302, -w],
    [0.336, -w + 0.008],
    [0.356, -w + 0.029],
    [0.36, -w + 0.06],
    [0.36, w - 0.06],
    [0.356, w - 0.029],
    [0.336, w - 0.008],
    [0.302, w],
    [0.202, w],
  ];
  const tyre = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    40,
  );
  const colors = new Float32Array(tyre.attributes.position.count * 3);
  const tint = new THREE.Color();
  for (let i = 0; i < colors.length / 3; i++) {
    tint.set(i % 10 === 4 || i % 10 === 5 ? '#353435' : '#1c1e21').toArray(colors, i * 3);
  }
  tyre.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Separate rubber from the merged metal and sidewall details.
  const rubber = new THREE.Mesh(tyre, new THREE.MeshLambertMaterial({ vertexColors: true }));
  rubber.rotation.z = Math.PI / 2;
  rubber.castShadow = rubber.receiveShadow = rubber.userData.ownedMaterial = true;
  group.add(rubber);
  env.mesh(
    new THREE.CylinderGeometry(0.218, 0.218, w * 2, 32),
    satin,
    [0, 0, 0],
    group,
  ).rotation.z = Math.PI / 2;
  for (const [r, t, color] of [
    [0.296, 0.008, gold],
    [0.216, 0.012, '#91979a'],
    [0.074, 0.013, '#adb6bb'],
  ] as const) {
    env.mesh(new THREE.TorusGeometry(r, t, 6, 40), color, [side * w, 0, 0], group).rotation.y =
      Math.PI / 2;
  }
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const spoke = env.box(
      [0.014, 0.132, 0.022],
      '#6e767d',
      [side * (w + 0.003), 0.14 * Math.cos(a), 0.14 * Math.sin(a)],
      group,
    );
    spoke.rotation.x = a + 0.12;
  }
  for (const a of [0.8, 3.94]) {
    const mark = env.mesh(
      new THREE.TorusGeometry(0.265, 0.013, 5, 10, 0.56),
      gold,
      [side * (w + 0.002), 0, 0],
      group,
    );
    mark.rotation.set(a, Math.PI / 2, 0);
  }
  env.batchStaticMeshes(group);
  group.position.set(side * (0.984 - w), 0.36, front ? axles[0] : axles[1]);
  group.name = front ? 'Front slick' : 'Rear slick';
  return group;
}

function carShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'blur(6px)';
  ctx.fillRect(29, 45, 70, 166);
  for (const x of [15, 91]) for (const y of [45, 195]) ctx.fillRect(x, y, 22, 20);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.75, 6.1),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.017;
  mesh.userData.ownedMaterial = mesh.userData.ownedTexture = true;
  mesh.raycast = () => {};
  mesh.name = 'Underside shade';
  return mesh;
}

function numberPanel(number: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#161b21';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 124px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(number, 125, 109);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.43, 0.195),
    new THREE.MeshLambertMaterial({ map }),
  );
  mesh.position.set(0, 0.987, 2.609);
  mesh.rotation.x = 0.14;
  mesh.userData.ownedMaterial = mesh.userData.ownedTexture = true;
  return mesh;
}

export function buildFormulaCars(env: TrainingEnvironment) {
  const circuit = env.map.circuit!;
  buildChassis(env);
  for (const s of [-1, 1]) for (const front of [true, false]) env.subject.add(wheel(env, s, front));
  env.subject.add(carShadow());
  const drivers = [
    { distanceAt: (d: number) => d, paint: '#e31523', number: '07' },
    ...(circuit.followers ?? []),
  ];
  // Clone before attaching race numbers. Bodywork, wheel geometry, and
  // contact shading are shared, but only the red car is the photo subject.
  const models = drivers.map((_, i) => (i ? env.subject.clone() : env.subject));
  const field = models.map((car, i) => {
    const driver = drivers[i];
    const body = car.getObjectByName('Body paint') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    if (i) body.material = body.material.clone();
    body.material.color.set(driver.paint);
    car.getObjectByName('Underside shade')!.raycast = () => {};
    const rearNumber = numberPanel(driver.number);
    const noseNumber = rearNumber.clone();
    noseNumber.position.set(0, 0.637, -1.122);
    noseNumber.scale.set(0.53, 0.78, 1);
    noseNumber.rotation.set(-Math.PI / 2 - 0.195, 0, Math.PI);
    car.add(rearNumber, noseNumber);
    car.name = 'Formula ' + driver.number;
    env.group.add(car);
    const wheels = car.children.filter((o) => o instanceof THREE.Group);
    return (leadDistance: number) => {
      const distance = driver.distanceAt(leadDistance);
      const pose = circuit.pose(distance);
      car.position.set(pose.x, 0.035, pose.z);
      car.rotation.y = -pose.heading;
      const bend = circuit.pose(distance + 3).heading - circuit.pose(distance - 3).heading;
      const steer = -Math.atan(((axles[1] - axles[0]) * Math.sin(bend)) / 6);
      for (const wheel of wheels)
        wheel.rotation.set(
          -(pose.wheelDistance ?? distance) / circuit.car.wheelRadius,
          wheel.position.z < 0 ? steer : 0,
          0,
          'YXZ',
        );
      car.updateMatrixWorld(true);
    };
  });
  env.updateField = (distance) => field.forEach((update) => update(distance));
}
