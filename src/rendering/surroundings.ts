import * as THREE from 'three';
import type { Obstacle } from '../flight/simulation';
import { buildStreets } from './streets';
import { buildAvenue } from './katipunan';
import type { TrainingEnvironment } from './training-environment';

// Reuse one tiled window material across the district. White mortar at
// the corner of the tile doubles as a solid swatch for colored roofs.
function streetMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 128, 128);
  const glass = c.createLinearGradient(0, 21, 0, 91);
  glass.addColorStop(0, '#415962');
  glass.addColorStop(1, '#85969b');
  c.fillStyle = glass;
  c.fillRect(19, 21, 90, 70);
  c.fillStyle = '#c7c8c2';
  c.fillRect(18, 41, 92, 3);
  c.fillRect(62, 21, 4, 71);
  c.fillStyle = '#999e99';
  c.fillRect(13, 91, 102, 4);
  c.fillRect(0, 115, 128, 6);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  return new THREE.MeshLambertMaterial({ vertexColors: true, map });
}

const walls = ['#d8c9ad', '#e1ded1', '#bdbab0', '#d4c3af', '#c1c6bb', '#c7b59a'];
const roofs = ['#93534b', '#9d9689', '#6a848a', '#b95849', '#b0aca5', '#8b968f', '#766961'];
// One indexed geometry per neighborhood cell, independent of lot count.
// Both sides of each wall and its cap follow the collision polygon.
export function districtGeometry(buildings: Obstacle[]) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    sideWalls: number[] = [];
  const color = new THREE.Color();
  for (const o of buildings) {
    const p = o.footprint!,
      h = o.max[1],
      low = o.min[1],
      tower = h - low > 23;
    const seed = Math.abs(Math.round(o.min[0] * 37 + o.min[2] * 73));
    const top = positions.length / 3;
    color.set(tower ? '#b9bbc0' : roofs[seed % roofs.length]);
    let area = 0;
    for (let i = 0; i < p.length; i++) {
      const [x, z] = p[i],
        [u, v] = p[(i + 1) % p.length];
      area += x * v - u * z;
      positions.push(x, h, z);
      colors.push(color.r, color.g, color.b);
      uv.push(0.041, 0.961);
    }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(
      p.map((q) => new THREE.Vector2(...q)),
      [],
    ))
      indices.push(top + a, top + c, top + b);
    // Keep mid-rise walls on the skyline too. Dropping an entire row of
    // apartments at once exposes a visible strip of ground behind it.
    const sides = h - low >= 12 ? indices : sideWalls;
    const floors = Math.max(1, Math.round((h - low) / 3.35));
    for (let i = 0; i < p.length; i++) {
      const [x, z] = p[i],
        [u, v] = p[(i + 1) % p.length];
      const j = positions.length / 3;
      positions.push(x, low, z, x, h, z, u, low, v, u, h, v);
      const panes = Math.max(1, Math.round(Math.hypot(u - x, v - z) / (tower ? 2.35 : 3.65)));
      uv.push(0, 0, 0, floors, panes, 0, panes, floors);
      color.set(tower ? (i % 3 === 1 ? '#8eaab2' : '#e6e5dc') : walls[seed % walls.length]);
      for (let k = 0; k < 4; k++) colors.push(color.r, color.g, color.b);
      if (area > 0) sides.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
      else sides.push(j, j + 2, j + 1, j + 2, j + 3, j + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices.concat(sideWalls));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, skylineCount: indices.length };
}

export function buildSurroundings(env: TrainingEnvironment) {
  const { buildings } = env.map.surroundings!;
  buildAvenue(
    env,
    buildings.filter((b) => b.detail),
  );
  const cells = new Map<string, Obstacle[]>();
  for (const building of buildings) {
    if (building.detail) continue;
    const key = Math.floor(building.min[0] / 240) + ',' + Math.floor(building.min[2] / 240);
    const cell = cells.get(key) ?? [];
    cell.push(building);
    cells.set(key, cell);
  }
  const material = streetMaterial();
  const skylineMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const cell of cells.values()) {
    const { geometry, skylineCount } = districtGeometry(cell);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.ownedMaterial = true;
    mesh.userData.ownedTexture = true;
    mesh.receiveShadow = mesh.castShadow = true;
    // Both views reuse the same GPU buffers. Distant lots keep their roofs
    // and all tall buildings retain full silhouettes. Only close streets
    // need the small windowed walls of every house.
    const skyline = new THREE.BufferGeometry();
    for (const name of ['position', 'color', 'normal'])
      skyline.setAttribute(name, geometry.getAttribute(name));
    skyline.setIndex(geometry.index);
    skyline.setDrawRange(0, skylineCount);
    skyline.boundingSphere = geometry.boundingSphere;
    const far = new THREE.Mesh(skyline, skylineMaterial);
    far.userData.ownedMaterial = true;
    far.raycast = () => {};
    const lod = new THREE.LOD();
    lod.position.copy(geometry.boundingSphere!.center);
    mesh.position.copy(lod.position).negate();
    far.position.copy(mesh.position);
    lod.addLevel(mesh, 0);
    lod.addLevel(far, 1000, 0.05);
    // Recursive raycasts visit the visible meshes directly.
    lod.raycast = () => {};
    env.group.add(lod);
  }

  buildStreets(env);
}
