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
      matrix: THREE.Matrix4;
      identity: boolean;
    }
    interface Batch {
      familyKey: string | null;
      material: THREE.Material;
      multipleColors: boolean;
      hasMap: boolean;
      hasColorAttr: boolean;
      castShadow: boolean;
      receiveShadow: boolean;
      ground: boolean;
      noRay: boolean;
      entries: Entry[];
      allIndexed: boolean;
      anyIndexed: boolean;
      fastMergeable: boolean;
    }
    const identityMatrix = new THREE.Matrix4();
    const vertex = new THREE.Vector3();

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
      const geometry = object.geometry;
      const identity = object.matrix.equals(identityMatrix);
      const hasColorAttr = geometry.getAttribute('color') !== undefined;
      const familyKey = hasColorAttr ? null : this.lambertFamilyKey(object.material);
      const material = object.material as THREE.MeshLambertMaterial;
      const hasMap = Boolean(material.map || material.emissiveMap);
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
        let cx = object.position.x;
        let cz = object.position.z;
        if (pos.count > 0) {
          vertex.fromBufferAttribute(pos, 0).applyMatrix4(object.matrix);
          // Match the coordinates stored by BufferGeometry.applyMatrix4().
          cx = Math.fround(vertex.x);
          cz = Math.fround(vertex.z);
        }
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
          hasColorAttr,
          castShadow: object.castShadow,
          receiveShadow: object.receiveShadow,
          ground,
          noRay,
          entries: [],
          allIndexed: true,
          anyIndexed: false,
          fastMergeable: true,
        };
        batches.set(key, batch);
      } else if (batch.material !== object.material) {
        batch.multipleColors = true;
      }
      const indexed = geometry.index !== null;
      batch.allIndexed &&= indexed;
      batch.anyIndexed ||= indexed;
      if (batch.fastMergeable) {
        batch.fastMergeable =
          batch.hasColorAttr === hasColorAttr &&
          Object.keys(geometry.morphAttributes).length === 0 &&
          (!hasMap || geometry.hasAttribute('uv')) &&
          Object.keys(geometry.attributes).every(
            (name) =>
              (name === 'position' || name === 'normal' || name === 'uv' || name === 'color') &&
              geometry.getAttribute(name).itemSize === (name === 'uv' ? 2 : 3),
          );
      }
      batch.entries.push({ geometry, material: object.material, matrix: object.matrix, identity });
      object.parent = null;
    }
    group.children = kept;
    const normalMatrix = new THREE.Matrix3();
    const skipRay = () => {};
    for (const batch of batches.values()) {
      const useVertexColors = batch.familyKey !== null;
      let geometry: THREE.BufferGeometry;
      if (batch.fastMergeable) {
        const keepIndexed = batch.allIndexed;
        const needColor = useVertexColors || batch.hasColorAttr;
        let totalVerts = 0;
        let totalIndices = 0;
        for (let i = 0; i < batch.entries.length; i++) {
          const g = batch.entries[i].geometry;
          if (!g.getAttribute('normal')) g.computeVertexNormals();
          if (keepIndexed) {
            totalVerts += g.getAttribute('position').count;
            totalIndices += g.index!.count;
          } else {
            totalVerts += g.index ? g.index.count : g.getAttribute('position').count;
          }
        }
        const outPos = new Float32Array(totalVerts * 3);
        const outNorm = new Float32Array(totalVerts * 3);
        const outUv = batch.hasMap ? new Float32Array(totalVerts * 2) : null;
        const outColor = needColor ? new Float32Array(totalVerts * 3) : null;
        const outIndex = keepIndexed
          ? totalVerts > 65535
            ? new Uint32Array(totalIndices)
            : new Uint16Array(totalIndices)
          : null;
        let vertOffset = 0;
        let indexOffset = 0;
        for (let i = 0; i < batch.entries.length; i++) {
          const entry = batch.entries[i];
          const g = entry.geometry;
          const position = g.getAttribute('position');
          const normal = g.getAttribute('normal');
          const uv = outUv ? g.getAttribute('uv') : undefined;
          const color = batch.hasColorAttr ? g.getAttribute('color') : undefined;
          const materialColor = useVertexColors
            ? (entry.material as THREE.MeshLambertMaterial).color
            : undefined;
          const indices = g.index?.array;
          const expanded = !keepIndexed && indices !== undefined;
          const count = expanded ? indices.length : position.count;
          if (outIndex && indices) {
            for (const index of indices) outIndex[indexOffset++] = index + vertOffset;
          }
          if (!entry.identity) normalMatrix.getNormalMatrix(entry.matrix);
          for (let j = 0; j < count; j++) {
            const source = expanded ? indices[j] : j;
            const out = (vertOffset + j) * 3;
            vertex.fromBufferAttribute(position, source);
            if (!entry.identity) vertex.applyMatrix4(entry.matrix);
            vertex.toArray(outPos, out);
            vertex.fromBufferAttribute(normal, source);
            if (!entry.identity) vertex.applyNormalMatrix(normalMatrix);
            vertex.toArray(outNorm, out);
            if (outUv && uv) {
              const offset = (vertOffset + j) * 2;
              outUv[offset] = uv.getX(source);
              outUv[offset + 1] = uv.getY(source);
            }
            if (outColor && materialColor) materialColor.toArray(outColor, out);
            else if (outColor && color)
              vertex.fromBufferAttribute(color, source).toArray(outColor, out);
          }
          vertOffset += count;
        }
        geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
        if (outUv) geometry.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
        if (outColor) geometry.setAttribute('color', new THREE.BufferAttribute(outColor, 3));
        if (outIndex) geometry.setIndex(new THREE.BufferAttribute(outIndex, 1));
      } else {
        const source: THREE.BufferGeometry[] = [];
        for (let i = 0; i < batch.entries.length; i++) {
          const entry = batch.entries[i];
          const shared = (geometryRefs.get(entry.geometry) ?? 0) > 1;
          let g = shared ? entry.geometry.clone() : entry.geometry;
          if (!entry.identity) g.applyMatrix4(entry.matrix);
          if (batch.anyIndexed && !batch.allIndexed && g.index) {
            const nonIndexed = g.toNonIndexed();
            if (g !== entry.geometry) g.dispose();
            g = nonIndexed;
          }
          if (!g.getAttribute('normal')) g.computeVertexNormals();
          if (!batch.hasMap && g.getAttribute('uv')) g.deleteAttribute('uv');
          if (useVertexColors) {
            const count = g.getAttribute('position').count;
            const colors = new Float32Array(count * 3);
            const c = (entry.material as THREE.MeshLambertMaterial).color;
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
        geometry = mergeGeometries(source);
        for (const g of source) if (!geometryRefs.has(g)) g.dispose();
      }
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
    for (const geometry of geometryRefs.keys()) geometry.dispose();
  }
}
