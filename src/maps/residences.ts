import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from './maps';
import {
  facadeFrame,
  footprintCenter,
  pitched,
  rectangle,
  type BuildingPart,
  type Vertex,
} from './building-geometry';
import { terrainHeight, type GroundSampler, type TerrainGrid } from './terrain';

export const CERVINI = 3812734,
  ELIAZO = 133805064,
  INTERNATIONAL = 1363092068;
export const NORTH = 11034659,
  SOUTH = 11034660,
  LOBBY = 795991876;
export const DORM_CIRCLE: MapPoint = [215.7, 48];
export const TOWER_STOREY = 3.15;
const ivory = '#eee9dc',
  rust = '#a65343',
  pale = '#d4d2c9';

// The coarse radar grid falls about 10 m through the towers. Set the entrance
// terrace at the mapped drive and let one lower level emerge on the hillside.
// Keep the older halls on their own terraces on either side of the footpath.
export function gradeResidences(grid: TerrainGrid) {
  const entry = terrainHeight(grid, ...DORM_CIRCLE);
  const cervini = terrainHeight(grid, 150, 75),
    eliazo = terrainHeight(grid, 146, 132);
  const field = terrainHeight(grid, 66, 92);
  grid.heights.forEach((_, i) => {
    const x = grid.minX + (i % grid.columns) * grid.step;
    const z = grid.minZ + Math.floor(i / grid.columns) * grid.step;
    if (x === 210 && z >= 120 && z <= 150) grid.heights[i] = eliazo - TOWER_STOREY;
    else if (x >= 210 && x <= 270 && z >= 30 && z <= (x > 240 ? 60 : 120)) {
      const drop = Math.max(0, (x - 240) / 30, (z - 60) / 45);
      grid.heights[i] = entry - TOWER_STOREY * drop;
    } else if (x >= 120 && x <= 180 && z >= 60 && z <= 90) grid.heights[i] = cervini;
    else if (x >= 120 && x <= 180 && z >= 120 && z <= 150) grid.heights[i] = eliazo;
    else if (x >= 30 && x <= 90 && z >= 60 && z <= 120) grid.heights[i] = field;
  });
}

export function buildingBase(feature: CampusFeature, ground: GroundSampler) {
  if (feature.id === ELIAZO || feature.id === CERVINI)
    return ground(...entrance(feature).point(0, 0));
  if (feature.id === NORTH || feature.id === SOUTH) return ground(...DORM_CIRCLE) - TOWER_STOREY;
  if (feature.id === LOBBY) return ground(...DORM_CIRCLE);
  // On the steeper eastern and southern slopes, expose a foundation on
  // the downhill side so the uphill wall still clears the ground.
  const center = ground(...footprintCenter(feature.points));
  if (feature.id === INTERNATIONAL) return center;
  return Math.max(center, ...feature.points.map((p) => ground(...p) - 0.85));
}

function block(
  points: MapPoint[],
  floors: number,
  height: number,
  roofColor: string,
  color = ivory,
  kind: BuildingPart['kind'] = 'residence',
  underside?: number,
): BuildingPart {
  return {
    kind,
    points,
    floors,
    height,
    wallHeight: height,
    color,
    roofColor,
    underside,
    roof: [],
  };
}

type Frame = ReturnType<typeof facadeFrame>;
// Join corresponding corners of the outer wall and the court. Each wing
// slopes down from a continuous ridge to *both* eaves. Extra exterior vertices
// preserve the jogs beside the stairwells without putting a lid on the court.
function courtyardWings(
  sides: MapPoint[][],
  court: MapPoint[],
  floors: number,
  wall: number,
  rise: number,
) {
  const ridge = sides.map(([a], i): Vertex => {
    const [x, z] = footprintCenter([a, court[i]]);
    return [x, wall + rise, z];
  });
  return sides.map((side, i) => {
    const j = (i + 1) % 4;
    const outer = [...side, sides[j][0]];
    const part = block([...outer, court[j], court[i]], floors, wall, rust);
    const [a, b] = [ridge[i], ridge[j]];
    const eave = ([x, z]: MapPoint): Vertex => [x, wall, z];
    const l = eave(court[i]),
      r = eave(court[j]);
    part.height += rise;
    part.roof.push([a, b, l], [l, b, r]);
    const mid: Vertex = [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2];
    part.roof.push([eave(outer[0]), a, mid], [eave(outer.at(-1)!), b, mid]);
    for (let k = 1; k < outer.length; k++)
      part.roof.push([eave(outer[k - 1]), eave(outer[k]), mid]);
    return part;
  });
}

export function entrance(feature: CampusFeature) {
  const p = feature.points;
  if (feature.id === LOBBY) return facadeFrame(p[0], p[4]);
  if (feature.id === ELIAZO) return facadeFrame(p[0], p[1]);
  const west = facadeFrame(p[2], p[3]);
  // The canopy is at the north end of the long west wall, beside the screen.
  return facadeFrame(p[2], west.point(14 - west.span / 2, 0));
}

// Low sloping access ramp beside the shared entrance.
function accessRamp(f: Frame): BuildingPart {
  const start = -11.76,
    end = -3.6;
  const edge = [
    f.vertex(start, 0.13, -3.06),
    f.vertex(end, 0.8, -3.06),
    f.vertex(end, 0.8, -1.24),
    f.vertex(start, 0.13, -1.24),
  ];
  return {
    ...block(
      edge.map(([x, , z]) => [x, z]),
      1,
      0.8,
      '#c7bdae',
      ivory,
      'ramp',
    ),
    edge,
    wallHeight: 0.13,
    roof: [
      [edge[0], edge[1], edge[2]],
      [edge[2], edge[3], edge[0]],
    ],
  };
}

function basin() {
  const ring = (r: number) =>
    Array.from({ length: 32 }, (_, i): MapPoint => [
      DORM_CIRCLE[0] + r * Math.cos((i * Math.PI) / 16),
      DORM_CIRCLE[1] + r * Math.sin((i * Math.PI) / 16),
    ]);
  return [
    block(ring(2.52), 1, 0.29, '#578341', '#b7ad98', 'basin'),
    block(ring(1.98), 1, 0.46, '#434847', '#434847', 'basin'),
  ];
}

function planter(frame: Frame, u: number, offset: number, width: number) {
  return block(rectangle(frame, u, -offset, width, 0.96), 1, 0.46, '#416f3a', '#a8977e', 'planter');
}

function portico(feature: CampusFeature) {
  const f = entrance(feature);
  const lobby = feature.id === LOBBY,
    eliazo = feature.id === ELIAZO;
  const w = lobby ? 12.6 : eliazo ? 10.6 : 10.2;
  const d = lobby ? 6.8 : 7.5;
  const clearance = lobby ? 4.05 : 3.55;
  const top = clearance + (lobby ? 0.48 : 0.25);
  const slab = block(
    rectangle(f, 0, (1 - d) / 2, w, d + 1),
    1,
    top,
    pale,
    ivory,
    'canopy',
    clearance,
  );
  const roof = lobby
    ? pitched(
        { ...slab, roofColor: rust },
        1.65,
        [f.point(-2.4, -2.6), f.point(2.4, -2.6)],
        [0, 1, 1, 0],
      )
    : slab;
  const size = lobby ? 0.68 : 0.44;
  const posts = [-1, 1].map((side) =>
    block(
      rectangle(f, side * (w / 2 - 1.35), 1.15 - d, size, size),
      1,
      clearance,
      ivory,
      eliazo ? '#d6a379' : ivory,
      'column',
    ),
  );
  const steps = Array.from({ length: eliazo ? 2 : 5 }, (_, i) => {
    const offset = lobby ? 1.4 : 0;
    const end = (eliazo ? 2 : 5) - i;
    return block(
      rectangle(
        f,
        lobby || eliazo ? 0 : 1.88,
        -offset - (end - 0.5) * 0.33,
        lobby ? 6.9 : eliazo ? 5.9 : 3.2,
        0.33,
      ),
      1,
      0.16 * (i + 1),
      '#c7bdae',
      ivory,
      'ramp',
    );
  });
  const parts = [roof, ...posts, ...steps];
  if (lobby)
    parts.push(block(rectangle(f, 0, -3.21, 10.95, 6.42), 1, 4.05, ivory, ivory, 'canopy', 3.75));
  if (lobby) parts.push(planter(f, -8.3, 3.68, 5.5), planter(f, 6.6, 1.58, 4.6));
  else if (eliazo) for (const sign of [-1, 1]) parts.push(planter(f, sign * 6.38, 0.86, 4.9));
  else parts.push(planter(f, -11.42, 7.1, 7.65));
  return parts;
}

export function towerStair(id: number) {
  return id === NORTH ? 5.55 : -5.55;
}

function tower(feature: CampusFeature) {
  const p = feature.points,
    north = feature.id === NORTH;
  const [a, b, c, d] = feature.courtyard!;
  const sides = north
    ? [[p[7]], [p[0]], [p[1], p[2], p[5]], [p[6]]]
    : [[p[0]], [p[1], p[2], p[5]], [p[6]], [p[7], p[8], p[9]]];
  const h = 7 * TOWER_STOREY + 0.35;
  const front = facadeFrame(p[7], p[0]);
  return [
    ...courtyardWings(sides, [a, d, c, b], 7, h, 2.15),
    block(p.slice(2, 6), 7, h + 0.75, pale, '#a34e38'),
    block(
      rectangle(front, towerStair(feature.id), 1.22, 3.85, 4.6),
      7,
      h + 1.82,
      pale,
      '#a34e38',
      'dormStair',
    ),
  ];
}

function cervini(feature: CampusFeature) {
  const p = feature.points;
  const [a, b, c, d] = feature.courtyard!;
  const north = facadeFrame(p[0], p[7]),
    south = facadeFrame(p[3], p[4]);
  const nw = north.point(6.14 - north.span / 2, 0),
    se = south.point(south.span / 2 - 2.48, 0);
  return [
    ...courtyardWings([[nw, p[2]], [p[3]], [se, p[6]], [p[7]]], [a, d, c, b], 3, 10.95, 1.16),
    block([nw, p[0], p[1], p[2]], 3, 11.5, pale),
    block([se, p[4], p[5], p[6]], 3, 10.95, pale),
    ...portico(feature),
  ];
}

function internationalHall(p: MapPoint[]) {
  // The glazed stair divides the lower curved wing from the extra storey
  // on the south wing. Recess the ground floor facing Cervini Field.
  const result: BuildingPart[] = [];
  const wing = (boundary: number[], start: number, end: number, floors: number) => {
    const h = 4.35 + (floors - 1) * 3.25;
    const arc = p.slice(start, end + 1);
    const inner = arc.map(([x, z], i): MapPoint => {
      if (start + i === 32) return p[33];
      if (start + i === 35) return p[34];
      const f = facadeFrame(arc[Math.max(i - 1, 0)], arc[Math.min(i + 1, arc.length - 1)]);
      return f.point(f.local(x, z)[0], -2.45);
    });
    const outline = boundary.map((i) => p[i]);
    const endWall = start === 35 ? [...inner, p[39]] : [p[28], ...inner];
    result.push(block([...outline, ...endWall], floors, h, pale));
    result.push(block([...arc, ...inner.reverse()], floors - 1, h, pale, ivory, 'residence', 4.05));
    for (let j = 0; j < arc.length - 1; j++) {
      const frame = facadeFrame(arc[j], arc[j + 1]);
      result.push(
        block(
          rectangle(frame, 0.6 - frame.span / 2, -0.65, 0.45, 0.55),
          1,
          4.05,
          ivory,
          ivory,
          'column',
        ),
      );
    }
  };
  wing([40, 0, 1, 2, 5, 6, 7], 35, 39, 4);
  wing([34, 7, 8, 9, 10, 11, 12, 13, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27], 28, 32, 5);
  for (const i of [2, 13, 18])
    result.push(block(p.slice(i, i + 4), i === 2 ? 4 : 5, i === 2 ? 14.85 : 18.2, pale));
  return result;
}

export function residenceParts(feature: CampusFeature): BuildingPart[] | undefined {
  const p = feature.points;
  switch (feature.id) {
    case CERVINI:
      return cervini(feature);
    case NORTH:
    case SOUTH:
      return tower(feature);
    case ELIAZO:
      return [
        block([p[0], p[1], p[2], p[3], p[6], p[7]], 3, 10.55, pale),
        block(p.slice(3, 7), 3, 10.95, pale, '#b3664c'),
        ...portico(feature),
      ];
    case LOBBY:
      // The low connecting hall meets the south tower along its mapped
      // edge and returns across the narrow gap to the north tower.
      return [
        block(p, 1, 5.95, rust, '#a34e38'),
        block([p[0], [232.25, 43.04], [248.4, 58.18], p[1]], 1, 4.77, rust, '#a34e38', 'dormLink'),
        ...portico(feature),
        accessRamp(entrance(feature)),
        ...basin(),
      ];
    case INTERNATIONAL:
      return internationalHall(p);
    case 160456350: // AERIE and the recreation room share a wall beside Cervini Cafeteria.
      return [
        pitched(
          block(p, 1, 4.5, rust, ivory, 'pavilion'),
          1.25,
          [
            [192.5, 29.9],
            [186.6, 35.2],
          ],
          [0, 0, 1, 1],
        ),
      ];
    case 160456355:
      return [
        pitched(
          block(p, 1, 4.5, rust, ivory, 'pavilion'),
          1.4,
          [
            [195.6, 43.1],
            [205.1, 33.7],
          ],
          [0, 1, 1, 1, 0],
        ),
      ];
    case 160456352: {
      // Alingal Hall
      const end = facadeFrame(p[7], p[8]).point(0.935, 0);
      const section = (points: MapPoint[]) => block(points, 1, 4.35, rust, '#ccc3b6', 'gallery');
      return [
        pitched(
          section([p[0], p[1], p[4], p[5], p[6], p[7], end, p[10], p[11]]),
          1.25,
          [
            [80, 135],
            [95.1, 134],
          ],
          [0, 0, 1, 1, 1, 1, 1, 1, 0],
        ),
        pitched(
          section(p.slice(1, 5)),
          0.65,
          [
            [80.8, 145.14],
            [90.4, 145.15],
          ],
          [0, 0, 1, 1],
        ),
        pitched(section([end, p[8], p[9], p[10]]), 1.05, [[96, 122]], [0, 0, 0, 0]),
      ];
    }
  }
}
