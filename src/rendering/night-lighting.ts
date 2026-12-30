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
