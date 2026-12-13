import * as THREE from 'three';
import { HELICOPTERS, type HelicopterModel } from '../flight/aircraft';
import { Parts, completeAircraft } from './airframe';
import { buildH125 } from './h125';
import { buildBlackHawk } from './black-hawk';

const steel = '#78828a',
  graphite = '#282e34';

// A separate spindle keeps tail-rotor cant independent of blade rotation.
function rotor(radius: number, hawk: boolean, tail: boolean) {
  const count = hawk ? 4 : tail ? 2 : 3;
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.049 * radius, 0.05 * radius, 0.032 * radius, 16).rotateZ(
      tail ? -Math.PI / 2 : 0,
    ),
    new THREE.MeshStandardMaterial({ color: steel, metalness: 0.55, roughness: 0.48 }),
  );
  hub.castShadow = hub.receiveShadow = true;
  hub.name = tail ? 'tail-rotor' : 'main-rotor';
  hub.userData.spinAxis = tail ? 'x' : 'y';
  hub.userData.radiansPerSecond = tail ? (hawk ? 95 : -115) : hawk ? 27 : -40;
  const disk = new THREE.Group();
  disk.rotation.z = tail ? -Math.PI / 2 : 0;
  disk.scale.setScalar(radius);
  hub.add(disk);
  const root = new Parts();
  root.tube([0, 0, 0], [0, 0.022, 0], 0.034, graphite, 0.026, 'metal');
  root.tube([0, 0.022, 0], [0, 0.024, 0], 0.021, steel, 0.021, 'metal');
  root.build(disk);
  const parts = new Parts();
  const w = tail ? 0.06 : hawk ? 0.033 : 0.032;
  parts.tube([0, -0.005, 0], [0.156, -0.005, 0], 0.02, steel, 0.012, 'metal');
  parts.box([0.085, 0.026, 0.052], [0.099, 0, 0], graphite, 0.006);
  parts.tube([0.03, -0.036, 0.02], [0.115, -0.006, 0.021], 0.004, steel, 0.004, 'metal');
  for (const x of [0.067, 0.105])
    parts.tube([x, 0.01, 0], [x, 0.017, 0], 0.009, steel, 0.009, 'metal');
  const swept = hawk && !tail;
  const tip = swept ? 0.057 : 0.006;
  const outline: [number, number][] = [
    [0.12, -w * 0.5],
    [0.17, -w],
    [0.89, -w],
    [0.997, tip - w * 0.64],
    [0.997, tip + w * 0.52],
    [0.91, w],
    [0.2, w],
    [0.12, w * 0.5],
  ];
  parts.plate(outline, 0.008, [0, 0, 0], hawk ? '#272d32' : '#303944');
  parts.box([0.71, 0.009, 0.004], [0.53, 0, -w + 0.002], '#717875');
  const marks = hawk ? [0.46, 0.505] : [0.8, 0.85, 0.89];
  for (const x of marks)
    parts.box(
      [hawk ? 0.009 : 0.023, 0.009, w * 2],
      [x, 0, 0],
      hawk ? '#747e80' : x === 0.85 ? '#ec6a30' : '#d8dedf',
    );
  if (!swept) parts.box([0.041, 0.009, w * 1.23], [0.976, 0, 0.004], hawk ? '#aaa799' : '#ffba43');
  const blade = new THREE.Group();
  parts.build(blade);
  for (let i = 0; i < count; i++) {
    const arm = i ? blade.clone() : blade;
    arm.rotation.y = (i * Math.PI * 2) / count;
    disk.add(arm);
  }
  hub.rotation[tail ? 'x' : 'y'] = tail ? Math.PI / 4 : hawk ? 0.11 : 0.22;
  return hub;
}

function camera(model: HelicopterModel) {
  const gimbal = new THREE.Group();
  const { cameraForward, cameraHeight } = HELICOPTERS[model];
  gimbal.position.set(0, cameraHeight, -cameraForward);
  const parts = new Parts();
  parts.oval([0.214, 0.214, 0.21], [0, 0, 0], model === 'black-hawk' ? '#495047' : '#a5aeb3');
  parts.tube([0, 0, -0.13], [0, 0, -0.196], 0.164, graphite, 0.135);
  parts.tube([0, 0, -0.195], [0, 0, -0.205], 0.119, steel);
  parts.tube([0, 0, -0.204], [0, 0, -0.215], 0.109, '#0b2436', 0.106, 'glass');
  parts.oval([0.082, 0.082, 0.022], [0, 0, -0.206], '#175066', 'glass');
  parts.build(gimbal);
  return gimbal;
}

export function createHelicopter(model: HelicopterModel = 'tracking-helicopter') {
  const hawk = model === 'black-hawk';
  const { mainDiameter, tailDiameter, tailZ, height, cameraForward, cameraHeight } =
    HELICOPTERS[model];
  const body = new THREE.Group();
  const airframe = new THREE.Group();
  airframe.position.y = -height / 2;
  body.add(airframe);
  const parts = new Parts();
  if (hawk) buildBlackHawk(parts);
  else buildH125(parts);

  const mast = hawk ? 3.43 : 2.99,
    boom = hawk ? 3.57 : 2.09;
  parts.tube(
    [0, mast - 0.87, 0],
    [0, mast - 0.17, 0],
    hawk ? 0.235 : 0.205,
    graphite,
    0.132,
    'metal',
  );
  parts.tube([0, mast - 0.38, 0], [0, mast, 0], 0.105, steel, 0.105, 'metal');
  for (const s of [-1, 1]) {
    for (const z of [-0.12, 0.12])
      parts.tube([s * 0.23, mast - 0.62, z], [s * 0.31, mast, z], 0.021, steel, 0.021, 'metal');
    const y = height / 2 + cameraHeight;
    parts.tube(
      [0, y + 0.36, -cameraForward + 0.08],
      [s * 0.216, y, -cameraForward],
      0.074,
      graphite,
      0.055,
    );
    parts.tube([s * 0.16, y, -cameraForward], [s * 0.258, y, -cameraForward], 0.085, steel, 0.071);
  }
  const main = rotor(mainDiameter / 2, hawk, false);
  main.position.y = mast;
  const spindle = new THREE.Group();
  spindle.position.set(hawk ? 0.39 : -0.34, boom, tailZ);
  spindle.rotation.z = hawk ? THREE.MathUtils.degToRad(20) : 0;
  parts.tube(
    [0, boom - (hawk ? 0.14 : 0), tailZ],
    [spindle.position.x, boom, tailZ],
    0.13,
    steel,
    0.075,
    'metal',
  );
  parts.build(airframe);
  const tail = rotor(tailDiameter / 2, hawk, true);
  spindle.add(tail);
  airframe.add(main, spindle);
  return completeAircraft(body, camera(model), [main, tail]);
}
