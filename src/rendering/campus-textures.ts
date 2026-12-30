import * as THREE from 'three';

// Share the park finishes with campus. The controller never downloads them.
const sources = {
  sky: new URL('./textures/daylight.webp', import.meta.url),
  street: new URL('./textures/street.webp', import.meta.url),
  streetClear: new URL('./textures/street-clear.webp', import.meta.url),
  garden: new URL('./textures/garden.webp', import.meta.url),
  gardenClear: new URL('./textures/garden-clear.webp', import.meta.url),
  palm: new URL('./textures/palm.webp', import.meta.url),
  leaves: new URL('./textures/canopy.webp', import.meta.url),
  acacia: new URL('./textures/acacia.webp', import.meta.url),
  billboards: new URL('./textures/billboards.webp', import.meta.url),
  academic: new URL('./textures/academic.webp', import.meta.url),
  shops: new URL('./textures/shops.webp', import.meta.url),
  retail: new URL('./textures/retail.webp', import.meta.url),
  venues: new URL('./textures/venues.webp', import.meta.url),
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

const inflight = new Map<Finish, Promise<void>>();

async function loadFinish(key: Finish) {
  if (campusTextures[key]) return;
  let pending = inflight.get(key);
  if (!pending) {
    pending = new THREE.TextureLoader()
      .loadAsync(sources[key].href)
      .then((texture) => {
        texture.name = key;
        texture.colorSpace = THREE.SRGBColorSpace;
        const panorama = key === 'sky' || key.startsWith('street') || key.startsWith('garden');
        texture.anisotropy = panorama ? 1 : 4;
        const repeat = scale[key];
        if (repeat) {
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          texture.repeat.set(...repeat);
        } else if (panorama) texture.wrapS = THREE.RepeatWrapping;
        campusTextures[key] = texture;
      })
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, pending);
  }
  await pending;
}

export async function loadCircuitTextures() {
  await Promise.allSettled([loadFinish('asphalt')]);
}

export async function loadParkTextures() {
  // Missing finishes should never prevent keyboard flight.
  const finishes: Finish[] = ['grass', 'leaves', 'bark', 'concrete', 'plaster'];
  await Promise.allSettled(finishes.map(loadFinish));
}

export function loadCampusTextures(treesVisible = true): Promise<void> {
  if (!loading) {
    const skipped = new Set<Finish>(
      treesVisible ? ['streetClear', 'gardenClear'] : ['street', 'garden'],
    );
    const finishes = (Object.keys(sources) as Finish[]).filter((key) => !skipped.has(key));
    loading = Promise.all([loadHorizon(), ...finishes.map(loadFinish)])
      .then(() => {})
      .catch(() => {
        loading = undefined;
        throw new Error('Could not load the campus textures. Try again.');
      });
  }
  return loading;
}

// Equirectangular probes rendered on Katipunan and beside the track.
// The two camera views and photo export share the same static surroundings.
const probes = {
  street: new THREE.Uniform<THREE.Texture | null>(null),
  garden: new THREE.Uniform<THREE.Texture | null>(null),
};

const reflectionTint = new THREE.Uniform(new THREE.Color(0.79, 0.9, 1));

export function setCampusReflectionTint(color: THREE.ColorRepresentation): void {
  reflectionTint.value.set(color);
}

let reflectionDesiredTrees = true;

export function setCampusReflections(trees: boolean, onReady?: () => void) {
  reflectionDesiredTrees = trees;
  const streetKey: Finish = trees ? 'street' : 'streetClear';
  const gardenKey: Finish = trees ? 'garden' : 'gardenClear';
  const fallbackStreet: Finish = trees ? 'streetClear' : 'street';
  const fallbackGarden: Finish = trees ? 'gardenClear' : 'garden';
  probes.street.value = campusTextures[streetKey] ?? campusTextures[fallbackStreet] ?? null;
  probes.garden.value = campusTextures[gardenKey] ?? campusTextures[fallbackGarden] ?? null;
  if (!campusTextures[streetKey] || !campusTextures[gardenKey]) {
    void Promise.allSettled([loadFinish(streetKey), loadFinish(gardenKey)]).then(() => {
      if (reflectionDesiredTrees !== trees) return;
      probes.street.value = campusTextures[streetKey] ?? probes.street.value;
      probes.garden.value = campusTextures[gardenKey] ?? probes.garden.value;
      onReady?.();
    });
  }
}

export function reflectCampus(
  shader: THREE.WebGLProgramParametersWithUniforms,
  scene: keyof typeof probes,
  intensity: string,
) {
  shader.uniforms.localSky = probes[scene];
  shader.uniforms.localSkyTint = reflectionTint;
  shader.fragmentShader =
    'uniform sampler2D localSky;\nuniform vec3 localSkyTint;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
    float gloss = ${intensity};
    if (gloss > .001) {
      vec3 eye = normalize(vViewPosition);
      vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eye, normal),viewMatrix);
      float grazing = pow(1. - saturate(dot(eye,normal)), 3.);
      vec3 surroundings = texture2D(localSky, equirectUv(ray), 1.).rgb;
      outgoingLight = mix(outgoingLight, surroundings * localSkyTint,
        min(.85, gloss * (.58 + .49 * grazing)));
    }
    #include <opaque_fragment>
  `,
    );
}
