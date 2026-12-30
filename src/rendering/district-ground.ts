import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import type { TrainingMap } from '../maps/core';
import { campusTextures } from './campus-textures';

// Cover the building extract, including a margin outside the practice area.
// RG stores the yard finish and contact shade in a single terrain lookup.
const WIDTH = 2048,
  HEIGHT = 1792,
  STEP = 1.625;
const WEST = -1376,
  NORTH = -1504;
const lotCache = new WeakMap<TrainingMap, Uint8Array<ArrayBuffer>>();

function lotTexture(map: TrainingMap) {
  let pixels = lotCache.get(map);
  if (!pixels) {
    pixels = new Uint8Array(WIDTH * HEIGHT * 2);
    const data = map.surroundings!.data;
    const col = (x: number) => Math.max(1, Math.min(WIDTH - 1, Math.floor((x - WEST) / STEP)));
    const row = (z: number) => Math.max(1, Math.min(HEIGHT - 1, Math.floor((z - NORTH) / STEP)));

    // Roads have rounded ends. Extend yards square to each facade so the
    // hardstands of two adjacent houses meet between the buildings.
    const out = pixels;
    function edge([x, z]: MapPoint, [u, v]: MapPoint, pad: number, finish: number, road = 0) {
      const length = Math.hypot(u - x, v - z);
      if (length < 0.01) return;
      const dx = (u - x) / length,
        dz = (v - z) / length;
      const limit = pad + 1.5;
      const margin = road + pad * 1.42 + 2;
      const x0 = col(Math.min(x, u) - margin),
        x1 = col(Math.max(x, u) + margin);
      const z0 = row(Math.min(z, v) - margin),
        z1 = row(Math.max(z, v) + margin);
      if (x0 >= x1 || z0 >= z1) return;
      const dxStep = dx * STEP,
        dzStep = dz * STEP;
      const wx0 = WEST + (x0 + 0.5) * STEP;
      const a0 = wx0 - x;
      const hasShade =
        road > 0 || Math.max(Math.abs(x), Math.abs(u), Math.abs(z), Math.abs(v)) + margin > 935;
      const maxAlong = length + limit;
      const roadLimitSq = (limit + road) * (limit + road);
      for (let j = z0; j < z1; j++) {
        const wz = NORTH + (j + 0.5) * STEP;
        const b = wz - z;
        const absWz = wz < 0 ? -wz : wz;
        let along = a0 * dx + b * dz;
        let crossSigned = a0 * dz - b * dx;
        let wx = wx0;
        let k = (j * WIDTH + x0) * 2;
        if (road > 0) {
          for (let i = x0; i < x1; i++, k += 2, along += dxStep, crossSigned += dzStep) {
            const over = along < 0 ? -along : along > length ? along - length : 0;
            const dSq = crossSigned * crossSigned + over * over;
            if (dSq > roadLimitSq) continue;
            const distance = Math.sqrt(dSq) - road;
            const fade = limit - distance;
            const surface = fade >= 3 ? finish : (finish * fade) / 3;
            if (surface > out[k]) out[k] = surface;
            const shade = 88 / (1 + 0.74 * distance * distance);
            if (shade > out[k + 1]) out[k + 1] = shade;
          }
        } else {
          for (
            let i = x0;
            i < x1;
            i++, k += 2, along += dxStep, crossSigned += dzStep, wx += STEP
          ) {
            if (along < -limit || along > maxAlong) continue;
            const cross = crossSigned < 0 ? -crossSigned : crossSigned;
            if (cross > limit) continue;
            const over = along < 0 ? -along : along > length ? along - length : 0;
            const distance = over > cross ? over : cross;
            const fade = limit - distance;
            const surface = fade >= 3 ? finish : (finish * fade) / 3;
            if (surface > out[k]) out[k] = surface;
            if (!hasShade) continue;
            const absWx = wx < 0 ? -wx : wx;
            const extent = absWx > absWz ? absWx : absWz;
            if (extent <= 935) continue;
            const cover = extent >= 1024 ? 1 : (extent - 935) / 89;
            const shade = (cover * 183) / (1 + 0.74 * distance * distance);
            if (shade > out[k + 1]) out[k + 1] = shade;
          }
        }
      }
    }
    for (const { points, height } of data.buildings) {
      const [x, z] = points[0];
      const seed = Math.abs(Math.sin(x * 73 + z * 213) * 43758.5453) % 1;
      const large = height > 9 || points.length > 7;
      const width = large ? 6 + seed * 5 : 2.7 + 4.2 * seed;
      const finish = large ? 232 : 126 + 113 * seed;
      for (let i = 0; i < points.length; i++)
        edge(points[i], points[(i + 1) % points.length], width, finish);
    }
    for (const { points, width, arterial, bridge } of data.streets) {
      if (bridge) continue;
      for (let i = 1; i < points.length; i++)
        edge(points[i - 1], points[i], arterial ? 3.1 : 1.9, 220, width / 2);
    }

    // Keep the campus, public greens and open courts independent of the
    // inferred lot boundaries. Scan conversion runs only during map setup.
    function clear(points: MapPoint[]) {
      const zs = points.map((p) => p[1]);
      const bottom = row(Math.max(...zs));
      for (let j = row(Math.min(...zs)); j <= bottom; j++) {
        const z = NORTH + (j + 0.5) * STEP;
        const cuts: number[] = [];
        let a = points.at(-1)!;
        for (const b of points) {
          if (a[1] > z !== b[1] > z)
            cuts.push(col(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + STEP * 0.5));
          a = b;
        }
        cuts.sort((a, b) => a - b);
        for (let i = 1; i < cuts.length; i += 2)
          pixels!.fill(0, (j * WIDTH + cuts[i - 1]) * 2, (j * WIDTH + cuts[i]) * 2);
      }
    }
    clear(map.data!.boundary);
    for (const points of data.groves) clear(points);
    for (const points of data.clearings) clear(points);
    lotCache.set(map, pixels);
  }
  const mask = new THREE.DataTexture(pixels, WIDTH, HEIGHT, THREE.RGFormat);
  mask.magFilter = THREE.LinearFilter;
  mask.minFilter = THREE.LinearMipmapLinearFilter;
  mask.generateMipmaps = true;
  mask.needsUpdate = true;
  return mask;
}

export function applyDistrictGround(map: TrainingMap, material: THREE.MeshLambertMaterial) {
  if (!campusTextures.concrete) return;
  const mask = lotTexture(map);
  const compile = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.addEventListener('dispose', () => mask.dispose());
  material.customProgramCacheKey = () => key + ':district-lots';
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.districtMask = { value: mask };
    shader.uniforms.districtBounds = {
      value: new THREE.Vector4(WEST, NORTH, WIDTH * STEP, HEIGHT * STEP),
    };
    shader.uniforms.districtSlab = { value: campusTextures.concrete };
    shader.vertexShader =
      'varying vec2 districtPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n districtPoint=position.xz;',
      );
    shader.fragmentShader =
      /* glsl */ `
      varying vec2 districtPoint;
      uniform sampler2D districtMask;
      uniform sampler2D districtSlab;
      uniform vec4 districtBounds;
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
      #include <color_fragment>
      vec2 lotUv = (districtPoint - districtBounds.xy)/districtBounds.zw;
      vec2 lot = texture2D(districtMask,lotUv).rg;
      vec2 slabUv = districtPoint*.25;
      vec2 slabDx = dFdx(slabUv), slabDy = dFdy(slabUv);
      if(lot.r>.008) {
        float stone = textureGrad(districtSlab,slabUv,slabDx,slabDy).g;
        float paving = smoothstep(.44,.89,lot.r+.33*(stone-.17));
        vec3 yard = mix(vec3(.78,.62,.44),vec3(.94,.90,.84),paving);
        // Preserve the terrain's broad variation and baked shade. Reduce
        // the turf contrast under concrete and retain the streetlamp tint.
        float lightness = dot(diffuseColor.rgb,vec3(.25,.6,.15));
        yard *= .53*lightness/(.24+lightness) * (.66+1.92*stone);
        vec3 grassColor = diffuseColor.rgb;
        diffuseColor.rgb = mix(grassColor,yard,smoothstep(.035,.47,lot.r))*(1.-lot.g);
        totalEmissiveRadiance *= diffuseColor.rgb/max(grassColor,vec3(.001));
      }
    `,
      );
  };
}
