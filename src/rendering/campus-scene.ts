import * as THREE from 'three';
import type { TrainingEnvironment } from './training-environment';
import { buildingBase, NORTH, SOUTH } from '../maps/residences';
import { buildPaving } from './campus-paving';
import { buildCampusBuilding } from './campus-buildings';
import { buildCampusTrees } from './trees';
import { terrainGeometry, terrainSurface } from './terrain';
import { buildingHeight, footprintCenter } from '../maps/landmarks';

export function buildCampus(environment: TrainingEnvironment): void {
  const data = environment.map.data!;
  const ground = environment.mesh(terrainGeometry(environment.map), '#ffffff', [0, 0, 0]);
  ground.castShadow = false;
  ground.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  ground.userData.ownedMaterial = ground.userData.noBatch = true;
  buildPaving(environment);
  // Keep the full skyline. Cull small window, mullion and pier geometry by
  // neighborhood, independently for the aerial observer and aircraft camera.
  const details = new Map<string, THREE.Group>();
  function facadeGroup(points: [number, number][]) {
    const [cx, cz] = footprintCenter(points);
    const x = Math.round(cx / 160) * 160,
      z = Math.round(cz / 160) * 160;
    const key = x + ',' + z;
    let group = details.get(key);
    if (!group) {
      group = new THREE.Group();
      const lod = new THREE.LOD();
      lod.position.set(x, environment.map.ground(x, z), z);
      group.position.copy(lod.position).negate();
      lod.addLevel(group, 0);
      lod.addLevel(new THREE.Group(), Math.abs(z) < 360 ? 620 : 400);
      environment.group.add(lod);
      details.set(key, group);
    }
    return group;
  }
  for (const feature of data.features) {
    if (feature.kind === 'road' || feature.kind === 'parking') continue;
    if (feature.kind !== 'building') {
      const geometry = terrainSurface(feature.points, environment.map, 0.02);
      const mesh = environment.mesh(
        geometry,
        feature.kind === 'pitch' ? '#729f77' : '#699277',
        [0, 0.01, 0],
      );
      mesh.castShadow = false;
      continue;
    }
    const selected = feature.id === environment.spot.featureId;
    const parent = selected ? environment.subject : environment.group;
    if (selected) environment.group.add(environment.subject);
    buildCampusBuilding(
      feature,
      environment.map,
      parent,
      (geometry, color, position, group) => environment.mesh(geometry, color, position, group),
      selected ? parent : facadeGroup(feature.points),
    );
  }
  environment.forest = buildCampusTrees(environment.map.trees!, environment.group, (color) =>
    environment.material(color),
  );
  environment.forest.visible = environment.treesVisible;
  for (const spot of environment.map.spots) {
    const feature = data.features.find((f) => f.id === spot.featureId)!;
    const [x, z] =
      feature.id === NORTH || feature.id === SOUTH
        ? footprintCenter(feature.points)
        : [spot.target[0], spot.target[2]];
    environment.label(
      spot.name,
      [x, buildingBase(feature, environment.map.ground) + buildingHeight(feature) + 6, z],
      20,
    );
  }
  for (const group of details.values()) environment.batchStaticMeshes(group);
  environment.batchStaticMeshes(environment.group);
  environment.batchStaticMeshes(environment.subject);
}
