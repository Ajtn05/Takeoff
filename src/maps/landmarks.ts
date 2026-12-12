import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from './maps';

export const GESU_ID = 25766778;
export const GYM_ID = 24911828;

type Facade =
  | 'gesu'
  | 'cupola'
  | 'buttress'
  | 'cross'
  | 'belfry'
  | 'arete'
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
  | 'quad'
  | 'xavier'
  | 'faura'
  | 'gallery'
  | 'mvp'
  | 'laboratory'
  | 'pavilion'
  | 'generic';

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
}

export function footprintCenter(points: MapPoint[]): MapPoint {
  return [
    points.reduce((sum, p) => sum + p[0], 0) / points.length,
    points.reduce((sum, p) => sum + p[1], 0) / points.length,
  ];
}

// Each eave vertex joins one ridge node. A change of node across an edge
// makes a trapezoid. This also works for the returning wings around the courts.
function pitched(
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
export function roofHeight(part: BuildingPart, x: number, z: number): number {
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

// The patterned forecourt projects toward the walk along Father Masterson Drive.
const apron = facadeFrame([117.42, -66.89], [82.99, 2.4]);
export const GESU_PLAZA: MapPoint[] = [
  apron.point(-40, -9.5),
  apron.point(-40, 1),
  apron.point(-24, 7.5),
  apron.point(24, 7.5),
  apron.point(40, 1),
  apron.point(40, -9.5),
];
// Hardstanding between the west facade, service road and the parking strip.
export const GYM_APRON: MapPoint[] = [
  [-411, 475],
  [-401, 475],
  [-396, 553],
  [-411.72, 555.64],
  [-413, 537],
  [-422, 537],
  [-425, 496],
  [-416, 495],
];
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

// A sequence of corresponding vertices on opposite sides of a roof. The
// same strips define the eave line on both ends and the flight surface.
function profile(
  kind: Facade,
  sections: [Vertex, Vertex][],
  color: string,
  roofColor: string,
  underside?: number,
): BuildingPart {
  const roof: RoofFace[] = [];
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = sections[i - 1],
      [c, d] = sections[i];
    roof.push([a, c, b], [b, c, d]);
  }
  const edge = sections.map((s) => s[0]).concat(sections.map((s) => s[1]).reverse());
  const heights = edge.map((v) => v[1]);
  return {
    kind,
    points: edge.map(([x, , z]) => [x, z]),
    edge,
    roof,
    floors: 1,
    height: Math.max(...heights),
    wallHeight: Math.min(...heights),
    color,
    roofColor,
    underside,
  };
}

function blueEagleGym([a, b, c, d]: MapPoint[]): BuildingPart[] {
  // The short end a–d runs parallel to Katipunan. The long axis of the
  // vault runs east to west, with a flat two-storey gallery on either side.
  const front = facadeFrame(a, d),
    rear = facadeFrame(b, c);
  const half = front.span / 2,
    spring = half - 5.9,
    rise = 13.9;
  const radius = (spring * spring + rise * rise) / (2 * rise);
  const sections: [Vertex, Vertex][] = [];
  const section = (u: number, height: number) =>
    sections.push([
      front.vertex(u, height, 0),
      rear.vertex((u * rear.span) / front.span, height, 0),
    ]);
  section(-half, 8.2);
  for (let i = -20; i <= 20; i++) {
    const u = (spring * i) / 20;
    section(u, 8.2 + rise - radius + Math.sqrt(radius * radius - u * u));
  }
  section(half, 8.2);
  const hall = profile('gym', sections, '#f1f2ec', '#c7d0d3');
  // Only the four corners are needed for the plan and broad-phase tests.
  hall.points = [a, d, c, b];
  // The ramps project from the west wall. The north drop-off canopy and
  // the narrow service deck above the front doors are open underneath.
  const ramps = [-1, 1].map((side) =>
    profile(
      'ramp',
      [
        [15.1, 4.05],
        [19, 4.05],
        [35.9, 0.13],
      ].map(([u, y]) => [front.vertex(side * u, y, -3.5), front.vertex(side * u, y, 0)]),
      '#f1f2ec',
      '#aaa89e',
    ),
  );
  const canopy = (frame: ReturnType<typeof facadeFrame>, w: number, depth: number, h: number) =>
    profile(
      'canopy',
      [-w / 2, w / 2].map((u) => [frame.vertex(u, h, -depth), frame.vertex(u, h, 0)]),
      '#214f89',
      '#c7d0d3',
      h - 0.26,
    );
  return [
    hall,
    ...ramps,
    canopy(front, 30.2, 2.05, 3.96),
    canopy(facadeFrame(b, a), 26, 8.5, 5.35),
  ];
}

function churchOfTheGesu([a, b, c, d]: MapPoint[]): BuildingPart[] {
  // Fit a single axis normal to the field-facing edge. Average the two
  // mapped rear corners so neither the footprint nor the roof can twist.
  const { span, point, vertex: v, local } = facadeFrame(a, b);
  const [, rear] = local(...footprintCenter([c, d]));
  const halfBack = Math.hypot(c[0] - d[0], c[1] - d[1]) / 2;
  const white = '#f4f4ef',
    glass = '#365c70';
  const slope = (depth: number) => 0.28 + depth * 0.7;
  const wing = (side: number) => [
    v((side * span) / 2, slope(0), 0),
    v(side * 24, slope(7.1), 7.1),
    v(side * halfBack, 0.55, rear),
    v(side * 5.4, slope(28.5), 28.5),
  ];
  const wings = [wing(-1), wing(1)];
  const [[l, doorL, backL, topL], [r, doorR, backR, topR]] = wings;
  const sill = v(0, slope(24), 24),
    peak = v(0, 27, 24.2);
  const back = v(0, 0.55, rear),
    top = v(0, topL[1], 28.5);
  const edge = [l, doorL, doorR, r, backR, backL];
  const shell: BuildingPart = {
    kind: 'gesu',
    color: white,
    roofColor: white,
    floors: 1,
    height: top[1],
    wallHeight: slope(0),
    edge,
    points: edge.map(([x, , z]) => [x, z]),
    roof: [
      [doorL, doorR, sill],
      [sill, topL, topR],
    ],
  };
  for (const [corner, door, end, high] of wings) {
    shell.roof.push(
      [corner, door, sill],
      [corner, sill, high],
      [corner, high, end],
      [end, high, back],
      [back, high, top],
    );
  }
  // The glass lantern rises vertically at the front and returns along the
  // two side ridges. A slight rake keeps the faces sampleable from above.
  const cupola: BuildingPart = {
    kind: 'cupola',
    color: glass,
    roofColor: glass,
    floors: 1,
    height: peak[1],
    wallHeight: sill[1],
    points: [sill, topL, topR].map(([x, , z]) => [x, z]),
    roof: [
      [sill, topL, peak],
      [sill, topR, peak],
      [topL, topR, peak],
    ],
  };
  const cross = (halfWidth: number, bottom: number, height: number): BuildingPart => ({
    kind: 'cross',
    color: white,
    roofColor: white,
    floors: 1,
    wallHeight: height,
    height,
    underside: bottom,
    roof: [],
    points: [
      point(-halfWidth, 24.1),
      point(halfWidth, 24.1),
      point(halfWidth, 24.3),
      point(-halfWidth, 24.3),
    ],
  });
  const fins = Array.from({ length: 7 }, (_, i) => {
    const u = (i - 3) * 6;
    return profile(
      'buttress',
      [0.24, 7.1].map((depth) => [
        v(u - 0.27, slope(depth), depth),
        v(u + 0.27, slope(depth), depth),
      ]),
      white,
      white,
    );
  });
  const tower: BuildingPart = {
    kind: 'belfry',
    color: white,
    roofColor: white,
    floors: 1,
    wallHeight: 20.5,
    height: 20.5,
    roof: [],
    points: [
      [99, 7],
      [104, 6],
      [102, 11],
    ],
  };
  return [shell, cupola, tower, ...fins, cross(0.12, 26.5, 32.5), cross(1.85, 30.65, 30.87)];
}

const ivory = '#eee9dc',
  brick = '#ad5844',
  red = '#a4434b',
  concrete = '#aaa89e';

// Coordinates are in the bundled campus projection. Numbered corners refer to
// OSM way nodes in order. Splits separate stair towers, wings and lower links
// without filling in courtyards. Ridge positions and heights are estimates.
export function buildingParts(feature: CampusFeature): BuildingPart[] {
  const { points, id } = feature;
  const onEdge = (index: number, t: number): MapPoint => {
    const [x, z] = points[index],
      [u, v] = points[(index + 1) % points.length];
    return [x + (u - x) * t, z + (v - z) * t];
  };
  const block = (
    kind: Facade,
    floors: number,
    wallHeight: number,
    color: string,
    roofColor: string,
    corners?: (number | MapPoint)[],
    sign?: BuildingPart['sign'],
  ): BuildingPart => ({
    kind,
    floors,
    wallHeight,
    height: wallHeight,
    color,
    roofColor,
    sign,
    points: corners ? corners.map((p) => (typeof p === 'number' ? points[p] : p)) : points,
    roof: [],
  });
  // Bridge undersides keep the paths between wings open at ground level.
  const bridge = (corners: (number | MapPoint)[], floors: number): BuildingPart => ({
    ...block('gallery', floors, (floors + 1) * 3.7, ivory, concrete, corners),
    underside: 3.7,
  });
  const stair = (corners: (number | MapPoint)[]) => block('stair', 3, 14, brick, concrete, corners);
  const science = (corners: (number | MapPoint)[], edge: number, letter: string) =>
    block('science', 3, 11.3, ivory, red, corners, [edge, 'Science Education Complex ' + letter]);
  const som = (floors: number, corners?: (number | MapPoint)[], sign?: BuildingPart['sign']) =>
    block('som', floors, floors * 3.7, ivory, red, corners, sign);
  switch (id) {
    case GESU_ID:
      return churchOfTheGesu(points);
    case 568930822: {
      // Areté's Innovation Wing, bridge and clustered Arts Wing volumes.
      return [
        block(
          'arete',
          4,
          17,
          '#d9d5c9',
          '#deddd5',
          [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35],
          [6, 'Areté'],
        ),
        bridge([23, 24, 35, 36], 1),
        block('arete', 3, 14.1, '#e1dfd5', '#e5e5de', [37, 38, 39, 40, 41, 0, 1, 2, 3, 4, 5]),
        block(
          'arete',
          4,
          18.3,
          '#e1dfd5',
          '#deddd5',
          [5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 21, 22, 23, 36, 37],
        ),
        block('arete', 4, 20.5, '#e1dfd5', '#efeee7', [11, 12, 13, 14, 15, 16, 17, 18]),
      ];
    }
    case 160456354:
      return [block('library', 5, 20, '#e6e3d9', red, undefined, [5, 'Rizal Library'])];
    case 25766706:
      return [
        block('oldLibrary', 3, 11.4, '#e3dcca', red, undefined, [
          0,
          'Rizal Library · Special Collections',
        ]),
      ];
    case GYM_ID:
      return blueEagleGym(points);
    case 25850724:
      return [block('observatory', 4, 14, '#e1decc', '#a4978b')];

    // SEC B and C face Matteo Field. Their long ridges stop at the stair cores.
    case 25766486:
      return [
        pitched(
          science([0, 8, 9, 10, 13, 14], 5, 'B'),
          2.25,
          [
            [-176.3, 199.6],
            [-169.1, 244.6],
          ],
          [0, 0, 1, 1, 1, 1],
        ),
        stair([0, 1, 2, 3, 4, 5, 6, 7, 8]),
        stair([10, 11, 12, 13]),
      ];
    case 25766477:
      return [
        pitched(
          science([2, 3, onEdge(11, 0.13), 12, 13], 0, 'C'),
          2.25,
          [
            [-228.3, 238],
            [-210.2, 190.6],
          ],
          [0, 1, 1, 0, 0],
        ),
        stair([3, 4, 5, 6, 7, 8, 9, 10, 11, onEdge(11, 0.13)]),
        stair([13, 0, 1, 2]),
      ];
    case 25766491:
      return [
        pitched(
          science([4, 5, 16, 17], 2, 'A'),
          2.2,
          [
            [-134.2, 156.8],
            [-107.6, 188.6],
          ],
          [0, 1, 1, 0],
        ),
        pitched(
          block('science', 3, 11.3, ivory, red, [16, 9, 10, 11, 12, 13, 14, 15]),
          2.2,
          [
            [-108, 196.8],
            [-132, 210.1],
            [-142.5, 202.2],
          ],
          [0, 0, 1, 1, 1, 2, 2, 1],
        ),
        pitched(
          block('stair', 3, 13.4, brick, red, [17, 0, 1, 2, 3, 4]),
          1.4,
          [[-135, 152]],
          [0, 0, 0, 0, 0, 0],
        ),
        stair([5, 6, 7, 8, 9, 16]),
      ];
    case 25766585:
      return [block('gallery', 1, 6.4, '#eadfcf', red, undefined, [5, 'Escaler Hall'])];
    case 25766555:
      return [
        {
          ...pitched(
            som(5, undefined, [1, 'John Gokongwei School of Management']),
            1.8,
            [
              [-296.8, 165.4],
              [-265.6, 152.6],
            ],
            [0, 0, 1, 1],
          ),
          solar: true,
        },
      ];
    case 795964055:
      return [
        pitched(som(5), 2.7, [[-244, 145]], [0, 0, 0, 0]),
        bridge([onEdge(3, 0.2), onEdge(3, 0.66), [-264.55, 146.5], [-260.23, 157.4]], 4),
        bridge([onEdge(2, 0.32), onEdge(2, 0.59), [-240, 167.4], [-235, 165]], 3),
      ];
    case 795964057:
      return [
        pitched(
          som(4),
          2.4,
          [
            [-311.4, 190.8],
            [-304.6, 205.3],
          ],
          [0, 0, 1, 1],
        ),
      ];
    case 795964056:
      return [block('gallery', 3, 11.1, ivory, concrete)];
    case 25766537:
      return [
        {
          ...pitched(
            som(4, [3, 4, 5, 6, 7, onEdge(7, 0.83)], [0, 'PLDT – Convergent Technologies Center']),
            1.9,
            [
              [-291.8, 195.6],
              [-240.7, 176.3],
            ],
            [1, 0, 0, 0, 0, 1],
          ),
          solar: true,
        },
        pitched(som(4, [0, 1, 2, 3, onEdge(7, 0.83)]), 2.5, [[-228.7, 175.4]], [0, 0, 0, 0, 0]),
      ];
    case 25766834:
      return [
        pitched(
          block('ricci', 5, 18.2, ivory, '#a65343', undefined, [0, 'Matteo Ricci Hall']),
          2.8,
          [
            [-222.3, 260.1],
            [-180.6, 264.2],
          ],
          [0, 1, 1, 1, 1, 1, 1, 0, 0, 0],
        ),
      ];
    case 25766839:
      return [
        pitched(
          block('pavilion', 1, 4.4, brick, red, undefined, [8, 'JSEC']),
          1.9,
          [
            [-267, 217],
            [-260, 231],
            [-253, 245],
          ],
          [0, 0, 1, 1, 2, 2, 2, 2, 1, 0, 0, 0],
        ),
      ];
    case 316745519:
      return [
        pitched(
          block('pavilion', 1, 4.4, brick, red),
          1.9,
          [
            [-229, 203],
            [-239, 228],
          ],
          [0, 0, 0, 1, 1, 1, 1, 0, 0],
        ),
      ];

    case 25766748:
      return [block('xavier', 2, 8.4, ivory, '#deded5', undefined, [8, 'Xavier Hall'])];
    case 25766784:
      return [block('quad', 3, 11.5, '#b3664c', '#e0ddd3', undefined, [4, 'Kostka Hall'])];
    case 25766683:
      return [block('quad', 3, 11.5, '#b3664c', '#e0ddd3', undefined, [3, 'Berchmans Hall'])];
    case 25849497:
      return [block('quad', 3, 11.5, '#bc765b', '#924449', undefined, [4, 'Bellarmine Hall'])];
    case 25766591:
      return [
        block('quad', 3, 11.7, '#b3664c', red, [15, 9, 10, 11, 12, 13, 14], [5, 'Gonzaga Hall']),
        block('gallery', 3, 12.6, ivory, red, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15]),
      ];
    case 25775009:
      return [block('quad', 3, 11.7, '#b3664c', red, undefined, [2, 'Faber Hall'])];
    case 25766681:
      return [
        pitched(
          block('mvp', 5, 18.3, '#bb6244', red, undefined, [
            6,
            'MVP Center for Student Leadership',
          ]),
          3.2,
          [
            [-161, 20.3],
            [-139.4, 20.8],
          ],
          [0, 0, 1, 1, 1, 1, 1],
        ),
      ];
    case 25766621: {
      // Two long classroom wings around Faura's open-air central court.
      const westN = onEdge(4, 0.83),
        westS = onEdge(1, 0.17);
      const eastN = onEdge(4, 0.17),
        eastS = onEdge(1, 0.83);
      const nw: MapPoint = [-250.3, 34.3],
        ne: MapPoint = [-210.5, 35.4];
      const sw: MapPoint = [-250.6, 48.9],
        se: MapPoint = [-210.8, 49.7];
      const wing = (corners: (number | MapPoint)[], sign?: BuildingPart['sign']) =>
        block('faura', 3, 11.8, '#bb6244', '#e7e5db', corners, sign);
      return [
        wing([0, 1, westS, sw, nw, westN]),
        wing([westS, eastS, se, sw]),
        wing([eastS, 2, 3, 4, eastN, ne, se], [2, 'Faura Hall']),
        wing([westN, nw, ne, eastN]),
      ];
    }
    case 25766633:
      return [block('laboratory', 3, 11.6, '#ede7d7', '#8d4544', undefined, [0, 'Schmitt Hall'])];
    case 25766600:
      return [
        pitched(
          block('laboratory', 3, 11.5, ivory, '#773e42', [4, 5, 6, 7, 8, 3]),
          2.2,
          [
            [-202, 89.3],
            [-247, 89.3],
          ],
          [0, 0, 1, 1, 1, 0],
        ),
        pitched(
          block('laboratory', 3, 11.5, ivory, '#773e42', [0, 1, 2, 9, 10, 11, 12, 13]),
          2.2,
          [
            [-202, 109.6],
            [-247, 109.6],
          ],
          [0, 0, 0, 1, 1, 1, 1, 1],
        ),
        block('gallery', 3, 10.8, ivory, concrete, [2, 3, 8, 9]),
      ];
    case 25766701:
      return [
        block('delaCosta', 3, 11.5, '#bb6244', '#974748', undefined, [
          0,
          'Horacio de la Costa Hall',
        ]),
      ];
    case 25766779:
      return [block('leong', 4, 15.6, brick, red, undefined, [5, 'Ricardo & Rosita Leong Hall'])];
    case 25766737:
      return [block('leong', 4, 15.3, brick, red, undefined, [0, 'Social Sciences Building'])];
    case 1363092068:
      return [block('residence', 5, 17.5, '#eee4cf', '#a65343')];
    case 316747997:
    case 287460631:
    case 316749000:
    case 795991880:
    case 795991881:
      return [block('pavilion', 1, 3.4, ivory, '#9b7568')];
    default: {
      const h = feature.height!;
      return [block('generic', Math.max(1, Math.round(h / 3.5)), h, '#e2d9c3', '#a65343')];
    }
  }
}

export function buildingHeight(feature: CampusFeature): number {
  return Math.max(...buildingParts(feature).map((p) => p.height));
}
