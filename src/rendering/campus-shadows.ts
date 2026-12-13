import * as THREE from 'three';
import { CAMPUS_SUN } from './sky';

// A fixed light-space depth pass for the whole district. The aircraft's
// existing moving map supplies the fine contact detail. Both views (even
// when looking in opposite directions) and photo export share both maps.
export class CampusShadows {
  private readonly camera = new THREE.OrthographicCamera(-1170, 1170, 1720, -1720, 1, 3500);
  private readonly matrix = new THREE.Matrix4();
  private readonly depth = { value: null as THREE.DepthTexture | null };
  private readonly receivers = new Map<
    THREE.Material,
    Pick<THREE.Material, 'onBeforeCompile' | 'customProgramCacheKey'>
  >();
  private target?: THREE.WebGLRenderTarget;
  dirty = true;

  constructor() {
    const center = new THREE.Vector3(360, 65, 0);
    this.camera.up.set(0, 0, -1);
    this.camera.position.copy(center).addScaledVector(CAMPUS_SUN, 1750);
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld();
    this.matrix.makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5)
      .multiply(this.camera.projectionMatrix).multiply(this.camera.matrixWorldInverse);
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
      shader.uniforms.districtMatrix = { value: this.matrix };
      const useSun = '#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0';
      shader.vertexShader = /* glsl */ `
        uniform mat4 districtMatrix;
        varying vec3 districtUv;
      ` + shader.vertexShader.replace('#include <shadowmap_vertex>', /* glsl */ `
        #include <shadowmap_vertex>
        ${useSun}
          districtUv = (districtMatrix * vec4(worldPosition.xyz + shadowWorldNormal * 0.46, 1.0)).xyz;
        #endif
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', /* glsl */ `
        #include <shadowmap_pars_fragment>
        ${useSun}
          uniform highp sampler2DShadow districtDepth;
          varying vec3 districtUv;
          float campusShadow(sampler2DShadow nearMap, vec2 size, float strength, float bias,
                             float radius, vec4 uv) {
            float edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
            float local = 1.0;
            if (edge < 0.5) local = getShadow(nearMap, size, strength, bias, radius, uv);
            if (edge < 0.41 || any(greaterThan(abs(districtUv.xy - 0.5), vec2(0.499)))) return local;
            float distant = texture(districtDepth, districtUv - vec3(0.,0.,.00017));
            return mix(local, distant, smoothstep(.41, .5, edge));
          }
        #endif
      `).replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
        .replace('getShadow( directionalShadowMap', 'campusShadow( directionalShadowMap'));
    };
    material.needsUpdate = true;
  }

  bake(renderer: THREE.WebGLRenderer, group: THREE.Group) {
    if (!this.dirty || !renderer.shadowMap.enabled) return;
    if (!this.target) {
      const height = Math.min(renderer.capabilities.maxTextureSize, 4096);
      const width = Math.round(height * 0.75);
      const depth = new THREE.DepthTexture(width, height);
      depth.compareFunction = THREE.LessEqualCompare;
      depth.minFilter = depth.magFilter = THREE.LinearFilter;
      this.target = new THREE.WebGLRenderTarget(width, height, {
        depthTexture: depth,
        format: THREE.RedFormat,
      });
      this.depth.value = depth;
    }

    // Submit only the static casters, preserving the foliage alpha test.
    // Reuse their buffers without reparenting or changing the visible LOD.
    const casters = new THREE.Scene();
    casters.matrixWorldAutoUpdate = false;
    const solid = new THREE.MeshDepthMaterial({ colorWrite: false, side: THREE.DoubleSide });
    const cutouts = new Map<THREE.Material, THREE.MeshDepthMaterial>();
    const saved = new Map<THREE.Mesh, THREE.Material>();
    group.updateWorldMatrix(true, true);
    group.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || Array.isArray(mesh.material)) return;
      if (mesh.receiveShadow && (mesh.material.isMeshStandardMaterial || mesh.material.isMeshLambertMaterial)) {
        this.receive(mesh.material);
      }
      if (!mesh.castShadow || mesh.userData.moving || mesh.userData.tree && !mesh.parent?.visible) return;
      saved.set(mesh, mesh.material);
      if (mesh.material.alphaTest && mesh.material.map) {
        let cutout = cutouts.get(mesh.material);
        if (!cutout) {
          cutout = new THREE.MeshDepthMaterial({
            colorWrite:false, side:THREE.DoubleSide, map:mesh.material.map, alphaTest:mesh.material.alphaTest,
          });
          cutouts.set(mesh.material,cutout);
        }
        mesh.material = cutout;
      } else mesh.material = solid;
      casters.children.push(mesh);
    });
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderer.render(casters, this.camera);
      this.dirty = false;
    } finally {
      renderer.setRenderTarget(previous);
      for (const [mesh, material] of saved) mesh.material = material;
      solid.dispose();
      for (const cutout of cutouts.values()) cutout.dispose();
    }
  }

  dispose() {
    // SceneBuilder reuses materials across maps. Remove the campus sampler
    // before another scene can batch those materials without a depth map.
    for (const [material, original] of this.receivers) {
      Object.assign(material, original);
      material.needsUpdate = true;
    }
    this.receivers.clear();
    this.target?.dispose();
    this.target = undefined;
    this.depth.value = null;
    this.dirty = true;
  }
}
