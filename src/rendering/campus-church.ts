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
