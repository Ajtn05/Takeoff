import * as THREE from 'three';
import { beam } from './architectural-detail';
import { nightEmission } from './night-lighting';
import type { TrainingEnvironment } from './training-environment';

// The arrows and small exit legends share one weathered, reflective panel.
function directionSign(reverse: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#263862';
  ctx.fillRect(0, 0, 1536, 256);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#babfc9';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ededdf';
  const words = (text: string, x: number, y: number, w: number) => {
    ctx.font = '600 57px Arial, sans-serif';
    ctx.fillText(text, x, y, w);
  };
  if (reverse) {
    ctx.strokeRect(6, 6, 490, 244);
    ctx.strokeRect(508, 6, 1022, 244);
    words('NO ENTRY', 252, 80, 434);
    ctx.fillStyle = '#bd3c38';
    ctx.beginPath();
    ctx.arc(252, 164, 62, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#ededdf';
    ctx.fillRect(202, 151, 100, 26);
    words('GATE 3.2    EXIT TO AURORA BLVD. ↑', 1019, 102, 930);
    words('GATE 3.5    EXIT TO U.P.                     ↑', 1019, 194, 930);
  } else {
    for (const [i, first, second] of [
      ['EXIT GATE', '3.2 & 3.5'],
      ['SDC', ''],
      ['HIGH SCHOOL', 'MORO'],
      ['JESUIT', 'RESIDENCE'],
    ].map(([a, b], i) => [i, a, b] as const)) {
      const x = i * 384 + 192;
      ctx.strokeRect(x - 187, 7, 374, 242);
      words(first, x, 70, 349);
      if (second) words(second, x, 129, 345);
    }
    for (const [x, angle] of [
      [384, Math.PI],
      [960, Math.PI / 2],
      [1344, 0],
    ]) {
      ctx.save();
      ctx.translate(x, 188);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(55, 0);
      ctx.lineTo(1, 47);
      ctx.lineTo(1, 21);
      ctx.lineTo(-54, 21);
      ctx.lineTo(-54, -21);
      ctx.lineTo(1, -21);
      ctx.lineTo(1, -47);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const sign = new THREE.MeshLambertMaterial({ map, emissiveMap: map });
  nightEmission(sign, '#e2ecff', 0.48);
  return sign;
}

export function buildMasterson(env: TrainingEnvironment) {
  const { north, south, cabinets, cones } = env.map.fixtures!.masterson;
  const draw = env.mesh.bind(env);
  const steel = '#646867';
  for (const { frame, bottom, supports, reverse } of [north, south]) {
    const at = (u: number, y: number, d = 0) => frame.vertex(u, bottom + y, d);
    for (const { u, y } of supports) {
      beam(draw, 0, frame.vertex(u, y, 0), at(u, 1.47), 0.21, steel);
      env.box([0.43, 0.33, 0.43], '#999589', frame.vertex(u, y + 0.15, 0)).rotation.y = frame.yaw;
      const side = Math.sign(u);
      beam(draw, 0, at(side * 3.66, 0), at(u, 1.39), 0.073, steel);
    }
    for (const y of [0.04, 1.41])
      beam(draw, 0, at(-frame.span / 2, y), at(frame.span / 2, y), 0.098, steel);
    env.box([7.26, 1.23, 0.089], '#848682', at(0, 0.725)).rotation.y = frame.yaw;
    for (let i = -3; i <= 3; i++)
      beam(draw, 0, at(i * 1.21, 0.04, 0.065), at(i * 1.21, 1.41, 0.065), 0.074, steel);
    const face = env.mesh(new THREE.PlaneGeometry(7.26, 1.23), steel, at(0, 0.725, -0.049));
    face.material = directionSign(reverse);
    face.rotation.y = frame.yaw;
    face.userData.ownedMaterial = face.userData.ownedTexture = true;
  }
  for (const [x, z] of cabinets) {
    const y = env.map.ground(x, z);
    env.box([2.15, 0.23, 1.24], '#999589', [x, y + 0.115, z]);
    env.box([2, 1.43, 1.13], '#374c41', [x, y + 0.93, z]);
    env.box([2.09, 0.103, 1.23], '#516559', [x, y + 1.7, z]);
    for (const side of [-1, 1]) {
      for (const sign of [-1, 1]) {
        const u = x + sign * 0.49;
        env.box([0.943, 1.32, 0.03], '#415c4d', [u, y + 0.93, z + 0.57 * side]);
        for (let j = 0; j < 5; j++)
          env.box([0.67, 0.037, 0.05], '#253830', [u, y + 0.39 + j * 0.063, z + 0.6 * side]);
      }
      env.box([0.18, 0.17, 0.03], '#dbac42', [x + 0.33, y + 1.33, z + 0.598 * side]);
    }
  }
  for (const [x, z] of cones) {
    const y = env.map.ground(x, z) + 0.087;
    env.box([0.4, 0.055, 0.4], '#4b4842', [x, y + 0.028, z]).rotation.y = 0.36;
    for (const [a, b, color] of [
      [0.05, 0.35, '#cb5b32'],
      [0.35, 0.5, '#f1ead9'],
      [0.5, 0.75, '#df6734'],
    ] as const)
      env.mesh(new THREE.CylinderGeometry(0.17 - 0.187 * b, 0.17 - 0.187 * a, b - a, 10), color, [
        x,
        y + (a + b) / 2,
        z,
      ]);
  }
}
