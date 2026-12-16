import { overlapsFootprint, type MapPoint } from '../flight/simulation';
import {
  facadeFrame,
  footprintCenter,
  rectangle,
  roofHeight,
  solid,
  type BuildingPart,
} from './building-geometry';
import { block, foldedRoof, frontFrame } from './campus-architecture';
import type { CityBlock } from './katipunan';
import type { CityBuilding } from './surroundings';
import { terrainHeight, type GroundSampler, type TerrainGrid } from './terrain';

// OpenStreetMap ways. Open roofs are imported separately so their
// footprints leave the space below the eaves open to aircraft.
export const SHELL = 117041546;
export const PETRON_LA_VISTA = 117041547;
export const PETRON_FLYOVER = 283053237;
// Station roofs are mapped. Fit the pump islands between the mapped
// service lanes, and extend the apron to meet the convenience stores.
export const STATIONS: Record<number, { name: string; apron: MapPoint[]; pumps: MapPoint[] }> = {
  [SHELL]: {
    name: 'Shell',
    apron: [
      [-542, -687],
      [-496, -695],
      [-491, -658],
      [-537, -653],
    ],
    pumps: [
      [-509.4, -677],
      [-519.2, -675.6],
      [-527.3, -674.5],
    ],
  },
  [PETRON_LA_VISTA]: {
    name: 'Petron',
    apron: [
      [-464, -780],
      [-405, -776],
      [-414, -719],
      [-457, -729],
    ],
    pumps: [
      [-447.8, -765],
      [-438.8, -765.2],
      [-447.3, -746.4],
      [-438.4, -746.6],
      [-429.6, -746.9],
    ],
  },
  [PETRON_FLYOVER]: {
    name: 'Petron',
    apron: [
      [-478.5, 838],
      [-480, 857.1],
      [-471, 862.5],
      [-463.8, 863.5],
      [-440.9, 850.7],
      [-448.6, 839.6],
    ],
    pumps: [
      [-463, 841.2],
      [-458.2, 842],
      [-451.9, 849.2],
    ],
  },
};
export const POP_UP = 290848355;
export const ARMY_NAVY = 290831046; // Army Navy node 408774920
export const UPTC_WEST = 416850629;
export const UPTC_EAST = 416850639;
export const UPTC_NORTH = 416850615;
export const UPTC_CINEMA = 416850648;
export const EVENTS_CENTER = 416850599;
export const SOUTH_DROP_OFF = 416850621;
export const MALL_ENTRANCE = 814067582;

// Concrete apron bounded by Xavierville, the avenue and the surface lot.
export const POP_APRON: MapPoint[] = [
  [-631, 689.6],
  [-620.4, 649.1],
  [-513.4, 679.2],
  [-516, 725.6],
];

// Raised planting beds on the Katipunan side and at the two drop-offs.
// Each tuple gives the ends of the centreline and the width of the bed.
export const VENUE_BEDS: [MapPoint, MapPoint, number][] = [
  [[-459.2, -1067], [-460.4, -1025], 2.1],
  [[-459.4, -1008], [-460.5, -982], 2.0],
  [[-432, -1005], [-433, -986], 2.8],
  [[-426, -997], [-422.5, -1007], 2.1],
  [[-452, -1119], [-454, -1094], 2.2],
  [[-411, -1091], [-411, -1107], 1.8],
  [[-521, 686], [-519.6, 693], 2.4],
  [[-524.8, 709], [-525, 717], 2.6],
  [[-552, 665.8], [-612, 649.4], 1.6],
];

const designs = {
  [SHELL]: 'station',
  [PETRON_LA_VISTA]: 'station',
  [PETRON_FLYOVER]: 'station',
  [POP_UP]: 'popUp',
  [ARMY_NAVY]: 'blackbox',
  [UPTC_WEST]: 'mall',
  [UPTC_EAST]: 'mall',
  [UPTC_NORTH]: 'mall',
  [UPTC_CINEMA]: 'mall',
  [EVENTS_CENTER]: 'mall',
  [SOUTH_DROP_OFF]: 'mall',
  [MALL_ENTRANCE]: 'mall',
} as const;

export interface VenueDetail {
  design: (typeof designs)[keyof typeof designs];
  way: number;
  kind:
    | 'shops'
    | 'pump'
    | 'bar'
    | 'crescent'
    | 'blade'
    | 'stairs'
    | 'canopy'
    | 'column'
    | 'kiosk'
    | 'table'
    | 'hall'
    | 'marker'
    | 'gallery'
    | 'portal'
    | 'plant'
    | 'skylight'
    | 'railing'
    | 'bunting'
    | 'awning';
  floors: number;
  base: number;
  returnFlight?: boolean;
  roof?: BuildingPart;
}

// The radar surface climbs through both the kiosks and the mall. Level
// the occupied terraces on the fine grid and ease back into the hillside.
// A common datum keeps opposite sides of the open mall concourse aligned.
export function gradeVenues(grid: TerrainGrid, lots: CityBuilding[]) {
  function terrace(ways: number[]) {
    const plans = lots
      .filter((b) => b.id !== undefined && ways.includes(b.id))
      .map((b) => b.points);
    if (!plans.length) return;
    const points = plans.flat();
    const level = terrainHeight(grid, ...footprintCenter(points));
    const xs = points.map((p) => p[0]),
      zs = points.map((p) => p[1]);
    const { minX, minZ, step, columns, heights } = grid;
    const startX = Math.floor((Math.min(...xs) - minX) / step) - 2;
    const startZ = Math.floor((Math.min(...zs) - minZ) / step) - 2;
    const endX = Math.ceil((Math.max(...xs) - minX) / step) + 2;
    const endZ = Math.ceil((Math.max(...zs) - minZ) / step) + 2;
    for (let j = Math.max(0, startZ); j <= Math.min(grid.rows - 1, endZ); j++)
      for (let i = Math.max(0, startX); i <= Math.min(columns - 1, endX); i++) {
        const x = minX + step * i,
          z = minZ + step * j;
        const near = (r: number) => plans.some((p) => overlapsFootprint(x, z, p, r * step));
        const weight = near(1.1) ? 1 : near(2) ? 0.52 : near(2.8) ? 0.2 : 0;
        const index = j * columns + i;
        heights[index] += (level - heights[index]) * weight;
      }
  }
  terrace([POP_UP]);
  terrace([UPTC_WEST, UPTC_EAST, SOUTH_DROP_OFF, EVENTS_CENTER, MALL_ENTRANCE]);
}

// Approximate stalls on the two long sides of the hall. Each pair
// faces the aisle, with the easternmost pair beside the avenue entrance.
const stalls: Record<number, [string, string]> = {
  [-33]: ['Pepper Tree', 'Ceci Korean Grocery'],
  [-12]: ['Aurum', 'Co-Mix'],
  6: ['Heisenberg', 'Incanta'],
  18: ['Tipple & Slaw', 'Tryst & Co.'],
  36: ['Club Makina', 'Takeover Lounge'],
};
const HALL_RISE = 2.45;
export const ROOF_DEPTH = 0.32;
export const POP_BAYS = 16;
export function popUpFrame(points: MapPoint[]) {
  const frame = frontFrame(points, 4);
  const depth = Math.max(...points.map((p) => frame.local(...p)[1]));
  return { ...frame, depth };
}
const DINER_HEIGHT = 4.05;
const BLACKBOX_ROOF = 8.35;
export const LANDING = 2;
export const STAIR_DEPTH = 0.29;
export const steps = (height: number) => Math.round(height / 0.176);
export const MALL_FLOOR = 4.85;
export function mallAwning(way: number, edge: number) {
  if (way === UPTC_WEST && edge === 3) return 0; // Separate entrance canopy
  if (way === UPTC_WEST && edge === 5) return 4.3;
  if (
    (way === UPTC_WEST && edge <= 7) ||
    (way === UPTC_NORTH && edge <= 4) ||
    (way === UPTC_EAST && edge === 11)
  )
    return 1.83;
  return 0;
}
export const GALLERY_EDGES: Record<number, number[]> = {
  [UPTC_WEST]: [8, 9, 15],
  [UPTC_EAST]: [1, 5, 6, 12],
};

export function venueBlocks(lot: CityBuilding, ground: GroundSampler): CityBlock[] | undefined {
  if (lot.id === undefined) return;
  const { points, height, id: way } = lot;
  const design = designs[way as keyof typeof designs];
  if (!design) return;
  const name =
    STATIONS[way]?.name ??
    (design === 'mall' ? 'U.P. Town Center' : design === 'popUp' ? 'The Pop Up' : 'Blackbox');
  const base = ground(...footprintCenter(points));
  const blocks: CityBlock[] = [];
  function add(
    kind: VenueDetail['kind'],
    plan: MapPoint[],
    bottom: number,
    top: number,
    floors = 0,
    label = name,
  ) {
    const low = bottom ? base + bottom : Math.min(base, ...plan.map((p) => ground(...p))) - 0.35;
    const detail: VenueDetail = { design, way, kind, floors, base: base + bottom };
    const part = { ...solid(plan, low, base + top, label), detail };
    blocks.push(part);
    return part;
  }

  function stairs(plan: MapPoint[], rise: number, bottom = 0) {
    const flight = add('stairs', plan, bottom, bottom + rise, 0, bottom ? 'Crescent Bar' : name);
    flight.detail.returnFlight = bottom > 0;
    const frame = frontFrame(plan, 0);
    const count = steps(rise),
      run = (frame.span - LANDING) / count;
    flight.topAt = (x, z) => {
      const u = frame.local(x, z)[0] * (bottom ? -1 : 1) + frame.span / 2;
      return base + bottom + (Math.min(count, Math.max(1, Math.floor(u / run) + 1)) * rise) / count;
    };
    flight.intersects = (x, y, z, _r, h) => y + h > flight.topAt!(x, z) - STAIR_DEPTH;
  }
  function gallery(plan: MapPoint[], level: number, railing: boolean) {
    add('gallery', plan, level - 0.34, level);
    if (railing) {
      const f = frontFrame(plan, 0);
      add('railing', rectangle(f, 0, 0.15, f.span, 0.1), level, level + 1.08);
    }
  }

  if (design === 'station') {
    const underside = height - 1.12;
    add('canopy', points, underside, height);
    for (const [x, z] of STATIONS[way].pumps) {
      const dx = way === SHELL ? 0.13 : way === PETRON_LA_VISTA ? 0.03 : -0.08;
      const frame = facadeFrame([x - dx, z - 1], [x + dx, z + 1]);
      const floor = ground(x, z) - base;
      const pump = add('pump', rectangle(frame, 0, 0, 3.48, 1.12), 0, floor + 2.07);
      pump.detail.base = base + floor;
      add('column', rectangle(frame, 0, 0, 0.54, 0.65), floor + 2.07, underside);
    }
    return blocks;
  }

  if (way === ARMY_NAVY) {
    add('shops', points, 0, DINER_HEIGHT, 1, 'Army Navy');
    add('bar', points, DINER_HEIGHT, BLACKBOX_ROOF, 1);
    add('crescent', points, BLACKBOX_ROOF, 12.7, 1, 'Crescent Bar');
    const front = frontFrame(points, 0);
    add('canopy', rectangle(front, 0, -0.82, front.span, 1.64), 2.84, 3.06, 0, 'Army Navy');
    const u = front.span / 2 + 1.06,
      y = DINER_HEIGHT + 1.55,
      r = 0.78;
    const blade = add('blade', rectangle(front, u, 0.2, r * 2, 0.18), y - r, y + r);
    blade.intersects = (x, h, z, radius, halfHeight) =>
      Math.hypot(
        Math.max(0, Math.abs(front.local(x, z)[0] - u) - radius),
        Math.max(0, Math.abs(h - base - y) - halfHeight),
      ) <= r;
    // Two parallel flights fit the 3.3 m passage beside BDO. Cross over
    // at the back, then cross back to the third-floor door above the entry.
    const side = frontFrame(points, 3);
    stairs(rectangle(side, 0, -0.76, 10.6, 1.44), DINER_HEIGHT);
    gallery(rectangle(side, 4.3, -2.2, LANDING, 1.44), DINER_HEIGHT, true);
    stairs(rectangle(side, -1, -2.2, 8.6, 1.44), BLACKBOX_ROOF - DINER_HEIGHT, DINER_HEIGHT);
    add(
      'gallery',
      rectangle(side, -4.3, -0.76, LANDING, 1.44),
      BLACKBOX_ROOF - 0.3,
      BLACKBOX_ROOF,
      0,
      'Crescent Bar',
    );
    const end = frontFrame(rectangle(side, -4.3, -1.48, LANDING, 2.88), 3);
    add(
      'railing',
      rectangle(end, 0, 0.06, end.span, 0.1),
      BLACKBOX_ROOF,
      BLACKBOX_ROOF + 1.08,
      0,
      'Crescent Bar',
    );
    return blocks;
  }

  if (way === POP_UP) {
    const frame = popUpFrame(points);
    const eave = height - HALL_RISE;
    const hall = add('hall', points, eave - ROOF_DEPTH, height);
    const roof = foldedRoof(block(points, 'canopy', 0, base + eave), HALL_RISE, 4, 1, true);
    hall.detail.roof = roof;
    hall.topAt = (x, z) => roofHeight(roof, x, z);
    hall.intersects = (x, y, z, _r, h) => y + h > hall.topAt!(x, z) - ROOF_DEPTH;
    const { depth } = frame;
    for (let i = 0; i <= POP_BAYS; i++) {
      const u = (i / POP_BAYS - 0.5) * (frame.span - 0.72);
      if (i % 3 === 1) {
        const line = add(
          'bunting',
          rectangle(frame, u, depth / 2, 0.042, depth - 0.92),
          5.57,
          6.84,
        );
        line.topAt = (x, z) =>
          base + 5.99 + 0.85 * ((frame.local(x, z)[1] - depth / 2) / (depth / 2 - 0.46)) ** 2;
        line.intersects = (x, y, z, _r, h) => y + h > line.topAt!(x, z) - 0.42;
      }
      for (const v of [0.46, depth - 0.46])
        add('column', rectangle(frame, u, v, 0.29, 0.34), 0, eave);
    }
    // Paired shipping containers face the hall. Leave transverse gaps
    // and a clear sight line down the middle from the Katipunan entrance.
    for (const u of [-42, -33, -24, -12, -3, 6, 18, 27, 36]) {
      for (const v of [3.1, depth - 3.1]) {
        const stacked = (v < 4 && u >= 18) || (v > 4 && u <= -24);
        add(
          'kiosk',
          rectangle(frame, u, v, 8.1, 4.4),
          0,
          stacked ? 6.4 : 3.2,
          stacked ? 2 : 1,
          stalls[u]?.[v < 4 ? 0 : 1],
        );
      }
      for (const v of [8.45, depth - 8.45])
        add('table', rectangle(frame, u, v, 3.75, 1.68), 0, 0.87);
    }
    for (const u of [-33, -10, 14, 34])
      add('kiosk', rectangle(frame, u, 11.85, 6.1, 2.55), 0, 3.2, 1);
    // Stairs at the ends of the two stacked rows ascend toward each
    // landing. The outside edge of each walkway looks into the hall.
    for (const s of [-1, 1]) {
      const v = s > 0 ? 6.15 : depth - 6.15;
      const toward = (u: number, w: number) => {
        const p = rectangle(frame, u, v, w, 1.68);
        return s > 0 ? [p[2], p[3], p[0], p[1]] : p;
      };
      gallery(toward(s > 0 ? 27 : -33, 26.1), 3.2, true);
      stairs(toward(s > 0 ? 44.75 : -15.25, 9.4), 3.2);
    }
    const entry = frontFrame(points, 3);
    const sign = add('marker', rectangle(entry, 4.5, 0.5, 9.5, 0.28), 6.65, 8.92);
    sign.detail.roof = roof;
    add(
      'marker',
      rectangle(frame, frame.span / 2 - 14.5, -0.05, 13, 0.22),
      eave - 2.89,
      eave - 0.57,
    );
    return blocks;
  }

  if (way === SOUTH_DROP_OFF || way === MALL_ENTRANCE || way === EVENTS_CENTER) {
    const events = way === EVENTS_CENTER;
    add(
      'canopy',
      points,
      height - 0.46,
      height,
      0,
      events ? 'U.P. Town Center Events Center' : name,
    );
    const face = frontFrame(points, events ? 0 : 2);
    const half = way === SOUTH_DROP_OFF ? 10.4 : face.span / 2 - 1;
    const depths = way === SOUTH_DROP_OFF ? [1.85, 9.3] : events ? [0.8, 12.9] : [1, 7.7];
    for (const u of [-half, 0, half])
      for (const v of depths) add('column', rectangle(face, u, v, 0.41, 0.41), 0, height - 0.4);
    return blocks;
  }

  const west = way === UPTC_WEST,
    east = way === UPTC_EAST;
  const top = west ? 13.2 : 15.8;
  add('shops', points, 0, top, 3);
  for (let edge = 0; edge < points.length; edge++) {
    const projection = mallAwning(way, edge);
    if (!projection) continue;
    const f = frontFrame(points, edge);
    if (f.span >= 3.5)
      add('awning', rectangle(f, 0, -projection / 2, f.span, projection), 4.36, 4.59);
  }
  // The long public galleries wrap the inner court. A pair of painted
  // rectangular frames stands proud of the overhanging upper walk.
  for (const edge of GALLERY_EDGES[way] ?? []) {
    const f = frontFrame(points, edge);
    const width = f.span - 0.56;
    // Narrow the two facing galleries where the lane pinches at the south end.
    const depth = edge === 9 || edge === 6 ? 1.68 : 2.65;
    const plan = rectangle(f, 0, -depth / 2, width, depth);
    gallery(plan, MALL_FLOOR, true);
    gallery(plan, 2 * MALL_FLOOR, false);
    const bays = Math.ceil(width / 6.4);
    for (let i = 0; i <= bays; i++)
      add(
        'column',
        rectangle(f, (i / bays - 0.5) * (width - 0.44), -depth + 0.42, 0.21, 0.21),
        0,
        2 * MALL_FLOOR - 0.32,
      );
    if (edge === 5 || edge === 8) {
      const w = Math.min(width - 2, 17);
      for (const s of [-1, 1])
        add('portal', rectangle(f, s * (w / 2 - 0.52), -3.1, 1.04, 0.81), 0, top - 0.2);
      add('portal', rectangle(f, 0, -3.1, w, 0.81), top - 0.2, top + 0.96);
    }
  }
  if (west) {
    const street = frontFrame(points, 5);
    add('marker', rectangle(street, -3, -7.35, 20, 0.86), 0, 4.45);
    add('plant', rectangle(street, 1, 16, 38, 12), top, top + 2.65);
    add('skylight', rectangle(frontFrame(points, 1), 1, 14, 25, 7), top, top + 1.35);
  } else if (east) {
    const rear = frontFrame(points, 13);
    add('plant', rectangle(rear, -8, 15, 94, 19), top, top + 4.2);
    add('skylight', rectangle(rear, 13, 33, 57, 8), top, top + 1.5);
    add('plant', rectangle(frontFrame(points, 20), 0, 18, 28, 24), top, top + 3.35);
  }
  return blocks;
}
