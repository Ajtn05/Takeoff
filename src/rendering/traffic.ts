import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import { avenueLanes, trafficPose, type RoadPose, type TrafficLane } from '../maps/traffic';
import { vehicles, vehicleGeometry, vehicleMaterial, type Vehicle } from './road-vehicles';

const colors = [
  '#f5f3e7', '#eeeeed', '#fcfcfa', '#e7e9eb', '#c3c7c8', '#bbbdbb', '#979da2', '#595f65',
  '#33363e', '#292d31', '#202631', '#152d43', '#2a5583', '#a81313', '#d3271b', '#f1ad22',
].map(c => new THREE.Color(c));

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
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const cars: Car[] = [];
  function add(pose: RoadPose, start: number, lane?: TrafficLane) {
    const r = random();
    const kind = r < 0.53 ? 'sedan' : !lane || r < 0.86 ? 'suv' : r < 0.965 ? 'van' : 'jeepney';
    const color = kind === 'van' ? random()*6 : kind === 'jeepney' ? 11+random()*5 : random()*15.25;
    cars.push({kind, paint:colors[Math.floor(color)], pose, lane, start});
  }
  for (const [i,lane] of avenueLanes(map.surroundings!, map.ground).entries()) {
    for (let d = 5+random()*18; d < lane.length-5;) {
      add({x:0,y:0,z:0,yaw:0,pitch:0}, d, lane);
      d += 8 + random()**2 * (i < 3 ? 15 : 26) + (random()<0.18 ? 16+random()*24 : 0);
    }
  }
  for (const pose of parked) add(pose, 0);
  return cars;
}

function contactMaterial() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs((i%size+0.5)/size-0.5)*2;
    const z = Math.abs((Math.floor(i/size)+0.5)/size-0.5)*2;
    const d = Math.hypot(Math.max(0,x-0.42)/0.58, Math.max(0,z-0.66)/0.34);
    pixels[4*i+3] = 188 * (1-THREE.MathUtils.smoothstep(d,0,1));
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
}

function batch(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.ownedMaterial = mesh.userData.moving = true;
  mesh.count = 0;
  return mesh;
}

// Use a single fleet for both simultaneous views, the moving sun shadow
// and full-resolution photos. Switch to the inexpensive shell at distance.
export class CampusTraffic {
  private readonly cars: Car[];
  private readonly models = new Map<Vehicle, THREE.InstancedMesh[]>();
  private readonly contact: THREE.InstancedMesh;
  private readonly transform = new THREE.Object3D();
  private seconds = 0;

  constructor(map: TrainingMap, parked: RoadPose[], parent: THREE.Group) {
    this.cars = fleet(map, parked);
    const material = vehicleMaterial();
    for (const kind of Object.keys(vehicles) as Vehicle[]) {
      const capacity = this.cars.filter(car=>car.kind===kind).length;
      this.models.set(kind, [true,false].map(detail=>{
        const mesh = batch(vehicleGeometry(kind,detail), material, capacity);
        mesh.name = 'Katipunan ' + kind + (detail ? ' • close' : ' • distant');
        mesh.receiveShadow = true;
        mesh.castShadow = detail;
        parent.add(mesh);
        return mesh;
      }));
    }
    this.contact = batch(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),contactMaterial(),this.cars.length);
    this.contact.name = 'Tyre contact shadows';
    this.contact.userData.ownedTexture = true;
    parent.add(this.contact);
  }

  update(dt: number, camera: THREE.Vector3, observer: THREE.Vector3) {
    this.seconds += dt;
    for (const models of this.models.values()) for (const mesh of models) mesh.count = 0;
    this.contact.count = 0;
    const at = this.transform;
    for (const {kind, lane, pose, paint, start} of this.cars) {
      if (lane) trafficPose(lane, start + lane.speed*this.seconds, pose);
      const {x,y,z,yaw,pitch} = pose;
      at.position.set(x,y,z);
      const distance = Math.min(at.position.distanceToSquared(camera), at.position.distanceToSquared(observer));
      if (distance > (lane ? 1150**2 : 650**2)) continue;
      const mesh = this.models.get(kind)![distance < 128**2 ? 0 : 1];
      at.scale.setScalar(1);
      at.rotation.set(pitch,yaw,0,'YXZ');
      at.updateMatrix();
      mesh.setMatrixAt(mesh.count, at.matrix);
      mesh.setColorAt(mesh.count++,paint);
      const [width,,length] = vehicles[kind];
      at.position.y += 0.055;
      at.scale.set(width+1.55,1,length+1.5);
      at.updateMatrix();
      this.contact.setMatrixAt(this.contact.count++,at.matrix);
    }
    for (const models of this.models.values()) for (const mesh of models) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.contact.instanceMatrix.needsUpdate = true;
  }
}
