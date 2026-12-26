import * as THREE from 'three';
import { evaluateDayNight, type DayNightState } from './day-night';
import { noiseTile } from './noise';

export const HORIZON = '#c2ddeb';

export function createSky(
  renderer: THREE.WebGLRenderer,
  sunDirection: THREE.Vector3,
): THREE.CubeTexture {
  const size = 512;
  const noise = noiseTile(size, [58, 41, 27, 18, 12, 8, 5, 3], 721);
  const clouds = new THREE.DataTexture(
    Uint8Array.from(noise, (n) => THREE.MathUtils.clamp(128 + n, 0, 255)),
    size,
    size,
    THREE.RedFormat,
  );
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping;
  clouds.magFilter = THREE.LinearFilter;
  clouds.minFilter = THREE.LinearMipmapLinearFilter;
  clouds.generateMipmaps = true;
  clouds.needsUpdate = true;

  // Bake the static sky once into a cubemap so both viewports and saved photos
  // see the same distant clouds with a single texture fetch per pixel.
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.ShaderMaterial({
    name: 'Daylight sky',
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      clouds: { value: clouds },
      sun: { value: sunDirection.clone().normalize() },
      horizon: { value: new THREE.Color(HORIZON) },
    },
    vertexShader: /* glsl */ `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position = vec4(clip.xy, 0.0, clip.w);
        #else
          gl_Position = clip.xyww;
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 direction;
      uniform vec3 sun;
      uniform vec3 horizon;
      uniform sampler2D clouds;

      float density(vec2 uv) {
        vec2 detail = mat2(1.92, 1.44, -1.44, 1.92) * uv;
        return mix(texture2D(clouds, uv).r, texture2D(clouds, detail).r, 0.36);
      }

      void main() {
        vec3 ray = normalize(direction);
        float h = max(ray.y, 0.0);
        float light = max(dot(ray, sun), 0.0);
        vec3 blue = mix(vec3(0.115, 0.412, 0.77), vec3(0.033, 0.178, 0.46), h);
        vec3 sky = mix(horizon, blue, 1.0 - exp(-5.5 * h));
        sky += vec3(0.36, 0.31, 0.21) * pow(light, 10.0);

        // Project the cloud layer onto a shallow dome. Sample toward the
        // sun to pick out bright edges and leave cooler shaded undersides.
        vec2 uv = ray.xz * (0.19 / (h + 0.24)) + vec2(0.23, 0.64);
        float cloud = density(uv);
        float shadow = density(uv + 0.026 * (sun.xz - ray.xz));
        float cover = smoothstep(0.515, 0.61, cloud) * smoothstep(0.01, 0.15, h);
        float lit = smoothstep(-0.06, 0.12, cloud - shadow + 0.52 - cloud * 0.9);
        vec3 vapor = mix(vec3(0.53, 0.67, 0.8), vec3(1.0, 0.99, 0.95), lit);
        sky = mix(sky, vapor, cover);
        float disc = smoothstep(0.99990, 0.99996, light);
        sky += vec3(1.0, 0.91, 0.73) * (disc + 0.55 * pow(light, 480.0));
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.frustumCulled = false;
  const skyScene = new THREE.Scene();
  skyScene.add(sky);
  const target = new THREE.WebGLCubeRenderTarget(512, {
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    colorSpace: THREE.SRGBColorSpace,
  });
  const camera = new THREE.CubeCamera(0.1, 10, target);
  camera.update(renderer, skyScene);
  clouds.dispose();
  geometry.dispose();
  material.dispose();
  return target.texture;
}

// Morning in Loyola Heights. The map's +X axis points east and -Z north.
// Match the azimuth and altitude of the sun in the upper hemisphere photo.
export const CAMPUS_SUN = new THREE.Vector3(0.88, 0.94, 0.475).normalize();
export const CAMPUS_HAZE = '#b8cddd';

export function campusSky(
  renderer: THREE.WebGLRenderer,
  clouds: THREE.Texture,
  ridges: THREE.Texture,
) {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.ShaderMaterial({
    name: 'Loyola Heights morning',
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      sky: { value: clouds },
      ridges: { value: ridges },
      horizon: { value: new THREE.Color(CAMPUS_HAZE) },
      sun: { value: CAMPUS_SUN },
    },
    vertexShader: /* glsl */ `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position = vec4(clip.xy, 0.0, clip.w);
        #else
          gl_Position = clip.xyww;
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 direction;
      uniform sampler2D sky;
      uniform sampler2D ridges;
      uniform vec3 horizon;
      uniform vec3 sun;
      void main() {
        vec3 ray = normalize(direction);
        float azimuth = atan(ray.z, ray.x);
        float h = max(0.0, ray.y);
        float u = (azimuth - atan(sun.z, sun.x)) / 6.2831853 + 0.60034;
        vec3 color = texture2D(sky, vec2(u, asin(h) / 1.5707963)).rgb;
        color = mix(vec3(dot(color,vec3(.24,.67,.09))),color,1.42);
        // Retain white highlights while deepening the blue gaps between clouds.
        color = color * vec3(.97,1.,1.08) - vec3(.13,.069,.016)*smoothstep(.015,.21,color.b-color.r);
        color = mix(horizon, color, smoothstep(0.0, 0.092, h));
        // RGB stores the elevation angles of successive ridgelines from
        // the radar survey. Haze hides the bases and separates the peaks.
        float bearing = azimuth / 3.14159265 + 0.5;
        vec3 slopes = texture2D(ridges, vec2(clamp(bearing, 0.0, 1.0), 0.5)).rgb;
        slopes *= (255.0 / 4000.0) * smoothstep(0.0, 0.18, ray.x);
        // Empty bands are below the skyline. Taper them into the haze so
        // they cannot form a straight horizontal line across a valley.
        slopes -= (1. - smoothstep(vec3(0.), vec3(.006), slopes)) * .013;
        vec3 mask = smoothstep(vec3(ray.y - 0.001), vec3(ray.y + 0.001), slopes);
        float clarity = smoothstep(-0.039, 0.024, ray.y) * smoothstep(0.,.18,ray.x);
        color = mix(color, vec3(.355,.488,.627), mask.b * clarity);
        color = mix(color, vec3(.278,.411,.533), mask.g * clarity);
        color = mix(color, vec3(.195,.316,.405), mask.r * clarity);
        // A darker, green-grey lower hemisphere for glazing and metal.
        color = mix(color, vec3(.083,.108,.096), smoothstep(.002,.24,-ray.y));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.frustumCulled = false;
  scene.add(dome);
  const background = new THREE.WebGLCubeRenderTarget(896, {
    minFilter: THREE.LinearFilter,
    colorSpace: THREE.SRGBColorSpace,
  });
  new THREE.CubeCamera(0.1, 10, background).update(renderer, scene);
  // Convolve a smaller copy for specular highlights. Do this once per
  // renderer, independently of camera movement and the two viewports.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflection = pmrem.fromScene(scene, 0, 0.1, 10, { size: 128 });
  pmrem.dispose();
  geometry.dispose();
  material.dispose();
  return { background, reflection };
}

const STARFIELD_GLSL = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  vec3 cubeProject(vec3 ray) {
    vec3 a = abs(ray);
    vec2 uv;
    float face;
    if (a.x >= a.y && a.x >= a.z) {
      uv = ray.yz / max(a.x, 1e-5);
      face = ray.x > 0.0 ? 0.0 : 1.0;
    } else if (a.y >= a.z) {
      uv = ray.xz / max(a.y, 1e-5);
      face = ray.y > 0.0 ? 2.0 : 3.0;
    } else {
      uv = ray.xy / max(a.z, 1e-5);
      face = ray.z > 0.0 ? 4.0 : 5.0;
    }
    return vec3(uv, face);
  }

  float starLayer(vec3 ray, float grid, float threshold, float seed) {
    vec3 projected = cubeProject(ray);
    vec2 uv = projected.xy * grid;
    vec2 cell = floor(uv);
    vec2 local = fract(uv);
    vec3 id = vec3(cell, projected.z * 17.0 + seed);
    float chance = hash13(id);
    vec3 rnd = hash33(id + 19.7);
    vec2 center = 0.22 + 0.56 * rnd.xy;
    float d = length(local - center);
    float radius = mix(0.06, 0.18, rnd.z);
    float core = 1.0 - smoothstep(0.0, radius, d);
    float glow = 1.0 - smoothstep(0.0, radius * 2.6, d);
    float brightness = step(threshold, chance) * pow(hash13(id + 7.3), 2.4);
    return (core + glow * 0.22) * brightness;
  }

  vec3 starField(vec3 ray) {
    float fine = starLayer(ray, 112.0, 0.9, 1.0);
    float coarse = starLayer(ray, 68.0, 0.83, 5.0);
    float star = fine * 0.6 + coarse;
    vec3 projected = cubeProject(ray);
    vec2 cell = floor(projected.xy * 68.0);
    float tint = hash13(vec3(cell, 23.0));
    vec3 color = mix(vec3(0.74, 0.84, 1.0), vec3(1.0, 0.97, 0.9), smoothstep(0.25, 0.75, tint));
    color = mix(color, vec3(1.0, 0.78, 0.58), smoothstep(0.82, 0.98, tint) * 0.7);
    return color * star;
  }
`;

export interface DynamicTrainingSky {
  readonly texture: THREE.CubeTexture;
  update(state: DayNightState): void;
  dispose(): void;
}

export function createDynamicSky(renderer: THREE.WebGLRenderer): DynamicTrainingSky {
  const size = 512;
  const noise = noiseTile(size, [58, 41, 27, 18, 12, 8, 5, 3], 721);
  const clouds = new THREE.DataTexture(
    Uint8Array.from(noise, (n) => THREE.MathUtils.clamp(128 + n, 0, 255)),
    size,
    size,
    THREE.RedFormat,
  );
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping;
  clouds.magFilter = THREE.LinearFilter;
  clouds.minFilter = THREE.LinearFilter;
  clouds.generateMipmaps = false;
  clouds.needsUpdate = true;

  const geometry = new THREE.BoxGeometry();
  const material = new THREE.ShaderMaterial({
    name: 'Dynamic training sky',
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      clouds: { value: clouds },
      sun: { value: new THREE.Vector3(0, 1, 0) },
      moon: { value: new THREE.Vector3(0, -1, 0) },
      zenith: { value: new THREE.Color('#2f70c6') },
      horizon: { value: new THREE.Color(HORIZON) },
      sunGlow: { value: new THREE.Color('#fff3d4') },
      cloudLit: { value: new THREE.Color('#ffffff') },
      cloudShadow: { value: new THREE.Color('#adc0d8') },
      starIntensity: { value: 0 },
      dayFactor: { value: 1 },
      twilightFactor: { value: 0 },
      moonVisible: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position = vec4(clip.xy, 0.0, clip.w);
        #else
          gl_Position = clip.xyww;
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 direction;
      uniform sampler2D clouds;
      uniform vec3 sun;
      uniform vec3 moon;
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 sunGlow;
      uniform vec3 cloudLit;
      uniform vec3 cloudShadow;
      uniform float starIntensity;
      uniform float dayFactor;
      uniform float twilightFactor;
      uniform float moonVisible;

      ${STARFIELD_GLSL}

      float density(vec2 uv) {
        vec2 detail = mat2(1.92, 1.44, -1.44, 1.92) * uv;
        return mix(texture2D(clouds, uv).r, texture2D(clouds, detail).r, 0.36);
      }

      void main() {
        vec3 ray = normalize(direction);
        float h = max(ray.y, 0.0);

        // Smooth zenith-to-horizon atmospheric gradient.
        vec3 sky = mix(horizon, zenith, 1.0 - exp(-4.8 * h));

        // Warm horizon scatter concentrated toward the sun azimuth.
        vec3 flatRay = normalize(vec3(ray.x, 0.0, ray.z) + vec3(1e-5));
        vec3 flatSun = normalize(vec3(sun.x, 0.0, sun.z) + vec3(1e-5));
        float sunAz = max(dot(flatRay, flatSun), 0.0);
        float horizonBand = exp(-h * 6.5);
        sky = mix(sky, horizon, twilightFactor * horizonBand * 0.3 * (0.35 + 0.65 * sunAz));
        sky += sunGlow * twilightFactor * horizonBand * (0.12 + 0.3 * pow(sunAz, 2.0));

        // Pinpoint stars, faded into the horizon haze and occluded by clouds.
        float starFade = smoothstep(0.015, 0.28, ray.y);
        sky += starField(ray) * starIntensity * starFade * 1.35;

        // Golden sun disc and Mie halo, fading as the sun dips below the horizon.
        float sunDot = max(dot(ray, sun), 0.0);
        float sunAbove = smoothstep(-0.09, 0.01, sun.y);
        float sunDisc = smoothstep(0.9999, 0.99996, sunDot);
        vec3 sunTint = mix(vec3(1.0, 0.96, 0.86), sunGlow, 0.7);
        sky +=
          (sunTint * sunDisc * 1.55 +
            sunGlow * (0.42 * pow(sunDot, 300.0) + 0.16 * pow(sunDot, 22.0))) *
          sunAbove;

        // Silver moon disc and soft halo.
        float moonDot = max(dot(ray, moon), 0.0);
        float moonAbove = smoothstep(-0.04, 0.06, moon.y);
        float moonVis = moonVisible * moonAbove;
        float moonDisc = smoothstep(0.99986, 0.99994, moonDot);
        sky +=
          vec3(0.82, 0.89, 1.0) *
          (moonDisc * 1.25 + 0.5 * pow(moonDot, 320.0) + 0.1 * pow(moonDot, 20.0)) *
          moonVis;

        // Project the cloud layer onto a shallow dome, lit by sunlight by day and
        // rim-lit by moonlight at night.
        vec2 uv = ray.xz * (0.19 / (h + 0.24)) + vec2(0.23, 0.64);
        float cloud = density(uv);
        float shadow = density(uv + 0.026 * (sun.xz - ray.xz));
        float cover = smoothstep(0.515, 0.61, cloud) * smoothstep(0.005, 0.12, ray.y);
        float lit = smoothstep(-0.06, 0.12, cloud - shadow + 0.52 - cloud * 0.9);
        vec3 vapor = mix(cloudShadow, cloudLit, lit);
        float moonShadow = density(uv + 0.026 * (moon.xz - ray.xz));
        float moonLit = smoothstep(-0.06, 0.12, cloud - moonShadow + 0.52 - cloud * 0.9);
        vapor +=
          vec3(0.48, 0.58, 0.86) *
          moonLit *
          moonVisible *
          (1.0 - dayFactor) *
          0.35;
        sky = mix(sky, vapor, cover);

        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const target = new THREE.WebGLCubeRenderTarget(512, {
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    colorSpace: THREE.SRGBColorSpace,
  });
  const camera = new THREE.CubeCamera(0.1, 10, target);
  const uniforms = material.uniforms;

  return {
    texture: target.texture,
    update(state: DayNightState) {
      uniforms.sun.value.copy(state.sunDirection);
      uniforms.moon.value.copy(state.moonDirection);
      uniforms.zenith.value.copy(state.skyZenithColor);
      uniforms.horizon.value.copy(state.skyHorizonColor);
      uniforms.sunGlow.value.copy(state.skySunGlowColor);
      uniforms.cloudLit.value.copy(state.cloudLitColor);
      uniforms.cloudShadow.value.copy(state.cloudShadowColor);
      uniforms.starIntensity.value = state.starIntensity;
      uniforms.dayFactor.value = state.dayFactor;
      uniforms.twilightFactor.value = state.twilightFactor;
      uniforms.moonVisible.value = state.moonVisible;
      camera.update(renderer, scene);
    },
    dispose() {
      scene.remove(mesh);
      clouds.dispose();
      geometry.dispose();
      material.dispose();
      target.dispose();
    },
  };
}

export interface DynamicCampusSky {
  readonly background: THREE.WebGLCubeRenderTarget;
  readonly reflection: THREE.WebGLRenderTarget;
  update(state: DayNightState, updateReflection?: boolean): void;
  dispose(): void;
}

export function createDynamicCampusSky(
  renderer: THREE.WebGLRenderer,
  clouds: THREE.Texture,
  ridges: THREE.Texture,
  initialState: DayNightState = evaluateDayNight(9.5),
): DynamicCampusSky {
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.ShaderMaterial({
    name: 'Dynamic Loyola Heights sky',
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      sky: { value: clouds },
      ridges: { value: ridges },
      panoSun: { value: CAMPUS_SUN },
      sun: { value: new THREE.Vector3() },
      moon: { value: new THREE.Vector3() },
      zenith: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      skyHorizon: { value: new THREE.Color() },
      sunGlow: { value: new THREE.Color() },
      cloudLit: { value: new THREE.Color() },
      cloudShadow: { value: new THREE.Color() },
      starIntensity: { value: 0 },
      dayFactor: { value: 1 },
      twilightFactor: { value: 0 },
      moonVisible: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 direction;
      void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position = vec4(clip.xy, 0.0, clip.w);
        #else
          gl_Position = clip.xyww;
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 direction;
      uniform sampler2D sky;
      uniform sampler2D ridges;
      uniform vec3 panoSun;
      uniform vec3 sun;
      uniform vec3 moon;
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 skyHorizon;
      uniform vec3 sunGlow;
      uniform vec3 cloudLit;
      uniform vec3 cloudShadow;
      uniform float starIntensity;
      uniform float dayFactor;
      uniform float twilightFactor;
      uniform float moonVisible;

      ${STARFIELD_GLSL}

      void main() {
        vec3 ray = normalize(direction);
        float azimuth = atan(ray.z, ray.x);
        float h = max(0.0, ray.y);
        float u = (azimuth - atan(panoSun.z, panoSun.x)) / 6.2831853 + 0.60034;
        vec2 panoUv = vec2(u, asin(h) / 1.5707963);
        vec3 pano = texture2D(sky, panoUv).rgb;

        // Daytime panorama grading, matching the static morning sky.
        vec3 photo = mix(vec3(dot(pano, vec3(0.24, 0.67, 0.09))), pano, 1.42);
        photo =
          photo * vec3(0.97, 1.0, 1.08) -
          vec3(0.13, 0.069, 0.016) * smoothstep(0.015, 0.21, photo.b - photo.r);
        photo = mix(horizon, photo, smoothstep(0.0, 0.092, h));

        // Starry moonlit night sky.
        vec3 nightSky = mix(skyHorizon, zenith, 1.0 - exp(-4.5 * h));
        nightSky = mix(
          nightSky,
          mix(vec3(0.008, 0.012, 0.026), horizon * 0.35, 0.3),
          smoothstep(0.0, 0.25, -ray.y)
        );
        nightSky += starField(ray) * starIntensity * smoothstep(0.02, 0.3, ray.y) * 1.35;
        float moonDot = max(dot(ray, moon), 0.0);
        float moonAbove = smoothstep(-0.04, 0.06, moon.y);
        float moonVis = moonVisible * moonAbove;
        float moonDisc = smoothstep(0.99986, 0.99994, moonDot);
        nightSky +=
          vec3(0.82, 0.89, 1.0) *
          (moonDisc * 1.15 + 0.45 * pow(moonDot, 320.0) + 0.1 * pow(moonDot, 18.0)) *
          moonVis;

        // Subtle moonlit clouds traced from the daytime panorama luminance.
        float panoLum = dot(pano, vec3(0.3, 0.59, 0.11));
        float nightCover = smoothstep(0.4, 0.78, panoLum) * smoothstep(0.0, 0.12, h);
        vec3 nightCloud = mix(cloudShadow * 0.85, cloudLit, smoothstep(0.25, 0.8, panoLum));
        nightSky = mix(nightSky, nightCloud, nightCover);

        // Golden sunrise/sunset clouds: tint the panorama with the warm palette.
        vec3 twilightPhoto = mix(
          cloudShadow * (0.6 + panoLum),
          cloudLit * (0.35 + 1.15 * panoLum),
          smoothstep(0.25, 0.78, panoLum)
        );
        float dayPreserve = smoothstep(0.55, 0.95, dayFactor);
        vec3 photoClouds = mix(twilightPhoto, photo, dayPreserve);
        float photoPresence = clamp(
          dayFactor + (1.0 - dayFactor) * twilightFactor * 0.55,
          0.0,
          1.0
        );
        vec3 color = mix(nightSky, photoClouds, photoPresence);

        // Warm horizon glow around the sun's azimuth during twilight.
        vec3 flatRay = normalize(vec3(ray.x, 0.0, ray.z) + vec3(1e-5));
        vec3 flatSun = normalize(vec3(sun.x, 0.0, sun.z) + vec3(1e-5));
        float sunAz = max(dot(flatRay, flatSun), 0.0);
        float band = exp(-h * 5.5) * smoothstep(-0.04, 0.04, ray.y);
        color += sunGlow * twilightFactor * band * (0.12 + 0.3 * pow(sunAz, 2.0));

        // RGB stores the elevation angles of successive ridgelines from the radar
        // survey. Haze hides the bases and separates the peaks; at dusk and night
        // the ridges turn hazy and then into dark silhouettes.
        float bearing = azimuth / 3.14159265 + 0.5;
        vec3 slopes = texture2D(ridges, vec2(clamp(bearing, 0.0, 1.0), 0.5)).rgb;
        slopes *= (255.0 / 4000.0) * smoothstep(0.0, 0.18, ray.x);
        slopes -= (1.0 - smoothstep(vec3(0.0), vec3(0.006), slopes)) * 0.013;
        vec3 mask = smoothstep(vec3(ray.y - 0.001), vec3(ray.y + 0.001), slopes);
        float clarity = smoothstep(-0.039, 0.024, ray.y) * smoothstep(0.0, 0.18, ray.x);
        vec3 nightRidge = vec3(0.005, 0.008, 0.018);
        vec3 hazyRidge = mix(nightRidge, horizon, 0.6);
        float duskHaze = twilightFactor * (1.0 - dayFactor) * 0.7;
        vec3 farRidge = mix(vec3(0.355, 0.488, 0.627), nightRidge, 1.0 - dayFactor);
        farRidge = mix(farRidge, hazyRidge, duskHaze);
        vec3 midRidge = mix(vec3(0.278, 0.411, 0.533), nightRidge, 1.0 - dayFactor);
        midRidge = mix(midRidge, hazyRidge * 0.85, duskHaze);
        vec3 nearRidge = mix(vec3(0.195, 0.316, 0.405), nightRidge * 0.9, 1.0 - dayFactor);
        nearRidge = mix(nearRidge, hazyRidge * 0.7, duskHaze);
        color = mix(color, farRidge, mask.b * clarity);
        color = mix(color, midRidge, mask.g * clarity);
        color = mix(color, nearRidge, mask.r * clarity);

        // A darker lower hemisphere for glazing and metal.
        vec3 lower = mix(vec3(0.01, 0.015, 0.024), vec3(0.083, 0.108, 0.096), dayFactor);
        color = mix(color, lower, smoothstep(0.002, 0.24, -ray.y));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.frustumCulled = false;
  scene.add(dome);
  const background = new THREE.WebGLCubeRenderTarget(896, {
    minFilter: THREE.LinearFilter,
    colorSpace: THREE.SRGBColorSpace,
  });
  const cubeCamera = new THREE.CubeCamera(0.1, 10, background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const uniforms = material.uniforms;
  const applyState = (state: DayNightState) => {
    uniforms.sun.value.copy(state.sunDirection);
    uniforms.moon.value.copy(state.moonDirection);
    uniforms.zenith.value.copy(state.skyZenithColor);
    uniforms.horizon.value.copy(state.campusFogColor);
    uniforms.skyHorizon.value.copy(state.skyHorizonColor);
    uniforms.sunGlow.value.copy(state.skySunGlowColor);
    uniforms.cloudLit.value.copy(state.cloudLitColor);
    uniforms.cloudShadow.value.copy(state.cloudShadowColor);
    uniforms.starIntensity.value = state.starIntensity;
    uniforms.dayFactor.value = state.dayFactor;
    uniforms.twilightFactor.value = state.twilightFactor;
    uniforms.moonVisible.value = state.moonVisible;
  };
  applyState(initialState);
  cubeCamera.update(renderer, scene);
  let reflection = pmrem.fromScene(scene, 0, 0.1, 10, { size: 128 });

  return {
    background,
    get reflection() {
      return reflection;
    },
    update(state: DayNightState, updateReflection = false) {
      applyState(state);
      cubeCamera.update(renderer, scene);
      if (updateReflection) {
        const next = pmrem.fromScene(scene, 0, 0.1, 10, { size: 128 });
        reflection.dispose();
        reflection = next;
      }
    },
    dispose() {
      scene.remove(dome);
      geometry.dispose();
      material.dispose();
      background.dispose();
      reflection.dispose();
      pmrem.dispose();
    },
  };
}
