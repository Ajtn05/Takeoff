import type { MapPoint, Obstacle } from '../flight/simulation';
import { facadeFrame, footprintCenter, rectangle, solid } from './building-geometry';
import { frontFrame } from './campus-architecture';
import type { CampusFeature } from './core';
import type { GroundSampler } from './terrain';

export const MORO_LORENZO = 25775205;
export const OCAMPO = 25775206;
export const HS_TRACK = 25849472;
export const HS_FOOTBALL = 51061945;
export const LS_TENNIS = 107394763;

// Lane one is measured 30 cm out from the kerb. The painted football pitch
// sits slightly north of the oval centre, leaving room along Loyola Drive.
const RADIUS = 36.5;
export const TRACK = {
  radius: RADIUS,
  lanes: 8,
  laneWidth: 1.22,
  offset: 6,
  halfStraight: (400 - 2 * Math.PI * (RADIUS + 0.3)) / 4,
};
export const TRACK_EDGE = TRACK.radius + TRACK.lanes * TRACK.laneWidth;

// Fit an orthogonal pitch to both pairs of surveyed edges. Ocampo's two
// touchlines differ by almost a metre and run diagonally across campus.
export function pitchFrame(points: MapPoint[]) {
  const [a, b, c, d] = points;
  const dx = (d[0] - a[0] + c[0] - b[0]) / 2,
    dz = (d[1] - a[1] + c[1] - b[1]) / 2;
  const length = Math.hypot(dx, dz);
  const width = (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - d[0], c[1] - d[1])) / 2;
  const [cx, cz] = footprintCenter(points);
  const at = (x: number, z: number): MapPoint => [
    cx + (dz * x + dx * z) / length,
    cz + (-dx * x + dz * z) / length,
  ];
  return { at, length, width };
}

export function trackOutline(points: MapPoint[], radius: number) {
  const { at } = pitchFrame(points);
  const path: MapPoint[] = [];
  for (const side of [1, -1])
    for (let i = 0; i <= 48; i++) {
      const angle = (i * Math.PI) / 48;
      path.push(
        at(
          side * radius * Math.cos(angle),
          TRACK.offset + side * (TRACK.halfStraight + radius * Math.sin(angle)),
        ),
      );
    }
  return path;
}

export const GOAL = { halfWidth: 3.66, bar: 2.44, topDepth: 0.75, depth: 1.9, post: 0.06 };
export const FIELD_LIFT = 0.048;

export function footballEnds(feature: CampusFeature) {
  const { at, length, width } = pitchFrame(feature.points);
  // Positive depth runs behind each goal, away from the centre spot.
  return [-1, 1].map((side) =>
    facadeFrame(
      at((side * width) / 2, (side * length) / 2),
      at((-side * width) / 2, (side * length) / 2),
    ),
  );
}

export function goalObstacles(
  feature: CampusFeature,
  ground: GroundSampler,
  obstacles: Obstacle[],
) {
  const { halfWidth, bar, topDepth, depth, post } = GOAL;
  for (const frame of footballEnds(feature)) {
    const base = ground(...frame.point(0, 0)) + FIELD_LIFT;
    const goal = solid(
      rectangle(frame, 0, depth / 2, 2 * (halfWidth + post), depth + 2 * post),
      base,
      base + bar + post,
      'goal net',
    );
    // The mouth is open. Behind the crossbar the back net slopes towards
    // the turf, so both the inside and the space over the slope are flyable.
    goal.intersects = (x, y, z, radius, hh) => {
      const [u, d] = frame.local(x, z);
      const reach = radius + post;
      const back = (h: number) =>
        depth - (depth - topDepth) * Math.max(0, Math.min(1, (h - base) / bar));
      return (
        d <= back(y - hh) + reach &&
        (Math.abs(u) >= halfWidth - reach ||
          d >= back(y + hh) - reach ||
          y + hh >= base + bar - post)
      );
    };
    obstacles.push(goal);
    for (const side of [-1, 1]) {
      const u = (side * frame.span) / 2;
      obstacles.push(solid(rectangle(frame, u, 0, 0.05, 0.05), base, base + 1.58, 'corner flag'));
      obstacles.push(
        solid(rectangle(frame, u + 0.18, 0, 0.38, 0.11), base + 1.28, base + 1.58, 'corner flag'),
      );
    }
  }
}

// Screen faces the south end. The east terrace has access aisles between
// its four sections and a break at the middle floodlight.
export function stadiumLayout(points: MapPoint[]) {
  const { at } = pitchFrame(points);
  const scoreboard = facadeFrame(at(-5.5, -83.6), at(-0.5, -83.6));
  const stands = [-32, -12, 12, 32].map((z) => facadeFrame(at(49, z - 9), at(49, z + 9)));
  return { scoreboard, stands };
}
export const SEAT_ROWS = 5;
export const SEAT_RISE = 0.36;
export const SEAT_DEPTH = 0.82;
export function stadiumObstacles(points: MapPoint[], base: number, obstacles: Obstacle[]) {
  const { scoreboard, stands } = stadiumLayout(points);
  obstacles.push(
    solid(rectangle(scoreboard, 0, 0, 5, 0.42), base + 2.5, base + 6.5, 'Moro Lorenzo scoreboard'),
  );
  for (const u of [-1.45, 1.45])
    obstacles.push(
      solid(rectangle(scoreboard, u, 0, 0.24, 0.24), base, base + 2.5, 'scoreboard support'),
    );
  for (const frame of stands) {
    for (let i = 0; i < SEAT_ROWS; i++)
      obstacles.push(
        solid(
          rectangle(frame, 0, (i + 0.5) * SEAT_DEPTH, frame.span, SEAT_DEPTH),
          base,
          base + (i + 1) * SEAT_RISE,
          'track bleachers',
        ),
      );
    obstacles.push(
      solid(
        rectangle(frame, 0, SEAT_ROWS * SEAT_DEPTH - 0.08, frame.span, 0.1),
        base + SEAT_ROWS * SEAT_RISE,
        base + SEAT_ROWS * SEAT_RISE + 1,
        'bleacher railing',
      ),
    );
  }
}

export const TENNIS_CENTERS = [-8, 8];
export const NET_HALF = 6.4;
export const netHeight = (u: number) => 0.914 + (1.07 - 0.914) * (u / NET_HALF) ** 2;
export function tennisLayout(points: MapPoint[]) {
  const frame = frontFrame(points, 0);
  const depth = (frame.local(...points[2])[1] + frame.local(...points[3])[1]) / 2;
  const [a, b, c, d] = rectangle(frame, 0, depth / 2, frame.span, depth);
  // Walk in from the PE Department without crossing a fence panel.
  const fence = [frame.point(-1.2, depth), d, a, b, c, frame.point(1.2, depth)];
  return { frame, depth, fence };
}
export function tennisObstacles(points: MapPoint[], base: number, obstacles: Obstacle[]) {
  const { frame, depth } = tennisLayout(points);
  for (const u of TENNIS_CENTERS) {
    const net = solid(
      rectangle(frame, u, depth / 2, 2 * NET_HALF + 0.1, 0.1),
      base,
      base + FIELD_LIFT + 1.07,
      'tennis net',
    );
    net.topAt = (x, z) => base + FIELD_LIFT + netHeight(frame.local(x, z)[0] - u);
    obstacles.push(net);
  }
}
