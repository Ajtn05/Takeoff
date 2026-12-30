import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import type { Vertex } from '../maps/building-geometry';
import { lampReach } from '../maps/campus-fixtures';
import {
  FIELD_LIFT,
  GOAL,
  footballEnds,
  LS_TENNIS,
  NET_HALF,
  TENNIS_CENTERS,
  netHeight,
  tennisLayout,
} from '../maps/athletics';
import { walkLights } from '../maps/campus-roads';
import { RAFTER_DEPTH } from '../maps/basketball';
import { campusTextures } from './campus-textures';
import { nightEmission } from './night-lighting';
import type { TrainingEnvironment } from './training-environment';

const steel = '#969d9e',
  trim = '#475054',
  aluminium = '#c2c7c4',
  lens = '#fffce8',
  floodLens = '#f1f8ff';
const enamel = '#284a43',
  white = '#f3f4ed';

function netting(parent: THREE.Group, wire: boolean) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  function panel(a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
    const start = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    const dist = (p: Vertex, q: Vertex) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const u = dist(a, b),
      v = dist(a, d);
    uv.push(0, 0, u, 0, u, v, 0, v);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  function build() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = wire ? 6 : 4;
    ctx.beginPath();
    if (wire) {
      ctx.moveTo(0, 64);
      ctx.lineTo(64, 0);
      ctx.lineTo(128, 64);
      ctx.lineTo(64, 128);
      ctx.closePath();
    } else {
      ctx.moveTo(0, 64);
      ctx.lineTo(128, 64);
      ctx.moveTo(64, 0);
      ctx.lineTo(64, 128);
    }
    ctx.stroke();
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.setScalar(wire ? 7 : 8);
    map.anisotropy = 4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const material = new THREE.MeshLambertMaterial({
      color: wire ? enamel : white,
      map,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    material.forceSinglePass = true;
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = wire ? 'Chain-link fencing' : 'Goal nets';
    mesh.userData.ownedMaterial = mesh.userData.ownedTexture = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    parent.add(mesh);
  }
  return { panel, build };
}

// One depth-tested, camera-facing quad per lens. Keep the bright core
// visible at oblique angles without drawing through trees and buildings.
function lampHalos(
  env: TrainingEnvironment,
  heads: { point: Vertex; color: string; size: number }[],
) {
  const material = new THREE.ShaderMaterial({
    uniforms: { night: env.night.strength },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float night;
      varying vec2 disc;
      varying vec3 tint;
      void main() {
        vec4 center = modelViewMatrix * instanceMatrix[3];
        float distanceToLamp = length(center.xyz);
        float size = instanceMatrix[0].x + min(4., .011 * distanceToLamp);
        disc = position.xy * 2.;
        tint = instanceColor * night * (1. - smoothstep(120., 770., distanceToLamp));
        // Move the glare just outside its housing while maintaining screen position.
        center.xyz *= 1. - .24 / max(1.,distanceToLamp);
        center.xy += position.xy * size;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 disc;
      varying vec3 tint;
      void main() {
        float r2 = dot(disc,disc);
        float glow = .23 * exp(-4.6*r2) + .53 * exp(-27.*r2) + 1.8 * exp(-145.*r2);
        gl_FragColor = vec4(tint * glow, 1.);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, heads.length);
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  heads.forEach(({ point, color, size }, i) => {
    mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(...point));
    mesh.setColorAt(i, tint.set(color));
  });
  mesh.name = 'Street lamp and floodlight glare';
  mesh.userData.ownedMaterial = true;
  mesh.raycast = () => {};
  env.group.add(mesh);
}

// All post, arm and reflector instances share three buffers. Local +Z
// points toward the road or the centre of the pitch at each installation.
export function buildCampusFixtures(env: TrainingEnvironment) {
  const { fixtures, ground, data } = env.map;
  const heads: { point: Vertex; color: string; size: number }[] = [];
  const transform = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const box = new THREE.BoxGeometry();
  const pole = new THREE.CylinderGeometry(0.52, 1, 1, 6, 1, false);
  const pipe = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  const batches = new Map<
    string,
    { geometry: THREE.BufferGeometry; instances: { color: string; matrix: THREE.Matrix4 }[] }
  >();
  const lensBatches = new Map<
    string,
    { geometry: THREE.BufferGeometry; stadium: boolean; instances: { matrix: THREE.Matrix4 }[] }
  >();
  const fence = netting(env.group, true),
    net = netting(env.group, false);
  const geoIds = new Map<THREE.BufferGeometry, number>([
    [box, 0],
    [pole, 1],
    [pipe, 2],
  ]);
  function add(geometry: THREE.BufferGeometry, color: string) {
    transform.updateMatrix();
    const cellKey = `${geoIds.get(geometry)}|${Math.floor(transform.position.x / 480)},${Math.floor(transform.position.z / 480)}`;
    if (color === lens || color === floodLens) {
      const key = cellKey + color;
      let batch = lensBatches.get(key);
      if (!batch) {
        batch = { geometry, stadium: color === floodLens, instances: [] };
        lensBatches.set(key, batch);
      }
      batch.instances.push({ matrix: transform.matrix.clone() });
      return;
    }
    let batch = batches.get(cellKey);
    if (!batch) {
      batch = { geometry, instances: [] };
      batches.set(cellKey, batch);
    }
    batch.instances.push({ matrix: transform.matrix.clone(), color });
  }
  function panel(point: Vertex, size: Vertex, color: string, yaw = 0, tilt = 0, roll = 0) {
    transform.position.set(...point);
    transform.scale.set(...size);
    transform.rotation.set(tilt, yaw, roll, 'YXZ');
    add(box, color);
  }
  function tube(a: Vertex, b: Vertex, r: number, color: string, taper = false) {
    direction.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    transform.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    transform.scale.set(r, direction.length(), r);
    transform.quaternion.setFromUnitVectors(up, direction.normalize());
    add(taper ? pole : pipe, color);
  }
  for (const {
    point: [x, z],
    yaw,
    height: h,
    type,
    deckHeight,
  } of fixtures!.poles) {
    const base = deckHeight ?? ground(x, z);
    const at = (u: number, y: number, v = 0): Vertex => [
      x + u * Math.cos(yaw) + v * Math.sin(yaw),
      base + y,
      z - u * Math.sin(yaw) + v * Math.cos(yaw),
    ];
    const stadium = type === 'stadium',
      campus = type === 'campus';
    if (type === 'street' || type === 'arterial') {
      // Compact geometry for the thousands of kerbside fixtures. The arm
      // and shaft share the same instanced box batch as the lamp housing.
      const reach = lampReach(type);
      const point = at(0, h - 0.1, reach);
      panel(at(0, (h - 0.38) / 2), [0.15, h - 0.38, 0.15], steel, yaw);
      panel(
        at(0, h - 0.23, reach / 2),
        [0.096, 0.096, Math.hypot(reach, 0.46)],
        steel,
        yaw,
        -Math.atan2(0.46, reach),
      );
      panel(at(0, h, reach), [0.46, 0.15, 0.91], trim, yaw);
      panel(point, [0.42, 0.087, 0.8], lens, yaw);
      heads.push({ point, color: type === 'street' ? '#ffd18c' : '#fff0d3', size: 2.35 });
      continue;
    }
    if (type === 'field') {
      tube(at(0, 0), at(0, h), 0.16, steel, true);
      panel(at(0, h - 0.28), [2.69, 0.13, 0.16], steel, yaw);
      for (const u of [-1, 1]) tube(at(0, h - 1.85), at(u * 1.23, h - 0.28), 0.049, steel);
      for (const u of [-1.05, 0, 1.05]) {
        panel(at(u, h, 0.11), [0.59, 0.57, 0.38], trim, yaw, 0.53);
        const point = at(u, h - 0.11, 0.3);
        panel(point, [0.54, 0.51, 0.04], floodLens, yaw, 0.53);
        heads.push({ point, color: '#dbeaff', size: 3.15 });
      }
      continue;
    }
    const w = stadium ? 0.95 : campus ? 0.36 : 0.51;
    panel(at(0, 0.21), [w, 0.49, w], '#89887d', yaw);
    panel(at(0, 0.48), [w * 0.79, 0.09, w * 0.79], trim, yaw);
    tube(at(0, 0.49), at(0, h - 0.18), stadium ? 0.28 : campus ? 0.093 : 0.129, steel, true);
    if (campus) {
      // Squared return and flat LED housing along Father Masterson Drive.
      const reach = lampReach(type);
      tube(at(0, h - 0.25), at(0, h), 0.054, steel);
      tube(at(0, h), at(0, h, reach), 0.048, steel);
      panel(at(0, h, reach), [0.31, 0.099, 0.83], trim, yaw);
      const point = at(0, h - 0.063, reach);
      panel(point, [0.263, 0.051, 0.66], lens, yaw);
      panel(at(0, 1.34, 0.097), [0.164, 0.39, 0.08], '#59615e', yaw);
      panel(at(0, 1.37, 0.143), [0.12, 0.12, 0.02], '#d7c888', yaw);
      heads.push({ point, color: '#ffe4b4', size: 2.25 });
      continue;
    }
    if (stadium) {
      for (const u of [-1.35, 0, 1.35])
        heads.push({ point: at(u, h, 0.58), color: '#dbeaff', size: 4.1 });
      // Two banks of individually hooded lamps with a service catwalk,
      // ladder rungs, electrical access cabinet and rear cross-bracing.
      panel(at(0, 1.33, 0.32), [0.56, 0.96, 0.27], trim, yaw);
      panel(at(0, 1.33, 0.47), [0.5, 0.9, 0.04], aluminium, yaw);
      for (let y = 3; y < h - 1.3; y += 0.48)
        tube(at(-0.32, y, -0.21), at(0.32, y, -0.21), 0.021, aluminium);
      panel(at(0, h - 1.03, -0.26), [4.58, 0.13, 1.06], trim, yaw);
      for (const side of [-1, 1]) {
        panel(at(0, h + side * 0.44, -0.07), [4.52, 0.17, 0.24], steel, yaw);
        tube(at(side * 0.12, h - 2.8), at(side * 1.88, h - 1, -0.2), 0.065, trim);
        tube(at(side * 2.21, h - 1.02, -0.72), at(side * 2.21, h + 0.12, -0.72), 0.04, trim);
        for (let i = -2; i <= 2; i++) {
          const y = h + 0.445 * side;
          const u = i * 0.9;
          const tilt = side === 1 ? 0.34 : 0.61;
          panel(at(u, y, 0.2), [0.83, 0.69, 0.37], trim, yaw, tilt);
          panel(
            at(u, y - Math.sin(tilt) * 0.2, 0.2 + Math.cos(tilt) * 0.2),
            [0.74, 0.59, 0.052],
            floodLens,
            yaw,
            tilt,
          );
          panel(at(u, y + 0.34, 0.43), [0.85, 0.055, 0.58], steel, yaw, tilt);
        }
      }
      tube(at(-2.21, h + 0.12, -0.72), at(2.21, h + 0.12, -0.72), 0.041, steel);
    } else {
      // Cast pedestal, striped guards and steel inspection hatch.
      panel(at(0, 1.05, 0.1), [0.14, 0.4, 0.05], trim, yaw);
      for (let i = 0; i < 2; i++) {
        panel(at(0, 0.26, 0.258 - i * 0.516), [0.136, 0.5, 0.012], '#d8a038', yaw, 0, -0.51);
        panel(
          at(0.258 - i * 0.516, 0.26),
          [0.136, 0.5, 0.012],
          '#d8a038',
          yaw + Math.PI / 2,
          0,
          -0.51,
        );
      }
      for (let i = 0; i < 2; i++)
        tube(at(0, 1.59 + i * 0.23), at(0, 1.69 + i * 0.23), 0.134, i ? '#eee8db' : '#bc5536');
      for (const side of type === 'median' ? [-1, 1] : [1]) {
        const r = lampReach(type) * side;
        tube(at(0, h - 0.72), at(0, h - 0.14, r * 0.46), 0.062, steel);
        tube(at(0, h - 0.14, r * 0.46), at(0, h, r), 0.058, steel);
        tube(at(0, h - 0.57), at(0, h - 0.1, r * 0.65), 0.036, trim);
        panel(at(0, h, r), [0.48, 0.17, 1.07], trim, yaw, -side * 0.09);
        const point = at(0, h - 0.11, r);
        panel(point, [0.42, 0.09, 0.86], lens, yaw, -side * 0.09);
        heads.push({ point, color: '#ffebc6', size: 3.05 });
      }
    }
  }

  for (const { a, b, radius, color } of fixtures!.towers.struts) tube(a, b, radius, color);
  for (const { center, yaw } of fixtures!.towers.aerials)
    panel(center, [0.34, 1.9, 0.17], '#ced0cb', yaw);
  for (const { a, b, light } of fixtures!.rafters) {
    const p = (t: number, drop: number): Vertex => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - drop,
      a[2] + (b[2] - a[2]) * t,
    ];
    const upper = 0.075,
      lower = RAFTER_DEPTH - 0.075;
    for (const h of [upper, lower]) tube(p(0, h), p(1, h), 0.077, trim);
    for (const t of [0, 1]) tube(p(t, upper), p(t, lower), 0.046, trim);
    const steps = 2 * Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 4.2);
    for (let i = 0; i < steps; i++)
      tube(
        p(i / steps, i % 2 ? lower : upper),
        p((i + 1) / steps, i % 2 ? upper : lower),
        0.046,
        trim,
      );
    panel(light, [0.42, 0.13, 0.42], floodLens);
  }
  for (const walk of env.map.walks!) {
    const w = walk.postWidth + 0.038;
    for (const [x, z] of walkLights(walk)) {
      const y = ground(x, z) + walk.clearance - 0.43;
      panel([x, y + 0.066, z], [w + 0.042, 0.057, w + 0.042], trim);
      panel([x, y, z], [w, 0.086, w], lens);
      heads.push({ point: [x, y, z], color: '#ffe2be', size: 1.16 });
    }
  }
  lampHalos(env, heads);
  const point = (p: MapPoint, h: number): Vertex => [p[0], ground(...p) + h, p[1]];
  for (const { a, b, radius, color, taper } of fixtures!.utility.pieces)
    tube(a, b, radius, color, taper);
  for (const [a, b] of fixtures!.utility.cables) tube(a, b, fixtures!.utility.radius, '#34393e');
  for (const { a, b, height: h, perimeter } of fixtures!.fences) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz);
    const y = ground(...a),
      v = ground(...b),
      yaw = Math.atan2(-dz, dx);
    const foot = perimeter ? 0.48 : 0.1;
    if (perimeter) {
      panel(
        [(a[0] + b[0]) / 2, (y + v) / 2 + 0.21, (a[1] + b[1]) / 2],
        [Math.hypot(length, y - v) + 0.02, 0.55, 0.21],
        '#aca898',
        yaw,
        0,
        Math.atan2(v - y, length),
      );
      panel(point(a, h / 2), [0.21, h + 0.09, 0.21], '#c3bdae', yaw);
      panel(point(a, h + 0.06), [0.29, 0.11, 0.29], enamel, yaw);
    } else tube(point(a, 0), point(a, h), 0.052, enamel);
    for (const level of [foot, h]) tube(point(a, level), point(b, level), 0.041, enamel);
    fence.panel(point(a, foot), point(b, foot), point(b, h), point(a, h));
  }
  fence.build();

  for (const f of data!.features) {
    if (f.id === LS_TENNIS) {
      const { frame, depth } = tennisLayout(f.points);
      for (const center of TENNIS_CENTERS) {
        const at = (u: number, h: number) =>
          point(frame.point(center + u, depth / 2), FIELD_LIFT + h);
        for (const sign of [-1, 1])
          tube(at(sign * NET_HALF, 0), at(sign * NET_HALF, 1.07), 0.052, enamel);
        for (let i = -6; i < 6; i++) {
          const u = (i * NET_HALF) / 6,
            v = ((i + 1) * NET_HALF) / 6;
          const a = at(u, netHeight(u) - 0.033),
            b = at(v, netHeight(v) - 0.033);
          net.panel(at(u, 0), at(v, 0), b, a);
          tube(a, b, 0.033, white);
        }
        tube(at(0, 0), at(0, netHeight(0)), 0.022, white);
      }
    }
    if (f.kind !== 'pitch' || f.type !== 'soccer') continue;
    for (const frame of footballEnds(f)) {
      const { halfWidth: w, bar, depth, topDepth, post } = GOAL;
      const goal = (u: number, h: number, d = 0) => point(frame.point(u, d), h + FIELD_LIFT);
      for (const edge of [-w, w]) {
        tube(goal(edge, 0), goal(edge, bar), post, white);
        tube(goal(edge, bar), goal(edge, bar, topDepth), 0.045, white);
        tube(goal(edge, bar, topDepth), goal(edge, 0, depth), 0.041, white);
        tube(goal(edge, 0, depth), goal(edge, 0), 0.043, white);
        net.panel(goal(edge, 0), goal(edge, 0, depth), goal(edge, bar, topDepth), goal(edge, bar));
      }
      tube(goal(-w, bar), goal(w, bar), post, white);
      tube(goal(-w, 0, depth), goal(w, 0, depth), 0.045, white);
      net.panel(
        goal(-w, 0, depth),
        goal(w, 0, depth),
        goal(w, bar, topDepth),
        goal(-w, bar, topDepth),
      );
      net.panel(goal(-w, bar), goal(w, bar), goal(w, bar, topDepth), goal(-w, bar, topDepth));
      for (const x of [-frame.span / 2, frame.span / 2]) {
        tube(goal(x, 0), goal(x, 1.58), 0.024, white);
        panel(goal(x + 0.18, 1.43), [0.38, 0.3, 0.027], '#f2b326', frame.yaw - 0.24);
      }
    }
  }
  net.build();
  const material = new THREE.MeshLambertMaterial({ map: campusTextures.concrete });
  // Keep the scale of grime constant on a twenty-metre pole and a ten
  // centimetre bracket. Instanced tubes have highly non-uniform transforms.
  material.customProgramCacheKey = () => 'weathered-fixtures';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 hardware;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nhardware=(instanceMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 hardware;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 st=vec2(hardware.x+.73*hardware.z,hardware.y+.34*hardware.z);
      vec3 stain=texture2D(map,st*vec2(1.52,.21)).rgb;
      float fine=texture2D(map,st*3.05).r;
      diffuseColor.rgb*=.67+1.12*stain+.52*fine;
    `,
      );
  };
  const lensMaterial = new THREE.MeshLambertMaterial({ color: lens });
  const stadiumMaterial = new THREE.MeshLambertMaterial({ color: floodLens });
  nightEmission(lensMaterial, '#ffdc9e', 2.2);
  nightEmission(stadiumMaterial, '#e3efff', 3.5);
  const tint = new THREE.Color();
  for (const { geometry, instances } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
    mesh.name = 'Campus railings, goals and lighting';
    instances.forEach(({ color, matrix }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.set(color));
    });
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = mesh.userData.ownedMaterial = true;
    mesh.raycast = () => {};
    env.group.add(mesh);
  }
  for (const { geometry, instances, stadium } of lensBatches.values()) {
    const mesh = new THREE.InstancedMesh(
      geometry,
      stadium ? stadiumMaterial : lensMaterial,
      instances.length,
    );
    mesh.name = 'Campus lamp lenses';
    instances.forEach(({ matrix }, i) => mesh.setMatrixAt(i, matrix));
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.userData.ownedMaterial = true;
    mesh.raycast = () => {};
    env.group.add(mesh);
  }
}
