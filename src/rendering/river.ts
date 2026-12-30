import * as THREE from 'three';
import { pointInPolygon, type MapPoint } from '../flight/simulation';
import { roadSpans } from '../maps/campus-roads';
import { distanceToSegmentSq } from '../maps/streets';
import { noiseTile } from './noise';
import type { TrainingEnvironment } from './training-environment';

// Central differences of a periodic height field make the ripples filter to
// a flat surface at altitude. Keep low-frequency sediment and grain in BA.
export function rippleTexture() {
  const n = 256;
  const height = noiseTile(n, [1, 0.7, 0.45, 0.34, 0.14, 0.06], 786);
  const grain = noiseTile(n, [22, 18, 19, 22, 30, 32, 34], 104);
  const pixels = new Uint8ClampedArray(n * n * 4);
  const at = (x: number, y: number) => height[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      pixels[i * 4] = 127.5 + 385 * (at(x - 1, y) - at(x + 1, y));
      pixels[i * 4 + 1] = 127.5 + 385 * (at(x, y - 1) - at(x, y + 1));
      pixels[i * 4 + 2] = 127.5 + 74 * height[i];
      pixels[i * 4 + 3] = 127.5 + grain[i];
    }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// One two-metre plan view for both cameras. R measures proximity to the
// banks, G records crown height, and BA separate the piers from the decks.
// Projecting a reflected ray through these layers avoids a mirror pass.
function riverPlan(env: TrainingEnvironment, level: number) {
  const {
    data: { river },
    decks,
    piers,
  } = env.map.surroundings!;
  const xs = river.map((p) => p[0]),
    zs = river.map((p) => p[1]);
  const left = Math.min(...xs) - 48,
    top = Math.min(...zs) - 48;
  const w = Math.ceil((Math.max(...xs) + 48 - left) / 2);
  const h = Math.ceil((Math.max(...zs) + 48 - top) / 2);
  const pixels = new Uint8Array(w * h * 4);
  function raster(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    paint: (x: number, z: number, i: number) => void,
  ) {
    const endX = Math.min(w, Math.ceil((x1 - left) / 2));
    const endZ = Math.min(h, Math.ceil((z1 - top) / 2));
    for (let j = Math.max(0, Math.floor((z0 - top) / 2)); j < endZ; j++)
      for (let i = Math.max(0, Math.floor((x0 - left) / 2)); i < endX; i++)
        paint(left + i * 2 + 1, top + j * 2 + 1, (j * w + i) * 4);
  }
  for (const [k, a] of river.entries()) {
    const b = river[(k + 1) % river.length];
    // The extract clips the river at its north and south limits. Its
    // horizontal closing edges include a long link across dry ground.
    if (a[1] === b[1]) continue;
    raster(
      Math.min(a[0], b[0]) - 14,
      Math.min(a[1], b[1]) - 14,
      Math.max(a[0], b[0]) + 14,
      Math.max(a[1], b[1]) + 14,
      (x, z, i) => {
        const d = Math.sqrt(distanceToSegmentSq(x, z, a, b));
        pixels[i] = Math.max(pixels[i], 255 * (1 - d / 14));
      },
    );
  }
  for (const tree of env.map.trees!) {
    if (tree.x < left - 15) continue;
    for (const {
      center: [x, y, z],
      radii: [rx, ry, rz],
    } of tree.crowns) {
      raster(x - rx, z - rz, x + rx, z + rz, (u, v, i) => {
        const r = 1 - ((u - x) / rx) ** 2 - ((v - z) / rz) ** 2;
        if (r > 0)
          pixels[i + 1] = Math.max(
            pixels[i + 1],
            Math.min(255, (y - level + ry * Math.sqrt(r)) * 12),
          );
      });
    }
  }
  for (const { min, max } of piers) {
    raster(min[0], min[2], max[0], max[2], (x, z, i) => {
      const d = Math.max(min[0] - x, x - max[0], min[2] - z, z - max[2]);
      pixels[i + 2] = 255 * THREE.MathUtils.clamp(0.5 - 0.5 * d, 0, 1);
    });
  }
  for (const {
    obstacle: { min, max, footprint },
  } of decks)
    raster(min[0], min[2], max[0], max[2], (x, z, i) => {
      if (pointInPolygon(x, z, footprint!)) pixels[i + 3] = 255;
    });
  const plan = new THREE.DataTexture(pixels, w, h);
  plan.magFilter = THREE.LinearFilter;
  plan.minFilter = THREE.LinearMipmapLinearFilter;
  plan.generateMipmaps = true;
  plan.needsUpdate = true;
  return { plan, extent: new THREE.Vector4(left, top, 2 * w, 2 * h) };
}

function waterMaterial(env: TrainingEnvironment, map: THREE.Texture, level: number) {
  const { plan, extent } = riverPlan(env, level);
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.225 });
  material.addEventListener('dispose', () => plan.dispose());
  material.customProgramCacheKey = () => 'marikina-water';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.flowSeconds = env.animationTime;
    shader.uniforms.riverPlan = { value: plan };
    shader.uniforms.riverExtent = { value: extent };
    shader.fragmentShader =
      /* glsl */ `
      uniform sampler2D riverPlan;
      uniform vec4 riverExtent;
      uniform float flowSeconds;
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
      vec2 planUv = (vMapUv - riverExtent.xy) / riverExtent.zw;
      vec4 localPlan = texture2D(riverPlan,planUv);
      vec2 channel = mat2(.966,.259,-.259,.966) * vMapUv;
      vec2 current = channel - vec2(.04,.46) * flowSeconds;
      float pool = texture2D(map,current*vec2(.024,.007)).b;
      float nearBank = smoothstep(.08,.95,localPlan.r + .28 * (pool-.5));
      // Suspended silt is warmer at the margin and in sheltered pools.
      diffuseColor.rgb *= mix(vec3(.037,.069,.058),vec3(.128,.109,.06),
        saturate(.13 + pool*.5 + .44*nearBank));
      diffuseColor.rgb *= 1. - .41*nearBank - .34*localPlan.b - .27*localPlan.a;
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
      vec2 waves = texture2D(map,current*vec2(.043,.089)).rg - .5;
      vec2 crosswind = mat2(.81,-.59,.59,.81)*vMapUv + vec2(.19,-.13)*flowSeconds;
      vec2 breeze = texture2D(map,crosswind*vec2(.11,.27)).rg - .5;
      vec2 slope = (.22*waves + .14*breeze) * (.71 + .60*pool - .28*nearBank);
      normal = normalize(mat3(viewMatrix)*vec3(slope.x,1.,slope.y));
    `,
        )
        .replace(
          '#include <aomap_fragment>',
          /* glsl */ `
      // At grazing angles even a tiny ripple can send the sample across
      // several trees. Widen the reflection footprint with ray length.
      vec3 mirrorNormal = normalize(mix(nonPerturbedNormal,normal,.54));
      vec3 ray = transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition),mirrorNormal),viewMatrix);
      float reach = 1. / max(.062,ray.y);
      vec2 run = ray.xz * reach / riverExtent.zw;
      float blur = log2(1. + .093*reach*reach);
      vec4 low = textureLod(riverPlan, planUv + run*3.,blur*.6);
      vec4 high = textureLod(riverPlan, planUv + run*8.25,blur);
      float leaves = treeCover * smoothstep(.02,.54,max(.7*low.g,high.g));
      float structure = max(high.a,max(low.b,localPlan.b));
      // Mask the existing time-of-day sky reflection, retaining the sun
      // glitter and moving shadows calculated by the physical material.
      vec3 horizon = mix(vec3(1.54),vec3(.23,.36,.26),leaves);
      reflectedLight.indirectSpecular *= mix(horizon,vec3(.27),structure);
    `,
        );
  };
  return material;
}

// A narrow ribbon interleaves wet gravel, dry silt and scrub. Keep its
// high edge below the adjacent roads and its low edge over the water.
function riverBank(river: MapPoint[], level: number, map: THREE.Texture) {
  const positions: number[] = [],
    uv: number[] = [],
    distances: number[] = [],
    indices: number[] = [];
  const loop = river.concat([river[0]]);
  const sign = Math.sign(THREE.ShapeUtils.area(river.map(([x, z]) => new THREE.Vector2(x, z))));
  for (const [i, span] of roadSpans(loop, 6.4, -sign * 0.8).entries()) {
    if (loop[i][1] === loop[i + 1][1]) continue;
    const offset = positions.length / 3;
    for (let j = 0; j < 4; j++) {
      const [x, z] = span[j],
        distance = 0.8 + (j < 2 ? sign : -sign) * 3.2;
      positions.push(x, level + 0.012 + 0.002 * distance, z);
      uv.push(x, z);
      distances.push(distance);
    }
    // In XZ the strip is counterclockwise, so reverse the winding for +Y.
    indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('bankDistance', new THREE.Float32BufferAttribute(distances, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false });
  material.customProgramCacheKey = () => 'marikina-banks';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float bankDistance; varying float margin;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n margin=bankDistance;',
      );
    shader.fragmentShader =
      'varying float margin;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      float poolNoise = texture2D(map,vMapUv/54.).b;
      vec2 shoal = texture2D(map,vMapUv/8.).ba;
      float gravel = texture2D(map,vMapUv/2.8).a;
      float silt = 1.85*(poolNoise-.5) + .86*(shoal.x-.5) + .48*(shoal.y-.5);
      float edge = margin+silt;
      float drift = 1.35*(shoal.x-.5);
      diffuseColor.a *= smoothstep(-1.,-.79,edge) * (1.-smoothstep(.55,2.75,edge-drift));
      vec3 stone = mix(vec3(.055,.041,.028),vec3(.215,.178,.117),smoothstep(-.75,.6,edge));
      float grass = smoothstep(.05,1.4,margin - 2.*(shoal.x-.5) + .42*silt);
      diffuseColor.rgb *= mix(stone,vec3(.094,.137,.045),grass)*(.12+.68*shoal.y+1.1*gravel);
    `,
      );
  };
  const bank = new THREE.Mesh(geometry, material);
  bank.name = 'Marikina riverbanks';
  return bank;
}

export function buildRiver(env: TrainingEnvironment) {
  const { river } = env.map.surroundings!.data;
  // gradeRiver pins the whole channel to a single level, so no terrain
  // subdivision is needed between the surveyed vertices.
  const level = env.map.ground(...river[0]) + 0.035;
  const map = rippleTexture();
  const points = river.map(([x, z]) => new THREE.Vector2(x, z));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      river.flatMap(([x, z]) => [x, level, z]),
      3,
    ),
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(river.flat(), 2));
  geometry.setIndex(
    THREE.ShapeUtils.triangulateShape(points, []).flatMap(([a, b, c]) => [a, c, b]),
  );
  geometry.computeVertexNormals();
  const water = new THREE.Mesh(geometry, waterMaterial(env, map, level));
  water.name = 'Marikina River';
  water.userData.ownedTexture = true;
  for (const mesh of [water, riverBank(river, level, map)]) {
    mesh.receiveShadow = true;
    mesh.userData.ownedMaterial = mesh.userData.ground = true;
    mesh.raycast = () => {};
    env.group.add(mesh);
  }
}
