import * as THREE from 'three';
import { campusTextures } from './campus-textures';
import type { AcaciaTree } from '../maps/tree-model';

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

// The two cameras may see a grove at completely different scales. Submit
// just the silhouette at a distance, restoring the full instance and index
// ranges before another view, the sun depth pass or a framing ray uses it.
function patchDetail(mesh: THREE.InstancedMesh, type: 'palm' | 'foliage' | 'branch', stems = 0) {
  const count = mesh.count;
  const indices = mesh.geometry.index!.count;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const d = mesh.boundingBox!.distanceToPoint(camera.position);
    if (type === 'branch') {
      if (d > 470) mesh.count = stems;
    } else if (type === 'palm') {
      if (d > 205) mesh.geometry.setDrawRange(0, (d > 540 ? 5 : 8) * 36);
    } else if (d > 285) {
      mesh.geometry.setDrawRange(0, (d > 590 ? 4 : 7) * 6);
    }
  };
  mesh.onAfterRender = () => {
    mesh.count = count;
    mesh.geometry.setDrawRange(0, indices);
  };
}

export function buildCampusTrees(
  trees: AcaciaTree[],
  parent: THREE.Object3D,
  material: (color: string) => THREE.Material,
  textures: Pick<typeof campusTextures, 'acacia' | 'leaves' | 'palm'> = campusTextures,
  windTime?: THREE.Uniform<number>,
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
  const trunkPatches = new Map<string, AcaciaTree[]>();
  const palmPatches = new Map<string, AcaciaTree[]>();
  for (const tree of trees) {
    // Unify trunk batches on one 352 m grid so overlapping setting/non-setting
    // trees share a single trunk draw call per neighborhood.
    const tKey = Math.floor(tree.x / 352) + ',' + Math.floor(tree.z / 352);
    let tPatch = trunkPatches.get(tKey);
    if (!tPatch) {
      tPatch = [];
      trunkPatches.set(tKey, tPatch);
    }
    tPatch.push(tree);
    if (tree.form === 'palm') {
      // Palms are sparse; larger cells avoid tiny 1-5 instance draw calls.
      const pKey = Math.floor(tree.x / 700) + ',' + Math.floor(tree.z / 700);
      let pPatch = palmPatches.get(pKey);
      if (!pPatch) {
        pPatch = [];
        palmPatches.set(pKey, pPatch);
      }
      pPatch.push(tree);
    } else {
      // Larger spatial batches cut instanced draw calls while keeping frustum culling tight.
      const size = tree.setting ? 352 : 218;
      const key = size + ',' + Math.floor(tree.x / size) + ',' + Math.floor(tree.z / size);
      let patch = patches.get(key);
      if (!patch) {
        patch = [];
        patches.set(key, patch);
      }
      patch.push(tree);
    }
  }
  const limbGeometry = new THREE.CylinderGeometry(0.5, 1, 1, 5, 1, true);
  const crownGeometry = foliageGeometry(false);
  const rainGeometry = foliageGeometry(true);
  const fronds = palmGeometry();
  const palmMaterial = new THREE.MeshLambertMaterial({
    map: textures.palm ?? null,
    vertexColors: true,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });
  if (windTime) {
    palmMaterial.customProgramCacheKey = () => 'campus-fronds';
    palmMaterial.onBeforeCompile = (shader) => {
      breeze(shader, windTime, 'length(position.xz)');
    };
  }
  function foliageMaterial(map?: THREE.Texture) {
    const crownMaterial = new THREE.MeshLambertMaterial({
      map: map ?? null,
      color: map ? 0xffffff : 0x67853e,
      vertexColors: true,
      alphaTest: 0.46,
      side: THREE.DoubleSide,
    });
    if (!map) return crownMaterial;
    // Each spray is lit as part of the crown volume on either side, so
    // orbiting past its edge doesn't abruptly turn a sunlit spray dark.
    crownMaterial.customProgramCacheKey = () => (windTime ? 'campus-crown-breeze' : 'campus-crown');
    crownMaterial.onBeforeCompile = (shader) => {
      if (windTime)
        breeze(shader, windTime, 'max(.0, .25 + .6*position.y + .24*length(position.xz))');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
      // Bias the leaf mip slightly finer so adjacent sprays still show
      // separate leaflets in the aerial view.
      diffuseColor *= texture2D(map, vMapUv, ${windTime ? '-.41' : '-.78'});
      float luma = dot(diffuseColor.rgb, vec3(0.24, 0.68, 0.08));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), ${windTime ? '.315' : '.18'});
    `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n normal *= faceDirection;',
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
      // Colour transmitted through the thin leaflets in shaded branches.
      ${
        windTime
          ? `// Sun through the leaf clusters, strongest looking into the light.
      #if NUM_DIR_LIGHTS > 0
        vec3 sun = directionalLights[0].direction;
        float facing = saturate(dot(sun, -normalize(vViewPosition)));
        float through = (.073 + .29 * pow(facing, 4.)) * smoothstep(.008,.23,luma);
        outgoingLight += diffuseColor.rgb * vec3(1.21,1.,.61) * directionalLights[0].color * through;
      #endif`
          : 'outgoingLight += diffuseColor.rgb * vec3(.112, .145, .103) * smoothstep(.018, .21, luma);'
      }
      #include <opaque_fragment>
    `,
        );
    };
    return crownMaterial;
  }
  const crownMaterial = foliageMaterial(textures.leaves);
  const rainMaterial = textures.acacia ? foliageMaterial(textures.acacia) : crownMaterial;
  const shades = (
    windTime
      ? [
          [0.54, 0.56, 0.6],
          [0.69, 0.64, 0.52],
          [0.76, 0.77, 0.61],
          [0.43, 0.47, 0.5],
          [0.85, 0.76, 0.5],
        ]
      : [
          [0.34, 0.55, 0.82],
          [0.55, 0.68, 0.79],
          [0.69, 0.79, 0.87],
          [0.38, 0.46, 0.77],
          [0.91, 0.85, 0.68],
        ]
  ).map(([r, g, b]) => new THREE.Color(r, g, b));
  const tint = new THREE.Color();
  // Local instance batches let rendering, shadows and camera rays skip distant groves.
  for (const patch of trunkPatches.values()) {
    const limbs = patch.flatMap((tree) => tree.limbs.slice(0, 1));
    const stems = limbs.length;
    for (const tree of patch) if (tree.limbs.length > 1) limbs.push(...tree.limbs.slice(1));
    if (!limbs.length) continue;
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
      // Overlap adjacent tapers at the elbow so an oblique branch does
      // not leave a triangular gap when viewed from directly underneath.
      scale.set(limb.bottomRadius, length + limb.bottomRadius * 0.94, limb.bottomRadius);
      matrix.compose(position, rotation, scale);
      trunks.setMatrixAt(i, matrix);
      if (windTime) {
        // The underside of the canopy shades the upper bark. Trunks
        // pick up a slightly warmer, irregular tone than the branches.
        const value = 0.77 + 0.16 * Math.sin(limb.from[0] * 7.3 + limb.from[2]);
        trunks.setColorAt(i, tint.setRGB(value, value * 0.94, value * 0.82));
      }
    });
    trunks.computeBoundingBox();
    trunks.computeBoundingSphere();
    trunks.raycast = raycastInstancedPatch;
    trunks.name = 'Tree trunks and swept branches';
    trunks.castShadow = true;
    trunks.userData.tree = true;
    trunks.receiveShadow = true;
    if (stems < limbs.length) patchDetail(trunks, 'branch', stems);
    forest.add(trunks);
  }
  for (const patch of patches.values()) {
    const crowns = patch.flatMap((tree) => tree.crowns);
    if (crowns.length) {
      const rainTree = !patch[0].setting && !!textures.acacia;
      const canopy = new THREE.InstancedMesh(
        rainTree ? rainGeometry : crownGeometry,
        rainTree ? rainMaterial : crownMaterial,
        crowns.length,
      );
      crowns.forEach((c, i) => {
        position.set(...c.center);
        scale.set(...c.radii);
        const angle = c.center[0] * 0.87 + c.center[2] * 1.27;
        rotation.setFromAxisAngle(up, angle);
        matrix.compose(position, rotation, scale);
        canopy.setMatrixAt(i, matrix);
        tint
          .copy(shades[c.shade])
          .multiplyScalar((rainTree ? 0.75 : 0.95) + Math.sin(angle * 17.1) * 0.14);
        canopy.setColorAt(i, tint);
      });
      canopy.computeBoundingBox();
      canopy.computeBoundingSphere();
      canopy.raycast = raycastInstancedPatch;
      canopy.userData.tree = canopy.userData.ownedMaterial = true;
      canopy.name = patch[0].setting ? 'Narra and mast trees' : 'Raised acacia canopy';
      canopy.castShadow = canopy.receiveShadow = true;
      patchDetail(canopy, 'foliage');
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
    patchDetail(canopy, 'palm');
    forest.add(canopy);
  }
  return forest;
}

// Coherent gusts travel across the grove. Displace only the outer
// leaflets, keeping the cached shadow silhouette within a few centimetres.
function breeze(
  shader: THREE.WebGLProgramParametersWithUniforms,
  time: THREE.Uniform<number>,
  weight: string,
) {
  shader.uniforms.windTime = time;
  shader.vertexShader =
    'uniform float windTime;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec2 centre = instanceMatrix[3].xz;
      float wave = dot(centre, vec2(.128, .084)) - windTime * 1.57;
      float flutter = dot(centre, vec2(.513, -.329)) + windTime * 3.8 + position.x * 2.9;
      float bend = (${weight}) * (.010 * sin(wave) + .004 * sin(flutter));
      transformed.xz += bend * normalize(vec2(instanceMatrix[0].x, instanceMatrix[2].x));
      transformed.y += bend * .56;
    `,
    );
}

// Ten overlapping, fixed sprays occupy each ellipsoidal lobe. The folded
// upper tier closes the view from above, while the upright core reads from
// below the boughs. There is no camera-facing rotation or per-tree sorting.
function foliageGeometry(rain: boolean) {
  const positions: number[] = [],
    normals: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  function spray(
    azimuth: number,
    tilt: number,
    reach: number,
    height: number,
    width: number,
    radius: number,
  ) {
    const cos = Math.cos(azimuth),
      sin = Math.sin(azimuth);
    const start = positions.length / 3;
    const flip = start % 8 !== 0;
    for (const v of [-1, 1]) {
      for (const u of [-1, 1]) {
        const curl = u * v * (flip ? -0.21 : 0.164);
        const radial = reach - Math.sin(tilt) * v * radius + Math.cos(tilt) * curl;
        const x = cos * radial + sin * u * width;
        const y =
          height +
          Math.cos(tilt) * v * radius +
          Math.sin(tilt) * curl +
          (rain ? u * Math.sin(3.65 * azimuth) * 0.17 : 0);
        const z = sin * radial - cos * u * width;
        positions.push(x, y, z);
        const n = new THREE.Vector3(x, 0.62 * y + 0.29, z).normalize();
        normals.push(n.x, n.y, n.z);
        const light = 0.75 + y * 0.39;
        colors.push(light * (1 + y * 0.1), light, light * (1 - y * 0.1));
        uv.push((1 + (flip ? -u : u)) / 2, (v + 1) / 2);
      }
    }
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  spray(0, 0.12, 0, -0.07, 1, 0.97);
  spray(1.5, -0.14, 0, -0.09, 0.98, 1);
  if (rain) {
    // Let the sprays grow out from the boughs with their feathery tips
    // beyond the edge of the crown. Vary the angles to break up the rim.
    for (let i = 0; i < 5; i++)
      spray(
        i * 1.2566 + 0.23,
        [-0.51, 0.32, -0.74, 0.52, -0.22][i],
        0.59,
        -0.096 + (i % 2) * 0.22,
        0.64 + 0.08 * (i % 2),
        0.89,
      );
    for (let i = 0; i < 3; i++)
      spray(i * 2.0944 - 0.39, [0.81, -0.97, 1.03][i], 0.44, 0.49 + i * 0.048, 0.69, 0.71);
  } else {
    for (let i = 0; i < 5; i++) {
      spray(i * 1.2566 + 0.34, 0.43 + (i % 3) * 0.13, 0.54, -0.09 + (i % 2) * 0.19, 0.8, 0.82);
    }
    for (let i = 0; i < 3; i++)
      spray(i * 2.0944 - 0.27, 1.04 + i * 0.11, 0.32, 0.51 + i * 0.025, 0.78, 0.84);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Keep crossed sprays and two sloping top sprays in the first four
  // slots. Even an overhead view sees a filled crown at the lowest LOD.
  geometry.setIndex([0, 1, 7, 8, 2, 4, 5, 3, 6, 9].flatMap((i) => indices.slice(6 * i, 6 * i + 6)));
  return geometry;
}

// A rosette of pinnate leaves in three tiers. The longitudinal bend and
// the crease down each rib keep a distinct silhouette in aerial photos.
function palmGeometry() {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.39996;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const tier = i % 3;
    const length = [1, 0.9, 0.62][tier] * (0.96 + 0.055 * Math.sin(angle * 9));
    const lift = [-0.86, 0.15, 0.93][tier];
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
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
