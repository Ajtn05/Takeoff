import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gantry } from '../maps/silverstone-track';
import { randomSequence } from '../maps/silverstone-grounds';
import { SILVERSTONE_STRUCTURES } from '../maps/silverstone';
import { beam, triangleMesh } from './architectural-detail';
import { lampLens, nightEmission } from './night-lighting';
import { sign } from './silverstone-track';
import type { TrainingEnvironment } from './training-environment';
import type { RoofFace, Vertex } from '../maps/landmarks';

const steel = '#8e999e',
  dark = '#29343c',
  trim = '#d32227',
  white = '#edf0eb';
type Structure = (typeof SILVERSTONE_STRUCTURES)[number];

function wing(env: TrainingEnvironment, group: THREE.Group) {
  const box = (size: Vertex, color: string, point: Vertex) => env.box(size, color, point, group);
  // Garage lane, fast lane, blue separation strip and pit boxes.
  const ground = (w: number, d: number, x: number, z: number, color: string, height = 0.018) => {
    const m = box([w, 0.004, d], color, [x, height, z]);
    m.castShadow = false;
    return m;
  };
  ground(371, 24, 0, 27, '#787d7f', 0.008);
  ground(372, 8, 0, 31, '#55595b', 0.012);
  ground(371, 1.1, 0, 26.65, '#2275b1');
  for (const z of [26.07, 27.24, 34.8]) ground(371, 0.13, 0, z, white);
  for (let x = -177; x <= 177; x += 6) ground(3, 0.12, x, 35.9, white);

  box([354, 11.4, 28], '#b6b1a2', [0, 5.72, -0.7]);
  box([354, 4.6, 0.55], '#182026', [0, 2.32, 13.6]);
  for (const z of [-14.83, 14.2]) {
    const windows = box([354, 5, 0.34], '#557079', [0, 7.87, z]);
    const uv = windows.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 108);
    for (const y of [5.3, 8.1, 10.6]) box([356, 0.22, 1.03], white, [0, y, z]);
  }
  box([358, 0.28, 3.4], steel, [0, 4.92, 14.24]);
  box([358, 0.64, 1.1], trim, [0, 11.07, 14.41]);
  for (let i = 0; i < 40; i++) {
    const x = -171.6 + i * 8.8;
    const accent = ['#b51e2b', '#114473', '#e48520', '#108a80', '#34425f'][Math.floor(i / 4) % 5];
    box([0.52, 4.88, 2.48], '#b6b1a2', [x - 4.4, 2.44, 14.27]);
    box([8.33, 0.55, 0.31], accent, [x, 4.38, 14.43]);
    box([0.22, 5.21, 0.39], steel, [x, 7.84, 14.44]);
    if (i % 5 === 0 || i % 7 === 3) {
      box([7.9, 4, 0.2], steel, [x, 2, 14]);
      for (let y = 0.35; y < 4; y += 0.43) box([7.95, 0.031, 0.05], dark, [x, y, 14.13]);
    } else {
      box([7.82, 0.13, 1.79], '#6a7074', [x, 0.069, 14.72]);
      for (const s of [-1, 1]) {
        box([0.92, 1.44, 0.59], accent, [x + 3.25 * s, 0.78, 14.13]);
        box([0.78, 0.48, 0.43], dark, [x + 3.25 * s, 1.76, 14.13]);
      }
    }
    if (i % 2 === 0) {
      ground(7, 4.2, x, 21.15, accent);
      for (const side of [-1, 1]) {
        ground(7, 0.105, x, 21.15 + 2.1 * side, white, 0.024);
        ground(0.11, 4.2, x + 3.49 * side, 21.15, white, 0.024);
        ground(0.21, 1.24, x + 1.7 * side, 21.15, '#f4c85d', 0.024);
      }
    }
  }
  for (const x of [-126, 0, 126]) {
    sign(group, 'SILVERSTONE', 28, 3.5, [x, 8, 15.12]);
    const flood = new THREE.SpotLight('#fff0d9', 3950, 105, 1.28, 0.72);
    flood.position.set(x, 11.9, 15.8);
    flood.target.position.set(x, 0, 35);
    group.add(flood, flood.target);
    lampLens(box([16, 0.18, 0.23], white, [x, 11.66, 15.68]), '#ffedd7');
  }

  // Recessed strips run the length of the garages.
  lampLens(box([351, 0.105, 0.18], white, [0, 4.7, 15.55]), '#fff3dc', 1.7);
  lampLens(box([354, 0.094, 0.22], white, [0, 10.57, 14.98]), '#ffedd7', 1.25);
  // Folded roof skin and dark fascia rise to a high point at Club.
  const roof: RoofFace[] = [],
    fascia: RoofFace[] = [];
  const profile = [
    [-180, 13],
    [-144, 16],
    [-81, 12],
    [-53, 15.6],
    [12, 12],
    [42, 16.2],
    [105, 12.5],
    [161, 24.8],
    [180, 15.1],
  ];
  for (let i = 1; i < profile.length; i++) {
    const [a, h] = profile[i - 1],
      [b, k] = profile[i];
    const back: Vertex = [a, 11.64, -16],
      end: Vertex = [b, 11.64, -16];
    const peak: Vertex = [a, h, 16],
      next: Vertex = [b, k, 16];
    const bottom: Vertex = [a, 11.44, 16],
      base: Vertex = [b, 11.44, 16];
    roof.push([back, end, peak], [peak, end, next]);
    fascia.push([bottom, peak, base], [base, peak, next]);
    const draw = (g: THREE.BufferGeometry, c: string, p: Vertex) => env.mesh(g, c, p, group);
    beam(draw, 0, peak, next, 0.44, white);
    beam(draw, 0, back, peak, 0.27, steel);
    beam(draw, 0, bottom, next, 0.17, steel);
    for (let rib = a + 2; rib < b; rib += 2) {
      const y = h + ((k - h) * (rib - a)) / (b - a);
      box([0.095, y - 11.44, 0.11], steel, [rib, (y + 11.44) / 2, 16.03]);
    }
    if (i === 1) fascia.push([back, peak, bottom]);
    if (i === profile.length - 1) fascia.push([base, next, end]);
  }
  env.mesh(triangleMesh(roof), '#c7d0d3', [0, 0, 0], group);
  // The outside winding faces the pits on the +Z side.
  env.mesh(triangleMesh(fascia.map(([a, b, c]) => [a, c, b])), dark, [0, 0, 0], group);
}

function crowdTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const palette = [
    '#d2d7ce',
    '#253345',
    '#bb312f',
    '#445566',
    '#184576',
    '#bd926c',
    '#232830',
    '#ddd6bc',
    '#eb922e',
  ];
  const skins = ['#e6b88e', '#b98161', '#704a34', '#d79d78'];
  const random = randomSequence(595);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 36; i++) {
      if (i < 3 || random() < 0.09) continue;
      const x = i * 28.4,
        y = 64 * j + 20 + random() * 8;
      ctx.fillStyle = palette[Math.floor(random() * palette.length)];
      ctx.beginPath();
      ctx.roundRect(x - 10, y, 21, 61 + j * 64 - y, 6);
      ctx.fill();
      ctx.fillStyle = skins[Math.floor(random() * skins.length)];
      ctx.beginPath();
      ctx.arc(x, y - 4, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = random() < 0.8 ? '#221c19' : '#bd2a22';
      ctx.fillRect(x - 7, y - 11, 14, 5);
    }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function stand(
  env: TrainingEnvironment,
  group: THREE.Group,
  structure: Structure,
  crowd: THREE.MeshLambertMaterial,
) {
  const [w, h, d] = structure.size;
  const box = (size: Vertex, color: string, point: Vertex) => env.box(size, color, point, group);
  const draw = (g: THREE.BufferGeometry, c: string, p: Vertex) => env.mesh(g, c, p, group);
  const n = Math.floor(d / 0.98),
    run = (d - 1.6) / n,
    rise = (h - 6) / n;
  const spectators: THREE.BufferGeometry[] = [];
  box([w, h - 3, 0.55], steel, [0, (h - 3) / 2, -d / 2 + 0.31]);
  for (let i = 0; i < n; i++) {
    const z = d / 2 - 1 - run * i,
      y = 1.85 + rise * i;
    box([w, 0.19, run + 0.05], '#7f898f', [0, y, z]);
    box([w, i === 0 ? y : rise, 0.17], i === 0 ? dark : structure.color, [
      0,
      i === 0 ? y / 2 : y - rise / 2,
      z + run * 0.45,
    ]);
    box([w, 0.37, 0.14], structure.color, [0, y + 0.29, z - 0.26]);
    const people = new THREE.PlaneGeometry(w - 0.6, 1.04);
    const uv = people.getAttribute('uv');
    for (let j = 0; j < 4; j++)
      uv.setXY(j, uv.getX(j) * Math.round(w / 19), (uv.getY(j) + (i % 4)) / 4);
    people.translate(0, y + 0.57, z);
    spectators.push(people);
  }
  const fans = new THREE.Mesh(mergeGeometries(spectators), crowd);
  spectators.forEach((geo) => geo.dispose());
  fans.userData.ownedMaterial = fans.userData.ownedTexture = true;
  group.add(fans);
  const roofDepth = d * 0.65;
  box([w, 0.36, roofDepth], '#c7d0d3', [0, h - 0.94, -d / 2 + roofDepth / 2]).rotation.x = -0.073;
  box([w, 0.64, 0.29], white, [0, h - 0.52, -d / 2 + roofDepth]);
  box([w, 0.25, 0.3], structure.color, [0, h - 0.86, -d / 2 + roofDepth]);
  lampLens(box([w - 0.5, 0.09, 0.18], white, [0, h - 1, roofDepth - d / 2]), '#d9edff', 1.45);
  const bays = Math.round(w / 14);
  for (let i = 0; i <= bays; i++) {
    const x = (w - 1) * (i / bays - 0.5);
    box([0.29, h - 1, 0.3], white, [x, (h - 1) / 2, -d / 2 + 1.12]);
    box([0.19, h - 1, 0.19], steel, [x, (h - 1) / 2, 1.2]);
    beam(draw, 0, [x, h - 3.45, -d / 2 + 1.12], [x, h - 0.59, roofDepth - d / 2], 0.22, white);
    beam(draw, 0, [x, 0.45, -d / 2 + 1], [x, 2, d / 2 - 0.7], 0.22, dark);
    beam(draw, 0, [x, h - 4.8, -d / 2 + 1], [x, 1.62, d / 2 - 0.7], 0.37, steel);
  }
  box([w, 0.08, 0.08], white, [0, 2.64, d / 2 - 0.14]);
  for (let x = 1 - w / 2; x < w / 2; x += 4)
    box([0.055, 1.21, 0.055], steel, [x, 2.07, d / 2 - 0.14]);
}

function startLights(env: TrainingEnvironment) {
  const group = new THREE.Group();
  const [bridge, left, right] = gantry;
  group.position.set(bridge.point[0], 0, bridge.point[1]);
  group.rotation.y = -bridge.heading;
  env.group.add(group);
  const box = (size: Vertex, color: string, position: Vertex) =>
    env.box(size, color, position, group);
  for (const [s, column] of [
    [-1, left],
    [1, right],
  ] as const) {
    const [w, h, d] = column.size;
    const x = 11.5 * s;
    box([w, h, d], dark, [x, h / 2, 0]);
    box([w + 0.01, 1.28, d + 0.01], trim, [x, 0.65, 0]);
    for (const z of [-0.62, 0.62]) box([w - 0.16, h - 1.38, 0.08], steel, [x, 4.86, z]);
    const panel = sign(group, 'SILVERSTONE', 15, 1.58, [0, 7.71, s * 0.642]);
    if (s < 0) panel.rotation.y = Math.PI;
    nightEmission(panel.material, '#ccdeee', 0.56);
    panel.material.emissiveMap = panel.material.map;
  }
  box([24, 1.58, 1.27], dark, [0, 7.71, 0]);
  box([24, 0.12, 1.27], trim, [0, 6.91, 0]);
  for (let i = -2; i <= 2; i++) {
    box([0.53, 0.78, 0.5], '#171a1e', [i * 0.64, 6.54, 0]);
    for (const y of [6.38, 6.69]) {
      const lens = env.mesh(
        new THREE.CylinderGeometry(0.127, 0.127, 0.047, 18),
        '#5b1e1c',
        [i * 0.64, y, 0.26],
        group,
      );
      lens.rotation.x = Math.PI / 2;
    }
  }
  for (const s of [-1, 1]) {
    lampLens(box([4, 0.12, 0.32], white, [s * 6, 6.8, 0.37]), '#dbeaff', 3.1);
  }
  const flood = new THREE.SpotLight('#eaf2ff', 3200, 66, 1.29, 0.66);
  flood.position.set(-3, 6.6, 0.47);
  flood.target.position.set(0, 0, 21);
  group.add(flood, flood.target);
  env.batchStaticMeshes(group);
}

export function buildSilverstoneBuildings(env: TrainingEnvironment) {
  startLights(env);
  const crowd = new THREE.MeshLambertMaterial({
    map: crowdTexture(),
    alphaTest: 0.38,
    side: THREE.DoubleSide,
  });
  for (const structure of SILVERSTONE_STRUCTURES) {
    const [x, z] = structure.point;
    const [w, h] = structure.size;
    const group = new THREE.Group();
    group.name = structure.name;
    group.position.set(x, 0, z);
    group.rotation.y = -structure.heading;
    env.group.add(group);
    if (structure.name === 'Silverstone Wing') wing(env, group);
    else stand(env, group, structure, crowd);
    env.batchStaticMeshes(group);
    env.label(structure.name.toUpperCase(), [x, h + 6, z], Math.min(w, 75));
  }
}
