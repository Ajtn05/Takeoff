import * as THREE from 'three';
import { campusSurface, RIVER, scannedMaterial } from './campus-surfaces';
import { residenceMaterial } from './residence-materials';
import { litWindows, nightEmission } from './night-lighting';
import { reflectCampus } from './campus-textures';

export const CLASSROOM = '#557079';
const foliageColors = new Set(['#325c36', '#416f3a', '#578341']);
let sharedFoliageTexture: THREE.CanvasTexture | undefined;

function foliageTexture(): THREE.CanvasTexture {
  if (sharedFoliageTexture) return sharedFoliageTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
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
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.repeat.set(3, 2);
  sharedFoliageTexture = texture;
  return texture;
}

export function campusMaterial(
  color: string,
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  if (color === CLASSROOM) return classroomGlass();
  const residence = residenceMaterial(color);
  if (residence) return residence;
  const scan = scannedMaterial(color);
  if (scan) return scan;
  const map = campusSurface(color);
  if (color === RIVER) return new THREE.MeshStandardMaterial({ color, map, roughness: 0.38 });
  if (map) return new THREE.MeshLambertMaterial({ color, map });
  const glass = ['#486873', '#365c70', '#284859', '#243e4d', '#354357'].includes(color);
  // Reserve specular environment lookups for glazing, solar panels and water.
  const material = glass
    ? new THREE.MeshStandardMaterial({
        color,
        roughness: 0.28,
        metalness: 0.24,
      })
    : new THREE.MeshLambertMaterial({ color });
  if (glass) {
    // A little light through the pane in addition to sky reflections.
    material.emissive.set(color);
    material.emissiveIntensity = color === '#354357' ? 0.09 : 0.18;
    // The Church of the Gesù has a continuous glazed lantern and fanlights.
    if (color === '#365c70') nightEmission(material, '#ffcf87', 0.36);
    material.customProgramCacheKey = () => 'campus-glass';
    material.onBeforeCompile = (shader) => reflectCampus(shader, 'garden', '.32');
  }
  const foliage = foliageColors.has(color);
  const vents = color === '#869093';
  if (!foliage && !vents) return material;
  if (foliage) {
    material.emissive.set(color);
    material.emissiveIntensity = 0.16;
    material.map = foliageTexture();
    return material;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#ffffff';
  for (let j = 0; j < 10; j++) ctx.fillRect(4 + j * 23, 12, 16, 232);
  material.alphaTest = 0.26;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.7, 1);
  texture.anisotropy = 4;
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
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.38 });
  material.customProgramCacheKey = () => 'campus-classroom';
  material.onBeforeCompile = (shader) => reflectCampus(shader, 'garden', '.23');
  litWindows(material);
  return material;
}
