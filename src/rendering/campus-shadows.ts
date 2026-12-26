import * as THREE from 'three';
import { CAMPUS_SUN } from './sky';
import { noiseTile } from './noise';
import { setReverseProjection } from './flight-renderer';

// Soft patches of shade under a broken cloud layer, projected along
// the same sun direction as the district shadow. Only direct sun varies.
function cloudTransmission() {
  const size = 128;
  const cover = noiseTile(size, [1, 0.56, 0.28, 0.12, 0.05], 5520);
  const pixels = Uint8Array.from(
    cover,
    (n) => 255 - 112 * THREE.MathUtils.smoothstep(n, -0.28, 0.94),
  );
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function depthTarget(width: number, height: number, reverse: boolean) {
  const depth = new THREE.DepthTexture(width, height);
  depth.compareFunction = reverse ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  return new THREE.WebGLRenderTarget(width, height, {
    depthTexture: depth,
    format: THREE.RedFormat,
  });
}

export const CAMPUS_SHADOW_RADIUS = 100;
const DISTRICT_CENTER = new THREE.Vector3(360, 65, 0);

// A district-wide depth map and a much finer local one hold the static
// scenery. Three's ordinary directional shadow draws only traffic and
// aircraft. Both cameras and still photos share the three depth maps.
export class CampusShadows {
  private readonly lightDirection = CAMPUS_SUN.clone();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly camera = new THREE.OrthographicCamera(-1170, 1170, 1720, -1720, 1, 3500);
  private readonly matrix = new THREE.Matrix4();
  private readonly depth = { value: null as THREE.DepthTexture | null };
  private readonly localDepth = { value: null as THREE.DepthTexture | null };
  private readonly center = new THREE.Vector3(NaN, NaN, NaN);
  private readonly position = new THREE.Vector3();
  private readonly casters = new Map<THREE.Mesh, THREE.MeshDepthMaterial>();
  private readonly solid = new THREE.MeshDepthMaterial({
    colorWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly sunlight = { value: null as THREE.DataTexture | null };
  private readonly receivers = new Map<
    THREE.Material,
    Pick<THREE.Material, 'onBeforeCompile' | 'customProgramCacheKey'>
  >();
  private target?: THREE.WebGLRenderTarget;
  private local?: THREE.WebGLRenderTarget;
  private localDirty = true;
  private reverseDepth = false;
  dirty = true;

  constructor() {
    this.updateSunBasis();
  }

  private updateSunBasis() {
    if (Math.abs(this.lightDirection.y) > 0.99) this.right.set(0, 0, 1);
    else this.right.set(0, 1, 0);
    this.right.cross(this.lightDirection).normalize();
    this.up.crossVectors(this.lightDirection, this.right);
    this.camera.up.set(0, 0, -1);
    this.camera.position.copy(DISTRICT_CENTER).addScaledVector(this.lightDirection, 1750);
    this.camera.lookAt(DISTRICT_CENTER);
    this.camera.updateMatrixWorld();
  }

  private updateMatrix() {
    this.matrix
      .makeScale(0.5, 0.5, this.reverseDepth ? 1 : 0.5)
      .setPosition(0.5, 0.5, this.reverseDepth ? 0 : 0.5)
      .multiply(this.camera.projectionMatrix)
      .multiply(this.camera.matrixWorldInverse);
  }

  setLightDirection(direction: THREE.Vector3): boolean {
    const next = direction.clone().normalize();
    next.y = Math.max(0.22, next.y);
    next.normalize();
    if (this.lightDirection.dot(next) > Math.cos(0.015)) return false;
    this.lightDirection.copy(next);
    this.updateSunBasis();
    if (this.target) this.updateMatrix();
    this.center.set(NaN, NaN, NaN);
    this.dirty = this.localDirty = true;
    return true;
  }

  positionSun(sun: THREE.DirectionalLight, x: number, y: number, z: number) {
    this.position.set(x, y, z);
    if (this.position.distanceToSquared(this.center) < 20 ** 2) return;
    // Move both near passes together by whole shadow texels. This keeps
    // leaf edges stable and avoids repeated refreshes at a grid boundary.
    const texel = (2 * CAMPUS_SHADOW_RADIUS) / sun.shadow.mapSize.x;
    this.center.copy(this.position);
    for (const axis of [this.right, this.up]) {
      const d = this.center.dot(axis);
      this.center.addScaledVector(axis, Math.round(d / texel) * texel - d);
    }
    sun.target.position.copy(this.center);
    sun.position.copy(this.center).addScaledVector(this.lightDirection, 400);
    this.localDirty = true;
  }

  receiveAircraft(aircraft: THREE.Object3D) {
    aircraft.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh && mesh.receiveShadow) this.receive(mesh.material);
    });
  }

  release(material: THREE.Material) {
    const original = this.receivers.get(material);
    if (!original) return;
    Object.assign(material, original);
    material.needsUpdate = true;
    this.receivers.delete(material);
  }

  private receive(material: THREE.Material) {
    if (this.receivers.has(material)) return;
    const compile = material.onBeforeCompile;
    this.receivers.set(material, {
      onBeforeCompile: compile,
      customProgramCacheKey: material.customProgramCacheKey,
    });
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + ':campus-sun';
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.districtDepth = this.depth;
      shader.uniforms.localDepth = this.localDepth;
      shader.uniforms.sunlight = this.sunlight;
      shader.uniforms.districtMatrix = { value: this.matrix };
      const useSun =
        '#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0';
      shader.vertexShader =
        /* glsl */ `
        uniform mat4 districtMatrix;
        varying vec3 districtUv;
      ` +
        shader.vertexShader.replace(
          '#include <shadowmap_vertex>',
          /* glsl */ `
        #include <shadowmap_vertex>
        ${useSun}
          districtUv = (districtMatrix * vec4(worldPosition.xyz + shadowWorldNormal * 0.46, 1.0)).xyz;
        #endif
      `,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <shadowmap_pars_fragment>',
          /* glsl */ `
        #include <shadowmap_pars_fragment>
        ${useSun}
          uniform highp sampler2DShadow districtDepth;
          uniform highp sampler2DShadow localDepth;
          uniform sampler2D sunlight;
          varying vec3 districtUv;
          float campusShadow(sampler2DShadow nearMap, vec2 size, float strength, float bias,
                             float radius, vec4 uv) {
            float edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
            float transmission = texture2D(sunlight, districtUv.xy * vec2(1.64,2.41)).r;
            float local = 1.0;
            if (edge < 0.5) {
              local = getShadow(localDepth, size, strength, bias, radius, uv);
              float moving = texture(nearMap, uv.xyz + vec3(0.,0.,bias));
              local = min(local, moving);
            }
            if (edge < 0.41 || any(greaterThan(abs(districtUv.xy - 0.5), vec2(0.499)))) return local * transmission;
            #ifdef USE_REVERSED_DEPTH_BUFFER
              float distant = texture(districtDepth, districtUv + vec3(0.,0.,.00017));
            #else
              float distant = texture(districtDepth, districtUv - vec3(0.,0.,.00017));
            #endif
            return mix(local, distant, smoothstep(.41, .5, edge)) * transmission;
          }
        #endif
      `,
        )
        .replace(
          '#include <lights_fragment_begin>',
          THREE.ShaderChunk.lights_fragment_begin.replace(
            'getShadow( directionalShadowMap',
            'campusShadow( directionalShadowMap',
          ),
        );
    };
    material.needsUpdate = true;
  }

  private prepare(group: THREE.Group) {
    // Use the original mesh buffers and world transforms in the depth
    // pass, including the foliage cutouts. No scene reparenting is needed.
    const cutouts = new Map<THREE.Material, THREE.MeshDepthMaterial>();
    group.updateWorldMatrix(true, true);
    group.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || Array.isArray(mesh.material)) return;
      const material = mesh.material;
      if (
        mesh.receiveShadow &&
        (material.isMeshStandardMaterial || material.isMeshLambertMaterial)
      ) {
        this.receive(material);
      }
      if (!mesh.castShadow || mesh.userData.moving) return;
      let depthMaterial = this.solid;
      if (material.alphaTest && material.map) {
        let cutout = cutouts.get(material);
        if (!cutout) {
          cutout = new THREE.MeshDepthMaterial({
            colorWrite: false,
            side: THREE.DoubleSide,
            map: material.map,
            alphaTest: material.alphaTest,
          });
          cutouts.set(material, cutout);
        }
        depthMaterial = cutout;
      }
      this.casters.set(mesh, depthMaterial);
      mesh.castShadow = false;
    });
  }

  bake(renderer: THREE.WebGLRenderer, group: THREE.Group, sun: THREE.DirectionalLight) {
    if ((!this.dirty && !this.localDirty) || !renderer.shadowMap.enabled) return;
    if (!this.target) {
      const reverse = renderer.capabilities.reversedDepthBuffer === true;
      if (reverse) {
        setReverseProjection(this.camera);
        setReverseProjection(sun.shadow.camera);
      }
      this.reverseDepth = reverse;
      this.updateMatrix();
      const height = Math.min(renderer.capabilities.maxTextureSize, 4096);
      this.target = depthTarget(Math.round(height * 0.75), height, reverse);
      this.depth.value = this.target.depthTexture;
      this.sunlight.value = cloudTransmission();
      this.local = depthTarget(sun.shadow.mapSize.x, sun.shadow.mapSize.y, reverse);
      this.localDepth.value = this.local.depthTexture;
      this.prepare(group);
    }
    const casters = new THREE.Scene();
    casters.matrixWorldAutoUpdate = false;
    const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    for (const [mesh, depth] of this.casters) {
      if (mesh.userData.tree && !mesh.parent?.visible) continue;
      saved.set(mesh, mesh.material);
      mesh.material = depth;
      casters.children.push(mesh);
    }
    const previous = renderer.getRenderTarget();
    try {
      if (this.dirty) {
        renderer.setRenderTarget(this.target);
        renderer.clear();
        renderer.render(casters, this.camera);
      }
      // Share the directional light's projection and bias with the live
      // shadow sampler, even on a capture before the next screen render.
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      renderer.setRenderTarget(this.local!);
      renderer.clear();
      renderer.render(casters, sun.shadow.camera);
      renderer.shadowMap.needsUpdate = true;
      this.dirty = this.localDirty = false;
    } finally {
      renderer.setRenderTarget(previous);
      for (const [mesh, material] of saved) mesh.material = material;
    }
  }

  dispose() {
    // SceneBuilder reuses materials across maps. Remove the campus samplers
    // before another scene can batch these surfaces without the depth maps.
    for (const material of this.receivers.keys()) this.release(material);
    for (const mesh of this.casters.keys()) mesh.castShadow = true;
    for (const depth of new Set(this.casters.values())) depth.dispose();
    this.casters.clear();
    this.target?.dispose();
    this.local?.dispose();
    this.local = this.target = undefined;
    this.localDepth.value = this.depth.value = null;
    this.sunlight.value?.dispose();
    this.sunlight.value = null;
    this.center.set(NaN, NaN, NaN);
    this.dirty = this.localDirty = true;
  }
}
