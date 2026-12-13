import * as THREE from 'three';
import type { AcaciaTree } from '../maps/vegetation';

const _rayBox = new THREE.Box3();
const _rayHit = new THREE.Vector3();
function raycastInstancedPatch(
  this: THREE.InstancedMesh,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[],
): void {
  if (this.boundingBox === null) this.computeBoundingBox();
  _rayBox.copy(this.boundingBox!).applyMatrix4(this.matrixWorld);
  if (!_rayBox.containsPoint(raycaster.ray.origin)) {
    if (raycaster.ray.intersectBox(_rayBox, _rayHit) === null) return;
    if (raycaster.ray.origin.distanceToSquared(_rayHit) > raycaster.far * raycaster.far) return;
  }
  THREE.InstancedMesh.prototype.raycast.call(this, raycaster, intersects);
}

export function buildCampusTrees(
  trees: AcaciaTree[],
  parent: THREE.Object3D,
  material: (color: string) => THREE.Material,
): THREE.Group {
  const forest = new THREE.Group();
  forest.name = 'Loyola Heights and Marikina trees';
  parent.add(forest);
  // Raycaster otherwise visits invisible descendants, leaving hidden trees in photos/framing checks.
  forest.raycast = () => (forest.visible ? undefined : false);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const patches = new Map<string, AcaciaTree[]>();
  for (const tree of trees) {
    // Fewer branches per tree allow larger batches outside campus.
    const size = tree.setting ? 384 : 192;
    const key = size + ',' + Math.floor(tree.x / size) + ',' + Math.floor(tree.z / size);
    const patch = patches.get(key) ?? [];
    patch.push(tree);
    patches.set(key, patch);
  }
  // Open five-sided cylinders and 20-face crowns replace the previous capped,
  // seven-sided branches and 80-face crowns. All instances share these geometries.
  const limbGeometry = new THREE.CylinderGeometry(0.5, 1, 1, 5, 1, true);
  const crownGeometry = new THREE.IcosahedronGeometry(1, 0);
  const tones: number[] = [];
  const vertices = crownGeometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    const variation = 1.04 + Math.sin(x * 17 + y * 23 + z * 13) * 0.08;
    // A lighter, warmer outer canopy with shade under the branches.
    const light = 0.8 + 0.33 * y;
    tones.push(light * (1 + 0.15 * y), light, light * (1 - 0.12 * y));
    vertices.setXYZ(i, x * variation, y * variation, z * variation);
  }
  crownGeometry.computeVertexNormals();
  crownGeometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  const normals = crownGeometry.getAttribute('normal');
  const radial = new THREE.Vector3();
  for (let i = 0; i < vertices.count; i++) {
    radial.fromBufferAttribute(vertices, i).normalize();
    direction.fromBufferAttribute(normals, i).lerp(radial, 0.76).normalize();
    normals.setXYZ(i, direction.x, direction.y, direction.z);
  }
  const crownMaterial = material('#416f3a').clone();
  if (
    crownMaterial instanceof THREE.MeshStandardMaterial ||
    crownMaterial instanceof THREE.MeshLambertMaterial
  ) {
    crownMaterial.color.set('#ffffff');
    crownMaterial.vertexColors = true;
  }
  const shades = ['#3b6c4b', '#508343', '#638f4e', '#427558', '#789c4d'].map(
    (color) => new THREE.Color(color),
  );
  // Local instance batches let rendering, shadows and camera rays skip distant groves.
  for (const patch of patches.values()) {
    const limbs = patch.flatMap((tree) => tree.limbs);
    const trunks = new THREE.InstancedMesh(limbGeometry, material('#625b46'), limbs.length);
    limbs.forEach((limb, i) => {
      direction.set(
        limb.to[0] - limb.from[0],
        limb.to[1] - limb.from[1],
        limb.to[2] - limb.from[2],
      );
      const length = direction.length();
      rotation.setFromUnitVectors(up, direction.normalize());
      position.set(
        (limb.from[0] + limb.to[0]) / 2,
        (limb.from[1] + limb.to[1]) / 2,
        (limb.from[2] + limb.to[2]) / 2,
      );
      scale.set(limb.bottomRadius, length, limb.bottomRadius);
      matrix.compose(position, rotation, scale);
      trunks.setMatrixAt(i, matrix);
    });
    trunks.computeBoundingBox();
    trunks.computeBoundingSphere();
    trunks.raycast = raycastInstancedPatch;
    trunks.name = 'Acacia trunks and swept branches';
    // Wide canopies already cast the ground and facade shadows beneath each tree.
    trunks.castShadow = false;
    trunks.receiveShadow = true;
    forest.add(trunks);
    const crowns = patch.flatMap((tree) => tree.crowns);
    const canopy = new THREE.InstancedMesh(crownGeometry, crownMaterial, crowns.length);
    crowns.forEach((c, i) => {
      position.set(...c.center);
      scale.set(...c.radii);
      rotation.setFromAxisAngle(up, c.center[0] * 0.87 + c.center[2] * 1.27);
      matrix.compose(position, rotation, scale);
      canopy.setMatrixAt(i, matrix);
      canopy.setColorAt(i, shades[c.shade]);
    });
    canopy.computeBoundingBox();
    canopy.computeBoundingSphere();
    canopy.raycast = raycastInstancedPatch;
    canopy.userData.ownedMaterial = true;
    canopy.name = 'Raised acacia canopy';
    canopy.castShadow = canopy.receiveShadow = true;
    forest.add(canopy);
  }
  return forest;
}
