import * as THREE from 'three';
import { PRACTICE_MAP, type TrainingMap, type PhotoSpot } from '../maps/core';
import { PRACTICE_COURSES } from '../maps/practice';
import { SceneBuilder } from './scene-builder';
import { buildPark } from './park-scene';
import type { groundShade } from './campus-shade';
import type { CampusTraffic } from './traffic';
import { buildPracticeAids } from './practice-scene';

type MapBuilder = (environment: TrainingEnvironment) => void;
type LampMaterial = THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;

export class TrainingEnvironment extends SceneBuilder {
  subject = new THREE.Group();
  readonly aidsGroup = new THREE.Group();
  readonly landmarks = new Map<number, { group: THREE.Group; lod?: THREE.LOD }>();
  readonly target = new THREE.Vector3(0, 3.5, -13);
  map = PRACTICE_MAP;
  spot = PRACTICE_MAP.spots[0];
  forest?: THREE.Group;
  traffic?: CampusTraffic;
  shade?: ReturnType<typeof groundShade>;
  readonly courseMarkers = new Map<string, (THREE.Mesh | THREE.Line)[][]>();
  rallyWheels: THREE.Group[] = [];
  rallyDust?: THREE.InstancedMesh;
  rallyDistance = 0;
  private treesEnabled = true;
  private builtMap?: TrainingMap;
  private selectedLandmark?: { group: THREE.Group; lod?: THREE.LOD };
  private nightGlow = 0;
  private nightLampMaterials: LampMaterial[] = [];
  private builders = new Map<TrainingMap['id'], MapBuilder>([['park', buildPark]]);
  async preloadMap(id: TrainingMap['id']): Promise<void> {
    if (this.builders.has(id)) return;
    if (id === 'ateneo') {
      const { buildCampus } = await import('./campus-scene');
      this.builders.set('ateneo', buildCampus);
    } else if (id === 'rally' || id === 'silverstone') {
      const { buildRally, buildSilverstone } = await import('./circuit-scene');
      this.builders.set('rally', buildRally);
      this.builders.set('silverstone', buildSilverstone);
    }
  }
  get treesVisible(): boolean {
    return this.treesEnabled;
  }
  private dustParticle = new THREE.Object3D();
  private disposeSubtree(root: THREE.Object3D): void {
    const disposedGeometry = new Set<THREE.BufferGeometry>();
    const disposedMaterial = new Set<THREE.Material>();
    root.traverse((object) => {
      if (
        (object instanceof THREE.Mesh || object instanceof THREE.Line) &&
        !disposedGeometry.has(object.geometry)
      ) {
        object.geometry.dispose();
        disposedGeometry.add(object.geometry);
      }
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object instanceof THREE.Mesh && object.userData.ownedMaterial) {
        if (object.userData.ownedTexture)
          (object.material as THREE.MeshStandardMaterial).map?.dispose();
        const material = object.material as THREE.Material;
        if (!disposedMaterial.has(material)) {
          material.dispose();
          disposedMaterial.add(material);
        }
      }
      if (object instanceof THREE.Sprite) {
        object.material.map?.dispose();
        object.material.dispose();
      }
      if (object instanceof THREE.Line) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
  private selectLandmark(featureId?: number): void {
    if (this.selectedLandmark?.lod) this.selectedLandmark.lod.autoUpdate = true;
    this.selectedLandmark = undefined;
    if (featureId === undefined) return;
    const entry = this.landmarks.get(featureId);
    if (!entry) return;
    this.subject = entry.group;
    if (entry.lod) {
      entry.lod.autoUpdate = false;
      entry.lod.levels.forEach((level, index) => {
        level.object.visible = index === 0;
      });
    }
    this.selectedLandmark = entry;
  }
  setMap(map: TrainingMap, spot: PhotoSpot): void {
    if (map === this.builtMap) {
      this.spot = spot;
      this.target.set(...spot.target);
      this.selectLandmark(spot.featureId);
      this.disposeSubtree(this.aidsGroup);
      this.aidsGroup.clear();
      buildPracticeAids(this);
      if (map.id === 'park') this.setCourseProgress(0);
      if (map.circuit) {
        this.rallyDistance = NaN;
        this.updateRally(0);
      }
      return;
    }
    const build = this.builders.get(map.id);
    if (!build) throw new Error(`Scene builder not loaded for map: ${map.id}`);
    this.disposeSubtree(this.group);
    this.group.clear();
    this.aidsGroup.clear();
    this.landmarks.clear();
    this.selectedLandmark = undefined;
    this.courseMarkers.clear();
    this.forest = undefined;
    this.traffic = undefined;
    this.nightLampMaterials = [];
    this.shade?.texture.dispose();
    this.shade = undefined;
    this.subject = new THREE.Group();
    this.map = map;
    this.spot = spot;
    this.rallyWheels = [];
    this.rallyDust = undefined;
    this.rallyDistance = map.circuit ? NaN : 0;
    this.target.set(...spot.target);
    build(this);
    this.selectLandmark(spot.featureId);
    this.group.add(this.aidsGroup);
    buildPracticeAids(this);
    this.group.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        object.userData.nightLamp !== true ||
        Array.isArray(object.material) ||
        !(
          object.material instanceof THREE.MeshLambertMaterial ||
          object.material instanceof THREE.MeshStandardMaterial
        ) ||
        this.nightLampMaterials.includes(object.material)
      )
        return;
      this.nightLampMaterials.push(object.material);
    });
    this.setNightGlow(this.nightGlow);
    this.builtMap = map;
  }
  setCourseProgress(next: number): void {
    for (const course of PRACTICE_COURSES)
      this.courseMarkers.get(course.id)?.forEach((markers, i) => {
        const selected = course.id === this.spot.courseId;
        const color =
          selected && i < next ? '#75c69b' : selected && i === next ? '#ffe6a0' : course.color;
        markers.forEach((marker) => {
          if (marker instanceof THREE.Mesh) marker.material = this.material(color);
          else (marker.material as THREE.LineBasicMaterial).color.set(color);
        });
      });
  }
  updateRally(distance: number): boolean {
    const circuit = this.map.circuit;
    if (!circuit || distance === this.rallyDistance) return false;
    const pose = circuit.pose(distance);
    this.rallyDistance = distance;
    this.subject.position.set(pose.x, 0, pose.z);
    this.subject.rotation.y = -pose.heading;
    this.rallyWheels.forEach((wheel) => (wheel.rotation.x = -distance / circuit.car.wheelRadius));
    this.target.set(pose.x, this.map.id === 'silverstone' ? 0.6 : 0.95, pose.z);
    this.subject.updateMatrixWorld(true);
    if (this.rallyDust) {
      // Render zero-sized dust at the start so its shader is ready before flight.
      const particle = this.dustParticle;
      for (let i = 0; i < 16; i++) {
        const trail = circuit.pose(Math.max(0, distance - 3 - i * 0.9));
        const spread = (i % 2 ? -1 : 1) * (0.4 + i * 0.05);
        particle.position.set(
          trail.x + Math.cos(trail.heading) * spread,
          0.25 + i * 0.045,
          trail.z + Math.sin(trail.heading) * spread,
        );
        particle.scale.setScalar(distance > 0 ? 0.3 + i * 0.065 : 0);
        particle.updateMatrix();
        this.rallyDust.setMatrixAt(i, particle.matrix);
      }
      this.rallyDust.instanceMatrix.needsUpdate = true;
    }
    return true;
  }
  setNightGlow(glow: number): void {
    const clamped = THREE.MathUtils.clamp(glow, 0, 1);
    this.nightGlow = clamped;
    for (const material of this.nightLampMaterials) material.emissiveIntensity = clamped * 2.2;
  }
  setTreesVisible(visible: boolean): void {
    this.treesEnabled = visible;
    if (this.forest) this.forest.visible = visible;
    if (this.shade) this.shade.trees.value = visible ? 1 : 0;
  }
}
