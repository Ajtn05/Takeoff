import * as THREE from 'three';
import { noiseTile } from './noise';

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

function grass(mown: boolean) {
  // Broad patches of drier yellow grass, individual tufts, and alternating
  // six-metre mower passes on the sports pitches.
  const size = 512;
  const dry = noiseTile(size, [16, 12, 9, 5], 638);
  return tile(size, 24, 24, [9, 10, 11, 13, 15, 19, 26, 43], (x, y, grain) => {
    const patch = dry[y * size + x];
    const light = 221 + grain + (mown && y % 256 < 128 ? -19 : 0);
    return [light + patch * 1.8, light + patch * 0.6, light - 13 - patch];
  });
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
  grass: () => grass(false),
  pitch: () => grass(true),
  asphalt: () => tile(256, 5, 5, [14, 10, 8, 9, 12, 19, 48], (_, __, grain) => 230 + grain),
  concrete: () => tile(256, 7, 7, [11, 9, 7, 4, 6, 8, 14], (_, __, grain) => 238 + grain),
  plaster: () => tile(256, 5, 5, [6, 5, 4, 3, 3, 5, 9], (_, __, grain) => 247 + grain),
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
  grass: [LAWN, '#789250', '#69834c'],
  pitch: [PITCH],
  asphalt: ['#656966', '#697e73', '#44779b'],
  concrete: ['#898981', '#979991', '#aaa89e', '#a49f93', '#b6b1a2', '#d4d2c9', '#b1b3ac'],
  plaster: ['#eee9dc', '#e0ddd3', '#f1f2ec', '#d7d3c7', '#e6e3d9'],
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
