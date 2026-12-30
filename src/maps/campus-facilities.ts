import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from './maps';
import { between } from './streets';
import { CELL_SITE } from './communication-towers';
import { LS_POOL, poolCover } from './swimming';
export { LS_POOL };
import {
  footprintCenter,
  pitched,
  roofHeight,
  rectangle,
  type BuildingPart,
  type Facade,
  type Vertex,
} from './building-geometry';
import {
  block,
  brick,
  concrete,
  foldedRoof,
  frontFrame,
  ivory,
  longestWall,
  portico,
  post,
  red,
} from './campus-architecture';

const pale = '#e0ddd3',
  zinc = '#aab5b6',
  rust = '#a65343';

// Parallel roof trusses span the courts. Keep the deck open all the way to
// the underside of each slope and put columns along the actual eave lines.
export const LS_COURTS = 25775153;
export const HS_COURTS = 25848758;
export const COURTS = new Map([
  // OSM id -> longitudinal edge, spans, eave, rise
  [LS_COURTS, [0, 2, 8.1, 3.1]], // Loyola Schools
  [107394777, [1, 1, 7.4, 2.9]], // Arrupe
  [HS_COURTS, [4, 1, 9.3, 4.5]], // High School
  [25775192, [7, 1, 7.8, 3.8]], // Grade School
]);
function covered(feature: CampusFeature, edge: number, bays: number, eave: number, rise: number) {
  const p = feature.points;
  const roof = foldedRoof(block(p, 'court', 1, eave, '#bfc4c1', red), rise, edge, bays);
  roof.thickness = 0.32;
  roof.underside = eave - roof.thickness;
  const parts = [roof];
  const frame = frontFrame(p, edge);
  const color = feature.id === 107394777 ? '#676762' : ivory;
  for (let i = 0; i < p.length; i++) {
    const side = frontFrame(p, i);
    const along = Math.abs(Math.cos(side.yaw - frame.yaw)) > 0.9;
    const count = along ? Math.max(1, Math.round(side.span / 8)) : 1;
    const left = side.local(...p[i])[0];
    for (let j = 0; j < count; j++) {
      const point = side.point(left * (1 - (2 * j) / count), 0);
      parts.push(post(point, roofHeight(roof, ...point) - 0.2, 0.48, color, side.yaw));
    }
  }
  return parts;
}

function courtyardHalls(f: CampusFeature): BuildingPart[] {
  const p = f.points,
    [a, b, c, d] = f.courtyard!;
  const wing = (points: MapPoint[], floors = 3) =>
    block(points, 'institute', floors, 3.65 * floors, ivory, pale);
  switch (f.id) {
    case 3812244: // Walter Hogan
      return [
        [p[0], p[1], c, b],
        [p[1], p[2], d, c],
        [p[2], p[3], a, d],
        [p[3], p[0], b, a],
      ].map((points) => foldedRoof(wing(points, 2), 1.45, 0));
    case 3812245: // Benigno Mayo
      return [
        wing([p[0], p[1], p[2], a, b, p[15]]),
        wing([...p.slice(2, 5), d, a]),
        wing([...p.slice(4, 14), c, d]),
        wing([p[13], p[14], p[15], b, c]),
      ];
    case 7874135: // Center for Math, Science and Technology
      return [
        wing([p[0], p[1], p[2], a, b]),
        wing([...p.slice(2, 7), d, a]),
        wing([p[6], p[7], c, d]),
        wing([...p.slice(7), p[0], b, c]),
      ];
    case 13223463: {
      // The spine between the Senior High courts joins both long bars.
      const [e, h, g, k] = f.secondCourtyard!;
      return [
        wing([...p.slice(0, 13), k, e, b, a], 4),
        wing([p[12], p[13], p[14], g, k], 4),
        wing([p[14], p[15], d, c, h, g], 4),
        wing([...p.slice(15), p[0], a, d], 4),
        wing([b, e, h, c], 4),
      ];
    }
    default:
      throw new Error('Missing courtyard layout for ' + f.id);
  }
}

// The radio dome's nine-sided base follows the survey. Rings converge on
// the zenith, so a flight over the rim clears it below the peak.
function radioDome(points: MapPoint[]) {
  const dome = block(points, 'dome', 1, 2.7, pale, ivory);
  const [x, z] = footprintCenter(points);
  const ring = (t: number) =>
    points.map(([u, v]): Vertex => [
      x + (u - x) * Math.cos(t),
      2.7 + 3.8 * Math.sin(t),
      z + (v - z) * Math.cos(t),
    ]);
  let prev = ring(0);
  for (let r = 1; r <= 6; r++) {
    const next = ring((r * Math.PI) / 12);
    prev.forEach((v, i) => {
      const j = (i + 1) % prev.length;
      dome.roof.push([v, prev[j], next[i]]);
      if (r < 6) dome.roof.push([next[i], prev[j], next[j]]);
    });
    prev = next;
  }
  dome.height += 3.8;
  return dome;
}

export function facilityParts(f: CampusFeature): BuildingPart[] {
  const { id, points: p } = f;
  const court = COURTS.get(id);
  if (id === LS_COURTS && court) {
    // Keep the shorter projecting bay separate so the two main ridges
    // sit over the playing surface and line up with its support rows.
    return [
      ...covered(
        { ...f, points: [p[0], p[1], p[2], p[3], p[7], p[8]] },
        court[0],
        court[1],
        court[2],
        court[3],
      ),
      ...covered({ ...f, points: p.slice(3, 8) }, 1, 1, 5.5, 1.35),
    ];
  }
  if (court) return covered(f, court[0], court[1], court[2], court[3]);
  if (f.courtyard) return courtyardHalls(f);
  const edge = longestWall(p);
  const hall = (
    kind: Facade,
    levels: number,
    h: number,
    wall = ivory,
    roof = red,
    front = edge,
    title = f.name,
  ) => block(p, kind, levels, h, wall, roof, title ? [front, title] : undefined);
  const pitchedHall = (
    kind: Facade,
    levels: number,
    h: number,
    rise: number,
    wall = ivory,
    roof = red,
    front = edge,
  ) => foldedRoof(hall(kind, levels, h, wall, roof, front), rise);
  switch (id) {
    case CELL_SITE:
      return [block(p, 'service', 1, f.height!, ivory, zinc)];
    case LS_POOL: {
      const deck = hall('pool', 1, 0.14, concrete, '#d7cbb2');
      const room = block(p.slice(3, 11), 'service', 1, 3.65, ivory, '#657b72');
      // Keep the strip of changing rooms along the far side of the deck.
      deck.points = [...p.slice(0, 4), ...p.slice(10)];
      return [deck, foldedRoof(room, 0.8), ...poolCover(p)];
    }
    case 25850724: {
      // From the field, three shallow gables cap the wide west return.
      // The long laboratory ends in a flat, stepped terrace above the
      // brick bays. Make both cuts on the original surveyed wall lines.
      const westEnd = between(p[1], p[2], 20.55 / 87.96);
      const south = between(p[1], p[2], 74.7 / 87.96);
      const north = between(p[6], p[5], 54.15 / 72.53);
      const west = block([p[0], p[1], westEnd, p[6], p[7]], 'observatory', 3, 13.65, ivory, pale);
      const main = block([westEnd, south, north, p[6]], 'observatory', 4, 14, ivory, pale, [
        2,
        f.name,
      ]);
      const east = block([south, ...p.slice(2, 6), north], 'observatory', 4, 14, brick, zinc);
      const parts = [foldedRoof(west, 1.05, 0, 3), foldedRoof(main, 1.16, 0), east];
      // Leave the terrace flyable inside its low parapet.
      for (let i = 0; i < east.points.length - 1; i++) {
        const frame = frontFrame(east.points, i);
        const parapet = block(
          rectangle(frame, 0, 0.15, frame.span, 0.24),
          'crown',
          1,
          14.64,
          brick,
          ivory,
        );
        parapet.underside = east.height;
        const rail = block(
          rectangle(frame, 0, 0.15, frame.span, 0.06),
          'crown',
          1,
          15.16,
          ivory,
          ivory,
        );
        rail.underside = 15.1;
        parts.push(parapet, rail);
      }
      return parts;
    }
    case 496027115:
      return [radioDome(p)];
    case 223485470:
    case 223485460:
      return [
        pitched(
          hall('institute', 2, 7.3, ivory, zinc),
          1.8,
          [footprintCenter(p)],
          p.map(() => 0),
        ),
      ];
    case 95475448: {
      // Irwin Theatre: stage house, faceted auditorium and low entry fan.
      const stage = block([...p.slice(0, 3), ...p.slice(23)], 'theater', 1, 14.6, ivory, red);
      const house = block([...p.slice(2, 8), ...p.slice(16, 24)], 'theater', 1, 11.4, ivory, red, [
        3,
        'Henry Lee Irwin Theatre',
      ]);
      const foyer = block(p.slice(7, 17), 'theater', 1, 5.6, ivory, red);
      return [stage, foldedRoof(house, 1.45, 2), foyer, ...portico(house, 11.2, 4.5, 4.2)];
    }
    case 25767004: {
      const moro = foldedRoof(
        hall('sports', 2, 12.25, '#ede9df', red, 1, 'Moro Lorenzo Sports Center'),
        3.6,
        1,
        1,
        true,
      );
      return [moro, ...portico(moro, 18, 5.25, 4.6, 0, 3)];
    }
    case 25775145:
      return [pitchedHall('sports', 2, 7.25, 1.5, ivory, '#588077')];
    case 25775138:
      return [pitchedHall('sports', 1, 5.6, 1.9, '#b7b4a8', zinc)];
    case 107394761:
      return [pitchedHall('sports', 1, 8.7, 3.3, ivory, '#749378')];
    case 25848770:
    case 120255630:
    case 25775072:
      return [
        pitchedHall(
          'chapel',
          1,
          id === 25848770 ? 5.5 : 6.9,
          id === 25775072 ? 7.2 : 4.1,
          ivory,
          id === 120255630 ? '#79967c' : red,
        ),
      ];
    case 1137565645: {
      const formation = hall('school', 4, 15.9, ivory, pale, 2);
      return [formation, ...portico(formation, 12, 4.8, 4)];
    }
    case 25849084:
      return [pitchedHall('school', 4, 14.6, 1.25, ivory, '#b9bba9', 4)];
    case 25849098:
    case 25849163:
    case 25849155:
      return [pitchedHall('school', 2, 7.85, 1.65, ivory, rust)];
    case 550825188:
    case 25848734:
    case 51061946:
    case 25848774:
    case 25848783:
    case 25849090:
    case 25849088:
    case 550825183:
    case 550825184:
      return [pitchedHall('school', 3, 10.8, 1.45, '#eee5d1', '#924449')];
    case 25775068:
    case 25848683:
      return [pitchedHall('grade', 1, 5.25, 3.45, ivory, red)];
    case 25775047:
    case 25775090:
    case 25775089:
    case 28845252:
      return [pitchedHall('grade', 2, 7.5, 1.65, ivory, rust)];
    case 25775102:
    case 25775095:
    case 25775074:
    case 25775075:
    case 25775084:
    case 25775096:
    case 872820279:
    case 872820278:
      return [pitchedHall('grade', 1, 3.8, 1.24, ivory, red)];
    case 107394780:
    case 120255624:
    case 107394779:
      return [pitchedHall('institute', 3, 11.4, 1.65, '#e5ddc5', '#749378')];
    case 160693276:
    case 160693277:
    case 160693278:
    case 160693279:
    case 107394781:
      return [hall('institute', 3, 11.8, '#d8d3bf', '#b1b3ac')];
    case 160457556:
    case 160457558:
    case 160457559:
    case 160693275:
    case 564176657:
      return [hall('institute', 3, 10.9, '#dcd4bc', '#957869')];
    case 160457562:
    case 160457560:
    case 316652658:
    case 316652659:
      return [
        pitchedHall(
          'institute',
          id === 160457562 ? 2 : 1,
          id === 160457562 ? 7.9 : 4.3,
          1.5,
          ivory,
          '#627975',
        ),
      ];
    case 25849430:
    case 28845159:
    case 160455799:
    case 25767024:
      return [hall('institute', 3, 10.95, '#e2d9c3', pale)];
    case 316682838:
    case 564169309:
    case 160457563:
    case 160456353:
    case 25795601:
    case 107394812:
    case 107394813:
    case 107394814:
    case 160455802:
      return [pitchedHall('institute', 2, 7.85, 1.55, ivory, rust)];
    case 795183887:
    case 795224330:
    case 795224331:
    case 25887169:
    case 25775148:
    case 316747997:
    case 287460631:
    case 795991880:
    case 795991881: {
      const open = covered(f, edge, 1, 3.35, 0.9);
      open[0].roofColor = '#924449';
      return open;
    }
    default: {
      // The remaining mapped outbuildings, booths, vaults and sheds have
      // no measured elevations. Avoid assigning them three classroom floors.
      const span = frontFrame(p, edge).span;
      const height = f.height === 10.5 ? (span < 10 ? 2.85 : span < 24 ? 3.55 : 4.2) : f.height!;
      return [
        pitchedHall(
          'service',
          1,
          height,
          Math.min(1.1, span * 0.09),
          '#d8d1be',
          span < 15 ? zinc : rust,
        ),
      ];
    }
  }
}
