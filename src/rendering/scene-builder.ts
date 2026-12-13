import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishBox } from './campus-surfaces';
import { campusMaterial } from './campus-materials';

export class SceneBuilder {
  readonly group = new THREE.Group();
  private materials = new Map<string, THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>();
  material(color: string) {
    if (!this.materials.has(color)) this.materials.set(color, campusMaterial(color));
    return this.materials.get(color)!;
  }
  mesh(
    geometry: THREE.BufferGeometry,
    color: string,
    position: [number, number, number],
    parent: THREE.Object3D = this.group,
  ): THREE.Mesh {
    if (geometry instanceof THREE.BoxGeometry) finishBox(geometry,color);
    const mesh = new THREE.Mesh(geometry, this.material(color));
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  box(
    size: [number, number, number],
    color: string,
    position: [number, number, number],
    parent?: THREE.Object3D,
  ) {
    return this.mesh(new THREE.BoxGeometry(...size), color, position, parent);
  }
  label(
    text: string,
    position: [number, number, number],
    width = 5,
    observerOnly = true,
    parent: THREE.Object3D = this.group,
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 100;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#12282edd';
    ctx.beginPath();
    ctx.roundRect(0, 0, 512, 100, 18);
    ctx.fill();
    ctx.font = 'bold 32px sans-serif';
    ctx.fillStyle = '#d8f3e8';
    ctx.textAlign = 'center';
    ctx.fillText(text, 256, 62);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: !observerOnly }),
    );
    // Labels are annotations, so camera direction and framing rays pass through them.
    sprite.raycast = () => {};
    sprite.position.set(...position);
    sprite.scale.set(width, width / 5, 1);
    sprite.layers.set(observerOnly ? 2 : 0);
    parent.add(sprite);
  }
  batchStaticMeshes(group: THREE.Group, cellSize = 0) {
    interface Batch {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geometries: THREE.BufferGeometry[];
      allIndexed: boolean;
      anyIndexed: boolean;
    }
    const batches = new Map<string, Batch>();
    const materialIds = new Map<THREE.Material, number>();
    const kept: THREE.Object3D[] = [];
    const geometryRefs = new Map<THREE.BufferGeometry, number>();
    for (let i = 0; i < group.children.length; i++) {
      const object = group.children[i];
      if (
        !(object instanceof THREE.Mesh) ||
        object instanceof THREE.InstancedMesh ||
        object.userData.noBatch ||
        object.userData.ownedMaterial ||
        Array.isArray(object.material)
      )
        continue;
      geometryRefs.set(object.geometry, (geometryRefs.get(object.geometry) ?? 0) + 1);
    }
    for (let i = 0; i < group.children.length; i++) {
      const object = group.children[i];
      if (
        !(object instanceof THREE.Mesh) ||
        object instanceof THREE.InstancedMesh ||
        object.userData.noBatch ||
        object.userData.ownedMaterial ||
        Array.isArray(object.material)
      ) {
        kept.push(object);
        continue;
      }
      object.updateMatrix();
      const shared = (geometryRefs.get(object.geometry) ?? 0) > 1;
      const geometry = shared ? object.geometry.clone() : object.geometry;
      geometry.applyMatrix4(object.matrix);
      let matId = materialIds.get(object.material);
      if (matId === undefined) {
        matId = materialIds.size;
        materialIds.set(object.material, matId);
      }
      let cellKey = '';
      if (cellSize > 0) {
        const pos = geometry.getAttribute('position');
        const cx = pos.count > 0 ? pos.getX(0) : object.position.x;
        const cz = pos.count > 0 ? pos.getZ(0) : object.position.z;
        cellKey = `|${Math.floor(cx / cellSize)},${Math.floor(cz / cellSize)}`;
      }
      const key = `${matId}|${object.castShadow ? 1 : 0}|${object.receiveShadow ? 1 : 0}${cellKey}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = {
          material: object.material,
          castShadow: object.castShadow,
          receiveShadow: object.receiveShadow,
          geometries: [],
          allIndexed: true,
          anyIndexed: false,
        };
        batches.set(key, batch);
      }
      const indexed = geometry.index !== null;
      batch.allIndexed &&= indexed;
      batch.anyIndexed ||= indexed;
      batch.geometries.push(geometry);
      object.parent = null;
    }
    group.children = kept;
    for (const [geometry, count] of geometryRefs) if (count > 1) geometry.dispose();
    for (const batch of batches.values()) {
      const source =
        batch.anyIndexed && !batch.allIndexed
          ? batch.geometries.map((g) => {
              if (!g.index) return g;
              const nonIndexed = g.toNonIndexed();
              g.dispose();
              return nonIndexed;
            })
          : batch.geometries;
      const geometry = mergeGeometries(source);
      for (let i = 0; i < source.length; i++) source[i].dispose();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, batch.material);
      mesh.castShadow = batch.castShadow;
      mesh.receiveShadow = batch.receiveShadow;
      group.add(mesh);
    }
  }
}
