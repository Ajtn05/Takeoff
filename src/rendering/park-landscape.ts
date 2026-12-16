import * as THREE from 'three';
import { createAcacia, type AcaciaTree } from '../maps/tree-model';
import { FLAT_GROUND } from '../maps/terrain';
import { campusTextures } from './campus-textures';
import { LAWN } from './campus-surfaces';
import { buildCampusTrees } from './trees';
import type { TrainingEnvironment } from './training-environment';

// Keep all scenery beyond the edge of the flying area so the view has depth
// from the pad without adding obstacles to the practice courses.
function hills(environment: TrainingEnvironment) {
  const segments = 640;
  const rings = [178, 285, 420, 575, 760, 920, 1180, 1470];
  const geometry = new THREE.PlaneGeometry(1, 1, segments, rings.length - 1);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const shade = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const row = Math.floor(i / (segments + 1));
    const angle = ((i % (segments + 1)) / segments) * Math.PI * 2;
    const radius = rings[row];
    const ridge =
      0.72 +
      0.19 * Math.sin(angle * 7 + row) +
      0.12 * Math.cos(angle * 14 + row * 5) +
      0.065 * Math.sin(angle * 33 + row * 6) +
      0.026 * Math.cos(angle * 91) +
      0.016 * Math.sin(angle * 202);
    const height = [0, 14, 22, 84, 65, 200, 170, 310][row] * ridge;
    position.setXYZ(i, radius * Math.sin(angle), height - 1, -radius * Math.cos(angle));
    shade.set(row < 3 ? '#527063' : row < 5 ? '#56757a' : '#617992');
    shade.multiplyScalar(0.97 + 0.12 * Math.cos(angle * 28 + row)).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );
  mesh.userData.ownedMaterial = true;
  mesh.raycast = () => {};
  environment.group.add(mesh);
}

function parkTree(x: number, z: number): AcaciaTree {
  const tree: AcaciaTree = {
    x,
    z,
    height: 8,
    base: 0,
    limbs: [{ from: [x, 0, z], to: [x, 6.5, z], bottomRadius: 0.28, topRadius: 0.1 }],
    crowns: [{ center: [x, 6.35, z], radii: [1.65, 1.65, 1.65], shade: 2 }],
  };
  for (let i = 0; i < 7; i++) {
    const angle = x + i * 2.4;
    const cx = x + Math.cos(angle),
      cz = z + Math.sin(angle);
    const y = 4.2 + 0.34 * i;
    tree.limbs.push({
      from: [x, y - 1.4, z],
      to: [cx, y, cz],
      bottomRadius: 0.11,
      topRadius: 0.04,
    });
    tree.crowns.push({ center: [cx, y, cz], radii: [1.05, 1.42, 1.05], shade: (i + 1) % 5 });
  }
  return tree;
}

export function parkLandscape(environment: TrainingEnvironment) {
  const plane = new THREE.PlaneGeometry(390, 390);
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 390, uv.getY(i) * 390);
  const ground = environment.mesh(plane, campusTextures.grass ? LAWN : '#85a362', [0, -0.04, 0]);
  ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;
  hills(environment);

  const trees = [
    [12, -15],
    [17, -5],
    [-16, 8],
    [11, 16],
    [-5, -25],
  ].map(([x, z]) => parkTree(x, z));
  for (let i = 0; i < 72; i++) {
    const angle = i * 2.4;
    const radius = 142 + (i % 5) * 7;
    const x = Math.sin(angle),
      z = Math.cos(angle);
    const scale = radius / Math.max(Math.abs(x), Math.abs(z));
    trees.push(createAcacia(x * scale, z * scale, FLAT_GROUND));
    trees.push(parkTree(x * scale * 0.93, z * scale * 0.93));
  }
  if (campusTextures.leaves) {
    // The park only needs one kind of foliage. Keep its appearance the
    // same on a fresh load and after a visit to the larger campus map.
    buildCampusTrees(
      trees,
      environment.group,
      (color) => environment.material(campusTextures.bark ? color : '#795846'),
      { leaves: campusTextures.leaves },
    );
  } else {
    for (const { x, z, height } of trees) {
      environment.mesh(new THREE.CylinderGeometry(0.18, 0.3, height * 0.64, 8), '#84735b', [
        x,
        height * 0.32,
        z,
      ]);
      environment.mesh(new THREE.IcosahedronGeometry(height * 0.27, 1), '#54846b', [
        x,
        height * 0.73,
        z,
      ]);
    }
  }
}
