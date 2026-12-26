import * as THREE from 'three';
import { noiseTile } from './noise';

// A single printed surface avoids z-fighting between paint, pad and paving
// when the follow camera is only a few centimetres above the ground.
export function landingPad(x: number, z: number) {
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = '#3c4b54';
  ctx.fillRect(-512, -512, size, size);
  const ring = (radius: number, width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.stroke();
  };
  ring(503, 18, '#252f39');
  ring(462, 38, '#f9ae35');
  ring(391, 4, '#d6dad7');
  ctx.fillStyle = '#f2efe3';
  ctx.fillRect(-153, -206, 56, 412);
  ctx.fillRect(97, -206, 56, 412);
  ctx.fillRect(-97, -28, 194, 56);
  for (let i = 0; i < 48; i++) {
    ctx.fillRect(-3, -431, 6, i % 3 ? 10 : 23);
    ctx.rotate(Math.PI / 24);
  }
  ctx.fillStyle = '#f9ae35';
  ctx.beginPath();
  ctx.moveTo(0, -360);
  ctx.lineTo(55, -287);
  ctx.lineTo(0, -309);
  ctx.lineTo(-55, -287);
  ctx.fill();

  const print = ctx.getImageData(0, 0, size, size);
  const grain = noiseTile(size, [4, 3, 3, 3, 3, 4, 6, 10, 24], 205);
  for (let i = 0; i < grain.length; i++) {
    for (let c = 0; c < 3; c++) print.data[i * 4 + c] += grain[i];
  }
  ctx.putImageData(print, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.86, 128),
    new THREE.MeshLambertMaterial({ map: texture }),
  );
  mesh.userData.ownedTexture = mesh.userData.ownedMaterial = true;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.004, z);
  mesh.receiveShadow = true;
  return mesh;
}

// Recessed perimeter LEDs and their spill on the mat, in one draw. These
// sit on the surface and never participate in flight or camera raycasts.
export function padLights(
  x: number,
  z: number,
  radius: number,
  ground: (x: number, z: number) => number,
  material: THREE.MeshBasicMaterial,
) {
  const geometry = new THREE.RingGeometry(0, 1, 24, 6).rotateX(-Math.PI / 2);
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();
  const spill = ['#e6fff4', '#78ffce', '#125039', '#062b20', '#031710', '#010806', '#000000'];
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.round(Math.hypot(pos.getX(i), pos.getZ(i)) * 6);
    color.set(spill[ring]).toArray(colors, i * 3);
    pos.setY(i, ring <= 1 ? 0.004 : 0);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const lights = new THREE.InstancedMesh(geometry, material, 12);
  const transform = new THREE.Matrix4();
  const size = radius * 0.145;
  const lift = radius < 1 ? 0.006 : 0.022;
  for (let i = 0; i < lights.count; i++) {
    const a = (Math.PI * 2 * i) / lights.count;
    const px = x + radius * Math.sin(a),
      pz = z + radius * Math.cos(a);
    lights.setMatrixAt(
      i,
      transform.makeScale(size, 1, size).setPosition(px, ground(px, pz) + lift, pz),
    );
  }
  lights.raycast = () => {};
  return lights;
}
