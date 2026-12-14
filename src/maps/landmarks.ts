import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from './maps';

import {
  facadeFrame,
  footprintCenter,
  pitched,
  type Facade,
  type BuildingPart,
  type RoofFace,
  type Vertex,
} from './building-geometry';
import {
  block as campusBlock,
  brick,
  concrete,
  foldedRoof,
  ivory,
  portico,
  red,
} from './campus-architecture';
import { facilityParts } from './campus-facilities';
import { collegeParts } from './college';
import { residenceParts } from './residences';
export {
  facadeFrame,
  footprintCenter,
  roofHeight,
  type BuildingPart,
  type RoofFace,
  type Vertex,
} from './building-geometry';

export const GESU_ID = 25766778;
export const GYM_ID = 24911828;

// The patterned forecourt projects toward the walk along Father Masterson Drive.
export const STATUE_OFFSET = 5.1;
export const GESU_FRONT = facadeFrame([117.42, -66.89], [82.99, 2.4]);
export const GESU_PLAZA: MapPoint[] = [
  GESU_FRONT.point(-40, -9.5),
  GESU_FRONT.point(-40, 1),
  GESU_FRONT.point(-24, 7.5),
  GESU_FRONT.point(24, 7.5),
  GESU_FRONT.point(40, 1),
  GESU_FRONT.point(40, -9.5),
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
  const hall = profile('gym', sections, '#f1f2ec', '#e5decd');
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

// Coordinates are in the bundled campus projection. Numbered corners refer to
// OSM way nodes in order. Splits separate stair towers, wings and lower links
// without filling in courtyards. Ridge positions and heights are estimates.
export function buildingParts(feature: CampusFeature): BuildingPart[] {
  const model = residenceParts(feature) ?? collegeParts(feature);
  if (model) return model;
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
  ): BuildingPart =>
    campusBlock(
      corners ? corners.map((p) => (typeof p === 'number' ? points[p] : p)) : points,
      kind,
      floors,
      wallHeight,
      color,
      roofColor,
      sign,
    );
  // Bridge undersides keep the paths between wings open at ground level.
  const bridge = (corners: (number | MapPoint)[], floors: number): BuildingPart => ({
    ...block('gallery', floors, (floors + 1) * 3.7, ivory, concrete, corners),
    underside: 3.7,
  });
  const stair = (corners: (number | MapPoint)[]) => {
    const tower = block('stair', 3, 13.85, brick, red, corners);
    return corners.length === 4
      ? pitched(tower, 1.9, [footprintCenter(tower.points)], [0, 0, 0, 0])
      : foldedRoof(tower, 1.45);
  };
  const science = (corners: (number | MapPoint)[], edge: number, letter: string) =>
    block('science', 3, 11.3, ivory, red, corners, [edge, 'Science Education Complex ' + letter]);
  const som = (floors: number, corners?: (number | MapPoint)[], sign?: BuildingPart['sign']) =>
    block('som', floors, floors * 3.7, ivory, red, corners, sign);
  switch (id) {
    case GESU_ID:
      return churchOfTheGesu(points);
    case GYM_ID:
      return blueEagleGym(points);

    // SEC B and C face Matteo Field. Their long ridges stop at the stair cores.
    case 25766486:
      return [
        pitched(
          science([0, onEdge(8, 0.068), 9, 10, 13, 14], 5, 'B'),
          2.25,
          [
            [-176.3, 199.6],
            [-169.1, 244.6],
          ],
          [0, 0, 1, 1, 1, 1],
        ),
        stair([0, 1, 2, 3, 4, 5, 6, 7, 8, onEdge(8, 0.068)]),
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
        foldedRoof(
          block('ricci', 5, 18.2, ivory, '#a65343', undefined, [0, 'Matteo Ricci Hall']),
          2.8,
          0,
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
      const east = wing([eastS, 2, 3, 4, eastN, ne, se], [2, 'Faura Hall']);
      return [
        wing([0, 1, westS, sw, nw, westN]),
        wing([westS, eastS, se, sw]),
        east,
        wing([westN, nw, ne, eastN]),
        ...portico(east, 10.5, 4.3, 3.95, -6.8, 2, brick),
      ];
    }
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
          block(
            'laboratory',
            3,
            11.5,
            ivory,
            '#773e42',
            [0, 1, 2, 9, 10, 11, 12, 13],
            [0, 'PIPAC'],
          ),
          2.2,
          [
            [-202, 109.6],
            [-247, 109.6],
          ],
          [0, 0, 0, 1, 1, 1, 1, 1],
        ),
        block('gallery', 3, 10.8, ivory, concrete, [2, 3, 8, 9]),
      ];
    default:
      return facilityParts(feature);
  }
}

export function buildingHeight(feature: CampusFeature): number {
  return Math.max(...buildingParts(feature).map((p) => p.height));
}
