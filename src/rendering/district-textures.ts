import * as THREE from 'three';
import {
  facadeCanvas,
  facadeTexture,
  roomLighting,
  shadeGlass,
  type FacadeContext,
} from './facade-lighting';
import { nightEmission } from './night-lighting';
import { apartmentWindows, WINDOW_GRID } from './avenue-finishes';

// The neighborhood facade atlas shares one repeat across every generic
// building. Rows are counted from the bottom of the canvas so they match
// the increasing V coordinate up a wall:
//
//   7  commercial upper storey
//   6  commercial ground floor
//   5  walk-up upper storey C
//   4  walk-up upper storey B
//   3  walk-up upper storey A
//   2  walk-up ground floor
//   1  house upper storey
//   0  house ground floor
export const DISTRICT_GRID = 8;
const CELL = 128;
const SIZE = DISTRICT_GRID * CELL;

let facades: THREE.DataTexture | undefined;
let metalRoof: THREE.CanvasTexture | undefined;
let flatRoof: THREE.CanvasTexture | undefined;

function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}

function finish(canvas: HTMLCanvasElement, repeat = false) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
  }
  return texture;
}

function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// Neutral rendered walls carry their hue from the vertex colour, keeping the
// atlas reusable across every building in a cell. Slightly different plaster
// shades, damp streaks and floor grime break up long rows of houses.
function wall(ctx: CanvasRenderingContext2D, seed: number, tone = 0) {
  const rnd = random(seed);
  const gradient = ctx.createLinearGradient(0, 0, 0, CELL);
  gradient.addColorStop(0, `rgb(${236 + tone},${234 + tone},${228 + tone})`);
  gradient.addColorStop(1, `rgb(${219 + tone},${217 + tone},${209 + tone})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, CELL, CELL);
  for (let i = 0; i < 24; i++) {
    const x = rnd() * CELL;
    const y = rnd() * CELL;
    const w = 4 + rnd() * 26;
    const h = 1 + rnd() * 5;
    ctx.fillStyle = rnd() < 0.55 ? 'rgba(78,79,73,.032)' : 'rgba(255,255,250,.055)';
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 7; i++) {
    const x = rnd() * CELL;
    const h = 18 + rnd() * 70;
    const stain = ctx.createLinearGradient(0, 0, 0, h);
    stain.addColorStop(0, 'rgba(74,74,66,.10)');
    stain.addColorStop(1, 'rgba(74,74,66,0)');
    ctx.fillStyle = stain;
    ctx.fillRect(x, 0, 2 + rnd() * 6, h);
  }
  // A thin shaded slab line grounds each storey.
  box(ctx, 0, CELL - 6, CELL, 6, 'rgba(73,73,67,.18)');
  box(ctx, 0, CELL - 7, CELL, 1, 'rgba(255,255,247,.28)');
}

function glass(
  ctx: FacadeContext,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  louvered: boolean,
  grille = false,
  awning = false,
) {
  const rnd = random(seed);
  box(ctx, x - 3, y - 3, w + 6, h + 6, '#d2d1ca');
  box(ctx, x - 1, y - 1, w + 2, h + 2, '#777c7a');
  const reflection = ctx.createLinearGradient(x, y, x + w * 0.8, y + h);
  reflection.addColorStop(0, '#506c78');
  reflection.addColorStop(0.4, '#7c98a0');
  reflection.addColorStop(0.72, '#425c68');
  reflection.addColorStop(1, '#314752');
  ctx.fillStyle = reflection;
  ctx.fillRect(x, y, w, h);
  ctx.panes.fillRect(x, y, w, h);
  // Curtains or a partly lowered roller blind, kept pale behind the glass.
  if (rnd() < 0.62) {
    const cover = 0.22 + rnd() * 0.35;
    shadeGlass(ctx, x, y, w * cover, h);
    box(ctx, x, y, w * cover, h, 'rgba(231,225,207,.58)');
  }
  if (rnd() < 0.46) {
    const drop = 6 + rnd() * h * 0.38;
    shadeGlass(ctx, x, y, w, drop);
    box(ctx, x, y, w, drop, 'rgba(233,229,216,.62)');
    for (let sy = y + 3; sy < y + drop; sy += 4) box(ctx, x, sy, w, 1, 'rgba(72,82,88,.22)');
    box(ctx, x, y + drop - 2, w, 2, 'rgba(54,62,66,.38)');
  }
  if (louvered) {
    for (let sy = y + 3; sy < y + h - 2; sy += 5) {
      ctx.panes.clearRect(x, sy, w, 1);
      box(ctx, x, sy, w, 2, 'rgba(32,45,52,.62)');
      box(ctx, x, sy + 2, w, 1, 'rgba(213,219,214,.3)');
    }
  } else {
    ctx.panes.clearRect(x + w / 2 - 1, y, 2, h);
    if (w > 34) ctx.panes.clearRect(x, y + h * 0.44, w, 2);
    box(ctx, x + w / 2 - 1, y, 2, h, '#a4a8a4');
    if (w > 34) box(ctx, x, y + h * 0.44, w, 2, '#9da29f');
  }
  if (grille) {
    const bars = Math.max(2, Math.round(w / 9));
    for (let i = 1; i < bars; i++) {
      ctx.panes.clearRect(x + (i * w) / bars, y, 1.4, h);
      box(ctx, x + (i * w) / bars, y, 1.4, h, '#4a5352');
    }
    for (const sy of [y + h * 0.35, y + h * 0.68]) {
      ctx.panes.clearRect(x, sy, w, 1.3);
      box(ctx, x, sy, w, 1.3, '#4a5352');
    }
  }
  box(ctx, x - 3, y + h + 2, w + 6, 3, '#b9b8b0');
  box(ctx, x - 3, y + h + 5, w + 6, 2, 'rgba(65,66,61,.3)');
  if (awning) {
    const awn = ctx.createLinearGradient(0, y - 9, 0, y - 1);
    awn.addColorStop(0, 'rgba(86,87,82,.75)');
    awn.addColorStop(1, 'rgba(150,150,142,.72)');
    ctx.fillStyle = awn;
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 8);
    ctx.lineTo(x + w + 6, y - 8);
    ctx.lineTo(x + w + 2, y - 1);
    ctx.lineTo(x - 2, y - 1);
    ctx.closePath();
    ctx.fill();
    box(ctx, x - 6, y - 8, w + 12, 2, 'rgba(50,52,49,.6)');
  }
}

function door(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  awning = false,
) {
  box(ctx, x - 3, y - 3, w + 6, h + 3, '#c9c8c0');
  box(ctx, x, y, w, h, color);
  const panel = ctx.createLinearGradient(x, 0, x + w, 0);
  panel.addColorStop(0, 'rgba(255,255,245,.12)');
  panel.addColorStop(0.5, 'rgba(0,0,0,.06)');
  panel.addColorStop(1, 'rgba(0,0,0,.18)');
  ctx.fillStyle = panel;
  ctx.fillRect(x, y, w, h);
  box(ctx, x + 4, y + 7, w - 8, h * 0.34, 'rgba(31,36,38,.26)');
  box(ctx, x + 4, y + h * 0.5, w - 8, h * 0.38, 'rgba(31,36,38,.2)');
  box(ctx, x, y, w, 3, 'rgba(238,235,225,.36)');
  box(ctx, x + w - 9, y + h * 0.5, 3, 13, '#c9c7b8');
  box(ctx, x - 3, y + h - 2, w + 6, 4, '#a8a69d');
  if (awning) {
    ctx.fillStyle = 'rgba(86,89,86,.78)';
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 9);
    ctx.lineTo(x + w + 6, y - 9);
    ctx.lineTo(x + w + 2, y - 2);
    ctx.lineTo(x - 2, y - 2);
    ctx.closePath();
    ctx.fill();
    box(ctx, x - 6, y - 9, w + 12, 2, 'rgba(51,53,50,.64)');
  }
}

function acUnit(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  box(ctx, x - 2, y - 2, w + 4, h + 4, '#8d918e');
  box(ctx, x, y, w, h, '#c8cbc6');
  box(ctx, x + 2, y + 2, w - 4, h - 4, '#b7bab5');
  ctx.strokeStyle = 'rgba(54,59,58,.66)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(x + w * 0.42, y + h * 0.5, Math.min(w, h) * 0.27, 0, Math.PI * 2);
  ctx.stroke();
  for (let j = 1; j < 4; j++)
    box(ctx, x + w * 0.42 - 6, y + h * 0.5 - 2 + j * 2.5, 12, 1, 'rgba(68,74,72,.52)');
  box(ctx, x + w - 9, y + 3, 5, h - 6, 'rgba(87,92,90,.45)');
  box(ctx, x, y + h + 2, w, 2, 'rgba(56,59,56,.32)');
}

function meterBox(ctx: CanvasRenderingContext2D, x: number, y: number) {
  box(ctx, x, y, 15, 21, '#b9bab3');
  box(ctx, x + 2, y + 2, 11, 8, '#7d8382');
  box(ctx, x + 2, y + 12, 11, 5, 'rgba(94,99,96,.55)');
  box(ctx, x + 6, y - 7, 2, 7, '#898b84');
  box(ctx, x - 8, y + 10, 8, 2, '#898b84');
}

function shutter(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  box(ctx, x - 3, y - 3, w + 6, h + 6, '#8e918c');
  box(ctx, x, y, w, h, '#bfc1ba');
  for (let sy = y + 2; sy < y + h; sy += 6) {
    box(ctx, x, sy, w, 2, 'rgba(72,76,74,.4)');
    box(ctx, x, sy + 3, w, 1, 'rgba(240,239,230,.35)');
  }
  box(ctx, x, y + h - 6, w, 5, '#7e827e');
  box(ctx, x + w / 2 - 6, y + h - 5, 12, 2, '#4d5352');
}

function awningBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  color = 'rgba(79,93,98,.8)',
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - 4, y + 10);
  ctx.lineTo(x + 4, y + 10);
  ctx.closePath();
  ctx.fill();
  box(ctx, x, y, w, 2, 'rgba(42,45,44,.62)');
  box(ctx, x + 4, y + 10, w - 8, 2, 'rgba(48,51,49,.32)');
}

function drawHouseGround(ctx: FacadeContext, variant: number) {
  wall(ctx, 1100 + variant * 17);
  switch (variant) {
    case 0:
      door(ctx, 20, 50, 34, 74, '#6c5441', true);
      glass(ctx, 72, 54, 38, 34, 31, false, true);
      break;
    case 1:
      glass(ctx, 13, 50, 42, 36, 41, true, true);
      glass(ctx, 73, 50, 42, 36, 42, true, true);
      break;
    case 2:
      door(ctx, 47, 48, 34, 76, '#4f6570');
      glass(ctx, 8, 58, 27, 30, 43, true);
      glass(ctx, 93, 58, 27, 30, 44, true);
      break;
    case 3:
      glass(ctx, 12, 44, 52, 40, 45, true, true, true);
      meterBox(ctx, 86, 70);
      box(ctx, 78, 104, 30, 20, '#b9bab3');
      for (let k = 0; k < 4; k++) box(ctx, 81, 108 + k * 4, 24, 2, 'rgba(87,92,90,.5)');
      break;
    case 4:
      glass(ctx, 18, 54, 38, 34, 46, false, true);
      door(ctx, 74, 50, 34, 74, '#795c49', true);
      break;
    case 5:
      // Sari-sari counter with a propped awning and stocked shelves.
      awningBand(ctx, 8, 35, 112);
      box(ctx, 12, 47, 104, 78, '#a9aaa2');
      box(ctx, 17, 52, 94, 43, '#3d4b4e');
      for (let row = 0; row < 3; row++) {
        box(ctx, 19, 56 + row * 13, 90, 2, '#87867c');
        for (let col = 0; col < 12; col++) {
          const tone = ['#b8a68a', '#99a89c', '#b3846f', '#c3ba9f'][(col + row) % 4];
          box(ctx, 21 + col * 7.3, 58 + row * 13, 5, 8, tone);
        }
      }
      box(ctx, 13, 96, 102, 23, '#c1bfb5');
      box(ctx, 13, 96, 102, 3, '#87877f');
      for (let col = 0; col < 7; col++) {
        box(ctx, 20 + col * 14, 103, 9, 10, 'rgba(96,100,96,.45)');
      }
      box(ctx, 16, 119, 97, 5, 'rgba(62,64,60,.35)');
      break;
    case 6:
      // Covered carport bay with a metal gate.
      box(ctx, 10, 46, 108, 82, '#b8b6ad');
      box(ctx, 17, 52, 94, 70, '#9fa4a0');
      for (let gx = 24; gx < 108; gx += 10) box(ctx, gx, 55, 3, 64, '#7d8380');
      box(ctx, 17, 98, 94, 3, '#7d8380');
      box(ctx, 8, 42, 112, 7, '#777c79');
      break;
    default:
      glass(ctx, 20, 45, 34, 34, 47, true, true);
      meterBox(ctx, 88, 58);
      box(ctx, 80, 92, 25, 18, '#b1b2aa');
      for (let k = 0; k < 3; k++) box(ctx, 83, 96 + k * 4, 19, 2, 'rgba(85,90,87,.5)');
      box(ctx, 18, 104, 40, 3, '#969890');
      box(ctx, 26, 96, 24, 8, '#898d88');
  }
}

function drawHouseUpper(ctx: FacadeContext, variant: number) {
  wall(ctx, 1200 + variant * 19, 1);
  switch (variant) {
    case 0:
      glass(ctx, 14, 46, 42, 36, 61, false, true);
      glass(ctx, 72, 46, 42, 36, 62, false, true);
      break;
    case 1:
      glass(ctx, 28, 44, 72, 38, 63, true, false, true);
      break;
    case 2:
      glass(ctx, 22, 44, 56, 36, 64, false, true);
      acUnit(ctx, 86, 87, 30, 21);
      break;
    case 3:
      glass(ctx, 18, 48, 44, 34, 65, true, true);
      glass(ctx, 74, 48, 32, 34, 66, true, true);
      break;
    case 4:
      glass(ctx, 16, 42, 96, 28, 67, false, false, true);
      box(ctx, 16, 76, 96, 4, '#b3b4ad');
      break;
    case 5:
      box(ctx, 20, 50, 16, 16, '#8d928f');
      for (let k = 0; k < 4; k++) box(ctx, 23, 53 + k * 3, 10, 1, '#575d5c');
      glass(ctx, 54, 45, 54, 38, 68, true, true);
      break;
    case 6:
      // Narrow balcony rail under a pair of tall windows.
      glass(ctx, 16, 38, 40, 44, 69, true, false);
      glass(ctx, 72, 38, 40, 44, 70, true, false);
      for (let rx = 8; rx <= 120; rx += 9) box(ctx, rx, 91, 2, 24, '#6d7472');
      box(ctx, 6, 88, 116, 4, '#777d7a');
      box(ctx, 6, 113, 116, 4, '#777d7a');
      break;
    default:
      glass(ctx, 34, 44, 60, 36, 71, false, true, true);
      box(ctx, 96, 66, 14, 3, '#969890');
      box(ctx, 12, 100, 26, 15, '#b9bab3');
      for (let k = 0; k < 3; k++) box(ctx, 15, 104 + k * 3, 20, 1, 'rgba(85,90,87,.48)');
  }
}

function drawWalkupGround(ctx: FacadeContext, variant: number) {
  wall(ctx, 2100 + variant * 23, -2);
  switch (variant) {
    case 0:
      // Street-level shop glass with a shallow sign band.
      box(ctx, 8, 28, 112, 16, '#666e70');
      box(ctx, 12, 31, 104, 10, 'rgba(210,208,198,.6)');
      box(ctx, 8, 46, 112, 80, '#c5c4bc');
      box(ctx, 13, 51, 70, 56, '#3e565f');
      box(ctx, 44, 53, 2, 52, '#98a19f');
      box(ctx, 16, 57, 26, 44, 'rgba(144,170,176,.55)');
      box(ctx, 50, 57, 30, 44, 'rgba(116,144,153,.55)');
      box(ctx, 89, 51, 26, 73, '#535d60');
      box(ctx, 92, 55, 20, 34, '#40545c');
      box(ctx, 92, 94, 20, 24, '#6b5a47');
      break;
    case 1:
      shutter(ctx, 14, 42, 100, 80);
      box(ctx, 10, 31, 108, 13, '#b7b4a8');
      break;
    case 2:
      // Double glass lobby doors under a canopy.
      awningBand(ctx, 10, 34, 108, 'rgba(72,83,87,.8)');
      box(ctx, 16, 48, 96, 78, '#aeb0ab');
      box(ctx, 21, 53, 40, 70, '#4a616b');
      box(ctx, 67, 53, 40, 70, '#4a616b');
      box(ctx, 60, 53, 3, 70, '#8d9492');
      box(ctx, 25, 58, 32, 29, 'rgba(157,180,183,.5)');
      box(ctx, 71, 58, 32, 29, 'rgba(137,163,169,.5)');
      box(ctx, 42, 88, 2, 13, '#c8c8bd');
      box(ctx, 83, 88, 2, 13, '#c8c8bd');
      box(ctx, 18, 122, 92, 4, '#8e8e86');
      break;
    case 3:
      // Small neighborhood storefront with stocked shelves.
      awningBand(ctx, 8, 37, 112, 'rgba(88,92,75,.82)');
      box(ctx, 10, 48, 108, 80, '#aeb0a8');
      box(ctx, 15, 53, 98, 43, '#3f4d4c');
      for (let row = 0; row < 3; row++) {
        box(ctx, 17, 57 + row * 13, 94, 2, '#888a7e');
        for (let col = 0; col < 13; col++) {
          const tone = ['#bfb39a', '#93a59a', '#ac806b', '#c7bda2'][(col + row * 2) % 4];
          box(ctx, 19 + col * 7, 59 + row * 13, 5, 8, tone);
        }
      }
      box(ctx, 10, 98, 108, 23, '#bcbbb0');
      break;
    case 4:
      shutter(ctx, 18, 45, 92, 77);
      box(ctx, 10, 34, 108, 10, '#777e7f');
      break;
    case 5:
      // Small cafe window and door with a striped awning.
      box(ctx, 8, 35, 112, 15, '#8a8a80');
      for (let sx = 10; sx < 118; sx += 14) box(ctx, sx, 35, 7, 15, '#b6b3a5');
      box(ctx, 14, 50, 72, 49, '#3f535b');
      box(ctx, 20, 54, 59, 41, 'rgba(169,188,189,.42)');
      box(ctx, 46, 51, 2, 46, '#9da5a1');
      door(ctx, 89, 56, 24, 66, '#4d6268');
      break;
    case 6:
      door(ctx, 20, 52, 32, 72, '#5f6a6b', true);
      meterBox(ctx, 66, 66);
      box(ctx, 88, 62, 25, 31, '#a8aaa4');
      for (let k = 0; k < 5; k++) box(ctx, 91, 66 + k * 5, 19, 2, 'rgba(74,79,77,.45)');
      box(ctx, 91, 88, 5, 5, '#5a605f');
      break;
    default:
      shutter(ctx, 12, 44, 58, 78);
      door(ctx, 82, 52, 28, 72, '#586468');
      box(ctx, 76, 36, 42, 10, '#767d7c');
  }
}

function drawWalkupUpper(ctx: FacadeContext, variant: number, floor: number) {
  wall(ctx, 2300 + variant * 29 + floor * 71, floor);
  const seed = 300 + variant * 13 + floor * 7;
  switch (variant) {
    case 0:
      glass(ctx, 12, 42, 44, 38, seed, false, false);
      glass(ctx, 72, 42, 44, 38, seed + 1, false, false);
      break;
    case 1:
      glass(ctx, 18, 41, 60, 39, seed, false, true, true);
      acUnit(ctx, 88, 83, 27, 21);
      break;
    case 2:
      glass(ctx, 32, 40, 64, 40, seed, true, false);
      break;
    case 3:
      // Recessed balcony with a metal balustrade.
      box(ctx, 10, 38, 108, 80, 'rgba(82,87,86,.16)');
      glass(ctx, 18, 44, 42, 45, seed, false, false);
      glass(ctx, 70, 44, 42, 45, seed + 1, false, false);
      for (let x = 12; x <= 116; x += 8) box(ctx, x, 82, 2, 28, '#6f7674');
      box(ctx, 8, 79, 112, 4, '#7b817e');
      box(ctx, 8, 108, 112, 4, '#7b817e');
      break;
    case 4:
      glass(ctx, 14, 45, 42, 35, seed, true, true);
      glass(ctx, 72, 45, 42, 35, seed + 1, true, true);
      awningBand(ctx, 62, 34, 62, 'rgba(94,97,88,.68)');
      break;
    case 5:
      glass(ctx, 20, 38, 88, 27, seed, false, false);
      acUnit(ctx, 84, 88, 28, 19);
      break;
    case 6:
      glass(ctx, 14, 43, 38, 36, seed, false, true);
      glass(ctx, 76, 43, 38, 36, seed + 1, false, true);
      box(ctx, 60, 58, 12, 14, '#b0b1a9');
      break;
    default:
      // Plain service bay with louvered vent, meter box and pipe.
      box(ctx, 30, 50, 38, 24, '#969b97');
      for (let k = 0; k < 6; k++) box(ctx, 33, 53 + k * 3.5, 32, 1.6, 'rgba(66,71,68,.55)');
      meterBox(ctx, 86, 59);
      box(ctx, 14, 90, 78, 3, '#8b8f8a');
      box(ctx, 108, 16, 3, 104, '#9a9c95');
  }
}

function drawCommercialGround(ctx: FacadeContext, variant: number) {
  wall(ctx, 4100 + variant * 31, -4);
  switch (variant) {
    case 0:
      shutter(ctx, 8, 46, 112, 76);
      box(ctx, 8, 34, 112, 11, '#777c7b');
      break;
    case 1:
      // Loading bay with raised dock and concrete lintel.
      box(ctx, 8, 38, 112, 12, '#8e918b');
      shutter(ctx, 16, 54, 100, 68);
      box(ctx, 12, 118, 108, 10, '#979992');
      break;
    case 2:
      // Institutional glass entrance with columns.
      box(ctx, 10, 34, 108, 16, '#737a7b');
      box(ctx, 14, 54, 100, 74, '#454f54');
      for (const x of [14, 48, 82]) {
        box(ctx, x, 54, 30, 58, '#475c66');
        box(ctx, x + 3, 58, 24, 28, 'rgba(153,176,180,.5)');
      }
      box(ctx, 8, 108, 112, 8, '#999b95');
      box(ctx, 44, 54, 5, 70, '#b4b5ad');
      box(ctx, 78, 54, 5, 70, '#b4b5ad');
      for (const x of [16, 58]) {
        box(ctx, x, 88, 1.5, 22, '#c9c8bc');
        box(ctx, x + 9, 88, 1.5, 22, '#c9c8bc');
      }
      break;
    case 3:
      // Concrete wall with high strip windows and louver vents.
      for (const x of [12, 56]) {
        glass(ctx, x, 42, 44, 21, 410 + x + variant, false, false);
        box(ctx, x, 78, 44, 20, '#989b96');
        for (let k = 0; k < 5; k++) box(ctx, x + 3, 81 + k * 3.5, 38, 1.5, 'rgba(65,70,68,.5)');
      }
      break;
    case 4:
      // Corrugated siding with a sliding service door.
      for (let x = 0; x < CELL; x += 8) box(ctx, x, 0, 1.5, CELL, 'rgba(86,90,87,.16)');
      door(ctx, 24, 56, 48, 68, '#5d686b');
      box(ctx, 79, 58, 31, 28, '#929692');
      for (let k = 0; k < 5; k++) box(ctx, 82, 62 + k * 4.5, 25, 2, 'rgba(63,68,66,.5)');
      break;
    case 5:
      awningBand(ctx, 8, 35, 112, 'rgba(77,87,88,.82)');
      box(ctx, 12, 48, 104, 78, '#5b686a');
      box(ctx, 18, 53, 42, 46, '#3f555d');
      box(ctx, 68, 53, 42, 46, '#3f555d');
      box(ctx, 24, 57, 29, 36, 'rgba(154,176,178,.48)');
      box(ctx, 74, 57, 29, 36, 'rgba(134,158,163,.48)');
      box(ctx, 60, 53, 5, 73, '#a4a7a1');
      break;
    case 6:
      door(ctx, 16, 54, 28, 70, '#586467');
      meterBox(ctx, 58, 68);
      box(ctx, 85, 58, 26, 36, '#a5a7a0');
      for (let k = 0; k < 5; k++) box(ctx, 88, 62 + k * 5, 20, 1.8, 'rgba(72,77,74,.44)');
      box(ctx, 84, 102, 28, 20, '#969993');
      break;
    default:
      // Open loading arcade with heavy columns and a dark interior.
      box(ctx, 0, 34, CELL, 94, '#414b4d');
      for (const x of [0, 42, 84]) box(ctx, x, 30, 12, 98, '#b0afa6');
      box(ctx, 8, 33, 116, 9, '#92948e');
      for (let k = 0; k < 3; k++) box(ctx, 14 + k * 42, 52, 22, 62, 'rgba(109,124,126,.35)');
  }
}

function drawCommercialUpper(ctx: FacadeContext, variant: number) {
  wall(ctx, 4400 + variant * 37, -3);
  switch (variant) {
    case 0:
      box(ctx, 8, 40, 112, 44, '#d0d0c8');
      box(ctx, 12, 44, 104, 36, '#4c6069');
      box(ctx, 38, 44, 2, 36, '#a1a7a3');
      box(ctx, 64, 44, 2, 36, '#a1a7a3');
      box(ctx, 90, 44, 2, 36, '#a1a7a3');
      break;
    case 1:
      for (let x = 0; x < CELL; x += 8) box(ctx, x, 0, 1.5, CELL, 'rgba(83,88,85,.18)');
      box(ctx, 28, 44, 72, 22, '#989d98');
      for (let k = 0; k < 5; k++) box(ctx, 32, 48 + k * 4, 64, 1.6, 'rgba(63,68,66,.5)');
      break;
    case 2:
      glass(ctx, 14, 46, 44, 28, 4401, false, false);
      glass(ctx, 70, 46, 44, 28, 4402, false, false);
      box(ctx, 0, 99, CELL, 5, 'rgba(77,79,74,.25)');
      break;
    case 3:
      for (let x = 0; x < CELL; x += 8) box(ctx, x, 0, 1.5, CELL, 'rgba(86,90,87,.15)');
      glass(ctx, 18, 40, 92, 24, 4403, false, false);
      break;
    case 4:
      box(ctx, 8, 44, 112, 32, '#c6c6be');
      box(ctx, 12, 48, 104, 24, '#40545d');
      for (const x of [38, 64, 90]) box(ctx, x, 48, 2, 24, '#9ba19e');
      break;
    case 5:
      // Service vents and pipework along the facade.
      for (const x of [18, 54, 90]) {
        box(ctx, x, 46, 24, 20, '#999d98');
        for (let k = 0; k < 4; k++) box(ctx, x + 2, 50 + k * 4.2, 20, 1.5, 'rgba(65,70,68,.52)');
      }
      box(ctx, 8, 91, 112, 3, '#8e928c');
      box(ctx, 118, 12, 3, 108, '#989a93');
      break;
    case 6:
      glass(ctx, 12, 48, 30, 26, 4404, false, true);
      glass(ctx, 49, 48, 30, 26, 4405, false, true);
      glass(ctx, 86, 48, 30, 26, 4406, false, true);
      break;
    default:
      for (let x = 0; x < CELL; x += 8) box(ctx, x, 0, 1.5, CELL, 'rgba(84,88,85,.15)');
      glass(ctx, 16, 42, 42, 24, 4407, false, false);
      acUnit(ctx, 78, 77, 29, 20);
  }
}

export function districtFacadeAtlas() {
  if (facades) return facades;
  const ctx = facadeCanvas(SIZE);
  function cell(
    rowFromBottom: number,
    col: number,
    draw: (ctx: FacadeContext, variant: number) => void,
  ) {
    ctx.save();
    ctx.translate(col * CELL, (DISTRICT_GRID - 1 - rowFromBottom) * CELL);
    ctx.beginPath();
    ctx.rect(0, 0, CELL, CELL);
    ctx.clip();
    ctx.panes.setTransform(ctx.getTransform());
    draw(ctx, col);
    ctx.restore();
  }
  for (let col = 0; col < DISTRICT_GRID; col++) {
    cell(0, col, drawHouseGround);
    cell(1, col, drawHouseUpper);
    cell(2, col, drawWalkupGround);
    for (let row = 0; row < 3; row++)
      cell(3 + row, col, (ctx, variant) => drawWalkupUpper(ctx, variant, row));
    cell(6, col, drawCommercialGround);
    cell(7, col, drawCommercialUpper);
  }
  facades = facadeTexture(ctx);
  return facades;
}

export function districtMetalRoof() {
  if (metalRoof) return metalRoof;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rnd = random(9041);
  ctx.fillStyle = '#e8e8e4';
  ctx.fillRect(0, 0, size, size);
  // Slightly different sheet tones every 64 px (0.8 m per tile).
  for (let x = 0; x < size; x += 64) {
    const tone = (rnd() - 0.5) * 14;
    ctx.fillStyle = tone > 0 ? `rgba(255,255,250,${tone / 80})` : `rgba(21,26,28,${-tone / 90})`;
    ctx.fillRect(x, 0, 64, size);
  }
  // Standing seams and fine corrugation run up the slope (constant U).
  for (let x = 0; x < size; x += 16) {
    box(ctx, x, 0, 2, size, 'rgba(61,68,70,.28)');
    box(ctx, x + 2, 0, 2, size, 'rgba(255,255,248,.42)');
    if (x % 64 === 0) {
      box(ctx, x + 4, 0, 3, size, 'rgba(46,52,54,.24)');
      box(ctx, x + 62, 0, 2, size, 'rgba(255,255,250,.32)');
    }
  }
  // Lap seams every 1.6 m.
  for (const y of [0, 128]) {
    box(ctx, 0, y, size, 3, 'rgba(55,61,62,.28)');
    box(ctx, 0, y + 3, size, 2, 'rgba(255,255,250,.26)');
  }
  for (let i = 0; i < 220; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 1 + rnd() * 5;
    const h = 2 + rnd() * 10;
    ctx.fillStyle = rnd() < 0.45 ? 'rgba(73,72,63,.05)' : 'rgba(255,255,247,.06)';
    ctx.fillRect(x, y, w, h);
  }
  metalRoof = finish(canvas, true);
  return metalRoof;
}

export function districtFlatRoof() {
  if (flatRoof) return flatRoof;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rnd = random(7731);
  ctx.fillStyle = '#e5e3dd';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 10 + rnd() * 55;
    const h = 3 + rnd() * 16;
    const dark = rnd() < 0.58;
    ctx.fillStyle = dark
      ? `rgba(73,76,69,${0.025 + rnd() * 0.04})`
      : `rgba(255,255,247,${0.025 + rnd() * 0.04})`;
    ctx.fillRect(x, y, w, h);
  }
  // Concrete slab joints and a few shallow drainage stains.
  for (const p of [0, 128]) {
    box(ctx, p, 0, 3, size, 'rgba(81,83,77,.22)');
    box(ctx, 0, p, size, 3, 'rgba(81,83,77,.22)');
    box(ctx, p + 3, 0, 1, size, 'rgba(255,255,247,.24)');
    box(ctx, 0, p + 3, size, 1, 'rgba(255,255,247,.24)');
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 8 + rnd() * 25;
    const stain = ctx.createRadialGradient(x, y, 0, x, y, r);
    stain.addColorStop(0, 'rgba(52,58,52,.075)');
    stain.addColorStop(1, 'rgba(52,58,52,0)');
    ctx.fillStyle = stain;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  flatRoof = finish(canvas, true);
  return flatRoof;
}

// Walls sample the facade atlas (or the apartment sheet for taller blocks),
// pitched roofs sample corrugated metal and flat roofs sample concrete tile.
// Surfaces with no map (gable ends and fascias) keep their plain vertex colour.
// Surface ids: 0 district facade, 1 metal roof, 2 flat roof, 3 plain, 4 apartment.
export function districtMaterial() {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: districtFacadeAtlas(),
  });
  material.userData.streetFacade = true;
  nightEmission(material, '#ffffff', 1.15);
  material.customProgramCacheKey = () => 'district-facades';
  const metal = districtMetalRoof();
  const flat = districtFlatRoof();
  const apartment = apartmentWindows();
  material.onBeforeCompile = (shader) => {
    roomLighting(shader);
    shader.uniforms.roofMap = { value: metal };
    shader.uniforms.flatRoofMap = { value: flat };
    shader.uniforms.apartmentMap = { value: apartment };
    shader.vertexShader =
      'attribute float aSurface;\nvarying float vSurface;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvSurface = aSurface;',
      );
    shader.fragmentShader =
      'uniform sampler2D roofMap;\n' +
      'uniform sampler2D flatRoofMap;\n' +
      'uniform sampler2D apartmentMap;\n' +
      'varying float vSurface;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      totalEmissiveRadiance = vec3(0.);
      if (vSurface > 3.5) {
        vec4 apartment = texture2D(apartmentMap, vMapUv);
        diffuseColor.rgb *= apartment.rgb;
        totalEmissiveRadiance = emissive * roomLight(vMapUv * ${WINDOW_GRID}., apartment.a);
      } else if (vSurface > 2.5) {
        // Plain painted trim and gable infill.
      } else if (vSurface > 1.5) {
        diffuseColor.rgb *= texture2D(flatRoofMap, vMapUv).rgb;
      } else if (vSurface > 0.5) {
        diffuseColor.rgb *= texture2D(roofMap, vMapUv).rgb;
      } else {
        vec4 facade = texture2D(map, vMapUv);
        diffuseColor.rgb *= facade.rgb;
        totalEmissiveRadiance = emissive * roomLight(vMapUv * ${DISTRICT_GRID}., facade.a);
      }
    `,
      );
  };
  return material;
}
