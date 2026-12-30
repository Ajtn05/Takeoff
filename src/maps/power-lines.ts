import type { MapPoint, Obstacle } from '../flight/simulation';
import { facadeFrame, touchesMember, type Member, type Vertex } from './building-geometry';
import type { CampusData, PowerSupport } from './core';
import { between } from './streets';
import type { Neighborhood } from './surroundings';
import type { GroundSampler } from './terrain';

export type PowerMember = Member & { color: string; taper?: boolean };
const steel = '#939798',
  dark = '#474b4b',
  porcelain = '#536365';
const radius = 0.026;

// The source mixes footprints and individual pole surveys. Move the post
// at Hawthorne out of the podium and keep the next span on the road side.
function position(s: PowerSupport): MapPoint {
  const [x, z] = s.point;
  if (s.id === 14253763040 || s.id === 14253763039) return [x + 1.9, z];
  return s.point;
}

function support(
  s: PowerSupport | { point: MapPoint; kind: 'distribution' },
  before: MapPoint,
  after: MapPoint,
  ground: GroundSampler,
  obstacles: Obstacle[],
  pieces: PowerMember[],
) {
  const [x, z] = s.kind === 'distribution' ? s.point : position(s);
  const base = ground(x, z);
  const yaw = Math.atan2(after[0] - before[0], after[1] - before[1]);
  // Face the insulators toward the street, including at the angle poles.
  const side = Math.cos(yaw) < 0 ? -1 : 1;
  const dx = side * Math.cos(yaw),
    dz = -side * Math.sin(yaw);
  const frame = facadeFrame([x - dx, z - dz], [x + dx, z + dz]);
  const at = (u: number, h: number, d = 0) => frame.vertex(u, base + h, d);
  const members: PowerMember[] = [];
  function bar(a: Vertex, b: Vertex, r: number, color = steel, taper = false) {
    if (a[1] > b[1]) [a, b] = [b, a];
    members.push({ a, b, radius: r, color, taper });
  }
  const anchors: Vertex[] = [];
  if (s.kind === 'distribution') {
    bar(at(0, -0.16), at(0, 14.95), 0.19, '#b8b8ad', true);
    bar(at(0, 0.22, 0.174), at(0, 10.52, 0.118), 0.034, dark);
    for (const h of [1.15, 1.28, 4.4, 7.6, 9.6, 10.3]) bar(at(0, h), at(0, h + 0.065), 0.192, dark);
    for (const h of [11.42, 12.99, 14.56]) {
      bar(at(0, h), at(-0.91, h), 0.057, dark);
      bar(at(0, h - 0.37), at(-0.73, h), 0.034, dark);
      for (const u of [-0.83, -0.29]) {
        bar(at(u, h), at(u, h + 0.24), 0.048, porcelain);
        for (const y of [0.07, 0.15]) bar(at(u, h + y), at(u, h + y + 0.034), 0.093, porcelain);
      }
      anchors.push(at(-0.83, h + 0.22));
      // Slack jumper between the porcelain stand-offs on the street side.
      for (let i = 0; i < 8; i++) {
        const p = (t: number) =>
          at(
            -0.83 + t * 0.54,
            h + 0.22 - Math.sin(t * Math.PI) * 0.32,
            Math.sin(t * Math.PI) * 0.24,
          );
        bar(p(i / 8), p((i + 1) / 8), 0.02, '#2c2a29');
      }
    }
    // A coiled service loop below the three arms.
    const coil = (i: number) =>
      at(-0.19, 9.72 + 0.42 * Math.sin((i * Math.PI) / 8), 0.42 * Math.cos((i * Math.PI) / 8));
    for (let i = 0; i < 16; i++) bar(coil(i), coil(i + 1), 0.041, '#292827');
    bar(at(0, 9.72, 0), at(-0.19, 10.14, 0), 0.037, dark);
  } else if (s.kind === 'pole') {
    bar(at(0, -0.25), at(0, 25.45), 0.265, '#a6a59c', true);
    for (const h of [0.21, 1.24, 1.37, 16.75, 24.87])
      bar(at(0, h), at(0, h + 0.091), h < 2 ? 0.28 : 0.202, dark);
    for (const h of [18.65, 21.28, 23.91]) {
      bar(at(0, h), at(2.25, h), 0.085);
      bar(at(0, h + 0.7), at(1.68, h), 0.056);
      bar(at(0, h - 0.17), at(0, h + 0.18), 0.21, dark);
      bar(at(1.02, h), at(2.16, h), 0.083, porcelain);
      for (let j = 0; j < 8; j++)
        bar(at(1.05 + j * 0.14, h), at(1.109 + j * 0.14, h), 0.142, porcelain);
      anchors.push(at(2.22, h));
    }
  } else {
    const wood = s.kind === 'frame';
    if (wood) {
      for (const sign of [-1, 1]) {
        bar(at(sign * 2.26, -0.4), at(sign * 2.26, 23.55), 0.19, '#745643', true);
        bar(at(sign * 2.26, 13), at(-sign * 2.26, 21), 0.074, dark);
      }
    } else {
      const leg = (i: number, j: number) => {
        const w = 2.48 - i * 0.167;
        return at(j % 4 < 2 ? w : -w, 2.49 * i - 0.18, j % 4 === 1 || j % 4 === 2 ? w : -w);
      };
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 4; j++) {
          const a = leg(i, j),
            b = leg(i + 1, j),
            c = leg(i + 1, j + 1);
          bar(a, b, 0.115);
          bar(b, c, 0.069);
          bar(a, c, 0.06);
          bar(leg(i, j + 1), b, 0.06);
        }
    }
    bar(at(-4, 23.15), at(4, 23.15), 0.13, wood ? '#725949' : steel);
    for (const sign of [-1, 1])
      bar(at(sign * (wood ? 2.26 : 1), 20.73), at(sign * 3.92, 23.15), 0.079, dark);
    for (const u of [-3.78, 0, 3.78]) {
      bar(at(u, 21.89), at(u, 23.15), 0.07, dark);
      for (let j = 0; j < 8; j++)
        bar(at(u, 22 + j * 0.13), at(u, 22.055 + j * 0.13), 0.14, porcelain);
      anchors.push(at(u, 21.89));
    }
  }
  pieces.push(...members);
  const reach = s.kind === 'distribution' ? 1.07 : s.kind === 'pole' ? 2.42 : 4.2;
  obstacles.push({
    name: 'utility pole',
    min: [x - reach, base - 0.4, z - reach],
    max: [x + reach, base + (s.kind === 'distribution' ? 15.1 : 25.72), z + reach],
    intersects: (x, y, z, r, hh) => members.some((m) => touchesMember(m, x, y, z, r, hh)),
  });
  return { point: [x, z] as MapPoint, frame, base, anchors, kind: s.kind };
}

export function utilityLines(
  data: CampusData,
  ground: GroundSampler,
  obstacles: Obstacle[],
  city: Neighborhood,
  clear: (x: number, z: number) => boolean,
) {
  const pieces: PowerMember[] = [];
  const poles = new Map<number, ReturnType<typeof support>>();
  const cables: [Vertex, Vertex][] = [];
  function span(start: Vertex, end: Vertex) {
    const length = Math.hypot(end[0] - start[0], end[2] - start[2]);
    const steps = Math.max(2, Math.ceil(length / 11));
    // A parabolic approximation is sufficient at this span-to-sag ratio.
    const sag = Math.min(2.35, length * length * 0.000143);
    let a = start;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const b: Vertex = [
        start[0] + (end[0] - start[0]) * t,
        start[1] + (end[1] - start[1]) * t - 4 * sag * t * (1 - t),
        start[2] + (end[2] - start[2]) * t,
      ];
      cables.push([a, b]);
      const wire = a[1] < b[1] ? { a, b, radius } : { a: b, b: a, radius };
      obstacles.push({
        name: 'overhead cable',
        min: [Math.min(a[0], b[0]) - radius, wire.a[1] - radius, Math.min(a[2], b[2]) - radius],
        max: [Math.max(a[0], b[0]) + radius, wire.b[1] + radius, Math.max(a[2], b[2]) + radius],
        intersects: (x, y, z, r, hh) => touchesMember(wire, x, y, z, r, hh),
      });
      a = b;
    }
  }
  for (const { supports } of data.powerLines) {
    let previous: Vertex[] | undefined;
    for (const [i, s] of supports.entries()) {
      let pole = poles.get(s.id);
      if (!pole) {
        pole = support(
          s,
          position(supports[i - 1] ?? s),
          position(supports[i + 1] ?? s),
          ground,
          obstacles,
          pieces,
        );
        poles.set(s.id, pole);
      }
      if (previous) for (let j = 0; j < 3; j++) span(previous[j], pole.anchors[j]);
      previous = pole.anchors;
    }
  }
  // The lower line in the Gate 1 street photographs follows the eastern
  // pavement. Infer its supports from the kerb, skipping drives and stairs.
  const verge: MapPoint[] = [];
  for (const { street, spans } of city.paths) {
    if (
      !street.avenue ||
      street.bridge ||
      !street.cycleLane ||
      street.points[0][1] < street.points.at(-1)![1]
    )
      continue;
    for (const [a, b, c, d] of spans) {
      for (let z = -164; z < 585; z += 38) {
        if (z < c[1] || z >= d[1]) continue;
        for (const shift of [0, -5, 5, -10, 10]) {
          const t = (z + shift - d[1]) / (c[1] - d[1]);
          if (t < 0 || t > 1) continue;
          const p = [1.52, 0.58, 2.08]
            .map((offset) => between(between(d, c, t), between(a, b, t), -offset / street.width))
            .find((p) => clear(...p));
          if (p) {
            verge.push(p);
            break;
          }
        }
      }
    }
  }
  verge.sort((a, b) => a[1] - b[1]);
  const lower = verge.map((point, i) =>
    support(
      { point, kind: 'distribution' },
      verge[i - 1] ?? point,
      verge[i + 1] ?? point,
      ground,
      obstacles,
      pieces,
    ),
  );
  for (let i = 1; i < lower.length; i++) {
    if (lower[i].point[1] - lower[i - 1].point[1] > 90) continue;
    for (let j = 0; j < 3; j++) span(lower[i - 1].anchors[j], lower[i].anchors[j]);
  }
  return { poles: [...poles.values(), ...lower], pieces, cables, radius };
}
