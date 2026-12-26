import * as THREE from 'three';

type LampMaterial = THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;

// Tag the material so lamps still respond to the clock after static batching.
export function nightEmission(
  material: LampMaterial,
  color: string,
  intensity: number,
  dayIntensity = 0,
) {
  material.emissive.set(color);
  material.emissiveIntensity = dayIntensity;
  material.userData.dayIntensity = dayIntensity;
  material.userData.nightIntensity = intensity;
}

export function lampLens(mesh: THREE.Mesh, color: string, intensity = 2.2) {
  const material = new THREE.MeshLambertMaterial({ color: (mesh.material as LampMaterial).color });
  nightEmission(material, color, intensity);
  mesh.material = material;
  mesh.userData.ownedMaterial = true;
  mesh.castShadow = false;
}

// A repeated window texture spans several rooms. Keep the blinds and mullions
// dark and vary occupancy per tile, independent of the camera or frame time.
export function litWindows(material: THREE.MeshStandardMaterial) {
  nightEmission(material, '#ffd197', 1.25);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + ':lit-windows';
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
        #include <emissivemap_fragment>
        vec2 room = floor(vMapUv);
        vec2 pane = fract(vMapUv);
        float seed = fract(sin(dot(room, vec2(36.31, 78.233)) + 1.7) * 4375.55);
        float frame = min(min(pane.x, 1. - pane.x), min(pane.y, 1. - pane.y));
        frame = min(frame, abs(pane.x - 0.5));
        float glass = smoothstep(.018, .04, frame) * (1. - smoothstep(.34, .49, diffuseColor.g));
        totalEmissiveRadiance *= glass * smoothstep(.52, .83, seed) * (.23 + 1.65 * diffuseColor.g);
      `,
    );
  };
}

export class NightLighting {
  readonly strength = { value: 0 };
  private lamps = new Set<LampMaterial>();
  private lights = new Map<THREE.PointLight | THREE.SpotLight, number>();
  readonly pad = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  collect(group: THREE.Group) {
    this.lamps.clear();
    this.lights.clear();
    group.traverse((object) => {
      if (object instanceof THREE.PointLight || object instanceof THREE.SpotLight) {
        this.lights.set(object, object.intensity);
      } else if (
        object instanceof THREE.Mesh &&
        object.material.userData?.nightIntensity !== undefined
      ) {
        this.lamps.add(object.material);
      }
    });
  }

  update(glow: number) {
    this.strength.value = glow;
    for (const lamp of this.lamps)
      lamp.emissiveIntensity = lamp.userData.dayIntensity + lamp.userData.nightIntensity * glow;
    for (const [light, intensity] of this.lights) {
      light.intensity = intensity * glow;
      light.visible = glow > 0;
    }
    this.pad.opacity = glow;
    this.pad.visible = glow > 0;
  }
}
