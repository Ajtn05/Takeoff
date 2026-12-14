import * as THREE from 'three';
import { type BuildingPart, type Vertex } from '../maps/landmarks';
import { EAGLE } from '../maps/blue-eagle';
import type { DrawMesh } from './campus-buildings';
import { beam, elevation, mix } from './architectural-detail';

type Wall = ReturnType<typeof elevation>;
const white = '#f1f2ec',
  blue = '#214f89',
  dark = '#293c48',
  silver = '#b5bfc1';

function endWall(wall: Wall, arch: Vertex[], front: boolean) {
  const { panel, place, span } = wall;
  const half = span / 2;
  const u = (p: Vertex) => Math.hypot(p[0] - arch[0][0], p[2] - arch[0][2]) - half;
  // Follow the mesh exactly, including the dark blue arch fascia.
  for (let i = 2; i < arch.length - 1; i++) {
    const a = arch[i - 1],
      b = arch[i],
      dx = u(b) - u(a),
      dy = b[1] - a[1];
    panel(
      (u(a) + u(b)) / 2,
      (a[1] + b[1]) / 2 - 0.46,
      Math.hypot(dx, dy) + 0.09,
      0.94,
      0.42,
      blue,
    ).rotateZ(Math.atan2(dy, dx));
  }
  const height = (x: number) => {
    const i = arch.findIndex((p) => u(p) >= x);
    const a = arch[i - 1],
      b = arch[i];
    return a[1] + ((b[1] - a[1]) * (x - u(a))) / (u(b) - u(a));
  };
  for (const s of [-1, 1]) {
    // Deep sun-breaker grids occupy the shoulders of both end walls.
    for (let j = 0; j < 14; j++) {
      const x = 15.75 + j * 1.03;
      const top = height(x + 0.52) - 0.93;
      panel(s * x, (top + 6.8) / 2, 1.04, top - 6.8, 0, dark, 0.035);
      panel(s * (x - 0.51), (top + 6.55) / 2, 0.15, top - 6.25, 0.58, white);
      for (let y = 6.8; y < top; y += 2.35) panel(s * x, y, 1.04, 0.14, 0.59, white);
    }
    panel(s * 25.7, 4.18, 21.1, 0.88, 1.05, blue);
    panel(s * 25.7, 8.04, 21.1, 0.32, 0.3, blue);
    panel(s * 17.2, 5.59, 3.2, 2.85, 0, dark, 0.09);
  }
  if (!front) panel(0, 3.83, 31, 0.26, 2.05, blue);
  for (let j = -2; j <= 2; j++) {
    const x = j * 6;
    panel(x, 1.83, 5.5, 3.7, 0, front && !j ? white : dark, 0.04);
    panel(x - 2.96, 1.85, 0.56, 3.72, 0.38, blue);
    if (!front) {
      for (const y of [6.15, 10.15]) {
        panel(x, y, 4.28, 2.16, 0, dark, 0.07);
        for (let k = -2; k <= 2; k++) panel(x + k * 0.74, y, 0.08, 2.22, 0.14, white);
        panel(x, y + 0.51, 4.3, 0.09, 0.15, white);
      }
    }
  }
  panel(14.96, 1.85, 0.56, 3.72, 0.38, blue);
  if (!front) {
    panel(0, 7.85, 30.4, 0.22, 1.3, blue);
    panel(0, 14.7, 18, 0.87, 1.1, blue);
    return;
  }
  // Repeating ventilation slots in the white masonry screen.
  for (let j = 0; j < 17; j++) {
    const y = 4.89 + j,
      width = j < 14 ? 30 : j === 14 ? 25 : j === 15 ? 19 : 9;
    const geo = new THREE.PlaneGeometry(width, 0.135);
    const uv = geo.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * width);
    place(geo, '#869093', 0, y, 0.045);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = s * (6.3 + 2.05 * i);
      panel(x, 5.06, 1.17, 2.14, 0.92, silver);
      for (let j = 0; j < 11; j++) panel(x, 4.23 + j * 0.16, 1, 0.08, 0, dark, 0.93);
    }
    for (let i = 0; i <= 7; i++) panel(s * (4 + i * 1.45), 4.9, 0.052, 1.85, 0.052, silver, 1.89);
    panel(s * 9, 5.81, 10.5, 0.08, 0.08, silver, 1.89);
    place(new THREE.CircleGeometry(0.32, 12), dark, s * 6, 18.9, 0.08);
  }
  for (const { points, color, depth } of EAGLE.layers) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    place(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelSize: 0.035,
        bevelThickness: EAGLE.bevel,
        bevelSegments: 1,
      }),
      color,
      0,
      EAGLE.height,
      EAGLE.offset,
    );
  }
}

export function gymDetail(part: BuildingPart, base: number, draw: DrawMesh) {
  if (part.kind === 'ramp') {
    const [start, bend, end] = part.edge!;
    const rail = (a: Vertex, b: Vertex, y: number, width: number, color: string) => {
      const up = ([x, h, z]: Vertex): Vertex => [x, h + y, z];
      beam(draw, base, up(a), up(b), width, color);
    };
    for (const [a, b] of [
      [start, bend],
      [bend, end],
    ]) {
      rail(a, b, 0.13, 0.55, blue);
      rail(a, b, 0.87, 0.075, silver);
      const count = a === start ? 2 : 9;
      for (let j = 0; j <= count; j++) {
        const [x, y, z] = mix(a, b, j / count);
        beam(draw, base, [x, y, z], [x, y + 0.89, z], 0.065, silver);
      }
    }
    return;
  }
  const [a, d, c, b] = part.points;
  const edge = part.edge!,
    n = edge.length / 2;
  endWall(elevation(a, d, base, draw), edge.slice(0, n), true);
  endWall(elevation(c, b, base, draw), edge.slice(n), false);
  // Raised seams follow the curved zinc roof between the flat galleries.
  for (let j = 1; j < 15; j++) {
    const rib = (i: number) => mix(edge[i], edge[edge.length - i - 1], j / 15);
    for (let i = 2; i < n - 1; i++) beam(draw, base + 0.047, rib(i - 1), rib(i), 0.156, '#626c73');
  }
  for (const [left, right] of [
    [b, a],
    [d, c],
  ]) {
    const { panel, span, at } = elevation(left, right, base, draw);
    if (left === b) {
      // Curved steel brackets frame the north drop-off.
      for (const x of [-11, -5.5, 0, 5.5, 11]) {
        const bracket = (i: number) =>
          at(
            x,
            1.1 + 4 * Math.sin((i * Math.PI) / 16),
            0.45 + 7.5 * (1 - Math.cos((i * Math.PI) / 16)),
          );
        for (let i = 0; i < 8; i++) beam(draw, 0, bracket(i), bracket(i + 1), 0.22, silver);
      }
    }
    const bay = span / 15;
    panel(0, 7.99, span, 0.33, 0.53, blue);
    panel(0, 6.26, span, 2.54, 0, dark, 0.04);
    panel(0, 4.3, span, 0.9, 0.64, white);
    panel(0, 5.61, span, 0.08, 0.09, silver, 0.44);
    for (let i = 0; i <= 15; i++) {
      const x = (i - 7.5) * bay;
      panel(x, 6.17, 0.32, 3.45, 0.56, white);
      panel(x, 1.9, 0.74, 3.85, 0.56, white);
      if (i < 15) panel(x + bay / 2, 1.84, bay - 1.15, 3.7, 0, i < 3 ? silver : dark, 0.05);
    }
  }
}
