import * as THREE from 'three';
import { facadeCanvas, facadeTexture, roomLighting } from './facade-lighting';
import { nightEmission } from './night-lighting';

// Shared, mipmapped surfaces keep the hundreds of small panes and pierced
// blocks legible at street level without an object for every slat or opening.
export const CERVINI_SCREEN = '#984a35',
  ELIAZO_SCREEN = '#bd6041';
export const JALOUSIE = '#495359',
  SASH = '#45505a',
  CASEMENT = '#293943';
export const GALLERY = '#1f2b30';
export const SCREEN_BACKING = '#2e2321';

export function residenceMaterial(color: string) {
  const screen = color === CERVINI_SCREEN || color === ELIAZO_SCREEN;
  if (color === SCREEN_BACKING) return screenBackingMaterial();
  if (color === GALLERY) return galleryMaterial();
  if (!screen && color !== JALOUSIE && color !== SASH && color !== CASEMENT) return;
  if (screen) return screenMaterial(color);
  return windowMaterial(color);
}

// Glass panes carry their transmission mask in the atlas alpha channel, so
// roomLight can vary brightness and warmth per occupied room behind them.
function windowMaterial(color: string) {
  const ctx = facadeCanvas(256);
  const { panes } = ctx;
  const fill = (tone: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, w, h);
  };
  const transmit = (x: number, y: number, w: number, h: number, alpha: number) => {
    panes.globalAlpha = alpha;
    panes.fillStyle = '#fff';
    panes.fillRect(x, y, w, h);
    panes.globalAlpha = 1;
  };
  const jalousie = color === JALOUSIE,
    room = color === SASH;
  const bar = jalousie ? '#b8b1a0' : room ? '#918c82' : '#171d20';
  fill(bar, 0, 0, 256, 256);
  const rows = jalousie ? 6 : room ? 4 : 3;
  for (let j = 0; j < rows; j++) {
    const h = 240 / rows;
    const y = j * h + 8;
    const glass = ctx.createLinearGradient(0, y, 0, y + h);
    glass.addColorStop(0, jalousie ? '#363d3f' : room ? '#667278' : '#566270');
    glass.addColorStop(1, jalousie ? '#565c55' : room ? '#787a72' : '#2e3940');
    ctx.fillStyle = glass;
    ctx.fillRect(7, y, 242, h - 5);
    transmit(7, y, 242, h - 5, jalousie ? 0.68 : 0.84);
    if (jalousie) {
      fill('#ece3c9', 7, y + h - 7, 242, 2);
      panes.clearRect(7, y + h - 7, 242, 2);
    }
  }
  fill(bar, 124, 5, 8, 246);
  panes.clearRect(124, 5, 8, 246);
  if (room) {
    for (let j = 1; j < 10; j++) {
      fill('#aca99e', j * 25, 7, 2.8, 242);
      panes.clearRect(j * 25, 7, 2.8, 242);
    }
    fill('#c6c0b2', 7, 127, 242, 5);
    panes.clearRect(7, 127, 242, 5);
  }
  const material = new THREE.MeshStandardMaterial({
    map: facadeTexture(ctx),
    roughness: 0.42,
  });
  nightEmission(material, '#ffffff', 1.05);
  material.customProgramCacheKey = () => 'campus-residence-window';
  material.onBeforeCompile = (shader) => {
    roomLighting(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
        #include <map_fragment>
        totalEmissiveRadiance = emissive * roomLight(vMapUv, texture2D(map, vMapUv).a);
      `,
    );
  };
  return material;
}

function screenMaterial(color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // One tile holds two staggered rows. Eliazo has broad six-pointed
  // openings. The much smaller Cervini blocks meet in a chevron.
  const star = color === ELIAZO_SCREEN;
  ctx.lineJoin = 'round';
  const pattern = (shift: number, weight: number, tone: string) => {
    ctx.strokeStyle = tone;
    ctx.lineWidth = weight;
    for (let row = -1; row <= 2; row++)
      for (let col = -1; col <= 2; col++) {
        const x = col * 256 + (row % 2) * 128,
          y = row * 128 + shift;
        ctx.beginPath();
        if (star) {
          for (let j = 0; j < 12; j++) {
            const a = (j * Math.PI) / 6;
            ctx.lineTo(x + Math.cos(a) * (j % 2 ? 42 : 127), y + Math.sin(a) * (j % 2 ? 32 : 85));
          }
          ctx.closePath();
        } else {
          ctx.moveTo(x - 128, y - 64);
          ctx.lineTo(x, y);
          ctx.lineTo(x + 128, y - 64);
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 64);
        }
        ctx.stroke();
      }
  };
  pattern(8, star ? 24 : 35, '#522b26');
  pattern(0, star ? 17 : 22, color);
  pattern(-4, star ? 5 : 7, star ? '#ea9b6c' : '#d4805b');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.86,
    alphaTest: 0.22,
  });
}

// The recessed galleries between tower fins carry a dim corridor glow in
// some bays while the soffits, rails and mullions remain in silhouette.
function galleryMaterial() {
  const ctx = facadeCanvas(256);
  ctx.fillStyle = GALLERY;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#151e22';
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 222, 256, 34);
  for (const x of [0, 63, 126, 189, 252]) ctx.fillRect(x, 0, 4, 256);
  const { panes } = ctx;
  panes.globalAlpha = 0.32;
  panes.fillStyle = '#fff';
  for (let x = 10; x < 256; x += 64) panes.fillRect(x, 26, 47, 190);
  panes.globalAlpha = 1;
  const material = new THREE.MeshStandardMaterial({
    map: facadeTexture(ctx),
    roughness: 0.55,
  });
  nightEmission(material, '#ffffff', 0.95);
  material.customProgramCacheKey = () => 'campus-residence-window';
  material.onBeforeCompile = (shader) => {
    roomLighting(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
        #include <map_fragment>
        totalEmissiveRadiance = emissive * roomLight(vMapUv, texture2D(map, vMapUv).a);
      `,
    );
  };
  return material;
}

// Light from stairwells and balconies behind the pierced block screens shows
// through the openings at night while the solid blocks stay in silhouette.
function screenBackingMaterial() {
  const ctx = facadeCanvas(64);
  ctx.fillStyle = SCREEN_BACKING;
  ctx.fillRect(0, 0, 64, 64);
  ctx.panes.globalAlpha = 0.34;
  ctx.panes.fillStyle = '#fff';
  ctx.panes.fillRect(0, 0, 64, 64);
  const material = new THREE.MeshLambertMaterial({ map: facadeTexture(ctx) });
  nightEmission(material, '#ffffff', 0.85);
  material.customProgramCacheKey = () => 'campus-residence-screen-backing';
  material.onBeforeCompile = (shader) => {
    roomLighting(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
        #include <map_fragment>
        totalEmissiveRadiance = emissive * roomLight(vMapUv, texture2D(map, vMapUv).a);
      `,
    );
  };
  return material;
}
