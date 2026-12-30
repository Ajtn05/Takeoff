import type { MapPoint, Obstacle } from '../flight/simulation';
import { facadeFrame, rectangle, solid } from './building-geometry';
import { between } from './streets';
import type { CampusData } from './core';
import type { GroundSampler } from './terrain';

export const MASTERSON_NORTHBOUND = 205611775;
export const MASTERSON_JUNCTION = 795991872;
export const MASTERSON_TWO_WAY = 205611776;
export const GANTRY_CLEARANCE = 4.88;

// The two blue signs in the September 2025 photographs face opposite
// directions on either side of the Parade Loop and Jesuit Residence exits.
export function masterson(data: CampusData, ground: GroundSampler, obstacles: Obstacle[]) {
  function approach(id: number, index: number, t: number, reverse: boolean) {
    const path = data.features.find((f) => f.id === id)!.points;
    const a = path[index],
      b = path[index + 1];
    const [x, z] = between(a, b, t);
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const scale = (reverse ? -4.45 : 4.45) / Math.hypot(dx, dz);
    const frame = facadeFrame([x + dz * scale, z - dx * scale], [x - dz * scale, z + dx * scale]);
    const base = ground(x, z);
    const bottom = base + GANTRY_CLEARANCE;
    obstacles.push(
      solid(rectangle(frame, 0, 0, frame.span, 0.23), bottom, bottom + 1.43, 'direction sign'),
    );
    const supports = [-frame.span / 2, frame.span / 2].map((u) => {
      const y = ground(...frame.point(u, 0));
      obstacles.push(solid(rectangle(frame, u, 0, 0.23, 0.23), y, bottom + 1.43, 'sign post'));
      return { u, y };
    });
    return { frame, base, bottom, supports, reverse };
  }
  const north = approach(MASTERSON_NORTHBOUND, 3, 0.78, false);
  const south = approach(MASTERSON_TWO_WAY, 1, 0.41, true);
  const cabinets = [north.frame.point(-7.85, 10), south.frame.point(7.84, 10)];
  for (const [x, z] of cabinets) {
    const h = ground(x, z);
    obstacles.push(
      solid(
        rectangle(facadeFrame([x - 1, z], [x + 1, z]), 0, 0, 2.15, 1.24),
        h,
        h + 1.78,
        'electrical cabinet',
      ),
    );
  }
  const cones: MapPoint[] = [];
  for (let i = 0; i < 5; i++) {
    const p = north.frame.point(-0.69, 27.8 + 3.55 * i);
    const [x, z] = p,
      base = ground(x, z);
    obstacles.push({
      name: 'traffic cone',
      min: [x - 0.2, base, z - 0.2],
      max: [x + 0.2, base + 0.83, z + 0.2],
    });
    cones.push(p);
  }
  return { north, south, cabinets, cones };
}
