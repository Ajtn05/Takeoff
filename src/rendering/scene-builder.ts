import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishBox } from './campus-surfaces';
import { campusMaterial } from './campus-materials';

export class SceneBuilder {
  readonly group = new THREE.Group();
  private materials = new Map<string, THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>();
  private vertexColorMaterials = new Map<string, THREE.MeshLambertMaterial>();
  private textureIds = new Map<THREE.Texture, number>();
  material(color: string) {
    if (!this.materials.has(color)) this.materials.set(color, campusMaterial(color));
    return this.materials.get(color)!;
  }
  private textureId(texture: THREE.Texture | null): number {
    if (!texture) return 0;
    let id = this.textureIds.get(texture);
    if (id === undefined) {
      id = this.textureIds.size + 1;
      this.textureIds.set(texture, id);
    }
    return id;
  }
  private lambertFamilyKey(material: THREE.Material): string | null {
    if (!(material instanceof THREE.MeshLambertMaterial)) return null;
    if (
      material.transparent ||
      material.opacity !== 1 ||
      material.vertexColors ||
      material.emissive.getHex() !== 0 ||
      material.emissiveMap ||
      material.alphaMap ||
      material.lightMap ||
      material.aoMap ||
      material.envMap ||
      material.specularMap
    )
      return null;
    const texId = this.textureId(material.map);
    const shaderKey = material.customProgramCacheKey();
    return `L|${texId}|${material.alphaTest}|${material.side}|${shaderKey}`;
  }
  private vertexColorMaterial(
    familyKey: string,
    template: THREE.MeshLambertMaterial,
  ): THREE.MeshLambertMaterial {
    let mat = this.vertexColorMaterials.get(familyKey);
    if (!mat) {
      mat = template.clone();
      mat.color.setRGB(1, 1, 1);
      mat.vertexColors = true;
      mat.onBeforeCompile = template.onBeforeCompile;
      mat.customProgramCacheKey = template.customProgramCacheKey;
      this.vertexColorMaterials.set(familyKey, mat);
    }
    return mat;
  }
  mesh(
    geometry: THREE.BufferGeometry,
    color: string,
    position: [number, number, number],
    parent: THREE.Object3D = this.group,
  ): THREE.Mesh {
    if (geometry instanceof THREE.BoxGeometry) finishBox(geometry, color);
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
    // Two-digit course markers need a larger type size and less empty space
    // than the wide landmark signs, especially in the follow camera.
    const compact = /^\d{2}$/.test(text);
    canvas.width = compact ? 160 : 512;
    canvas.height = 100;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = compact ? '#0e1b29ed' : '#12282edd';
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 18);
    ctx.fill();
    ctx.font = compact ? 'bold 62px sans-serif' : 'bold 32px sans-serif';
    ctx.fillStyle = compact ? '#ffffff' : '#d8f3e8';
    ctx.textAlign = 'center';
    ctx.fillText(text, canvas.width / 2, compact ? 72 : 62);
    const map = new THREE.CanvasTexture(canvas);
    if (compact) map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: !observerOnly }));
    // Labels are annotations, so camera direction and framing rays pass through them.
    sprite.raycast = () => {};
    sprite.position.set(...position);
    sprite.scale.set(width, (width * canvas.height) / canvas.width, 1);
    sprite.layers.set(observerOnly ? 2 : 0);
    parent.add(sprite);
  }
  batchStaticMeshes(group: THREE.Group, cellSize = 0) {
    interface Entry {
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
    }
    interface Batch {
      familyKey: string | null;
      material: THREE.Material;
      multipleColors: boolean;
      hasMap: boolean;
      castShadow: boolean;
      receiveShadow: boolean;
      ground: boolean;
      noRay: boolean;
      entries: Entry[];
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
      const hasColorAttr = geometry.getAttribute('color') !== undefined;
      const familyKey = hasColorAttr ? null : this.lambertFamilyKey(object.material);
      const hasMap = Boolean((object.material as THREE.MeshLambertMaterial).map);
      let matKey: string;
      if (familyKey !== null && (!hasMap || geometry.getAttribute('uv') !== undefined)) {
        matKey = familyKey;
      } else {
        let matId = materialIds.get(object.material);
        if (matId === undefined) {
          matId = materialIds.size;
          materialIds.set(object.material, matId);
        }
        matKey = `M${matId}`;
      }
      let cellKey = '';
      if (cellSize > 0) {
        const pos = geometry.getAttribute('position');
        const cx = pos.count > 0 ? pos.getX(0) : object.position.x;
        const cz = pos.count > 0 ? pos.getZ(0) : object.position.z;
        cellKey = `|${Math.floor(cx / cellSize)},${Math.floor(cz / cellSize)}`;
      }
      const ground = Boolean(object.userData.ground);
      const noRay = object.raycast !== THREE.Mesh.prototype.raycast;
      const key = `${matKey}|${object.castShadow ? 1 : 0}|${object.receiveShadow ? 1 : 0}|${ground ? 1 : 0}|${noRay ? 1 : 0}${cellKey}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = {
          familyKey: matKey === familyKey ? familyKey : null,
          material: object.material,
          multipleColors: false,
          hasMap,
          castShadow: object.castShadow,
          receiveShadow: object.receiveShadow,
          ground,
          noRay,
          entries: [],
          allIndexed: true,
          anyIndexed: false,
        };
        batches.set(key, batch);
      } else if (batch.material !== object.material) {
        batch.multipleColors = true;
      }
      const indexed = geometry.index !== null;
      batch.allIndexed &&= indexed;
      batch.anyIndexed ||= indexed;
      batch.entries.push({ geometry, material: object.material });
      object.parent = null;
    }
    group.children = kept;
    for (const [geometry, count] of geometryRefs) if (count > 1) geometry.dispose();
    const skipRay = () => {};
    for (const batch of batches.values()) {
      const useVertexColors = batch.familyKey !== null;
      const source: THREE.BufferGeometry[] = [];
      for (let i = 0; i < batch.entries.length; i++) {
        let g = batch.entries[i].geometry;
        if (batch.anyIndexed && !batch.allIndexed && g.index) {
          const nonIndexed = g.toNonIndexed();
          g.dispose();
          g = nonIndexed;
        }
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        if (!batch.hasMap && g.getAttribute('uv')) g.deleteAttribute('uv');
        if (useVertexColors) {
          const count = g.getAttribute('position').count;
          const colors = new Float32Array(count * 3);
          const c = (batch.entries[i].material as THREE.MeshLambertMaterial).color;
          for (let j = 0; j < count; j++) {
            const k = j * 3;
            colors[k] = c.r;
            colors[k + 1] = c.g;
            colors[k + 2] = c.b;
          }
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }
        source.push(g);
      }
      const geometry = mergeGeometries(source);
      for (let i = 0; i < source.length; i++) source[i].dispose();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const material = useVertexColors
        ? this.vertexColorMaterial(batch.familyKey!, batch.material as THREE.MeshLambertMaterial)
        : batch.material;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = batch.castShadow;
      mesh.receiveShadow = batch.receiveShadow;
      if (batch.ground) mesh.userData.ground = true;
      if (batch.noRay) mesh.raycast = skipRay;
      group.add(mesh);
    }
  }
}
