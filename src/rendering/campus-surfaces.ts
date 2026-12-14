import * as THREE from 'three';
import { noiseTile } from './noise';
import { campusTextures } from './campus-textures';

export const LAWN = '#86ad73';
export const PITCH = '#89b96d';
export const RIVER = '#58989c';

// A single diffuse tile per finish keeps the existing material batches and
// lets mipmapping filter the fine detail out of distant aerial views.
function tile(
  size: number,
  width: number,
  depth: number,
  weights: number[],
  paint: (x: number, y: number, grain: number) => number | [number, number, number],
) {
  const noise = noiseTile(size, weights, 4741);
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < noise.length; i++) {
    const color = paint(i % size, Math.floor(i / size), noise[i]);
    if (typeof color === 'number') {
      pixels[4 * i] = pixels[4 * i + 1] = pixels[4 * i + 2] = color;
    } else {
      pixels[4 * i] = color[0];
      pixels[4 * i + 1] = color[1];
      pixels[4 * i + 2] = color[2];
    }
    pixels[4 * i + 3] = 255;
  }
  const texture = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / width, 1 / depth);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function paving(plaza: boolean) {
  const span = plaza ? 3.7 : 4;
  const slab = plaza ? 256 : 128;
  return tile(256, span, span, [9, 7, 6, 5, 6, 9, 16], (x, y, grain) => {
    const joint = x % slab < 2 || y % slab < 2;
    const diagonal = plaza && (Math.abs(x - y) < 2 || Math.abs(x + y - 255) < 2);
    return (joint || diagonal ? 170 : 239) + grain;
  });
}

function roofing() {
  // Sunlit folds, dark seams, slightly different sheets and overlapping ends.
  const panels = [234, 222, 232, 227, 238, 224, 234, 228];
  return tile(256, 6.4, 6.4, [8, 6, 4, 4, 5, 5, 7], (x, y, grain) => {
    const seam = x % 16;
    const fold = seam < 2 ? -42 : seam < 4 ? 23 : 0;
    return panels[Math.floor(x / 32)] + fold + grain - (y < 2 ? 30 : 0);
  });
}

const finishes = {
  granules: () => tile(256, 5, 5, [12, 8, 8, 9, 12, 19, 43], (_, __, grain) => 229 + grain),
  plaza: () => paving(true),
  path: () => paving(false),
  roofing,
  river: () =>
    tile(512, 40, 13, [15, 13, 11, 13, 16, 17, 14, 8], (_, __, wave) => {
      const glint = Math.max(0, wave - 18);
      return [206 + wave + glint * 3, 225 + wave, 229 + wave];
    }),
};
type Finish = keyof typeof finishes;
const palette: Record<Finish, string[]> = {
  granules: ['#697e73', '#44779b'],
  plaza: ['#bdafa0'],
  path: ['#c9c2b1'],
  roofing: [
    '#a4434b',
    '#a65343',
    '#974748',
    '#773e42',
    '#924449',
    '#8d4544',
    '#a34e38',
    '#c7d0d3',
    '#e5decd',
    '#f4f4ef',
    '#f1f0e9',
    '#aab5b6',
    '#749378',
    '#79967c',
  ],
  river: [RIVER],
};

const textures = new Map<Finish, THREE.DataTexture>();
export function campusSurface(color: string) {
  for (const finish of Object.keys(palette) as Finish[]) {
    if (!palette[finish].includes(color)) continue;
    if (!textures.has(finish)) textures.set(finish, finishes[finish]());
    return textures.get(finish)!;
  }
}

// Sample the lawn at two scales. The broad patches don't repeat at the
// same spacing as the fine grass. UVs in the terrain mesh are in metres.
export function lawnMaterial(terrain = false, pitch = false, fadeHorizon = terrain) {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: terrain,
    // Fade the outer terrain extension into the sky, rather than cutting
    // a straight horizon across the foot of the distant mountains.
    transparent: fadeHorizon,
    color: terrain ? '#ffffff' : pitch ? '#547d37' : '#517433',
    map: campusTextures.grass,
  });
  material.customProgramCacheKey = () =>
    pitch ? 'mown' : terrain ? (fadeHorizon ? 'terrain-fade' : 'terrain') : 'lawn';
  material.onBeforeCompile = (shader) => {
    if (fadeHorizon)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      #ifdef USE_FOG
        diffuseColor.a *= 1. - smoothstep(1280., 2150., vFogDepth);
      #endif
      #include <opaque_fragment>
    `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
      vec3 turf = texture2D(map, vMapUv).rgb;
      vec3 patchColor = texture2D(map, vMapUv.yx * vec2(0.137, -0.137)).rgb;
      diffuseColor.rgb *= 0.39 + 2.65 * turf.g + 1.75 * patchColor.g;
      diffuseColor.r += max(0., patchColor.r - patchColor.g - 0.032) * 0.32;
      ${pitch ? 'diffuseColor.rgb *= 0.94 + 0.06 * smoothstep(-0.15, .15, sin(4.7124 * (vMapUv.y - .032 * vMapUv.x)));' : ''}
    `,
    );
  };
  return material;
}

const concrete = new Set([
  '#888477',
  '#6f695f',
  '#999589',
  '#898981',
  '#979991',
  '#aaa89e',
  '#a49f93',
  '#b6b1a2',
  '#938e85',
  '#d4d2c9',
  '#b1b3ac',
]);
const plaster = new Set(['#eee9dc', '#e0ddd3', '#f1f2ec', '#d7d3c7', '#e6e3d9']);
const brick = new Set(['#ae7258', '#bb6244', '#ad5844', '#b3664c']);

// The scans include their native albedo. Compensate for that base tone
// when tinting them to the architectural palette in linear colour space.
export function scannedMaterial(color: string) {
  const tint = new THREE.Color(color);
  const finish = (map: THREE.Texture | undefined, r: number, g: number, b: number) =>
    new THREE.MeshLambertMaterial({ map, color: tint.multiply(new THREE.Color(r, g, b)) });
  if (color === LAWN || color === PITCH) return lawnMaterial(false, color === PITCH);
  if (color === '#625b46') return finish(campusTextures.bark, 6.7, 7.8, 12.5);
  if (color === '#656966') return finish(campusTextures.asphalt, 5.1, 5.6, 5.7);
  if (brick.has(color)) return finish(campusTextures.brick, 5.7, 8.6, 10.3);
  if (plaster.has(color)) return finish(campusTextures.plaster, 3.38, 4.1, 4.95);
  if (concrete.has(color)) {
    const material = finish(campusTextures.concrete, 4.0, 5.0, 6.85);
    material.customProgramCacheKey = () => 'campus-concrete';
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 stone = texture2D(map, vMapUv).rgb;
        diffuseColor.rgb *= mix(vec3(.214, .172, .119),stone,.52);
      `,
      );
    };
    return material;
  }
}

// BoxGeometry starts with a unit square on every face. Give real-world
// finishes a consistent texel density, including on narrow beam returns.
export function finishBox(geometry: THREE.BoxGeometry, color: string) {
  if (
    !concrete.has(color) &&
    !plaster.has(color) &&
    !brick.has(color) &&
    !palette.roofing.includes(color)
  )
    return;
  const pos = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv'),
    normal = geometry.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    uv.setXY(i, normal.getX(i) ? z : x, normal.getY(i) ? z : y);
  }
}
