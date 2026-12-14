import type { MapPoint } from '../flight/simulation';
import { roadSpans, type RoadSpan } from './campus-roads';
import type { Street } from './surroundings';

export const distanceToSegmentSq = (x: number, z: number, a: MapPoint, b: MapPoint): number => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq));
  const rx = x - a[0] - t * dx;
  const rz = z - a[1] - t * dz;
  return rx * rx + rz * rz;
};

export function between(a: MapPoint, b: MapPoint, t: number): MapPoint {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// Fractions across each mitered end keep paint inside the same bent
// quadrilateral as its road. A dash can start or finish inside a span.
export function strip(
  [a, b, c, d]: RoadSpan,
  left: number,
  right: number,
  start = 0,
  end = 1,
): RoadSpan {
  const l = between(a, d, left),
    r = between(a, d, right),
    u = between(b, c, left),
    v = between(b, c, right);
  return [between(l, u, start), between(l, u, end), between(r, v, end), between(r, v, start)];
}

export function motorWidth(street: Street) {
  return street.width - (street.cycleLane ? 1.35 : 0);
}

export function markings(
  span: RoadSpan,
  street: Street,
  distance: number,
  startGap = 0,
  endGap = 0,
) {
  const { width, cycleLane, lanes = 1 } = street;
  const [a, b, c, d] = span;
  const length = Math.hypot(b[0] + c[0] - a[0] - d[0], b[1] + c[1] - a[1] - d[1]) / 2;
  const paint: RoadSpan[] = [];
  const line = (offset: number, w: number, from: number, to: number) => {
    if (to > from)
      paint.push(
        strip(span, (offset - w / 2) / width, (offset + w / 2) / width, from / length, to / length),
      );
  };
  const motor = motorWidth(street);
  const end = length - endGap;
  line(0.26, 0.15, startGap, end);
  line(width - 0.26, 0.15, startGap, end);
  if (cycleLane) line(motor, 0.17, startGap, end);
  // Advance by chainage, including short segments at bends and junctions.
  for (let j = 1; j < lanes; j++)
    for (let t = -(distance % 9); t < end; t += 9)
      line((j * motor) / lanes, 0.15, Math.max(t, startGap), Math.min(t + 3.25, end));
  return { paint, length };
}

// OSM splits a carriageway at lane changes. Taper the ends together on
// the shared node instead of leaving a step between two asphalt widths.
export function streetSpans(streets: Street[]) {
  interface End {
    edge: [MapPoint, MapPoint];
    incoming?: RoadSpan[];
    bridge?: string;
  }
  const ends = new Map<string, End[]>();
  const paths = streets.map((street) => {
    const spans = roadSpans(street.points, street.width);
    if (street.avenue && spans.length) {
      // At the seven-lane flare opposite the gym the surveyed centerline
      // is off centre. Keep the inner edge west of the northbound ramp.
      if (street.lanes === 7) {
        const sections = [spans[0][0], ...spans.map((s) => s[1])];
        for (const p of sections) p[0] = Math.min(p[0], -477.6 - (p[1] - 421) * 0.055);
      }
      const join = (point: MapPoint, edge: End['edge'], incoming?: RoadSpan[]) => {
        const key = point.join(',');
        const list = ends.get(key) ?? [];
        list.push({ edge, incoming, bridge: street.bridge });
        ends.set(key, list);
      };
      join(street.points[0], [spans[0][0], spans[0][3]]);
      join(street.points.at(-1)!, [spans.at(-1)![1], spans.at(-1)![2]], spans);
    }
    return { street, spans };
  });
  for (const list of ends.values()) {
    if (list.length === 3) {
      // The two slipways share one OSM node with the through lanes at
      // each fork. Split the wide end once instead of superimposing the
      // two departing roads, their cycle lanes and all their stripes.
      const width = ({ edge: [a, b] }: End) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const [full, main, slip] = list.sort((a, b) => width(b) - width(a));
      const t = width(main) / (width(main) + width(slip));
      const middle = between(...full.edge, t);
      for (const k of [0, 1]) {
        main.edge[0][k] = full.edge[0][k];
        main.edge[1][k] = slip.edge[0][k] = middle[k];
        slip.edge[1][k] = full.edge[1][k];
      }
      // Northbound, the two traces begin to converge before their
      // shared node. Stitch corresponding sections back to the first
      // clear gap. Consecutive spans share the same corner objects.
      if (main.incoming && slip.incoming) {
        const across = full.edge[1][0] - full.edge[0][0];
        for (let i = 1; i <= Math.min(main.incoming.length, slip.incoming.length); i++) {
          const a = main.incoming.at(-i)![3],
            b = slip.incoming.at(-i)![0];
          if (Math.abs(a[1] - b[1]) > 3 || (a[0] - b[0]) * across <= 0) break;
          for (const k of [0, 1]) a[k] = b[k] = (a[k] + b[k]) / 2;
        }
      }
      continue;
    }
    if (list.length !== 2) continue;
    for (const i of [0, 1]) {
      const a = list[0].edge[i],
        b = list[1].edge[i];
      // Deck sections are subdivided separately for their elevation curve.
      // Match the surface road to their unmodified end tangent.
      const t = list[0].bridge ? 0 : list[1].bridge ? 1 : 0.5;
      a[0] = b[0] = a[0] + (b[0] - a[0]) * t;
      a[1] = b[1] = a[1] + (b[1] - a[1]) * t;
    }
  }
  return paths;
}

// The median varies in width between the two one-way traces. Sample
// their inner edges rather than running a fixed offset through a lane.
export function avenueMedian(paths: ReturnType<typeof streetSpans>) {
  const sides = paths
    .filter(({ street: s }) => s.avenue && !s.bridge && s.lanes !== 2)
    .flatMap(({ spans }) => spans);
  const rows: { left: MapPoint; right: MapPoint }[] = [];
  // Stay between the two through carriageways when service lanes split
  // off by the gym. The raised flyover starts just past this point.
  for (let z = -1190; z <= 580; z += 5) {
    const edges: number[] = [];
    for (const [a, b] of sides) {
      if (a[1] > z === b[1] > z) continue;
      edges.push(between(a, b, (z - a[1]) / (b[1] - a[1]))[0]);
    }
    if (edges.length !== 2) continue;
    rows.push({ left: [Math.min(...edges), z], right: [Math.max(...edges), z] });
  }
  return rows;
}
