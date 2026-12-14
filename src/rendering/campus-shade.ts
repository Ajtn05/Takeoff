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
  function foundation(points: MapPoint[]) {
    if (Math.abs(points[0][0]) > 1100 || Math.abs(points[0][1]) > 1100) return;
    let [ax, az] = points[points.length - 1];
    for (const [bx, bz] of points) {
      const dx = bx - ax,
        dz = bz - az;
      const lengthSq = dx * dx + dz * dz;
      if (!lengthSq) continue;
      const left = Math.max(-SIZE / 2, Math.floor(Math.min(ax, bx) - 8));
      const right = Math.min(SIZE / 2, Math.ceil(Math.max(ax, bx) + 8));
      const low = Math.max(-SIZE / 2, Math.floor(Math.min(az, bz) - 8));
      const high = Math.min(SIZE / 2, Math.ceil(Math.max(az, bz) + 8));
      for (let z = low; z < high; z++) {
        const v = z + 0.5 - az;
        let idx = ((z + SIZE / 2) * SIZE + left + SIZE / 2) * 2;
        for (let x = left; x < right; x++, idx += 2) {
          const u = x + 0.5 - ax;
          const t = Math.max(0, Math.min(1, (dx * u + dz * v) / lengthSq));
          const d2 = (u - dx * t) ** 2 + (v - dz * t) ** 2;
          // Two falloffs for a dark contact line and a wider penumbra.
          const light = 151 / (1 + 1.6 * d2) + 61 / (1 + 0.097 * d2);
          pixels[idx] = Math.max(pixels[idx], light);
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
  for (const { x, z, height, setting, form } of map.trees!) {
    if (setting === 'terrace') continue;
    const r = height * (!setting ? 1.12 : form === 'mast' ? 0.44 : form === 'shrub' ? 1.6 : 0.66);
    const intensity = form === 'palm' ? 58 : 137;
    const contact = form === 'shrub' ? 0.76 : setting ? 2.05 : 3.1;
    const left = Math.max(-SIZE / 2, Math.floor(x - r)),
      right = Math.min(SIZE / 2, Math.ceil(x + r));
    const low = Math.max(-SIZE / 2, Math.floor(z - r)),
      high = Math.min(SIZE / 2, Math.ceil(z + r));
    for (let j = low; j < high; j++) {
      const dz = j + 0.5 - z;
      let idx = ((j + SIZE / 2) * SIZE + left + SIZE / 2) * 2 + 1;
      for (let i = left; i < right; i++, idx += 2) {
        const d2 = (i + 0.5 - x) ** 2 + dz * dz;
        const shade = Math.max(0, 1 - d2 / (r * r));
        const trunk = Math.max(0, 1 - d2 / (contact * contact));
        pixels[idx] = Math.min(255, pixels[idx] + intensity * shade ** 2 + 189 * trunk ** 2);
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
