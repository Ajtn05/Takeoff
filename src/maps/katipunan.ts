import type { MapPoint, Obstacle } from '../flight/simulation';
import { facadeFrame, footprintCenter, rectangle, solid } from './building-geometry';
import { ORACLE_SHOPS, SHOP_SIGNS, STOREFRONTS, type ShopFront } from './katipunan-shops';
import { venueBlocks, type VenueDetail } from './katipunan-venues';
import type { CityBuilding } from './surroundings';
import type { GroundSampler } from './terrain';

export { solid } from './building-geometry';

// OSM way IDs keep the architecture independent of spelling and translations.
export const BLUE_RESIDENCES = 1066990142;
const designs = {
  [BLUE_RESIDENCES]: 'blue',
  33175685: 'berkeley',
  1066990136: 'pointe',
  138252950: 'burgundy',
  138252959: 'regis',
  25775489: 'xanland',
  162338077: 'oracle',
  290831035: 'vista',
  25775500: 'oneBurgundy',
  25775491: 'prince',
  160265610: 'lorenzo',
  316651464: 'xavierville',
  259940429: 'studio',
  255887705: 'regina',
  316651465: 'bellagio',
  1066990141: 'hawthorne',
  1066990137: 'oneKatipunan',
  1066990140: 'arton',
  1066990133: 'arton',
  162338082: 'arcade', // National Book Store, node 281144944
} as const;
export type Design = (typeof designs)[keyof typeof designs];
interface AvenueDetail {
  design: Design;
  kind: 'podium' | 'tower' | 'crown' | 'shops' | 'column' | 'sign' | 'post';
  floors: number;
  base: number;
  fronts?: Record<number, ShopFront & { base: number }>;
}
export interface CityBlock extends Obstacle {
  detail?: VenueDetail | AvenueDetail;
  /** Storeys from the plan or estimated from the mapped height. */
  storeys?: number;
  /** Building height above the local ground, without the foundation skirt. */
  nominalHeight?: number;
}

// Estimated from the angled tower outline and the two mapped drives. The
// west parking aisle and the recessed entry on the northeast stay open.
const blueShops: MapPoint[] = [
  [-466.1, 753.6],
  [-445.7, 769.6],
  [-439.7, 780.8],
  [-414.5, 801.5],
  [-409.8, 802],
  [-406.4, 823.4],
  [-425.6, 833.5],
  [-467.4, 801.3],
];
const blueDeck: MapPoint[] = [
  [-466.1, 753.6],
  [-455.3, 754.2],
  [-389.7, 809.1],
  [-389.4, 814.8],
  [-425.6, 833.5],
  [-467.4, 801.3],
];

export const BLUE_FRONT = facadeFrame(blueDeck[2], blueDeck[1]);

// A single local datum for the entire stack. A recessed tower begins at
// its podium roof, never at a second terrain sample inside the footprint.
export function cityBlocks(lot: CityBuilding, ground: GroundSampler): CityBlock[] {
  const { points, height, levels, id } = lot;
  const venue = venueBlocks(lot, ground);
  if (venue) return venue;
  const fronts = id === undefined ? undefined : STOREFRONTS[id];
  const design: Design | undefined =
    designs[id as keyof typeof designs] ?? (fronts ? 'arcade' : undefined);
  const first = fronts && Object.values(fronts)[0];
  const name =
    lot.name ??
    (id === 162338082 ? 'National Book Store' : (first?.title ?? first?.ground[0][0])) ??
    (points[0][0] < 0 ? 'Loyola Heights building' : 'Marikina building');
  const base = ground(...footprintCenter(points));
  const corners = points.map((p) => ground(...p));
  if (!design)
    return [
      {
        ...solid(
          points,
          Math.min(base, ...corners) - 0.5,
          Math.max(base + height, Math.max(...corners) + 0.8),
          name,
        ),
        storeys: Math.max(1, Math.round(levels ?? height / 3.35)),
        nominalHeight: height,
      },
    ];
  const blocks: CityBlock[] = [];
  function add(
    plan: MapPoint[],
    bottom: number,
    top: number,
    floors: number,
    kind: AvenueDetail['kind'],
  ) {
    const low = bottom ? base + bottom : Math.min(base, ...plan.map((p) => ground(...p))) - 0.6;
    const detail: AvenueDetail = { design: design!, kind, floors, base: base + bottom };
    if (fronts && !bottom && kind !== 'column') {
      // Deep lots can slope by two metres from centre to sidewalk. Place
      // each entry on its street grade, keeping the original roof elevation.
      detail.fronts = {};
      for (const [key, row] of Object.entries(fronts)) {
        const edge = Number(key);
        const mid = footprintCenter([plan[edge], plan[(edge + 1) % plan.length]]);
        const entry = Math.min(ground(...mid), base + top - 2.9 * floors);
        detail.fronts[edge] = { ...row, base: entry };
      }
    }
    blocks.push({ ...solid(plan, low, base + top, name), detail });
  }
  if (design === 'blue') {
    add(blueShops, 0, 4.8, 1, 'shops');
    // The covered drive enters at +18 and exits at -22 along the frontage.
    for (const u of [-39, -30, -15, -7.5, 0, 7.5, 13, 24, 32, 40])
      add(rectangle(BLUE_FRONT, u, 1.2, 0.78, 0.9), 0, 4.8, 0, 'column');
    add(blueDeck, 4.8, 22.2, 5, 'podium');
    add(points, 22.2, height - 5.4, levels! - 6, 'tower');
    const frame = facadeFrame(points[13], points[14]);
    add(rectangle(frame, 0, 9, 12, 7), height - 5.4, height - 1.6, 0, 'crown');
    add(rectangle(frame, 0, 9, 7.5, 5), height - 1.6, height, 0, 'crown');
    return blocks;
  }
  if (design === 'arcade' || design === 'regis') {
    add(points, 0, height, levels ?? Math.round(height / 3.35), 'shops');
    const site = id !== undefined && SHOP_SIGNS[id];
    if (site) {
      const [x, z] = site;
      const f = facadeFrame([x - 1, z + 0.24], [x + 1, z - 0.24]);
      const y = ground(...site);
      for (const kind of ['post', 'sign'] as const) {
        const post = kind === 'post';
        const plan = rectangle(f, 0, 0, post ? 0.38 : 3.82, 0.4);
        const bottom = post ? y - 0.2 : y + 6.34;
        blocks.push({
          ...solid(plan, bottom, y + (post ? 6.34 : 9.45), name),
          detail: { design, kind, floors: 0, base: bottom },
        });
      }
    }
    return blocks;
  }

  if (design === 'oracle') {
    const shops: MapPoint[] = [
      [-494.6, 43.4],
      [-495.1, 53.8],
      [-516.7, 52.8],
      [-516, 42.6],
    ];
    const entry = ground(...footprintCenter(shops.slice(0, 2)));
    blocks.push({
      ...solid(
        shops,
        Math.min(...shops.map((p) => ground(...p))) - 0.4,
        entry + 7,
        'Flaming Wings',
      ),
      detail: {
        design: 'arcade',
        kind: 'shops',
        floors: 2,
        base: entry,
        fronts: { 0: { ...ORACLE_SHOPS, base: entry } },
      },
    });
  }

  // The drone photographs show a lower, wider base at Xavierville and
  // rounded-off corner setbacks at the top of One Burgundy.
  let floor = 0,
    bottom = 0,
    plan = points;
  if (lot.parts) {
    const stack = [lot, ...lot.parts];
    for (const part of stack.slice(0, -1)) {
      add(part.points, bottom, part.height, part.levels! - floor, 'podium');
      bottom = part.height;
      floor = part.levels!;
    }
  } else if (design === 'xavierville') {
    add(points, 0, 26, 7, 'podium');
    bottom = 26;
    floor = 7;
    const face = facadeFrame(points[2], points[1]);
    plan = rectangle(face, 0, 17, face.span - 3, 19);
  } else if (design === 'oneBurgundy') {
    add(points, 0, 68.5, 18, 'tower');
    bottom = 68.5;
    floor = 18;
    const [x, z] = footprintCenter(points);
    const inset = (t: number) =>
      points.map(([a, b]): MapPoint => [x + (a - x) * t, z + (b - z) * t]);
    add(inset(0.94), bottom, 75.6, 2, 'tower');
    bottom = 75.6;
    floor = 20;
    plan = inset(0.84);
  }
  const tower = lot.parts?.at(-1);
  const high = tower?.height ?? height;
  plan = tower?.points ?? plan;
  const count = tower?.levels ?? levels ?? (design === 'bellagio' ? 9 : Math.round(height / 3.35));
  const top = design === 'bellagio' ? 30.5 : high;
  add(plan, bottom, top, count - floor, 'tower');
  if (design === 'prince') {
    const face = facadeFrame(plan[2], plan[3]);
    add(rectangle(face, 2, 13, 23, 8), top, top + 3.1, 0, 'crown');
  }
  // Set the roof plant back from the long facade, including the narrow
  // return of the L at Berkeley. Large crowns have their own collision.
  if (
    design === 'lorenzo' ||
    design === 'berkeley' ||
    design === 'xavierville' ||
    design === 'vista'
  ) {
    const face =
      design === 'berkeley'
        ? facadeFrame(plan[8], plan[7])
        : design === 'xavierville'
          ? facadeFrame(plan[0], plan[1])
          : facadeFrame(plan[2], plan[1]);
    const crown =
      design === 'lorenzo' ? rectangle(face, 0, 11, 29, 17) : rectangle(face, 0, 8, 15, 8);
    add(crown, top, top + (design === 'lorenzo' ? 6.4 : 3.2), 0, 'crown');
  }
  return blocks;
}
