import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { readFpvAttitude } from '../flight/fpv';
import type { DroneState } from '../flight/simulation';

export type Point = [number, number, number];
type Finish = 'paint' | 'metal' | 'glass' | 'light';
const finishes = {
  paint: { roughness: 0.55, metalness: 0.13 },
  metal: { roughness: 0.37, metalness: 0.55 },
  glass: { roughness: 0.16, metalness: 0.32 },
};
const vector = (p: Point) => new THREE.Vector3(...p);
const up = new THREE.Vector3(0, 1, 0);

// Bake the small static fittings into one draw per finish. Moving parts
// (rotors and camera) get their own local coordinate systems and batches.
export class Parts {
  private batches = new Map<Finish, THREE.BufferGeometry[]>();
  add(geometry: THREE.BufferGeometry, color: string, finish: Finish = 'paint') {
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.deleteAttribute('uv');
    if (!this.batches.has(finish)) this.batches.set(finish, []);
    this.batches.get(finish)!.push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  build(parent: THREE.Object3D) {
    for (const [finish, geometries] of this.batches) {
      const options = { vertexColors: true, side: THREE.DoubleSide };
      const material =
        finish === 'light'
          ? new THREE.MeshBasicMaterial(options)
          : new THREE.MeshStandardMaterial({ ...options, ...finishes[finish] });
      // The outdoor maps have no environment texture. Reflect a soft sky
      // gradient in the glazing as the observer moves around the aircraft.
      if (finish === 'glass') {
        material.customProgramCacheKey = () => 'airframe-glass';
        material.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          vec3 viewDir = normalize(vViewPosition);
          vec3 reflection = inverseTransformDirection(reflect(-viewDir, normal), viewMatrix);
          float fresnel = pow(1.0 - clamp(dot(viewDir, normal), 0.0, 1.0), 3.0);
          float horizon = smoothstep(-0.08, 0.13, reflection.y);
          vec3 sky = mix(vec3(0.64, 0.82, 0.92), vec3(0.09, 0.32, 0.59), max(reflection.y, 0.0));
          outgoingLight += (0.085 + fresnel * 0.35) * mix(vec3(0.038,0.064,0.07), sky, horizon);
          #include <opaque_fragment>
        `,
          );
        };
      }
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = mesh.receiveShadow = finish !== 'light';
      parent.add(mesh);
    }
    this.batches.clear();
  }
  box(
    size: Point,
    at: Point,
    color: string,
    rounding = 0,
    rotation: Point = [0, 0, 0],
    finish?: Finish,
  ) {
    const geo = rounding
      ? new RoundedBoxGeometry(...size, 2, rounding)
      : new THREE.BoxGeometry(...size);
    this.add(
      geo
        .rotateX(rotation[0])
        .rotateY(rotation[1])
        .rotateZ(rotation[2])
        .translate(...at),
      color,
      finish,
    );
  }
  oval(radii: Point, at: Point, color: string, finish?: Finish) {
    this.add(new THREE.SphereGeometry(1, 20, 12).scale(...radii).translate(...at), color, finish);
  }
  tube(
    a: Point,
    b: Point,
    radius: number,
    color: string,
    end = radius,
    finish: Finish = 'paint',
    sides = 16,
  ) {
    const delta = vector(b).sub(vector(a));
    const middle = vector(a).lerp(vector(b), 0.5);
    const geo = new THREE.CylinderGeometry(end, radius, delta.length(), sides);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
    this.add(geo.translate(middle.x, middle.y, middle.z), color, finish);
  }
  line(points: Point[], radius: number, color: string, smooth = false) {
    const path = new THREE.CatmullRomCurve3(
      points.map(vector),
      false,
      'catmullrom',
      smooth ? 0.5 : 0.12,
    );
    this.add(
      new THREE.TubeGeometry(
        path,
        smooth ? points.length * 4 : points.length - 1,
        radius,
        smooth ? 8 : 6,
      ),
      color,
    );
  }
  // A planform in XZ, or a fin in ZY, with a finite trailing edge.
  plate(
    outline: [number, number][],
    thickness: number,
    at: Point,
    color: string,
    vertical = false,
  ) {
    const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(shape, {
      bevelEnabled: false,
      depth: thickness,
    }).translate(0, 0, -thickness / 2);
    if (vertical) geo.rotateY(-Math.PI / 2);
    else geo.rotateX(Math.PI / 2);
    this.add(geo.translate(...at), color);
  }
  sheet(rows: Point[][], color: string, finish?: Finish) {
    const points = rows.flat();
    const indices: number[] = [];
    const width = rows[0].length;
    for (let i = width; i < points.length; i++) {
      if (i % width) indices.push(i - width - 1, i - width, i, i - width - 1, i, i - 1);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(points.map(vector)).setIndex(indices);
    geo.computeVertexNormals();
    this.add(geo, color, finish);
  }
}

// Each station is [distance aft, half beam, floor, roof]. Use elliptical
// cross-sections for fairings and a higher exponent for slab-sided cabins.
export type Section = [number, number, number, number];
type Band = [number, number, number];
export function hull(parts: Parts, stations: Section[], color: string, exponent = 2, centerX = 0) {
  const curve = (t: number) => Math.sign(t) * Math.abs(t) ** (2 / exponent);
  const skin = (z: number, degrees: number, offset = 0): Point => {
    let i = 1;
    while (i < stations.length - 1 && stations[i][0] < z) ++i;
    const [az, aw, ab, at] = stations[i - 1];
    const [bz, bw, bb, bt] = stations[i];
    const k = (z - az) / (bz - az);
    const floor = ab + (bb - ab) * k,
      roof = at + (bt - at) * k;
    const angle = THREE.MathUtils.degToRad(degrees);
    return [
      centerX + (aw + (bw - aw) * k + offset) * curve(Math.sin(angle)),
      (floor + roof) / 2 + ((roof - floor) / 2 + offset) * curve(Math.cos(angle)),
      z,
    ];
  };
  const rows = stations.map(([z]) => Array.from({ length: 49 }, (_, i) => skin(z, i * 7.5)));
  for (const end of [rows[0], rows.at(-1)!]) {
    const middle: Point = [centerX, (end[0][1] + end[24][1]) / 2, end[0][2]];
    parts.sheet([end, end.map(() => middle)], color);
  }
  parts.sheet(rows, color);
  // Follow the actual skin between stations. Angles run from the crown
  // (0°) through the side (90°) to the keel (180°).
  const band = (
    side: number,
    edges: Band[],
    color: string,
    offset: number,
    finish?: Finish,
    trim = 0,
  ) => {
    const sections: Band[] = [edges[0]];
    for (let i = 1; i < edges.length; i++) {
      const [z0, a0, b0] = edges[i - 1],
        [z, a, b] = edges[i];
      for (const [split] of stations)
        if (split > z0 && split < z) {
          const t = (split - z0) / (z - z0);
          sections.push([split, a0 + (a - a0) * t, b0 + (b - b0) * t]);
        }
      sections.push(edges[i]);
    }
    const steps = Math.max(2, Math.ceil(Math.max(...edges.map(([, a, b]) => Math.abs(a - b))) / 5));
    const panels = sections.map(([z, a, b]) =>
      Array.from({ length: steps + 1 }, (_, j) =>
        skin(z, side * (a + ((b - a) * j) / steps), offset),
      ),
    );
    parts.sheet(panels, color, finish);
    if (trim) {
      const gasket = '#19242a';
      parts.line(panels[0], trim, gasket);
      parts.line(panels.at(-1)!, trim, gasket);
      for (const j of [0, steps])
        parts.line(
          panels.map((row) => row[j]),
          trim,
          gasket,
        );
    }
  };
  return { skin, band };
}

export interface Aircraft {
  body: THREE.Group;
  gimbal: THREE.Group;
  propellers: THREE.Mesh[];
  fixedCamera: boolean;
}
export function completeAircraft(
  body: THREE.Group,
  gimbal: THREE.Group,
  propellers: THREE.Mesh[],
  fixedCamera = false,
): Aircraft {
  body.add(gimbal);
  body.traverse((object) => object.layers.set(1));
  return { body, gimbal, propellers, fixedCamera };
}

const tilt = new THREE.Quaternion();
const right = new THREE.Vector3(1, 0, 0);
export function poseAircraft(aircraft: Aircraft, state: DroneState, seconds: number) {
  const { body, gimbal, propellers } = aircraft;
  if (aircraft.fixedCamera) readFpvAttitude(state, body.quaternion);
  else {
    const lean = propellers.length === 2 ? 0.32 : 1;
    body.rotation.set(state.pitch * lean, 0, state.bank * lean);
  }
  tilt.setFromAxisAngle(right, THREE.MathUtils.degToRad(state.gimbal));
  if (aircraft.fixedCamera) gimbal.quaternion.copy(tilt);
  else gimbal.quaternion.copy(body.quaternion).invert().multiply(tilt);
  if (seconds === 0 || state.mode === 'grounded' || state.mode === 'collided') return;
  const rpmScale =
    aircraft.fixedCamera && state.fpvMotor !== undefined
      ? THREE.MathUtils.clamp(0.25 + 0.75 * state.fpvMotor, 0.25, 2.2)
      : 1;
  for (const rotor of propellers) {
    const axis = rotor.userData.spinAxis === 'x' ? 'x' : 'y';
    rotor.rotation[axis] =
      (rotor.rotation[axis] + seconds * rpmScale * rotor.userData.radiansPerSecond) % (2 * Math.PI);
  }
}
