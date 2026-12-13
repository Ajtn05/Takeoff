import * as THREE from 'three';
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
        gl_Position = clip.xyww;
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
