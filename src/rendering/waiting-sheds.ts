import * as THREE from 'three';
import { lettering } from './campus-facades';
import { campusRoadWidth, isWalk } from '../maps/campus-roads';
import { terrainSurface } from './terrain';
import type { TrainingEnvironment } from './training-environment';
import type { WaitingShed } from '../maps/waiting-sheds';

const blue = '#164474',
  ivory = '#eee9dc',
  steel = '#52616b',
  wood = '#925d39';

function buildWaitingShed(env: TrainingEnvironment, s: WaitingShed) {
  const { frame, width: w, depth: d, eave: h, base, rise, existing } = s;
  const { vertex, yaw } = frame;
  const at = (x: number, y: number, z: number) => vertex(x, y + base, -z);
  const box = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: string,
    tilt = 0,
  ) => {
    const m = env.box([width, height, depth], color, at(x, y, z));
    m.rotation.set(tilt, yaw, 0, 'YXZ');
    return m;
  };
  const face = d / 2;
  const { apron, steps, floor, signHeight, signWidth, boardX } = s;
  for (const [i, step] of steps.entries()) {
    const y = step.top - base;
    const h = step.top - floor;
    box(0, y - h / 2, -step.z, w - 0.08, h, step.depth, i ? '#898981' : '#aaa89e');
    // Highlight each tread at the downhill end of the waiting area.
    box(
      0,
      y + 0.005,
      -step.z + step.depth / 2 - 0.071,
      w - 0.1,
      0.011,
      i ? 0.045 : 0.088,
      '#e2b352',
    );
    for (const x of [-1, 0, 1])
      box(x * w * 0.25, y + 0.004, -step.z, 0.018, 0.006, step.depth - 0.01, '#7f7c75');
  }
  if (apron) {
    const mesh = env.mesh(terrainSurface(apron, env.map, 0.058), '#c9c2b1', [0, 0, 0]);
    mesh.castShadow = false;
    mesh.userData.ground = true;
  }
  if (!existing) {
    const tilt = Math.atan2(rise, face);
    const slope = Math.hypot(rise, face);
    for (const sign of [-1, 1]) {
      box(0, h + rise / 2 - 0.08, (sign * face) / 2, w, 0.16, slope, '#924449', sign * tilt);
      for (let i = 0; i <= Math.round(w / 0.53); i++) {
        const x = w * (i / Math.round(w / 0.53) - 0.5);
        box(
          x,
          h + rise / 2 + 0.025,
          (sign * face) / 2,
          0.034,
          0.061,
          slope,
          '#773e42',
          sign * tilt,
        );
      }
      box(0, h - 0.145, sign * (face - 0.04), w + 0.04, 0.235, 0.126, ivory);
      box(0, h - 0.18, sign * (face - 0.27), w - 0.51, 0.18, 0.16, steel);
      for (const side of [-1, 1]) {
        const u = side * (w / 2 - 0.37),
          z = sign * (face - 0.36);
        box(u, h / 2, z, 0.17, h, 0.17, ivory);
        box(u, 0.345, z, 0.29, 0.66, 0.29, blue);
        box(u, 0.687, z, 0.256, 0.045, 0.256, '#dda64a');
        box(u, h - 0.47, z - sign * 0.29, 0.12, 0.095, 0.91, steel, sign * 0.78);
        box(u, h + rise / 2 - 0.215, (sign * face) / 2, 0.12, 0.13, slope, ivory, sign * tilt);
      }
    }
    box(0, h + rise, 0, w + 0.06, 0.136, 0.18, '#773e42');
  }
  // Exposed ties, pendant tube lights and gutter downpipes.
  for (const side of [-1, 1]) {
    box(side * (w / 2 - 0.37), h - 0.27, 0, 0.13, 0.12, d - 0.53, steel);
    box(side * (w / 2 - 0.22), h / 2, -face + 0.18, 0.084, h, 0.1, steel);
    box(side * w * 0.24, h - 0.18, 0, 1.24, 0.18, 0.14, steel);
    box(side * w * 0.24, h - 0.276, 0, 1.17, 0.084, 0.1, '#f6f3df');
  }
  // A full-width open aisle in front of two independent slatted benches.
  for (const x of s.seats) {
    const z = -s.benchDepth,
      l = s.benchWidth;
    for (const side of [-1, 1]) {
      const u = x + side * l * 0.36;
      box(u, 0.063, z, 0.21, 0.053, 0.48, steel);
      box(u, 0.25, z, 0.092, 0.44, 0.39, steel);
      box(u, 0.652, z - 0.24, 0.078, 0.68, 0.068, steel, -0.13);
      box(u, 0.4, z, 0.096, 0.086, 0.56, steel);
    }
    for (let j = 0; j < 5; j++) box(x, 0.476, z - 0.21 + 0.102 * j, l, 0.065, 0.088, wood);
    for (let j = 0; j < 3; j++)
      box(x, 0.68 + j * 0.117, z - 0.216 - j * 0.015, l, 0.092, 0.06, wood, -0.13);
  }
  for (const side of [-1, 1]) {
    box(boardX + side * 0.46, h / 2, -face + 0.28, 0.065, h - 0.05, 0.065, steel);
    box(0, 1.06 + side * 0.13, -face + 0.23, w - 0.56, 0.055, 0.063, steel);
  }
  box(boardX, 1.82, -face + 0.34, 1.11, 1.21, 0.14, steel);
  for (const side of [-1, 1])
    box(side * signWidth * 0.38, h - 0.24, face - 0.105, 0.06, 0.48, 0.084, steel);
  box(0, signHeight, face - 0.105, signWidth, 0.52, 0.14, blue);
  box(0, signHeight - 0.24, face - 0.025, signWidth, 0.042, 0.023, '#f1b548');
  lettering(
    existing ? 'Waiting Shed  ·  Parade Loop' : 'E-Jeep  /  ' + s.name,
    signWidth - 0.18,
    0.45,
    at(0, signHeight, face - 0.023),
    yaw,
    (g, c, p) => env.mesh(g, c, p),
    true,
  );
  return (x: number, y: number) => at(boardX + x, 1.82 + y, -face + 0.415);
}

// A north-up map for each waiting area. Use the actual paths and nearby
// buildings from the simulation, with all the boards sharing one draw.
export function buildWaitingSheds(env: TrainingEnvironment) {
  const shelters = env.map.fixtures!.shelters;
  const canvas = document.createElement('canvas');
  const cell = 384,
    cols = 4,
    rows = Math.ceil(shelters.length / cols);
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (const [i, stop] of shelters.entries()) {
    const at = buildWaitingShed(env, stop);
    const col = i % cols,
      row = Math.floor(i / cols);
    const [x, z] = stop.frame.point(0, 0);
    ctx.save();
    ctx.translate(col * cell, row * cell);
    ctx.fillStyle = '#faf7eb';
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillStyle = blue;
    ctx.fillRect(0, 0, cell, 72);
    ctx.fillStyle = '#ffd264';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('ATENEO DE MANILA   /   CAMPUS MAP', 16, 23);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 29px sans-serif';
    ctx.fillText(stop.name.toUpperCase(), 15, 55, cell - 30);
    ctx.save();
    ctx.beginPath();
    ctx.rect(12, 83, 360, 184);
    ctx.clip();
    ctx.fillStyle = '#c2d6b6';
    ctx.fillRect(12, 83, 360, 184);
    ctx.translate(192 - x, 175 - z);
    const features = env.map.data!.features;
    for (const f of features) {
      if (
        f.kind === 'green' ||
        !f.points.some(([u, v]) => Math.abs(u - x) < 230 && Math.abs(v - z) < 165)
      )
        continue;
      ctx.beginPath();
      for (const [u, v] of f.points) ctx.lineTo(u, v);
      if (f.kind === 'road' && !f.area) {
        ctx.lineWidth = Math.max(1.9, campusRoadWidth(f));
        ctx.strokeStyle = isWalk(f) ? '#eee5cf' : '#fffcf8';
        ctx.stroke();
      } else {
        ctx.fillStyle =
          f.kind === 'building' ? '#73899a' : f.kind === 'pitch' ? '#72ac82' : '#ddd9c8';
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.fillStyle = blue;
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('↑ N', 333, 105);
    const dot = (u: number, v: number, r: number, color: string) => {
      ctx.beginPath();
      ctx.arc(u, v, r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    };
    dot(192, 175, 11, '#fffcf8');
    dot(192, 175, 8, '#d24f38');
    const nearest = env.map.spots
      .map(({ target, name }) => ({ name, d: Math.hypot(target[0] - x, target[2] - z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = blue;
    ctx.fillText('NEARBY LANDMARKS', 17, 292);
    ctx.font = '15px sans-serif';
    nearest.forEach(({ name, d }, k) => {
      const y = 315 + k * 23;
      dot(23, y - 5, 5, '#228477');
      ctx.fillStyle = '#223c4b';
      ctx.fillText(name, 38, y, 241);
      ctx.fillText('~ ' + Math.round(d / 10) * 10 + ' m', 292, y);
    });
    ctx.restore();
    const j = positions.length / 3;
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      positions.push(...at((a - 0.5) * 1.035, (b - 0.5) * 1.13));
      uv.push((col + 0.005 + 0.99 * a) / cols, 1 - (row + 0.995 - 0.99 * b) / rows);
    }
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const boards = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map }));
  boards.receiveShadow = boards.userData.ownedTexture = boards.userData.ownedMaterial = true;
  env.group.add(boards);
}
