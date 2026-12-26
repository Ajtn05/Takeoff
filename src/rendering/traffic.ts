import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import { avenueLanes, trafficPose, type RoadPose, type TrafficLane } from '../maps/traffic';
import { vehicles, vehicleGeometry, vehicleMaterial, type Vehicle } from './road-vehicles';

const colors = [
  '#f5f3e7',
  '#eeeeed',
  '#fcfcfa',
  '#e7e9eb',
  '#c3c7c8',
  '#bbbdbb',
  '#979da2',
  '#595f65',
  '#33363e',
  '#292d31',
  '#202631',
  '#152d43',
  '#2a5583',
  '#a81313',
  '#d3271b',
  '#f1ad22',
].map((c) => new THREE.Color(c));

interface Car {
  kind: Vehicle;
  paint: THREE.Color;
  pose: RoadPose;
  lane?: TrafficLane;
  start: number;
}

// Distance and velocity are shared within each lane. Spacing, gaps between
// groups, vehicle mix and paint are repeatable, including across the wrap.
function fleet(map: TrainingMap, parked: RoadPose[]): Car[] {
  let seed = 4097;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const cars: Car[] = [];
  function add(pose: RoadPose, start: number, lane?: TrafficLane) {
    const r = random();
    const kind = r < 0.53 ? 'sedan' : !lane || r < 0.86 ? 'suv' : r < 0.965 ? 'van' : 'jeepney';
    const color =
      kind === 'van' ? random() * 6 : kind === 'jeepney' ? 11 + random() * 5 : random() * 15.25;
    cars.push({ kind, paint: colors[Math.floor(color)], pose, lane, start });
  }
  for (const [i, lane] of avenueLanes(map.surroundings!, map.ground).entries()) {
    for (let d = 5 + random() * 18; d < lane.length - 5;) {
      add({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, d, lane);
      d += 8 + random() ** 2 * (i < 3 ? 15 : 26) + (random() < 0.18 ? 16 + random() * 24 : 0);
    }
  }
  for (const pose of parked) add(pose, 0);
  return cars;
}

export function contactMaterial() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs(((i % size) + 0.5) / size - 0.5) * 2;
    const z = Math.abs((Math.floor(i / size) + 0.5) / size - 0.5) * 2;
    const d = Math.hypot(Math.max(0, x - 0.42) / 0.58, Math.max(0, z - 0.66) / 0.34);
    pixels[4 * i + 3] = 188 * (1 - THREE.MathUtils.smoothstep(d, 0, 1));
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
}

function batch(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
  dynamic = true,
) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity));
  if (dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.ownedMaterial = true;
  if (dynamic) mesh.userData.moving = true;
  mesh.count = 0;
  return mesh;
}

function writeVehicleMatrix(
  target: Float32Array,
  offset: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  sx = 1,
  sz = 1,
) {
  // YXZ Euler rotation matrix with (pitch, yaw, 0) and scale (sx, 1, sz).
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  target[offset] = cy * sx;
  target[offset + 1] = 0;
  target[offset + 2] = -sy * sx;
  target[offset + 3] = 0;
  target[offset + 4] = sy * sp;
  target[offset + 5] = cp;
  target[offset + 6] = cy * sp;
  target[offset + 7] = 0;
  target[offset + 8] = sy * cp * sz;
  target[offset + 9] = -sp * sz;
  target[offset + 10] = cy * cp * sz;
  target[offset + 11] = 0;
  target[offset + 12] = x;
  target[offset + 13] = y;
  target[offset + 14] = z;
  target[offset + 15] = 1;
}

function uploadInstanced(mesh: THREE.InstancedMesh) {
  mesh.visible = mesh.count > 0;
  if (mesh.count <= 0) return;
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.clearUpdateRanges();
    mesh.instanceColor.addUpdateRange(0, mesh.count * 3);
    mesh.instanceColor.needsUpdate = true;
  }
}

// Use a single fleet for both simultaneous views, the moving sun shadow
// and full-resolution photos. Switch to the inexpensive shell at distance.
export class CampusTraffic {
  private readonly movingCars: Car[];
  private readonly parkedCars: Car[];
  private readonly models = new Map<Vehicle, THREE.InstancedMesh[]>();
  private readonly parkedModels = new Map<Vehicle, THREE.InstancedMesh[]>();
  private readonly contact: THREE.InstancedMesh;
  private readonly parkedContact: THREE.InstancedMesh;
  private seconds = 0;
  private lastParkedCam = new THREE.Vector3(NaN, NaN, NaN);
  private lastParkedObs = new THREE.Vector3(NaN, NaN, NaN);
  private hadShadowCaster = false;

  constructor(map: TrainingMap, parked: RoadPose[], parent: THREE.Group) {
    const allCars = fleet(map, parked);
    this.movingCars = allCars.filter((c) => c.lane !== undefined);
    this.parkedCars = allCars.filter((c) => c.lane === undefined);
    const closeMaterial = vehicleMaterial(true);
    const distantMaterial = vehicleMaterial(false);
    const contactMat = contactMaterial();
    const contactGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (const kind of Object.keys(vehicles) as Vehicle[]) {
      const closeGeo = vehicleGeometry(kind, true);
      const distantGeo = vehicleGeometry(kind, false);
      const movingCap = this.movingCars.filter((car) => car.kind === kind).length;
      const parkedCap = this.parkedCars.filter((car) => car.kind === kind).length;
      this.models.set(
        kind,
        [true, false].map((detail) => {
          const mesh = batch(
            detail ? closeGeo : distantGeo,
            detail ? closeMaterial : distantMaterial,
            movingCap,
            true,
          );
          mesh.name = 'Katipunan ' + kind + (detail ? ' • close' : ' • distant');
          mesh.userData.roadVehicle = true;
          mesh.receiveShadow = true;
          mesh.castShadow = detail;
          mesh.setColorAt(0, colors[0]);
          mesh.visible = false;
          parent.add(mesh);
          return mesh;
        }),
      );
      if (parkedCap > 0) {
        this.parkedModels.set(
          kind,
          [true, false].map((detail) => {
            const mesh = batch(
              detail ? closeGeo : distantGeo,
              detail ? closeMaterial : distantMaterial,
              parkedCap,
              true,
            );
            mesh.name = 'Katipunan parked ' + kind + (detail ? ' • close' : ' • distant');
            mesh.userData.roadVehicle = true;
            mesh.receiveShadow = true;
            mesh.castShadow = detail;
            mesh.setColorAt(0, colors[0]);
            mesh.visible = false;
            parent.add(mesh);
            return mesh;
          }),
        );
      }
    }
    this.contact = batch(contactGeo, contactMat, this.movingCars.length, true);
    this.contact.name = 'Tyre contact shadows';
    this.contact.userData.ownedTexture = true;
    this.contact.visible = false;
    parent.add(this.contact);
    this.parkedContact = batch(contactGeo, contactMat, this.parkedCars.length, true);
    this.parkedContact.name = 'Parked tyre contact shadows';
    this.parkedContact.visible = false;
    parent.add(this.parkedContact);
  }

  // Temporarily reveal one mesh per vehicle material so renderer.compile() compiles them up front.
  withMaterialsVisible(fn: () => void): void {
    const toggled: THREE.InstancedMesh[] = [];
    const first = this.models.values().next().value;
    if (first) {
      for (const mesh of first) {
        if (!mesh.visible) {
          mesh.visible = true;
          toggled.push(mesh);
        }
      }
    }
    if (!this.contact.visible) {
      this.contact.visible = true;
      toggled.push(this.contact);
    }
    try {
      fn();
    } finally {
      for (const mesh of toggled) mesh.visible = false;
    }
  }

  // Returns true when moving shadow-casting traffic may affect the near sun shadow map.
  update(
    dt: number,
    camera: THREE.Vector3,
    observer: THREE.Vector3,
    shadowCenter?: THREE.Vector3,
  ): boolean {
    this.seconds += dt;
    const cx = camera.x,
      cy = camera.y,
      cz = camera.z;
    const ox = observer.x,
      oy = observer.y,
      oz = observer.z;
    const sx = shadowCenter ? shadowCenter.x : cx;
    const sz = shadowCenter ? shadowCenter.z : cz;
    for (const models of this.models.values()) for (const mesh of models) mesh.count = 0;
    this.contact.count = 0;
    const contactArr = this.contact.instanceMatrix.array as Float32Array;
    let hasShadowCaster = false;
    for (let i = 0; i < this.movingCars.length; i++) {
      const car = this.movingCars[i];
      const lane = car.lane!;
      trafficPose(lane, car.start + lane.speed * this.seconds, car.pose);
      const { x, y, z, yaw, pitch } = car.pose;
      const dcx = x - cx,
        dcy = y - cy,
        dcz = z - cz;
      const dox = x - ox,
        doy = y - oy,
        doz = z - oz;
      const dCam = dcx * dcx + dcy * dcy + dcz * dcz;
      const dObs = dox * dox + doy * doy + doz * doz;
      const distance = dCam < dObs ? dCam : dObs;
      if (distance > 1150 * 1150) continue;
      const close = distance < 95 * 95;
      if (close && Math.abs(x - sx) < 120 && Math.abs(z - sz) < 120) hasShadowCaster = true;
      const mesh = this.models.get(car.kind)![close ? 0 : 1];
      const idx = mesh.count++;
      writeVehicleMatrix(mesh.instanceMatrix.array as Float32Array, idx * 16, x, y, z, yaw, pitch);
      mesh.setColorAt(idx, car.paint);
      const [width, , length] = vehicles[car.kind];
      writeVehicleMatrix(
        contactArr,
        this.contact.count++ * 16,
        x,
        y + 0.055,
        z,
        yaw,
        pitch,
        width + 1.55,
        length + 1.5,
      );
    }
    for (const models of this.models.values()) for (const mesh of models) uploadInstanced(mesh);
    uploadInstanced(this.contact);

    // Parked vehicles never move; only rebuild their LOD split when a camera shifts noticeably.
    const parkedDirty =
      !Number.isFinite(this.lastParkedCam.x) ||
      this.lastParkedCam.distanceToSquared(camera) > 16 * 16 ||
      this.lastParkedObs.distanceToSquared(observer) > 16 * 16;
    if (parkedDirty) {
      this.lastParkedCam.copy(camera);
      this.lastParkedObs.copy(observer);
      for (const models of this.parkedModels.values()) for (const mesh of models) mesh.count = 0;
      this.parkedContact.count = 0;
      const parkedContactArr = this.parkedContact.instanceMatrix.array as Float32Array;
      for (let i = 0; i < this.parkedCars.length; i++) {
        const car = this.parkedCars[i];
        const { x, y, z, yaw, pitch } = car.pose;
        const dcx = x - cx,
          dcy = y - cy,
          dcz = z - cz;
        const dox = x - ox,
          doy = y - oy,
          doz = z - oz;
        const dCam = dcx * dcx + dcy * dcy + dcz * dcz;
        const dObs = dox * dox + doy * doy + doz * doz;
        const distance = dCam < dObs ? dCam : dObs;
        if (distance > 650 * 650) continue;
        const close = distance < 68 * 68;
        const mesh = this.parkedModels.get(car.kind)![close ? 0 : 1];
        const idx = mesh.count++;
        writeVehicleMatrix(
          mesh.instanceMatrix.array as Float32Array,
          idx * 16,
          x,
          y,
          z,
          yaw,
          pitch,
        );
        mesh.setColorAt(idx, car.paint);
        const [width, , length] = vehicles[car.kind];
        writeVehicleMatrix(
          parkedContactArr,
          this.parkedContact.count++ * 16,
          x,
          y + 0.055,
          z,
          yaw,
          pitch,
          width + 1.55,
          length + 1.5,
        );
      }
      for (const models of this.parkedModels.values())
        for (const mesh of models) uploadInstanced(mesh);
      uploadInstanced(this.parkedContact);
    }

    const shadowsChanged =
      (dt !== 0 && (hasShadowCaster || this.hadShadowCaster)) || (parkedDirty && hasShadowCaster);
    this.hadShadowCaster = hasShadowCaster;
    return shadowsChanged;
  }
}
