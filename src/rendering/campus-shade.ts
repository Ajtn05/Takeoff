import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import type { MapPoint } from '../flight/simulation';

const SIZE = 2048;
const coverageCache = new WeakMap<TrainingMap, Uint8Array<ArrayBuffer>>();

// Soft ambient occlusion in plan view. Rasterise directly into the two
// linear channels used by the shader. Avoid holding up the first render
// with thousands of small overlapping canvas strokes and texture copies.
function coverage(map: TrainingMap) {
  const cached = coverageCache.get(map);
  if (cached) return cached;
  const pixels = new Uint8Array(SIZE * SIZE * 2);
  const half = SIZE / 2;
  function foundation(points: MapPoint[]) {
    if (Math.abs(points[0][0]) > 1100 || Math.abs(points[0][1]) > 1100) return;
    let [ax, az] = points[points.length - 1];
    for (let p = 0; p < points.length; p++) {
      const [bx, bz] = points[p];
      const dx = bx - ax;
      const dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      if (lengthSq) {
        const minX = ax < bx ? ax : bx;
        const maxX = ax > bx ? ax : bx;
        const minZ = az < bz ? az : bz;
        const maxZ = az > bz ? az : bz;
        const left = Math.max(-half, Math.floor(minX - 8));
        const right = Math.min(half, Math.ceil(maxX + 8));
        const low = Math.max(-half, Math.floor(minZ - 8));
        const high = Math.min(half, Math.ceil(maxZ + 8));
        if (left < right && low < high) {
          const invLengthSq = 1 / lengthSq;
          for (let z = low; z < high; z++) {
            const v = z + 0.5 - az;
            const dzv = dz * v;
            let idx = ((z + half) * SIZE + left + half) * 2;
            for (let x = left; x < right; x++, idx += 2) {
              const u = x + 0.5 - ax;
              const rawT = (dx * u + dzv) * invLengthSq;
              const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
              const ex = u - dx * t;
              const ez = v - dz * t;
              const d2 = ex * ex + ez * ez;
              // Two falloffs for a dark contact line and a wider penumbra.
              const light = 151 / (1 + 1.6 * d2) + 61 / (1 + 0.097 * d2);
              if (light > pixels[idx]) pixels[idx] = light;
            }
          }
        }
      }
      ax = bx;
      az = bz;
    }
  }
  for (const f of map.data!.features) if (f.kind === 'building') foundation(f.points);
  for (const b of map.surroundings!.buildings)
    if (!b.detail || b.min[1] < b.detail.base) foundation(b.footprint!);

  // Keep canopy and trunk occlusion separate so a hidden forest
  // never leaves shadows across the grass or along the street.
  const trees = map.trees!;
  for (let ti = 0; ti < trees.length; ti++) {
    const { x, z, height, setting, form } = trees[ti];
    if (setting === 'terrace') continue;
    const r = height * (!setting ? 1.12 : form === 'mast' ? 0.44 : form === 'shrub' ? 1.6 : 0.66);
    const r2 = r * r;
    const invR2 = 1 / r2;
    const intensity = form === 'palm' ? 58 : 137;
    const contact = form === 'shrub' ? 0.76 : setting ? 2.05 : 3.1;
    const contact2 = contact * contact;
    const invContact2 = 1 / contact2;
    const reach2 = Math.max(r2, contact2);
    const minX = Math.max(-half, Math.floor(x - r));
    const maxX = Math.min(half, Math.ceil(x + r));
    const low = Math.max(-half, Math.floor(z - r));
    const high = Math.min(half, Math.ceil(z + r));
    for (let j = low; j < high; j++) {
      const dz = j + 0.5 - z;
      const dz2 = dz * dz;
      if (dz2 >= reach2) continue;
      const span = Math.sqrt(reach2 - dz2);
      const left = Math.max(minX, Math.ceil(x - span - 0.5));
      const right = Math.min(maxX, Math.floor(x + span - 0.5) + 1);
      if (left >= right) continue;
      let idx = ((j + half) * SIZE + left + half) * 2 + 1;
      for (let i = left; i < right; i++, idx += 2) {
        const dx = i + 0.5 - x;
        const d2 = dx * dx + dz2;
        const shade = Math.max(0, 1 - d2 * invR2);
        let add = intensity * shade * shade;
        if (d2 < contact2) {
          const trunk = 1 - d2 * invContact2;
          add += 189 * trunk * trunk;
        }
        const next = pixels[idx] + add;
        pixels[idx] = next > 255 ? 255 : next;
      }
    }
  }
  coverageCache.set(map, pixels);
  return pixels;
}

export function groundShade(map: TrainingMap, parent: THREE.Group, visible: boolean) {
  const texture = new THREE.DataTexture(coverage(map), SIZE, SIZE, THREE.RGFormat);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  const trees = { value: visible ? 1 : 0 };
  const materials = new Map<THREE.Material, THREE.Material>();
  parent.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.userData.ground) return;
    const original = object.material as THREE.Material;
    let material = materials.get(original);
    if (!material) {
      // Some paint colours are also used on walls and other maps. Only
      // the ground batches should sample the plan-view texture.
      material = object.userData.ownedMaterial ? original : original.clone();
      const compile = original.onBeforeCompile;
      const key = original.customProgramCacheKey();
      material.customProgramCacheKey = () => key + ':ground-shade';
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(original, shader, renderer);
        shader.uniforms.coverage = { value: texture };
        shader.uniforms.treeCover = trees;
        shader.vertexShader =
          'varying vec2 groundUv;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            /* glsl */ `
          #include <begin_vertex>
          groundUv = position.xz/${SIZE}. + 0.5;
        `,
          );
        shader.fragmentShader =
          'varying vec2 groundUv; uniform sampler2D coverage; uniform float treeCover;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            vec2 occ = texture2D(coverage, groundUv).rg;
            float boundary = max(abs(groundUv.x-.5), abs(groundUv.y-.5));
            float shade = min(.83, occ.r + treeCover * occ.g);
            diffuseColor.rgb *= 1. - shade * (1. - smoothstep(.455, .50, boundary));
          `,
          );
      };
      materials.set(original, material);
    }
    object.material = material;
    object.userData.ownedMaterial = true;
  });
  return { texture, trees };
}
