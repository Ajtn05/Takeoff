import type { MapPoint } from '../flight/simulation';
import { roadSpans, type RoadSpan } from './campus-roads';
import { between, strip } from './streets';
import type { NeighborhoodData } from './surroundings';

type Crossing = NeighborhoodData['footbridges'][number];
const distance = (a: MapPoint, b: MapPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const halfWidth = 1.4;
const landing = 1.26;

// The mapped nodes are the centres of the turns. Let the level deck run
// past each node and interrupt only the railing that faces an approach.
export function footbridgePlan({ points, stairs, link }: Crossing) {
  const path = points.slice();
  const last = path.length - 1;
  for (const [i, j] of [
    [0, 1],
    [last, last - 1],
  ])
    path[i] = between(points[i], points[j], -landing / distance(points[i], points[j]));

  const approaches = stairs.map(([node, foot]) => {
    const run = distance(node, foot);
    // Shift the flight to the edge of the landing, keeping its mapped
    // run so the stair slope stays consistent with the surveyed path.
    const start = between(node, foot, halfWidth / run);
    const end = between(node, foot, 1 + halfWidth / run);
    return { start, end, span: roadSpans([start, end], 2.1)[0] };
  });
  const openings = approaches.map(({ start }) => ({ start, radius: 1.07 }));
  const connector = link ? link.slice() : [];
  if (link) {
    connector[0] = between(link[0], link[1], halfWidth / distance(link[0], link[1]));
    openings.push({ start: connector[0], radius: 1.46 });
  }
  const spans = roadSpans(path, 2 * halfWidth);
  const crossing = spans.map((span, i) => {
    const rails: RoadSpan[] = [];
    const w = 0.12 / (2 * halfWidth);
    for (const side of [0, 1 - w]) {
      const rail = strip(span, side, side + w);
      const [a, b] = rail;
      const len = distance(a, b);
      let lo = 0,
        hi = 1;
      for (const { start, radius } of openings) {
        const t =
          ((start[0] - a[0]) * (b[0] - a[0]) + (start[1] - a[1]) * (b[1] - a[1])) / (len * len);
        if (distance(start, between(a, b, t)) > 0.55) continue;
        if (t < 0.5) lo = Math.max(lo, t + radius / len);
        else hi = Math.min(hi, t - radius / len);
      }
      if ((hi - lo) * len > 0.14) rails.push(strip(rail, 0, 1, lo, hi));
    }
    const [a, b, c, d] = span;
    const endRails: RoadSpan = [a, d, c, b];
    const depth = 0.12 / distance(a, b);
    if (!i) rails.push(strip(endRails, 0, depth));
    if (i === spans.length - 1) rails.push(strip(endRails, 1 - depth, 1));
    return { span, rails };
  });
  return { crossing, approaches, connector: roadSpans(connector, 2 * halfWidth) };
}

// A shallow barrel roof in eight folded sections. Side posts start
// on the parapet, leaving the centre lane and turn landings open.
export const EAVE = 2.36;
export const crownHeight = (fraction: number) => EAVE + 0.59 * (1 - (2 * fraction - 1) ** 2);
export const ROOF_BAYS = 8;
