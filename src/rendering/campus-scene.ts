import * as THREE from 'three';
import type { TrainingEnvironment } from './training-environment';
import { buildingBase, NORTH, SOUTH } from '../maps/residences';
import { LS_POOL } from '../maps/swimming';
import { buildPools } from './swimming';
import { LS_TENNIS } from '../maps/athletics';
import { buildFootball, buildGrassTrack, buildTennis } from './athletics';
import { buildSurroundings } from './surroundings';
import { applyDistrictGround } from './district-ground';
import { groundShade } from './campus-shade';
import { CampusTraffic } from './traffic';
import { buildCampusFixtures } from './campus-fixtures';
import { buildWaitingSheds } from './waiting-sheds';
import { buildGymShuttle } from './campus-shuttle';
import { buildMasterson } from './masterson';
import { buildPaving } from './campus-paving';
import { lawnMaterial, LAWN, PITCH } from './campus-surfaces';
import { buildCampusBuilding } from './campus-buildings';
import { buildCampusTrees } from './trees';
import { createTerrainRaycaster, terrainTiles, terrainSurface } from './terrain';
import { buildingHeight, footprintCenter } from '../maps/landmarks';

export function buildCampus(environment: TrainingEnvironment): void {
  const data = environment.map.data!;
  const ground = new THREE.Group();
  ground.raycast = createTerrainRaycaster(environment.map.terrain!);
  const interiorMaterial = lawnMaterial(true, false, false);
  applyDistrictGround(environment.map, interiorMaterial);
  const horizonMaterial = lawnMaterial(true, false, true);
  for (const surface of terrainTiles(environment.map)) {
    const isHorizon = Boolean(surface.userData.horizon);
    const tile = new THREE.Mesh(surface, isHorizon ? horizonMaterial : interiorMaterial);
    tile.receiveShadow = !isHorizon;
    if (isHorizon) tile.renderOrder = -1;
    tile.userData.ground = tile.userData.ownedMaterial = tile.userData.noBatch = true;
    tile.raycast = () => {};
    ground.add(tile);
  }
  environment.group.add(ground);
  const parking = buildPaving(environment);
  environment.traffic = new CampusTraffic(environment.map, parking, environment.group);
  buildSurroundings(environment);
  buildCampusFixtures(environment);
  buildMasterson(environment);
  buildPools(
    environment,
    data.features.filter((f) => f.id === LS_POOL || f.kind === 'pool'),
  );
  buildWaitingSheds(environment);
  buildGymShuttle(environment);
  // Keep the full skyline. Cull small window, mullion and pier geometry by
  // neighborhood, independently for the aerial observer and aircraft camera.
  const details = new Map<string, THREE.Group>();
  const skipRaycast = () => false as unknown as void;
  function facadeGroup(points: [number, number][]) {
    const [cx, cz] = footprintCenter(points);
    const x = Math.round(cx / 220) * 220,
      z = Math.round(cz / 220) * 220;
    const key = x + ',' + z;
    let group = details.get(key);
    if (!group) {
      group = new THREE.Group();
      const lod = new THREE.LOD();
      lod.position.set(x, environment.map.ground(x, z), z);
      group.position.copy(lod.position).negate();
      lod.addLevel(group, 0);
      lod.addLevel(new THREE.Group(), Math.abs(z) < 360 ? 610 : 418);
      // Solid building shells handle raycasting; skip dense window/mullion trims.
      lod.raycast = skipRaycast;
      environment.group.add(lod);
      details.set(key, group);
    }
    return group;
  }
  const landmarkIds = new Set(
    environment.map.spots.map((s) => s.featureId).filter((id): id is number => id !== undefined),
  );
  for (const feature of data.features) {
    if (feature.kind === 'road' || feature.kind === 'parking' || feature.kind === 'pool') continue;
    if (feature.kind === 'pitch' && feature.type === 'soccer') {
      buildFootball(environment, feature);
      continue;
    }
    if (feature.kind === 'track') {
      buildGrassTrack(environment, feature.points);
      continue;
    }
    if (feature.id === LS_TENNIS) {
      buildTennis(environment, feature.points);
      continue;
    }
    if (feature.kind !== 'building') {
      const geometry = terrainSurface(feature.points, environment.map, 0.02);
      const mesh = environment.mesh(
        geometry,
        feature.kind === 'pitch' ? PITCH : LAWN,
        [0, 0.01, 0],
      );
      mesh.castShadow = false;
      mesh.userData.ground = true;
      continue;
    }
    if (landmarkIds.has(feature.id)) {
      const landmark = new THREE.Group();
      const [cx, cz] = footprintCenter(feature.points);
      const detailGroup = new THREE.Group();
      const lod = new THREE.LOD();
      lod.position.set(cx, environment.map.ground(cx, cz), cz);
      detailGroup.position.copy(lod.position).negate();
      lod.addLevel(detailGroup, 0);
      lod.addLevel(new THREE.Group(), Math.abs(cz) < 360 ? 610 : 418);
      lod.raycast = skipRaycast;
      buildCampusBuilding(
        feature,
        environment.map,
        landmark,
        (geometry, color, position, group) => {
          const m = environment.mesh(geometry, color, position, group);
          if (group === detailGroup) m.castShadow = castsFacadeShadow(geometry);
          return m;
        },
        detailGroup,
      );
      environment.batchStaticMeshes(detailGroup);
      environment.batchStaticMeshes(landmark);
      landmark.add(lod);
      environment.group.add(landmark);
      environment.landmarks.set(feature.id, { group: landmark, lod });
      continue;
    }
    const detail = facadeGroup(feature.points);
    buildCampusBuilding(
      feature,
      environment.map,
      environment.group,
      (geometry, color, position, group) => {
        const m = environment.mesh(geometry, color, position, group);
        if (group === detail) m.castShadow = castsFacadeShadow(geometry);
        return m;
      },
      detail,
    );
  }
  environment.forest = buildCampusTrees(
    environment.map.trees!,
    environment.group,
    (color) => environment.material(color),
    undefined,
    environment.animationTime,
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
  // Spatial batching lets frustum culling, shadow passes and rays skip distant campus blocks.
  environment.batchStaticMeshes(environment.group, 360);
  environment.shade = groundShade(environment.map, environment.group, environment.treesVisible);
}

// Let projecting piers and cornices shade the window bays. Skip the
// closely spaced glazing, letters and rails in the cached depth passes.
function castsFacadeShadow(geometry: THREE.BufferGeometry) {
  if (!(geometry instanceof THREE.BoxGeometry)) return false;
  const { width, height, depth } = geometry.parameters;
  return depth >= 0.31 && Math.max(width, height) > 2;
}
