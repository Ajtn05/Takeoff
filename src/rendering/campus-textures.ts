import * as THREE from 'three';

// Share the park finishes with campus. The controller never downloads them.
const sources = {
  sky: new URL('./textures/daylight.webp', import.meta.url),
  palm: new URL('./textures/palm.webp', import.meta.url),
  leaves: new URL('./textures/canopy.webp', import.meta.url),
  billboards: new URL('./textures/billboards.webp', import.meta.url),
  shops: new URL('./textures/shops.webp', import.meta.url),
  grass: new URL('./textures/grass_ground.webp', import.meta.url),
  bark: new URL('./textures/bark_brown_02.webp', import.meta.url),
  asphalt: new URL('./textures/aerial_asphalt_01.webp', import.meta.url),
  concrete: new URL('./textures/concrete_floor_01.webp', import.meta.url),
  brick: new URL('./textures/red_brick_03.webp', import.meta.url),
  plaster: new URL('./textures/plastered_wall_03.webp', import.meta.url),
};

type Finish = keyof typeof sources;
const scale: Partial<Record<Finish, [number, number]>> = {
  grass: [1 / 9, 1 / 9],
  asphalt: [1 / 25, 1 / 25],
  concrete: [1 / 4, 1 / 4],
  brick: [1 / 1.45, 1 / 1.45],
  plaster: [1 / 6, 1 / 6],
  bark: [2, 3],
};
export const campusTextures: Partial<Record<Finish | 'horizon', THREE.Texture>> = {};
let loading: Promise<void> | undefined;

async function loadHorizon() {
  if (campusTextures.horizon) return;
  const response = await fetch('/data/ateneo-horizon.bin');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!response.ok || bytes.length !== 4096) throw new Error('Missing horizon profile');
  const profile = new THREE.DataTexture(bytes, 1024, 1);
  profile.minFilter = profile.magFilter = THREE.LinearFilter;
  profile.needsUpdate = true;
  campusTextures.horizon = profile;
}

async function loadFinish(key: Finish) {
  if (campusTextures[key]) return;
  const texture = await new THREE.TextureLoader().loadAsync(sources[key].href);
  texture.name = key;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = key === 'sky' || key === 'leaves' ? 1 : 4;
  const repeat = scale[key];
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  } else if (key === 'sky') texture.wrapS = THREE.RepeatWrapping;
  campusTextures[key] = texture;
}

export async function loadParkTextures() {
  // Missing finishes should never prevent keyboard flight.
  const finishes: Finish[] = ['grass', 'leaves', 'bark', 'concrete', 'plaster'];
  await Promise.allSettled(finishes.map(loadFinish));
}

export function loadCampusTextures(): Promise<void> {
  if (!loading) {
    loading = Promise.all([loadHorizon(), ...(Object.keys(sources) as Finish[]).map(loadFinish)])
      .then(() => {})
      .catch(() => {
        loading = undefined;
        throw new Error('Could not load the campus textures. Try again.');
      });
  }
  return loading;
}
