import * as THREE from 'three';
import { noiseTile } from './noise';
import { campusTextures } from './campus-textures';

export const LAWN = '#86ad73';
export const PITCH = '#89b96d';
export const SOLAR = '#354357';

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
  const tones = [231, 223, 237, 228];
  return tile(256, span, span, [13, 9, 7, 5, 6, 10, 15], (x, y, grain) => {
    const dx = x % slab,
      dy = y % slab;
    const joint = Math.min(dx, dy, slab - dx, slab - dy);
    const diagonal = plaza && (Math.abs(x - y) < 2 || Math.abs(x + y - 255) < 2);
    const panel = tones[Math.floor(x / slab) + 2 * Math.floor(y / slab)];
    // Broom-finished concrete, trowelled lips and grime in the saw cuts.
    const edge = joint < 1 ? -98 : joint < 3 ? 12 : -33 / (1 + joint * 0.38);
    const broom = !plaza && y % 3 === 1 ? 6 : 0;
    return (diagonal ? 156 : panel + edge + broom) + grain;
  });
}

function roofing() {
  // Sixteen 80 cm sheets. Runoff collects along the raised folds and below
  // the fasteners. Broad, faded strips remain legible in the aerial mipmaps.
  const panels = [235, 221, 230, 225, 236, 211, 228, 221, 226, 237, 230, 226, 216, 232, 225, 219];
  const streaks = noiseTile(128, [6, 5, 4, 3, 2], 807);
  return tile(512, 12.8, 12.8, [10, 7, 6, 5, 4, 4, 6, 8], (x, y, grain) => {
    const rib = x % 16;
    const fold = rib < 1 ? -55 : rib < 3 ? 26 : rib === 3 ? -18 : 0;
    const lap = y % 256;
    const join = lap < 2 ? -47 : lap === 2 ? 14 : -16 * Math.max(0, 1 - lap / 18);
    const bolt = (y + 6) % 64;
    const run = rib === 4 ? (bolt === 0 ? -53 : -20 * Math.max(0, 1 - bolt / 22)) : 0;
    const streak = streaks[128 * (x % 128) + (y >> 2)];
    return panels[x >> 5] + fold + join + run + grain + streak;
  });
}

function membrane() {
  // Offset the ends of adjacent membrane rolls on the larger flat roofs.
  return tile(512, 16, 16, [15, 11, 8, 4, 6, 6, 7, 10], (x, y, grain) => {
    const row = y >> 5;
    const seam = Math.min(y % 32, (x + 83 * row) % 256);
    return 227 + grain - (seam === 0 ? 34 : seam < 3 ? 9 : 0) + (row % 3) * 3;
  });
}

function photovoltaic() {
  // One landscape module, including the aluminium frame, cell gaps and
  // silver busbars. The glazing still reflects the campus and daylight.
  return tile(256, 1, 1, [4, 2, 2, 1], (x, y, grain) => {
    const margin = Math.min(x, 255 - x, y / 2, (255 - y) / 2);
    if (margin < 2) return margin < 1 ? 122 : 192;
    const u = (x - 2) % 21,
      v = (y - 4) % 41;
    const wire = u === 0 || v < 2 ? 35 : u % 7 === 0 ? 12 : 0;
    const tone = grain + wire + ((Math.floor(x / 21) * 13 + Math.floor(y / 41) * 3) % 9);
    return [30 + tone, 43 + tone, 60 + tone];
  });
}

// Alternating pairs of narrow pavers with a concrete band across the
// footpath. UVs run along each mapped pavement, including the miters.
function brickPath() {
  return tile(512, 3.84, 3.84, [12, 10, 6, 8, 6, 7, 10, 11], (x, y, grain) => {
    if (y < 12) return (y === 0 || y === 11 ? 119 : 205) + grain;
    const transpose = ((x >> 5) + (y >> 5)) % 2;
    const u = transpose ? y : x,
      v = transpose ? x : y;
    const joint = Math.min(u % 32, v % 16, 31 - (u % 32), 15 - (v % 16));
    const salt = ((u >> 5) * 17 + (v >> 4) * 3) % 19;
    return (joint < 1 ? 116 : joint === 1 ? 238 : 203) + salt + grain;
  });
}

const finishes = {
  brickPath,
  granules: () => tile(256, 5, 5, [12, 8, 8, 9, 12, 19, 43], (_, __, grain) => 229 + grain),
  plaza: () => paving(true),
  path: () => paving(false),
  steps: () =>
    tile(
      256,
      2,
      2.56,
      [11, 10, 8, 7, 6, 8, 16],
      (_, y, grain) => (y % 32 < 3 ? 120 : y % 32 < 6 ? 252 : 224) + grain,
    ),
  roofing,
  membrane,
  photovoltaic,
};
type Finish = keyof typeof finishes;
// The mapped reds identify distinct finishes. Weathered paint is paler
// and warmer than a fresh enamel, especially under full daylight.
export const weatheredRoof: Record<string, string> = {
  '#a4434b': '#9d5345',
  '#a65343': '#ab624c',
  '#974748': '#935448',
  '#773e42': '#7c4940',
  '#924449': '#8e5043',
  '#8d4544': '#905045',
};
const palette: Record<Finish, string[]> = {
  brickPath: ['#955b46'],
  granules: ['#697e73', '#44779b', '#c4c1ac', '#e4e0cb', '#ac9c81', '#d4ac50'],
  plaza: ['#bdafa0'],
  path: ['#c9c2b1'],
  steps: ['#a7a59a'],
  roofing: [
    ...Object.keys(weatheredRoof),
    '#a34e38',
    '#c7d0d3',
    '#e5decd',
    '#f4f4ef',
    '#f1f0e9',
    '#aab5b6',
    '#749378',
    '#79967c',
    '#588077',
    '#627975',
    '#657b72',
    '#b9bba9',
  ],
  membrane: ['#e7e5db', '#deded5', '#c6c4b8', '#dbd8cc', '#957869'],
  photovoltaic: [SOLAR],
};

const textures = new Map<Finish, THREE.DataTexture>();
export function roofFinish(map: THREE.Texture) {
  return map === textures.get('roofing');
}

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
    color: terrain ? '#ffffff' : pitch ? '#607b43' : '#5a713d',
    map: campusTextures.grass,
  });
  material.userData.turf = !fadeHorizon;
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
