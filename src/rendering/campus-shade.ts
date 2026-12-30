import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import { LS_POOL, POOL_LIGHTS } from '../maps/swimming';
import { frontFrame } from '../maps/campus-architecture';
import { lampReach } from '../maps/campus-fixtures';
import { campusRoadWidth, COLLEGE_APPROACHES, DORM_PATHS, SEC_LINKS } from '../maps/campus-roads';
import type { MapPoint } from '../flight/simulation';
import { campusTextures } from './campus-textures';
import { walkLights } from '../maps/campus-roads';
import { noiseTile } from './noise';

const SIZE = 2048;
const coverageCache = new WeakMap<TrainingMap, Uint8Array<ArrayBuffer>>();

// RG retains metre-scale contact shadows. BA spans the entire road network
// from the western neighbourhood to the river and the eastern suburbs.
const LIGHT_SPAN = 4608;
const LIGHT_CENTER_X = 400;
const METRES = LIGHT_SPAN / SIZE;

function illuminate(pixels: Uint8Array, map: TrainingMap) {
  const half = SIZE / 2;
  // Only real lamp heads contribute. The longer axis follows the kerb.
  function pool(
    x: number,
    z: number,
    dx: number,
    dz: number,
    width: number,
    depth: number,
    warm: number,
    cool: number,
  ) {
    const cx = half + (x - LIGHT_CENTER_X) / METRES,
      cz = half + z / METRES;
    const reach = Math.ceil((2 * Math.max(width, depth)) / METRES);
    for (let j = Math.max(0, Math.floor(cz - reach)); j < Math.min(SIZE, cz + reach); j++) {
      for (let i = Math.max(0, Math.floor(cx - reach)); i < Math.min(SIZE, cx + reach); i++) {
        const u = (i + 0.5 - cx) * METRES,
          v = (j + 0.5 - cz) * METRES;
        const across = (u * dz - v * dx) / width;
        const along = (u * dx + v * dz) / depth;
        const r2 = across * across + along * along;
        if (r2 >= 4) continue;
        const strength = ((1 - 0.25 * r2) / (1 + r2)) ** 2;
        const index = (j * SIZE + i) * 4 + 2;
        const amber = Math.round(warm * strength),
          white = Math.round(cool * strength);
        pixels[index] = Math.min(255, pixels[index] + amber);
        pixels[index + 1] = Math.min(255, pixels[index + 1] + white);
      }
    }
  }

  for (const {
    light: [x, , z],
  } of map.fixtures!.rafters)
    pool(x, z, 0, 1, 11, 11, 22, 119);
  for (const walk of map.walks ?? [])
    for (const [x, z] of walkLights(walk)) pool(x, z, 0, 1, 5.35, 5.35, 86, 58);
  const covered = map.data!.features.find((f) => f.id === LS_POOL);
  if (covered) {
    const frame = frontFrame(covered.points, 11);
    for (const [u, d] of POOL_LIGHTS) pool(...frame.point(u, d), 0, 1, 8, 8, 12, 114);
  }
  for (const {
    point: [x, z],
    yaw,
    height,
    type,
  } of map.fixtures!.poles) {
    const stadium = type === 'stadium' || type === 'field';
    const main = type === 'avenue' || type === 'median' || type === 'arterial';
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    const width = height * (stadium ? 1.55 : 2.52);
    const depth = height * (stadium ? 1.95 : 1.36);
    for (const side of type === 'median' ? [-1, 1] : [1]) {
      const offset = stadium ? height * 1.36 : lampReach(type) * side;
      pool(
        x + dx * offset,
        z + dz * offset,
        dx,
        dz,
        width,
        depth,
        stadium ? 0 : main ? 242 : 188,
        stadium ? 124 : main ? 78 : 0,
      );
    }
  }
}

// Soft ambient occlusion in plan view.
function coverage(map: TrainingMap) {
  const cached = coverageCache.get(map);
  if (cached) return cached;
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const half = SIZE / 2;
  function foundation(points: MapPoint[], verge?: number) {
    if (Math.abs(points[0][0]) > 1100 || Math.abs(points[0][1]) > 1100) return;
    // A closed footprint gets a contact shadow. An open centreline
    // contributes a narrower band at both edges of the paving.
    const margin = verge === undefined ? 8 : verge + 2;
    let [ax, az] = points[verge ? 0 : points.length - 1];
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
        const left = Math.max(-half, Math.floor(minX - margin));
        const right = Math.min(half, Math.ceil(maxX + margin));
        const low = Math.max(-half, Math.floor(minZ - margin));
        const high = Math.min(half, Math.ceil(maxZ + margin));
        if (left < right && low < high) {
          const invLengthSq = 1 / lengthSq;
          for (let z = low; z < high; z++) {
            const v = z + 0.5 - az;
            const dzv = dz * v;
            let idx = ((z + half) * SIZE + left + half) * 4;
            for (let x = left; x < right; x++, idx += 4) {
              const u = x + 0.5 - ax;
              const rawT = (dx * u + dzv) * invLengthSq;
              const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
              const ex = u - dx * t;
              const ez = v - dz * t;
              const d2 = ex * ex + ez * ez;
              // Two falloffs for a dark contact line and a wider penumbra.
              const light =
                verge === undefined
                  ? 151 / (1 + 1.6 * d2) + 61 / (1 + 0.097 * d2)
                  : 86 * Math.max(0, 1 - Math.abs(Math.sqrt(d2) - verge) * 0.68) ** 2;
              if (light > pixels[idx]) pixels[idx] = light;
            }
          }
        }
      }
      ax = bx;
      az = bz;
    }
  }
  for (const f of map.data!.features) {
    if (f.kind === 'building') foundation(f.points);
    if (f.kind === 'road') foundation(f.points, f.area ? 0 : campusRoadWidth(f) / 2);
    if (f.kind === 'parking') foundation(f.points, 0);
  }
  for (const [a, b, c, d] of [...COLLEGE_APPROACHES, ...DORM_PATHS, ...SEC_LINKS]) {
    foundation([a, b, c, d], 0);
  }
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
    const intensity = form === 'palm' ? 54 : 110;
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
      let idx = ((j + half) * SIZE + left + half) * 4 + 1;
      for (let i = left; i < right; i++, idx += 4) {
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
  illuminate(pixels, map);
  coverageCache.set(map, pixels);
  return pixels;
}

// Roads and traffic sample the same light field. Use the vehicle origin
// for the whole chassis so its brightness changes smoothly as it moves.
const lampUv = /* glsl */ `
  varying vec2 lampUv;
  vec2 streetUv(vec2 point) {
    return (point - vec2(${LIGHT_CENTER_X}., 0.)) / ${LIGHT_SPAN}. + .5;
  }
`;
const lampColor = /* glsl */ `
  varying vec2 lampUv;
  uniform sampler2D coverage;
  uniform float night;
  vec3 streetLight() {
    if (night <= 0.) return vec3(0.);
    vec2 pool = texture2D(coverage, lampUv).ba;
    return night * (pool.x * vec3(1.32, .85, .42) + pool.y * vec3(.74, .84, 1.));
  }
`;

export function groundShade(map: TrainingMap, parent: THREE.Group, visible: boolean) {
  const texture = new THREE.DataTexture(coverage(map), SIZE, SIZE, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  const mottling = noiseTile(256, [59, 41, 29, 22, 17, 11, 9], 2771);
  const soil = new THREE.DataTexture(
    Uint8Array.from(mottling, (n) => THREE.MathUtils.clamp(128 + n, 0, 255)),
    256,
    256,
    THREE.RedFormat,
  );
  soil.wrapS = soil.wrapT = THREE.RepeatWrapping;
  soil.minFilter = THREE.LinearMipmapLinearFilter;
  soil.magFilter = THREE.LinearFilter;
  soil.generateMipmaps = true;
  soil.needsUpdate = true;
  texture.addEventListener('dispose', () => soil.dispose());
  const night = { value: 0 };
  const trees = { value: visible ? 1 : 0 };
  const materials = new Map<THREE.Material, THREE.Material>();
  const walls = new Map<THREE.Material, THREE.Material>();
  const wallHeights = new Map<THREE.BufferAttribute, THREE.BufferAttribute>();
  parent.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const vehicle = object.userData.roadVehicle;
    const original = object.material as THREE.Material;
    const finish = (original as THREE.MeshLambertMaterial).map;
    const masonry =
      !object.userData.ground &&
      !(object instanceof THREE.InstancedMesh) &&
      !vehicle &&
      finish &&
      (finish === campusTextures.plaster ||
        finish === campusTextures.brick ||
        finish === campusTextures.concrete);
    const facade = original.userData?.streetFacade || masonry;
    if (!object.userData.ground && !vehicle && !facade) return;
    if (facade) {
      // Near and far meshes share the position buffer. Store relative height
      // once so spill fades at the same storey on hills and in the valley.
      const pos = object.geometry.getAttribute('position');
      let heights = wallHeights.get(pos);
      if (!heights) {
        const values = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++)
          values[i] = pos.getY(i) - map.ground(pos.getX(i), pos.getZ(i));
        heights = new THREE.BufferAttribute(values, 1);
        wallHeights.set(pos, heights);
      }
      object.geometry.setAttribute('aboveStreet', heights);
    }
    // A single concrete finish can occur in both the sidewalk and a wall.
    const cache = facade ? walls : materials;
    let material = cache.get(original);
    if (!material) {
      // Some paint colours are also used on walls and other maps. Only
      // the selected batches should sample the plan-view texture.
      material = object.userData.ownedMaterial ? original : original.clone();
      const compile = original.onBeforeCompile;
      const key = original.customProgramCacheKey();
      material.customProgramCacheKey = () =>
        key +
        (vehicle
          ? ':street-light'
          : masonry
            ? ':masonry-light'
            : facade
              ? ':wall-light'
              : ':ground-shade');
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(original, shader, renderer);
        shader.uniforms.coverage = { value: texture };
        shader.uniforms.night = night;
        if (facade) {
          shader.vertexShader =
            lampUv +
            'attribute float aboveStreet; varying vec2 wallLight;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `
              #include <begin_vertex>
              lampUv = streetUv(position.xz + 4.5 * normal.xz);
              wallLight = vec2(aboveStreet, 1. - abs(normal.y));`,
            );
          shader.fragmentShader =
            lampColor +
            'varying vec2 wallLight;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
              #include <emissivemap_fragment>
              float bounce = 1. - smoothstep(4.,26.,wallLight.x);
              vec3 skyFill = night * vec3(.047,.058,.078);
              totalEmissiveRadiance += wallLight.y * diffuseColor.rgb *
                (skyFill + .49 * bounce * streetLight());`,
            );
          if (masonry) {
            shader.uniforms.soil = { value: soil };
            shader.uniforms.treeCover = trees;
            shader.vertexShader =
              'varying vec3 masonryPos;\n' +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
              #include <begin_vertex>
              masonryPos=vec3(dot(position.xz,vec2(normal.z,-normal.x)),position.y,dot(position.xz,normal.xz));
            `,
              );
            shader.fragmentShader =
              'uniform sampler2D soil; uniform float treeCover; varying vec3 masonryPos;\n' +
              shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
              #include <color_fragment>
              // Rain leaves vertical traces on the render. Ground splash,
              // damp and tree shade build up at the foot of each facade.
              vec2 uvWall=masonryPos.xy+vec2(.37,.53)*masonryPos.z;
              float wash=texture2D(soil,uvWall*vec2(.047,.011)).r;
              float drips=texture2D(soil,uvWall*vec2(.35,.021)).r;
              float damp=1.-smoothstep(-.22,.28+wash*1.35,wallLight.x);
              float age=smoothstep(.44,.94,.61*drips+.47*wash);
              float crown=treeCover*texture2D(coverage,(lampUv-.5)*${LIGHT_SPAN / SIZE}+vec2(${LIGHT_CENTER_X / SIZE + 0.5},.5)).g;
              float contact=1.-smoothstep(-.16,2.75,wallLight.x);
              vec3 patina=vec3(1.)-age*vec3(.19,.17,.13)-damp*vec3(.33,.28,.30);
              patina*=1.-.22*contact-.47*crown*(1.-smoothstep(3.,15.,wallLight.x));
              diffuseColor.rgb*=mix(vec3(1.),patina,wallLight.y);
            `,
              );
          }
          return;
        }
        if (vehicle) {
          shader.vertexShader =
            lampUv +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
             lampUv = streetUv(instanceMatrix[3].xz);`,
            );
          shader.fragmentShader =
            lampColor +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
             float facingUp = max(0., dot(normal, viewMatrix[1].xyz));
             totalEmissiveRadiance += diffuseColor.rgb * streetLight() * (.18 + .58 * facingUp);`,
            );
          return;
        }
        shader.uniforms.treeCover = trees;
        if (original.userData.turf || original.userData.playingSurface) {
          shader.uniforms.soil = { value: soil };
          shader.fragmentShader = 'uniform sampler2D soil;\n' + shader.fragmentShader;
        }
        shader.vertexShader =
          lampUv +
          'varying vec2 groundUv;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            /* glsl */ `
          #include <begin_vertex>
          groundUv = position.xz/${SIZE}. + 0.5;
          lampUv = streetUv(position.xz);
        `,
          );
        shader.fragmentShader =
          lampColor +
          'varying vec2 groundUv; uniform float treeCover;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            vec2 occ = texture2D(coverage, groundUv).rg;
            float boundary = max(abs(groundUv.x-.5), abs(groundUv.y-.5));
            float shade = min(.77, occ.r + treeCover * occ.g);
            float coverageFade = 1. - smoothstep(.455, .50, boundary);
            ${original.userData.turf ? meadow : ''}
            diffuseColor.rgb *= 1. - shade * coverageFade;
            totalEmissiveRadiance += diffuseColor.rgb * streetLight();
          `,
          );
      };
      cache.set(original, material);
    }
    object.material = material;
    object.userData.ownedMaterial = true;
  });
  return { texture, trees, night };
}

// Fine turf and coarser, irregular patches of growth use the same world
// coordinates on both sides of a field boundary. Foot traffic and roots
// wear the grass away most where the contact mask meets a verge or trunk.
const meadow = /* glsl */ `
  float broad = texture2D(soil,vMapUv * .047).r;
  float tufts = texture2D(soil,mat2(.39,.24,-.24,.39) * vMapUv).r;
  float straw = .6 * broad + .4 * tufts + .58 * (patchColor.g - turf.g);
  float dry = smoothstep(.52,.80,straw);
  float path = smoothstep(.036,.32,occ.r);
  float roots = treeCover * smoothstep(.56,1.,occ.g);
  float worn = max(path,roots) * coverageFade * smoothstep(.24,.71,tufts+patchColor.r-.09);
  vec3 earth = vec3(.177,.114,.056) * (.44+3.1*turf.r);
  diffuseColor.rgb *= mix(vec3(.79,.89,.94),vec3(1.23,1.08,1.),broad);
  diffuseColor.rgb *= .70+.6*tufts;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.205,.176,.064)*(.5+3.7*turf.g),dry*.73);
  diffuseColor.rgb = mix(diffuseColor.rgb,earth,worn*.86);
`;
