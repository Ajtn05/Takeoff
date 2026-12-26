import * as THREE from 'three';
import { GESU_FRONT, STATUE_OFFSET } from '../maps/landmarks';
import { lampLens } from './night-lighting';
import { sacredHeart } from './sacred-heart';
import { type BuildingPart, type Vertex } from '../maps/landmarks';
import type { DrawMesh } from './campus-buildings';
import { beam, elevation, mix, triangleMesh } from './architectural-detail';

const white = '#f4f4ef',
  glass = '#365c70';

export function churchDetail(part: BuildingPart, base: number, draw: DrawMesh) {
  const line = (a: Vertex, b: Vertex, width: number, color = white) =>
    beam(draw, base, a, b, width, color);
  if (part.kind === 'cupola') {
    for (const [sill, end, peak] of part.roof.slice(0, 2)) {
      line(end, peak, 0.21);
      line(sill, peak, 0.18);
      for (let i = 1; i < 10; i++) line(mix(sill, end, i / 10), mix(peak, end, i / 10), 0.09);
      for (let i = 1; i < 4; i++) line(mix(sill, peak, i / 4), mix(end, peak, i / 4), 0.09);
    }
    return;
  }
  const edge = part.edge!;
  const { panel, span } = elevation(part.points[1], part.points[2], base, draw);
  const h = edge[1][1];
  panel(0, h / 2, span, h, 0, glass, 0.035);
  for (let j = 0; j <= 32; j++) panel(span * (j / 32 - 0.5), h / 2, 0.095, h, 0.12, white);
  for (const y of [0.16, 3.3, h - 0.14]) panel(0, y, span, 0.17, 0.21, white);
  // Recessed entrance doors and fanlights between the white concrete fins.
  for (let i = -3; i < 3; i++) {
    const x = i * 6 + 3;
    if (Math.abs(x) > 10) {
      // Small glazed notice cases between the doors and the outer fins.
      panel(x, 1.62, 5.98, 3.24, 0.16, '#e0ddd3', 0.158);
      panel(x, 1.64, 2.36, 1.26, 0.1, '#56544a', 0.286);
      panel(x, 1.64, 2.21, 1.12, 0.08, '#ab976d', 0.354);
      for (let j = -2; j <= 2; j++)
        panel(x + j * 0.39, 1.67, 0.34, 0.48, 0.02, j % 3 ? '#ede2c8' : '#a2bfc5', 0.41);
      panel(x, 0.22, 5.98, 0.38, 0.24, '#888477', 0.22);
      continue;
    }
    panel(x, 1.57, 4.69, 3.12, 0.08, '#313e40', 0.118);
    for (const side of [-1, 1]) {
      panel(x + side * 1.14, 1.56, 2.17, 2.89, 0.08, '#243e4d', 0.181);
      panel(x + side * 0.18, 1.18, 0.055, 0.7, 0.11, '#dec595', 0.27);
      panel(x + side * 2.43, 1.62, 0.23, 3.24, 0.42, white, 0.24);
    }
    panel(x, 3.24, 5.69, 0.13, 0.48, '#807d72', 0.24);
    panel(x, 2.93, 4.56, 0.118, 0.12, '#9c9a8c', 0.23);
    panel(x, 1.1, 4.29, 0.076, 0.12, '#c2c3ab', 0.236);
  }
  panel(0, 3.38, span, 0.2, 0.74, '#d7d3c7', 0.35);
  panel(0, 3.22, span, 0.104, 0.63, '#656458', 0.31);
  // The entry skylight lies in the field-facing roof plane. Its ends
  // converge at precisely the same slope as the edges of the cutaway.
  const [, , sill] = part.roof[0];
  const skylight = (side: number, t: number) => mix(edge[side < 0 ? 1 : 2], sill, t);
  const glazing = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    draw(
      triangleMesh([
        [a, b, c],
        [c, b, d],
      ]),
      glass,
      [0, base + 0.055, 0],
    );
  };
  const strip = (t: number, u: number) => mix(skylight(-1, t), skylight(1, t), u);
  glazing(strip(0.02, 0), strip(0.02, 1), strip(0.14, 0), strip(0.14, 1));
  for (let i = 0; i <= 16; i++) line(strip(0.02, i / 16), strip(0.14, i / 16), 0.14);
  line(edge[1], edge[2], 0.38);
  // Weathered standing seams on the triangular front panels.
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const a = mix(edge[0], sill, t),
      b = mix(edge[3], sill, t);
    // The wide section is flush with the canopy only above its opening.
    if (t > 0.31) line(a, b, 0.046, '#adafa7');
    const x = (i / 12) * 2 - 1;
    if (Math.abs(x) < 0.08) continue;
    const start = skylight(x < 0 ? -1 : 1, 0.15);
    const e = mix(strip(0.15, 0.5), start, Math.abs(x));
    line(e, sill, 0.042, '#b4b6ae');
  }
  // Six banks of horizontal louvers in each sloping side wall. Both
  // sides meet the lower corners of the glazed lantern.
  const [, left, right] = part.roof[1];
  for (const [corner, end, high] of [
    [edge[0], edge[5], left],
    [edge[3], edge[4], right],
  ]) {
    line(corner, high, 0.14);
    const point = (t: number, s: number) => mix(mix(corner, end, t), high, s);
    for (let j = 0; j < 6; j++) {
      const start = 0.14 + j * 0.127,
        stop = start + 0.109;
      const bottom = j < 2 ? 0.17 : 0.3;
      glazing(point(start, bottom), point(stop, bottom), point(start, 0.76), point(stop, 0.76));
      for (let r = 0; r <= 13; r++) {
        const v = bottom + ((0.76 - bottom) * r) / 13;
        line(point(start, v), point(stop, v), 0.15);
      }
      if (j >= 2)
        glazing(point(start, 0.015), point(stop, 0.015), point(start, 0.185), point(stop, 0.185));
    }
  }
}

// The statue and two pairs of plaza lamps stand on the entrance axis.
// Keep a narrow approach open between the pedestal and the sloping fins.
export function churchPlaza(base: number, draw: DrawMesh, parent: THREE.Object3D) {
  const { yaw, vertex } = GESU_FRONT;
  const at = (x: number, y: number, z: number) => vertex(x, base + y, -z);
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) => {
    const mesh = draw(new THREE.BoxGeometry(w, h, d), color, at(x, y, z));
    mesh.rotation.y = yaw;
    return mesh;
  };
  const stone = '#6f695f',
    trim = '#999589',
    dark = '#383f43';
  const z = STATUE_OFFSET;
  block(0, 0.145, z, 1.6, 0.2, 1.6, stone);
  const pedestal = new THREE.CylinderGeometry(
    0.56 * Math.SQRT2,
    0.73 * Math.SQRT2,
    1.86,
    4,
    1,
    false,
    Math.PI / 4,
  );
  const uv = pedestal.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12, uv.getY(i) * 3.6);
  draw(pedestal, stone, at(0, 1.16, z)).rotation.y = yaw;
  block(0, 2.12, z, 1.17, 0.13, 1.17, trim);
  block(0, 2.21, z, 1.055, 0.085, 1.055, stone);
  const figure = sacredHeart();
  figure.position.set(...at(0, 2.24, z));
  figure.rotation.y = yaw;
  parent.add(figure);
  const face = z + 0.623;
  const shaft = block(0, 1.17, z + 0.671, 0.197, 1.84, 0.05, trim);
  shaft.rotation.order = 'YXZ';
  shaft.rotation.x = -0.091;
  block(0, 1.62, face, 0.93, 0.144, 0.071, trim);
  const disc = (r: number, delta: number, color: string) => {
    const plaque = new THREE.CylinderGeometry(r, r, 0.043, 32).rotateX(Math.PI / 2);
    draw(plaque, color, at(0, 1.62, face + delta)).rotation.y = yaw;
  };
  disc(0.321, 0.06, dark);
  disc(0.304, 0.085, '#858375');
  if (typeof document !== 'undefined') {
    const plaque = inscription();
    plaque.position.set(...at(0, 1.62, face + 0.112));
    plaque.rotation.y = yaw;
    parent.add(plaque);
  }
  // Dark stone paving with pale, radiating inlaid lines.
  block(0, 0.071, 2.15, 47.8, 0.012, 13.42, '#6f695f');
  for (let i = -11; i <= 11; i++) block(i * 2, 0.078, 2.15, 0.021, 0.002, 13.42, '#554e47');
  for (let j = -3; j <= 3; j++) block(0, 0.078, 2.15 + 2 * j, 47.8, 0.002, 0.021, '#554e47');
  for (let i = -4; i <= 4; i++) {
    const angle = (i * Math.PI) / 8;
    const len = Math.min(17, 5 / Math.max(0.05, Math.abs(Math.cos(angle))));
    const inlay = block(0, 0.082, z - 1.73, 0.12, 0.012, len * 2, '#c5bca5');
    inlay.rotation.y += angle;
  }
  for (const s of [-1, 1]) {
    for (const d of [0.65, 7.35]) {
      const x = s * (d > 1 ? 12 : 18);
      block(x, 0.29, d, 0.36, 0.44, 0.36, stone);
      block(x, 1.81, d, 0.205, 3.22, 0.195, dark);
      lampLens(block(x, 2.45, d + 0.104, 0.118, 1.72, 0.025, '#e1d9be'), '#ffda93');
      block(x, 3.43, d, 0.24, 0.099, 0.22, dark);
    }
  }
}

// An identifying medallion for the simulation. The actual dedication is
// too small to transcribe from the exterior views of the church.
function inscription() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const metal = ctx.createLinearGradient(0, 0, 42, 256);
  metal.addColorStop(0, '#a8997c');
  metal.addColorStop(0.47, '#726754');
  metal.addColorStop(1, '#454137');
  ctx.fillStyle = metal;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#d6bc89';
  ctx.lineWidth = 2.4;
  for (const r of [116, 121]) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e6cf9f';
  ctx.fillRect(126, 33, 4, 36);
  ctx.fillRect(116, 42, 24, 4);
  ctx.shadowColor = '#171813';
  ctx.shadowOffsetY = 2;
  ctx.font = 'bold 20px serif';
  ctx.fillText('SACRED HEART', 128, 99);
  ctx.fillText('OF JESUS', 128, 124);
  ctx.fillRect(77, 141, 102, 1.6);
  ctx.font = 'bold 15px serif';
  ctx.fillText('ANASTACIO T. CAEDO', 128, 172, 177);
  ctx.fillText('1951', 128, 195);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 48),
    new THREE.MeshStandardMaterial({ map, roughness: 0.43, metalness: 0.35 }),
  );
  mesh.receiveShadow = mesh.userData.ownedMaterial = mesh.userData.ownedTexture = true;
  return mesh;
}
