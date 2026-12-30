import type { MapPoint, Obstacle } from '../flight/simulation';

export type Facade =
  | 'gesu'
  | 'cupola'
  | 'buttress'
  | 'cross'
  | 'belfry'
  | 'library'
  | 'oldLibrary'
  | 'ricci'
  | 'gym'
  | 'ramp'
  | 'canopy'
  | 'observatory'
  | 'science'
  | 'stair'
  | 'delaCosta'
  | 'leong'
  | 'som'
  | 'residence'
  | 'column'
  | 'dormStair'
  | 'dormLink'
  | 'basin'
  | 'planter'
  | 'quad'
  | 'xavier'
  | 'faura'
  | 'gallery'
  | 'mvp'
  | 'laboratory'
  | 'pavilion'
  | 'arts'
  | 'innovation'
  | 'social'
  | 'faber'
  | 'court'
  | 'pool'
  | 'theater'
  | 'sports'
  | 'chapel'
  | 'school'
  | 'grade'
  | 'institute'
  | 'service'
  | 'dome'
  | 'crown';

export type Vertex = [number, number, number];
export type RoofFace = [Vertex, Vertex, Vertex];
export interface BuildingPart {
  kind: Facade;
  points: MapPoint[];
  floors: number;
  wallHeight: number;
  height: number;
  color: string;
  roofColor: string;
  roof: RoofFace[];
  /** Ordered eaves for walls with a varying upper edge. */
  edge?: Vertex[];
  sign?: [edge: number, name: string];
  solar?: boolean;
  underside?: number;
  /** A thin sloping roof with the underside following the roof triangles. */
  thickness?: number;
}

export function solid(footprint: MapPoint[], bottom: number, top: number, name: string): Obstacle {
  const xs = footprint.map((p) => p[0]),
    zs = footprint.map((p) => p[1]);
  return {
    name,
    footprint,
    min: [Math.min(...xs), bottom, Math.min(...zs)],
    max: [Math.max(...xs), top, Math.max(...zs)],
  };
}

export function footprintCenter(points: MapPoint[]): MapPoint {
  return [
    points.reduce((sum, p) => sum + p[0], 0) / points.length,
    points.reduce((sum, p) => sum + p[1], 0) / points.length,
  ];
}

// Each eave vertex joins one ridge node. A change of node across an edge
// makes a trapezoid. This also works for the returning wings around the courts.
export function pitched(
  part: BuildingPart,
  rise: number,
  ridge: MapPoint[],
  joins: number[],
): BuildingPart {
  const { points, wallHeight } = part;
  const height = wallHeight + rise;
  const eaves: Vertex[] = points.map(([x, z]) => [x, wallHeight, z]);
  const peaks: Vertex[] = ridge.map(([x, z]) => [x, height, z]);
  const roof: RoofFace[] = [];
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const a = peaks[joins[i]],
      b = peaks[joins[j]];
    roof.push([eaves[i], eaves[j], a]);
    if (a !== b) roof.push([a, eaves[j], b]);
  }
  return { ...part, height, roof };
}

// The mesh and the flight surface use the same triangles, including the hip ends.
export function roofHeight(
  part: Pick<BuildingPart, 'roof' | 'wallHeight' | 'height'>,
  x: number,
  z: number,
): number {
  if (!part.roof.length) return part.height;
  for (const [a, b, c] of part.roof) {
    const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(det) < 1e-8) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6)
      return a[1] * u + b[1] * v + c[1] * (1 - u - v);
  }
  return part.wallHeight;
}

// Offsets in metres to the right and into a building, looking at its entrance.
export function facadeFrame(left: MapPoint, right: MapPoint) {
  const [cx, cz] = footprintCenter([left, right]);
  const span = Math.hypot(right[0] - left[0], right[1] - left[1]);
  const ux = (right[0] - left[0]) / span,
    uz = (right[1] - left[1]) / span;
  const point = (u: number, depth: number): MapPoint => [
    cx + ux * u + uz * depth,
    cz + uz * u - ux * depth,
  ];
  const vertex = (u: number, y: number, depth: number): Vertex => {
    const [x, z] = point(u, depth);
    return [x, y, z];
  };
  const local = (x: number, z: number): MapPoint => [
    (x - cx) * ux + (z - cz) * uz,
    (x - cx) * uz - (z - cz) * ux,
  ];
  return { span, point, vertex, local, yaw: Math.atan2(-uz, ux) };
}

export function rectangle(
  frame: ReturnType<typeof facadeFrame>,
  u: number,
  depth: number,
  w: number,
  d: number,
) {
  const { point } = frame;
  return [
    point(u - w / 2, depth - d / 2),
    point(u + w / 2, depth - d / 2),
    point(u + w / 2, depth + d / 2),
    point(u - w / 2, depth + d / 2),
  ];
}

export type Member = { a: Vertex; b: Vertex; radius: number };
// Clip a sloping member to the height swept by the rotors before finding
// its nearest horizontal point. The open space between the legs stays open.
export function touchesMember(
  { a, b, radius }: Member,
  x: number,
  y: number,
  z: number,
  r: number,
  hh: number,
) {
  const bottom = y - hh - radius,
    top = y + hh + radius;
  if (bottom > b[1] || top < a[1]) return false;
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const low = dy ? Math.max(0, (bottom - a[1]) / dy) : 0;
  const high = dy ? Math.min(1, (top - a[1]) / dy) : 1;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq
    ? Math.max(low, Math.min(high, ((x - a[0]) * dx + (z - a[2]) * dz) / lengthSq))
    : 0;
  return (x - a[0] - dx * t) ** 2 + (z - a[2] - dz * t) ** 2 < (r + radius) ** 2;
}
