import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapPoint, Obstacle } from '../flight/simulation';
import { DECK_THICKNESS } from '../maps/surroundings';
import { roadSpans } from '../maps/campus-roads';
import { triangleMesh } from './architectural-detail';
import { terrainSurface } from './terrain';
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
    const sides = tower ? indices : sideWalls;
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
  const { buildings, data, decks, piers } = env.map.surroundings!;
  const cells = new Map<string, Obstacle[]>();
  for (const building of buildings) {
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
    lod.addLevel(far, 800);
    // Recursive raycasts visit the visible meshes directly.
    lod.raycast = () => {};
    env.group.add(lod);
  }

  const roads = new Map<string, THREE.BufferGeometry[]>(),
    paint = new Map<string, THREE.BufferGeometry[]>();
  function addRoad(
    target: Map<string, THREE.BufferGeometry[]>,
    points: MapPoint[],
    height: number,
  ) {
    const [x, z] = points[0];
    const key = Math.floor(x / 480) + ',' + Math.floor(z / 480);
    const batch = target.get(key) ?? [];
    batch.push(terrainSurface(points, env.map, height));
    target.set(key, batch);
  }
  const pavement = (batch: THREE.BufferGeometry[], color: string) => {
    if (!batch.length) return;
    const mesh = env.mesh(mergeGeometries(batch), color, [0, 0, 0]);
    mesh.userData.noBatch = true;
    mesh.castShadow = false;
    mesh.raycast = () => {};
    batch.forEach((g) => g.dispose());
    batch.length = 0;
  };
  const asphalt = '#656966',
    line = '#e3dfc9';
  // Batch nearby roads so the camera can cull whole blocks at once.
  for (const { points, width, arterial, bridge } of data.streets) {
    if (bridge) continue;
    for (const span of roadSpans(points, width)) addRoad(roads, span, arterial ? 0.088 : 0.068);
    if (arterial)
      for (const offset of [-width / 2 + 0.32, width / 2 - 0.32]) {
        for (const stripe of roadSpans(points, 0.14, offset)) addRoad(paint, stripe, 0.109);
      }
  }
  for (const batch of roads.values()) pavement(batch, asphalt);
  for (const batch of paint.values()) pavement(batch, line);
  // Keep the river banks visible even alongside low-lying warehouse lots.
  const banks = roadSpans([...data.river, data.river[0]], 2.6).map((span) =>
    terrainSurface(span, env.map, 0.05),
  );
  pavement(banks, '#9a9873');
  const river = env.mesh(terrainSurface(data.river, env.map, 0.035), '#4d8182', [0, 0, 0]);
  river.castShadow = false;
  river.raycast = () => {};
  river.userData.noBatch = true;
  for (const { roof, obstacle } of decks) {
    const [a, b, c, d] = obstacle.footprint!;
    const top = obstacle.topAt!;
    const surface = triangleMesh(roof);
    env.mesh(surface, asphalt, [0, 0, 0]);
    const under = surface.clone();
    under.setIndex([0, 2, 1, 3, 5, 4]);
    under.computeVertexNormals();
    env.mesh(under, '#878a85', [0, -DECK_THICKNESS, 0]);
    const lerp = (p: MapPoint, q: MapPoint, t: number): MapPoint => [
      p[0] + (q[0] - p[0]) * t,
      p[1] + (q[1] - p[1]) * t,
    ];
    const paintStrip = (l: number, r: number) => {
      const at = (p: MapPoint, q: MapPoint, t: number): [number, number, number] => {
        const [x, z] = lerp(p, q, t);
        return [x, top(x, z) + 0.03, z];
      };
      const p = at(a, d, l),
        q = at(b, c, l),
        s = at(a, d, r),
        t = at(b, c, r);
      const stripe = env.mesh(
        triangleMesh([
          [p, q, s],
          [s, q, t],
        ]),
        line,
        [0, 0, 0],
      );
      stripe.castShadow = false;
    };
    paintStrip(0.039, 0.056);
    paintStrip(0.944, 0.961);
    for (const side of [0, 1]) {
      const start = lerp(a, d, side),
        end = lerp(b, c, side);
      const [x, z] = start,
        [u, v] = end;
      const length = Math.hypot(u - x, v - z),
        delta = top(u, v) - top(x, z);
      const rail = env.box([Math.hypot(length, delta), DECK_THICKNESS, 0.22], '#babbb4', [
        (x + u) / 2,
        (top(x, z) + top(u, v) - DECK_THICKNESS) / 2,
        (z + v) / 2,
      ]);
      rail.rotation.order = 'YXZ';
      rail.rotation.y = Math.atan2(z - v, u - x);
      rail.rotation.z = Math.atan2(delta, length);
    }
  }
  for (const { min, max } of piers) {
    env.box([max[0] - min[0], max[1] - min[1], max[2] - min[2]], '#bbb9ac', [
      (max[0] + min[0]) / 2,
      (max[1] + min[1]) / 2,
      (max[2] + min[2]) / 2,
    ]);
  }
}
