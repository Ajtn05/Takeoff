import { ShapeUtils, Vector2 } from 'three';
import type { MapPoint } from '../flight/simulation';
import {
  facadeFrame,
  rectangle,
  type BuildingPart,
  type Facade,
  type Vertex,
} from './building-geometry';

export const ivory = '#eee9dc',
  brick = '#ad5844',
  red = '#a4434b',
  concrete = '#aaa89e';

export function block(
  points: MapPoint[],
  kind: Facade,
  floors: number,
  wallHeight: number,
  color = ivory,
  roofColor = red,
  sign?: BuildingPart['sign'],
): BuildingPart {
  return { points, kind, floors, wallHeight, height: wallHeight, color, roofColor, roof: [], sign };
}

export function longestWall(points: MapPoint[]) {
  let longest = 0,
    index = 0;
  points.forEach(([x, z], i) => {
    const [u, v] = points[(i + 1) % points.length];
    const length = Math.hypot(u - x, v - z);
    if (length > longest) {
      longest = length;
      index = i;
    }
  });
  return index;
}

// OSM ways run in both directions. Look at the wall from outside, keeping
// positive depths inside the footprint and signs reading left to right.
export function frontFrame(points: MapPoint[], edge: number) {
  const area = points.reduce((sum, [x, z], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + x * v - z * u;
  }, 0);
  const a = points[edge],
    b = points[(edge + 1) % points.length];
  return area < 0 ? facadeFrame(a, b) : facadeFrame(b, a);
}

export function post(point: MapPoint, height: number, width: number, color: string, yaw = 0) {
  const [x, z] = point;
  const frame = facadeFrame(
    [x - Math.cos(yaw), z + Math.sin(yaw)],
    [x + Math.cos(yaw), z - Math.sin(yaw)],
  );
  return block(rectangle(frame, 0, 0, width, width), 'column', 1, height, color, color);
}

export function portico(
  part: BuildingPart,
  width: number,
  depth: number,
  top: number,
  offset = 0,
  supports = 2,
  color = ivory,
) {
  const frame = frontFrame(part.points, part.sign![0]);
  const cover = block(
    rectangle(frame, offset, -depth / 2, width, depth),
    'canopy',
    1,
    top,
    ivory,
    concrete,
  );
  cover.underside = top - 0.68;
  if (part.kind !== 'library') cover.sign = [0, part.sign![1]];
  const parts = [cover];
  for (let i = 0; i < supports; i++) {
    const u = offset + (i / (supports - 1) - 0.5) * (width - 1.25);
    parts.push(post(frame.point(u, 0.75 - depth), cover.underside, 0.51, color, frame.yaw));
  }
  return parts;
}

// A folded roof over an irregular plan. Clip the plan triangles at every
// ridge/valley, keeping the jogs in the mapped eaves and the end gables.
// The curved arts shells use closer stations along the same cross section.
export function foldedRoof(
  part: BuildingPart,
  rise: number,
  edge = longestWall(part.points),
  bays = 1,
  curved = false,
) {
  const { points, wallHeight } = part,
    frame = frontFrame(points, edge);
  const depths = points.map((p) => frame.local(...p)[1]);
  const low = Math.min(...depths),
    span = Math.max(...depths) - low;
  const steps = curved ? 10 : 2;
  const station = (p: MapPoint) => ((frame.local(...p)[1] - low) / span) * bays * steps;
  function vertex(p: MapPoint): Vertex {
    const u = Math.abs(((station(p) / steps) % 1) - 0.5) * 2;
    const h = curved ? 1 - u * u : 1 - u;
    return [p[0], wallHeight + rise * h, p[1]];
  }
  const between = (p: MapPoint, q: MapPoint, s: number): MapPoint => {
    const t = (s - station(p)) / (station(q) - station(p));
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  const edgePoints: Vertex[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length],
      a = station(p),
      b = station(q);
    edgePoints.push(vertex(p));
    const sign = b > a ? 1 : -1;
    for (let j = 1; j < steps * bays; j++) {
      const s = sign > 0 ? j : steps * bays - j;
      if ((s - a) * sign > 1e-6 && (b - s) * sign > 1e-6) edgePoints.push(vertex(between(p, q, s)));
    }
  });
  const clip = (poly: MapPoint[], s: number, side: number) => {
    const out: MapPoint[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const a = side * (station(p) - s),
        b = side * (station(q) - s);
      if (a >= 0) out.push(p);
      if (a * b < 0) out.push(between(p, q, s));
    });
    return out;
  };
  for (const face of ShapeUtils.triangulateShape(
    points.map((p) => new Vector2(...p)),
    [],
  )) {
    const tri = face.map((i) => points[i]);
    for (let s = 0; s < steps * bays; s++) {
      const poly = clip(clip(tri, s, 1), s + 1, -1);
      for (let j = 2; j < poly.length; j++) {
        const [a, b, c] = [poly[0], poly[j - 1], poly[j]];
        if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) > 1e-7)
          part.roof.push([vertex(a), vertex(b), vertex(c)]);
      }
    }
  }
  part.edge = edgePoints;
  part.height += rise;
  return part;
}
