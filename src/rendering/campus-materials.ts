import * as THREE from 'three';
import { campusSurface, RIVER } from './campus-surfaces';
import { residenceMaterial } from './residence-materials';

export const CLASSROOM = '#557079';
const brickColors = new Set(['#ae7258', '#bb6244', '#ad5844', '#b3664c']);
const foliageColors = new Set(['#325c36', '#416f3a', '#578341']);
export function campusMaterial(
  color: string,
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  if (color === CLASSROOM) return classroomGlass();
  const residence = residenceMaterial(color);
  if (residence) return residence;
  const map = campusSurface(color);
  if (color === RIVER) return new THREE.MeshStandardMaterial({ color, map, roughness: 0.38 });
  if (map) return new THREE.MeshLambertMaterial({ color, map });
  const glass = ['#486873', '#365c70', '#284859', '#243e4d', '#354357'].includes(color);
  // Matte architectural and landscape surfaces have zero metalness and no environment map;
  // MeshLambertMaterial matches their diffuse lighting at a fraction of the PBR fragment cost.
  const material = glass
    ? new THREE.MeshStandardMaterial({
        color,
        roughness: 0.28,
        metalness: 0.24,
      })
    : new THREE.MeshLambertMaterial({ color });
  if (glass) {
    // Keep shaded windows legible even without an environment map.
    material.emissive.set(color);
    material.emissiveIntensity = color === '#354357' ? 0.15 : 0.44;
  }
  const foliage = foliageColors.has(color);
  const vents = color === '#869093';
  const bark = color === '#625b46';
  if (!brickColors.has(color) && !foliage && !bark && !vents) return material;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // Neutral procedural surfaces preserve the photographed palette without external assets.
  ctx.fillStyle = '#b7b1a4';
  ctx.fillRect(0, 0, 256, 256);
  if (vents) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#ffffff';
    for (let j = 0; j < 10; j++) ctx.fillRect(4 + j * 23, 12, 16, 232);
    material.alphaTest = 0.26;
  } else if (foliage) {
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const x = ((((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1) * 256;
      const y = ((((Math.sin(i * 311.7) * 19341.31) % 1) + 1) % 1) * 256;
      const tone = 134 + (i % 121);
      ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 2 + (i % 7), 1 + (i % 4), i * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    material.emissive.set(color);
    material.emissiveIntensity = 0.16;
  } else if (bark) {
    ctx.fillStyle = '#dddddd';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      const x = ((((Math.sin(i * 73) * 13337) % 1) + 1) % 1) * 256;
      ctx.strokeStyle = i % 3 ? '#b2b2b2' : '#efefef';
      ctx.lineWidth = 1 + (i % 2);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 6, 80, x - 5, 170, x + 2, 256);
      ctx.stroke();
    }
  } else {
    for (let row = 0; row < 16; row++)
      for (let col = -1; col < 8; col++) {
        const tone = 205 + Math.floor((Math.sin(row * 17 + col * 31) * 0.5 + 0.5) * 42);
        ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
        ctx.fillRect(col * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
      }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.5, 0.5);
  if (vents) texture.repeat.set(0.7, 1);
  texture.anisotropy = 4;
  // Diffuse detail keeps the leaf/bark pattern without derivative-heavy bump shading.
  if (foliage || bark) texture.repeat.set(foliage ? 3 : 2, foliage ? 2 : 1);
  material.map = texture;
  return material;
}

// An aluminum casement with a transom and partly lowered blinds. The
// repeat is one paired window, independent of the size of the opening.
function classroomGlass() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3f4948';
  ctx.fillRect(0, 0, 256, 256);
  for (const left of [6, 132]) {
    const glass = ctx.createLinearGradient(0, 8, 0, 248);
    glass.addColorStop(0, '#48616b');
    glass.addColorStop(0.36, '#8ca6a8');
    glass.addColorStop(0.58, '#637f84');
    glass.addColorStop(1, '#384f56');
    ctx.fillStyle = glass;
    ctx.fillRect(left, 7, 118, 242);
    ctx.fillStyle = '#bebfb2';
    ctx.fillRect(left, 7, 2, 242);
    ctx.fillRect(left, 59, 118, 4);
    ctx.fillStyle = '#3d5050';
    ctx.fillRect(left, 63, 118, 5);
    ctx.fillStyle = '#b5b7ab80';
    const bottom = left === 6 ? 119 : 88;
    for (let y = 68; y < bottom; y += 7) ctx.fillRect(left, y, 118, 5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.46 });
}
