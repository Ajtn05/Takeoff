import * as THREE from 'three';
import { campusTextures } from './campus-textures';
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
  const palmPatches = new Map<string, AcaciaTree[]>();
  for (const tree of trees) {
    // Larger spatial batches cut instanced draw calls while keeping frustum culling tight.
    const size = tree.setting ? 640 : 320;
    const key = size + ',' + Math.floor(tree.x / size) + ',' + Math.floor(tree.z / size);
    const patch = patches.get(key) ?? [];
    patch.push(tree);
    patches.set(key, patch);
    if (tree.form === 'palm') {
      const pKey = Math.floor(tree.x / 720) + ',' + Math.floor(tree.z / 720);
      const pPatch = palmPatches.get(pKey) ?? [];
      pPatch.push(tree);
      palmPatches.set(pKey, pPatch);
    }
  }
  const limbGeometry = new THREE.CylinderGeometry(0.5, 1, 1, 5, 1, true);
  const crownGeometry = foliageGeometry();
  const fronds = palmGeometry();
  const palmMaterial = new THREE.MeshLambertMaterial({
    map: campusTextures.palm ?? null,
    vertexColors:true,
    alphaTest:0.34,
    side:THREE.DoubleSide,
  });
  const crownMaterial = new THREE.MeshLambertMaterial({
    map: campusTextures.leaves ?? null,
    vertexColors: true,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  // Each spray is lit as part of the crown volume on either side, so
  // orbiting past its edge doesn't abruptly turn a sunlit spray dark.
  crownMaterial.customProgramCacheKey = () => 'campus-crown';
  crownMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      #include <map_fragment>
      float luma = dot(diffuseColor.rgb, vec3(0.24, 0.68, 0.08));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), 0.28);
    `).replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal *= faceDirection;',
    );
  };
  const shades = [
    [0.38, 0.57, 0.77],
    [0.50, 0.62, 0.78],
    [0.69, 0.79, 0.87],
    [0.32, 0.45, 0.76],
    [0.77, 0.81, 0.69],
  ].map(([r, g, b]) => new THREE.Color(r, g, b));
  const tint = new THREE.Color();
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
    trunks.name = 'Tree trunks and swept branches';
    trunks.castShadow = true;
    trunks.userData.tree = true;
    trunks.receiveShadow = true;
    forest.add(trunks);
    const crowns = patch.filter((t) => t.form !== 'palm').flatMap((tree) => tree.crowns);
    if (crowns.length) {
      const canopy = new THREE.InstancedMesh(crownGeometry, crownMaterial, crowns.length);
      crowns.forEach((c, i) => {
        position.set(...c.center);
        scale.set(...c.radii);
        const angle = c.center[0] * 0.87 + c.center[2] * 1.27;
        rotation.setFromAxisAngle(up, angle);
        matrix.compose(position, rotation, scale);
        canopy.setMatrixAt(i, matrix);
        tint.copy(shades[c.shade]).multiplyScalar(0.95 + Math.sin(angle * 17.1) * 0.12);
        canopy.setColorAt(i, tint);
      });
      canopy.computeBoundingBox();
      canopy.computeBoundingSphere();
      canopy.raycast = raycastInstancedPatch;
      canopy.userData.tree = canopy.userData.ownedMaterial = true;
      canopy.name = patch[0].setting ? 'Narra and mast trees' : 'Raised acacia canopy';
      canopy.castShadow = canopy.receiveShadow = true;
      forest.add(canopy);
    }
  }
  for (const patch of palmPatches.values()) {
    const crowns = patch.flatMap((tree) => tree.crowns);
    if (!crowns.length) continue;
    const canopy = new THREE.InstancedMesh(fronds, palmMaterial, crowns.length);
    crowns.forEach((c, i) => {
      position.set(...c.center);
      scale.set(...c.radii);
      const angle = c.center[0] * 0.87 + c.center[2] * 1.27;
      rotation.setFromAxisAngle(up, angle);
      matrix.compose(position, rotation, scale);
      canopy.setMatrixAt(i, matrix);
      tint.copy(shades[c.shade]).multiplyScalar(0.95 + Math.sin(angle * 17.1) * 0.12);
      canopy.setColorAt(i, tint);
    });
    canopy.computeBoundingBox();
    canopy.computeBoundingSphere();
    canopy.raycast = raycastInstancedPatch;
    canopy.userData.tree = canopy.userData.ownedMaterial = true;
    canopy.name = 'Arching palm fronds';
    canopy.castShadow = canopy.receiveShadow = true;
    forest.add(canopy);
  }
  return forest;
}

// Ten overlapping, fixed sprays occupy each ellipsoidal lobe. The folded
// upper tier closes the view from above, while the upright core reads from
// below the boughs. There is no camera-facing rotation or per-tree sorting.
function foliageGeometry() {
  const positions: number[] = [], normals: number[] = [], uv: number[] = [],
    colors: number[] = [], indices: number[] = [];
  function spray(azimuth: number, tilt: number, reach: number, height: number, width: number, radius: number) {
    const cos = Math.cos(azimuth), sin = Math.sin(azimuth);
    const start = positions.length / 3;
    const flip = start % 8 !== 0;
    for (const v of [-1, 1]) {
      for (const u of [-1, 1]) {
        const radial = reach - Math.sin(tilt) * v * radius;
        const x = cos * radial + sin * u * width;
        const y = height + Math.cos(tilt) * v * radius;
        const z = sin * radial - cos * u * width;
        positions.push(x, y, z);
        const n = new THREE.Vector3(x, 0.48 * y + 0.32, z).normalize();
        normals.push(n.x, n.y, n.z);
        const light = 0.76 + y * 0.49;
        colors.push(light * (1 + y * 0.1), light, light * (1 - y * 0.1));
        uv.push((1 + (flip ? -u : u)) / 2, (v + 1) / 2);
      }
    }
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  spray(0, 0.12, 0, -0.07, 1, 0.97);
  spray(1.5, -0.14, 0, -0.09, 0.98, 1);
  for (let i = 0; i < 5; i++) {
    spray(i * 1.2566 + 0.34, 0.43 + (i % 3) * 0.13, 0.54, -0.09 + (i % 2) * 0.19, 0.8, 0.82);
  }
  for (let i = 0; i < 3; i++)
    spray(i * 2.0944 - 0.27, 1.04 + i * 0.11, 0.32, 0.51 + i * 0.025, 0.78, 0.84);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

// A rosette of pinnate leaves in three tiers. The longitudinal bend and
// the crease down each rib keep a distinct silhouette in aerial photos.
function palmGeometry() {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let i=0;i<13;i++) {
    const angle=i*2.39996;
    const c=Math.cos(angle),s=Math.sin(angle);
    const tier=i%3;
    const length=[1,0.9,0.62][tier]*(0.96+0.055*Math.sin(angle*9));
    const lift=[-0.86,0.15,0.93][tier];
    for (let j = 0; j <= 3; j++) {
      const t = j / 3,
        r = t * length;
      const height = t * lift + Math.sin(t * Math.PI) * (0.51 - tier * 0.08);
      const start = positions.length / 3;
      for (const sign of [-1, 0, 1]) {
        const width = sign * 0.19 * (0.61 + t * 0.71);
        const y = height - Math.abs(sign) * (0.1 + 0.15 * t) + sign * 0.08 * Math.sin(angle);
        positions.push(c * r - s * width, y, s * r + c * width);
        uv.push(t, (sign + 1) / 2);
        const light = (0.36 + tier * 0.19 + t * 0.25) * (sign === 0 ? 1.22 : 0.9);
        colors.push(light * 0.68, light, light * 0.88);
      }
      if (j === 3) continue;
      for (const k of [start, start + 1]) indices.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
