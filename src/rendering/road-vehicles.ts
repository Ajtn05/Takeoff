import * as THREE from 'three';
import type { Vertex } from '../maps/building-geometry';

export const vehicles = {
  sedan: [1.82, 1.47, 4.55],
  suv: [1.91, 1.76, 4.78],
  van: [1.96, 2.14, 5.25],
  jeepney: [2.04, 2.32, 6.12],
} as const;
export type Vehicle = keyof typeof vehicles;

const paint = '#ffffff', glass = '#223846', chrome = '#b4c1c6', rubber = '#171a1e';

// Each model points down -Z, with the tyre contact patches on Y=0.
// A single instanced draw includes paint, glazing, trim, lamps and wheels.
// The horizontal UV masks the panels that take the vehicle's paint colour.
export function vehicleMaterial(detail = true) {
  const material = detail
    ? new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        metalness: 0.26,
        roughness: 0.32,
      })
    : new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      });
  material.customProgramCacheKey = () => (detail ? 'campus-vehicle-close' : 'campus-vehicle-distant');
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', /* glsl */ `
      #include <color_vertex>
      vColor.rgb = mix(color.rgb, vColor.rgb, uv.x);
    `);
  };
  return material;
}

export function vehicleGeometry(kind: Vehicle, detail: boolean) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const tint = new THREE.Color();
  function face(points: Vertex[], color: string) {
    const start = positions.length / 3;
    tint.set(color);
    for (const p of points) {
      positions.push(...p);
      colors.push(tint.r, tint.g, tint.b);
      uv.push(color === paint ? 1 : 0, 0);
    }
    for (let i = 2; i < points.length; i++) indices.push(start, start + i - 1, start + i);
  }
  function ring(y: number, w: number, front: number, back: number, cut: number): Vertex[] {
    return [
      [-w + cut, y, front], [w - cut, y, front], [w, y, front + cut], [w, y, back - cut],
      [w - cut, y, back], [-w + cut, y, back], [-w, y, back - cut], [-w, y, front + cut],
    ];
  }
  function panels(a: Vertex[], b: Vertex[], color: string) {
    for (let i = 0; i < a.length; i++) {
      const j = (i+1) % a.length;
      face([a[i], b[i], b[j], a[j]], color);
    }
  }
  const [width, height, length] = vehicles[kind];
  const w = width/2, l = length/2;
  const van = kind === 'van', jeep = kind === 'jeepney', sedan = kind === 'sedan';
  const belt = sedan ? 0.86 : jeep ? 1.21 : van ? 1.08 : 1.0;
  const cut = van || jeep ? 0.12 : 0.26;
  const roofFront = van ? -l + 0.72 : jeep ? -l + 1.62 : -0.38;
  const roofRear = sedan ? l - 1.02 : l - 0.31;
  const sillFront = van ? -l + 0.14 : jeep ? -l + 1.4 : -1.21;
  const sillRear = sedan ? l - 0.39 : l - 0.07;
  const roofWidth = w - (van || jeep ? 0.075 : 0.17);
  const chassis = ring(0.17, w - 0.1, -l+0.09, l-0.09, cut);
  const bumper = ring(0.34, w, -l, l, cut);
  const waist = ring(belt-0.105, w, -l+0.025, l-0.04, cut);
  const hood = ring(belt, w-0.045, -l+0.17, l-0.13, cut);
  const windows = ring(belt+0.017, w-0.052, sillFront, sillRear, cut*0.69);
  const eaves = ring(height-0.095, roofWidth, roofFront, roofRear, cut*0.7);
  const roof = ring(height, roofWidth-0.08, roofFront+0.08, roofRear-0.08, cut*0.7);
  panels(chassis, bumper, rubber);
  panels(bumper, waist, jeep ? chrome : paint);
  panels(waist, hood, jeep ? chrome : paint);
  panels(hood, windows, paint);
  panels(windows, eaves, glass);
  panels(eaves, roof, paint);
  face(roof, paint);
  if (detail) {
    const inset = (a: Vertex, b: Vertex, t: number, offset: number): Vertex =>
      [a[0] + (b[0]-a[0])*t + offset, a[1], a[2] + (b[2]-a[2])*t];
    const end = (z: number, x: number, y: number, dx: number, dy: number, color: string) =>
      face([[x,y,z],[x+dx,y,z],[x+dx,y+dy,z],[x,y+dy,z]], color);
    const side = (x: number, z: number, y: number, dz: number, dy: number, color: string) =>
      face([[x,y,z],[x,y,z+dz],[x,y+dy,z+dz],[x,y+dy,z]], color);
    end(-l-0.004, -w*0.46, 0.35, w*0.92, belt-0.50, rubber);
    end(-l-0.007, -w*0.46, belt-0.23, w*0.92, 0.037, chrome);
    for (const sign of [-1,1]) {
      const edge = sign*(w-cut);
      end(-l-0.008, edge*0.76-0.185, belt-0.30, 0.37, 0.145, '#f3fcff');
      end(l+0.008, edge*0.74-0.19, belt-0.32, 0.38, 0.174, '#e0221b');
      end(sign*(l+0.012), -0.226, 0.39, 0.452, 0.142, jeep ? '#ffbe28' : '#e5e5da');
      const a = sign === 1 ? 2 : 7, b = sign === 1 ? 3 : 6;
      const pillars = jeep ? 6 : van ? 4 : 2;
      const dx = 0.012*sign;
      for (let j=0; j<=pillars; j++) {
        const u = j/pillars, half = 0.067/(sillRear-sillFront);
        face([inset(windows[a],windows[b],u-half,dx), inset(windows[a],windows[b],u+half,dx),
          inset(eaves[a],eaves[b],u+half,dx), inset(eaves[a],eaves[b],u-half,dx)], j && j!==pillars && !jeep ? rubber : paint);
      }
      if (jeep) {
        side(sign*(w+0.012), -l+1.45, 0.76, length-1.65, 0.24, '#edaf24');
        side(sign*(w+0.015), -l+1.46, 0.72, length-1.66, 0.045, '#b71e1b');
        end(sillFront-0.01, -0.69, height-0.32, 1.38, 0.17, '#ffd74d');
      } else {
        for (const t of [0.4,0.86]) side(sign*(w+0.01), sillFront+(sillRear-sillFront)*t, belt-0.18, 0.17, 0.04, chrome);
      }
      if (!sedan) side(sign*(roofWidth-0.08), roofFront+0.18, height, roofRear-roofFront-0.36, 0.065, rubber);
      const r = jeep ? 0.395 : sedan ? 0.314 : 0.36;
      for (const z of [-l+0.87, l-0.92]) {
        const wheel = (x: number, radius: number): Vertex[] => Array.from({length:8}, (_,i) => {
          const angle = i*Math.PI/4;
          return [x, r + radius*Math.sin(angle), z + radius*Math.cos(angle)];
        });
        const tyre = wheel(sign*(w+0.025),r);
        panels(wheel(sign*(w-0.19),r), tyre, rubber);
        face(tyre, rubber);
        face(wheel(sign*(w+0.03),r*0.61), chrome);
        face(wheel(sign*(w+0.033),r*0.39), '#4b5151');
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
