import type { MapPoint, Obstacle } from '../flight/simulation';
import { touchesMember, type Member } from './building-geometry';
import type { Vertex } from './building-geometry';
import { frontFrame } from './campus-architecture';
import type { CampusData } from './core';
import { buildingBase } from './residences';
import type { GroundSampler } from './terrain';

export const CELL_SITE = 678527487;

type Strut = Member & { color: string };
type Aerial = { center: Vertex; yaw: number };

export function communicationTowers(
  data: CampusData,
  ground: GroundSampler,
  obstacles: Obstacle[],
) {
  const struts: Strut[] = [],
    aerials: Aerial[] = [];
  function mast([x, z]: MapPoint, base: number, height: number, painted: boolean) {
    const members: Member[] = [];
    function tube(a: Vertex, b: Vertex, radius: number, color: string) {
      const member = { a, b, radius, color };
      members.push(member);
      struts.push(member);
    }
    const stages = 14;
    const halfSpan = (t: number) => 0.67 + (1 - t) * height * 0.061;
    const corner = (i: number, j: number): Vertex => {
      const t = i / stages,
        w = halfSpan(t);
      return [
        x + (j % 4 < 2 ? w : -w),
        base + height * t,
        z + (j % 4 === 1 || j % 4 === 2 ? w : -w),
      ];
    };
    const steel = '#858782';
    for (let i = 0; i < stages; i++) {
      const color = painted ? (i % 4 < 2 ? '#a04d42' : '#e3dfcf') : steel;
      for (let j = 0; j < 4; j++) {
        const a = corner(i, j),
          b = corner(i + 1, j),
          c = corner(i + 1, j + 1);
        tube(a, b, 0.101, color);
        tube(b, c, 0.059, color);
        if (i % 2) tube(a, c, 0.058, color);
        else tube(corner(i, j + 1), b, 0.058, color);
      }
    }
    for (const i of [9, 13]) {
      const h = base + (height * i) / stages,
        w = halfSpan(i / stages);
      for (const sign of [-1, 1]) {
        tube([x - w, h, z + sign * w], [x + w, h, z - sign * w], 0.065, steel);
        for (const yaw of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
          const point = (depth: number): Vertex => [
            x + sign * w * Math.cos(yaw) + depth * Math.sin(yaw),
            h,
            z - sign * w * Math.sin(yaw) + depth * Math.cos(yaw),
          ];
          tube(point(w), point(w + 0.72), 0.07, steel);
          const center = point(w + 0.72);
          aerials.push({ center, yaw });
          // Enclose each narrow antenna panel in a vertical cylinder.
          members.push({
            a: [center[0], h - 0.87, center[2]],
            b: [center[0], h + 0.87, center[2]],
            radius: 0.19,
          });
        }
      }
    }
    const limit = halfSpan(0) + 0.2;
    obstacles.push({
      name: 'communications tower',
      min: [x - limit, base - 0.1, z - limit],
      max: [x + limit, base + height + 0.11, z + limit],
      intersects: (cx, y, cz, r, hh) => members.some((m) => touchesMember(m, cx, y, cz, r, hh)),
    });
  }

  // The two unpainted masts have mapped centres. Estimate heights and the
  // positions of the red/white pair on the cell site from the southern aerial.
  for (const p of data.communicationTowers) mast(p, ground(...p), p[1] < 425 ? 45 : 34, false);
  const site = data.features.find((f) => f.id === CELL_SITE);
  if (site) {
    const frame = frontFrame(site.points, 0);
    const roof = buildingBase(site, ground) + site.height!;
    mast(frame.point(-5.65, 7.4), roof, 34, true);
    mast(frame.point(5.65, 7.4), roof, 27, true);
  }
  return { struts, aerials };
}
