import * as THREE from 'three';
import { EAVE, ROOF_BAYS, crownHeight } from '../maps/footbridges';
import { between } from '../maps/streets';
import type { Deck } from '../maps/surroundings';
import type { Vertex } from '../maps/building-geometry';
import type { TrainingEnvironment } from './training-environment';
import { beam, triangleMesh } from './architectural-detail';
import { lettering } from './campus-facades';
import { nightEmission } from './night-lighting';

const steel = '#ac8c72',
  enamel = '#eee0c2',
  grip = '#e7ac39';
function finish(color: string, glow: string, intensity: number) {
  const material = new THREE.MeshLambertMaterial({ color });
  nightEmission(material, glow, intensity);
  return material;
}
const tube = finish('#fffefa', '#fff2d9', 3.2);
const lining = finish('#d1d2c9', '#ffe6bc', 0.24);
const steps = finish('#a39c8e', '#ffe9c6', 0.17);
const frame = finish(steel, '#ffd79e', 0.062);
const girder = finish(enamel, '#ffdec0', 0.078);

// A repeat of the light map runs from halfway between two fittings to
// the next midpoint. The visible tubes sit directly above its maxima.
const walkway = finish('#b6afa1', '#ffefd6', 0.43);
const light = new Uint8Array(64 * 16 * 4);
for (let y = 0; y < 16; y++)
  for (let x = 0; x < 64; x++) {
    const r2 = ((x - 31.5) / 22) ** 2 + ((y - 7.5) / 13) ** 2;
    light.fill(255 / (1 + r2), (64 * y + x) * 4, (64 * y + x + 1) * 4);
  }
const spill = new THREE.DataTexture(light, 64, 16);
spill.magFilter = spill.minFilter = THREE.LinearFilter;
spill.wrapS = THREE.RepeatWrapping;
spill.needsUpdate = true;
walkway.emissiveMap = spill;

export function buildFootbridge(
  env: TrainingEnvironment,
  deck: Deck,
  surface: THREE.BufferGeometry,
) {
  const { obstacle, stairs, rails } = deck;
  const { skin, posts, lights } = deck.canopy!;
  const [a, b, c, d] = obstacle.footprint!;
  const start = between(a, d, 0.5),
    end = between(b, c, 0.5);
  const dx = end[0] - start[0],
    dz = end[1] - start[1],
    length = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const top = obstacle.topAt!;
  const slope = Math.atan2(top(...end) - top(...start), length);
  const at = (t: number, f: number, h: number): Vertex => {
    const [x, z] = between(between(a, b, t), between(d, c, t), f);
    return [x, top(x, z) + h, z];
  };
  const draw = (g: THREE.BufferGeometry, col: string, p: Vertex) => env.mesh(g, col, p);
  const fixtures = lights.length;
  if (!stairs) {
    const pos = surface.getAttribute('position');
    const uv = surface.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) - start[0],
        z = pos.getZ(i) - start[1];
      uv.setXY(
        i,
        ((x * dx + z * dz) * fixtures) / (length * length),
        0.5 + (z * dx - x * dz) / (2.8 * length),
      );
    }
    env.mesh(surface, '#b6afa1', [0, 0, 0]).material = walkway;
  } else {
    surface.dispose();
    const n = Math.ceil((top(...start) - top(...end)) / 0.18);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const tread = env.box([length / n + 0.006, 0.2, 2.04], '#a39c8e', at(t, 0.5, 0));
      tread.rotation.y = yaw;
      tread.material = steps;
      const nosing = env.box([0.045, 0.024, 1.96], grip, at(t, 0.5, 0.107));
      nosing.rotation.y = yaw;
      nosing.translateX((length / n - 0.045) / 2);
    }
  }

  // Same folded roof sections as the flight collision surface, with a
  // separate pale soffit, exposed arch ribs and longitudinal gutters.
  env.mesh(triangleMesh(skin), '#475861', [0, 0, 0]);
  const soffit = triangleMesh(skin);
  const indices: number[] = [];
  for (let i = 0; i < skin.length * 3; i += 3) indices.push(i, i + 2, i + 1);
  soffit.setIndex(indices);
  soffit.computeVertexNormals();
  env.mesh(soffit, enamel, [0, -0.092, 0]).material = lining;
  for (const [x, y, z] of posts) {
    const post = env.box([0.105, EAVE - 0.93, 0.105], steel, [x, y + (EAVE + 1.05) / 2, z]);
    post.rotation.y = yaw;
    post.material = frame;
  }
  for (const f of [0, 1]) beam(draw, 0, at(0, f, EAVE - 0.06), at(1, f, EAVE - 0.06), 0.145, steel);
  const ribs = Math.ceil(length / 1.95);
  for (let j = 0; j <= ribs; j++) {
    const arch = (i: number) => at(j / ribs, i / ROOF_BAYS, crownHeight(i / ROOF_BAYS) - 0.04);
    for (let i = 0; i < ROOF_BAYS; i++)
      beam(draw, 0, arch(i), arch(i + 1), 0.117, j === 0 || j === ribs ? enamel : '#94a1a4');
  }
  for (const [x, y, z] of lights) {
    const housing = env.box([1.32, 0.1, 0.24], steel, [x, y + 0.075, z]);
    housing.rotation.set(0, yaw, slope, 'YXZ');
    housing.material = frame;
    const lamp = env.box([1.17, 0.068, 0.175], enamel, [x, y, z]);
    lamp.rotation.set(0, yaw, slope, 'YXZ');
    lamp.material = tube;
    lamp.castShadow = false;
  }

  for (const [p, q, r, s] of rails) {
    const from = between(p, s, 0.5),
      to = between(q, r, 0.5);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]),
      delta = top(...to) - top(...from);
    const angle = Math.atan2(from[1] - to[1], to[0] - from[0]);
    const [mx, mz] = between(from, to, 0.5);
    const rail = (offset: number, h: number, w: number, color: string) => {
      const mesh = env.box([Math.hypot(len, delta), h, w], color, [mx, top(mx, mz) + offset, mz]);
      mesh.rotation.set(0, angle, Math.atan2(delta, len), 'YXZ');
      if (color === enamel) mesh.material = girder;
      if (color === steel) mesh.material = frame;
    };
    rail(-0.22, 0.48, 0.155, enamel);
    rail(-0.43, 0.08, 0.22, steel);
    rail(0.105, 0.21, 0.14, enamel);
    if (stairs) {
      rail(0.36, 0.054, 0.074, steel);
      rail(0.66, 0.054, 0.074, steel);
      rail(0.91, 0.065, 0.094, grip);
      const n = Math.ceil(len / 1.25);
      for (let i = 0; i <= n; i++) {
        const [x, z] = between(from, to, i / n);
        env.box([0.072, 0.9, 0.072], steel, [x, top(x, z) + 0.62, z]).rotation.y = angle;
      }
    } else {
      rail(0.48, 0.64, 0.12, enamel);
      rail(0.96, 0.052, 0.076, steel);
    }
    rail(1.065, 0.085, 0.142, steel);
    if (stairs || len < 30) continue;
    const center = between(a, c, 0.5);
    const out =
      angle +
      ((mx - center[0]) * Math.sin(angle) + (mz - center[1]) * Math.cos(angle) < 0 ? Math.PI : 0);
    const panel = (height: number, depth: number, along = 0): Vertex => [
      mx + depth * Math.sin(out) + along * Math.cos(out),
      top(mx, mz) + height,
      mz + depth * Math.cos(out) - along * Math.sin(out),
    ];
    // Riveted splice plates and hanging planters along the outer girder.
    const bays = Math.ceil(len / 3.6);
    for (let j = 1; j < bays; j++) {
      const u = len * (j / bays - 0.5);
      if (Math.abs(u) < 4.6 && mz > 320 && mz < 350) continue;
      env.box([0.22, 1.2, 0.04], '#b7a387', panel(0.18, 0.094, u)).rotation.y = out;
      for (const h of [-0.3, 0.07, 0.45, 0.68])
        env.box([0.12, 0.04, 0.04], steel, panel(h, 0.13, u)).rotation.y = out;
      const pot = env.mesh(
        new THREE.CylinderGeometry(0.225, 0.14, 0.23, 10),
        '#287568',
        panel(0.86, 0.24, u),
      );
      pot.rotation.y = out;
      for (const side of [-1, 0, 1]) {
        const tuft = env.mesh(
          new THREE.IcosahedronGeometry(0.16, 0),
          side ? '#526d35' : '#789447',
          panel(1.06, 0.23, u + 0.13 * side),
        );
        tuft.scale.set(0.82, side ? 0.96 : 1.58, 0.83);
        tuft.rotation.set(0, out, -side * 0.57, 'YXZ');
      }
    }
    if (mz > 320 && mz < 350) {
      env.box([8.4, 1.18, 0.095], '#162f50', panel(0.36, 0.118)).rotation.y = out;
      env.box([8.43, 0.071, 0.112], '#dca943', panel(-0.194, 0.12)).rotation.y = out;
      lettering(
        'Ateneo  •  Gate 2.5',
        7.7,
        1,
        panel(0.39, 0.178),
        out,
        draw,
        true,
        undefined,
        true,
      );
    }
  }
}
