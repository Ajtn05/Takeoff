import type { AircraftEnvelope } from '../flight/aircraft';
import { TAKEOFF_HEIGHT, findObstacle, pointInPolygon, type Obstacle } from '../flight/simulation';
import type { PhotoSpot, TrainingMap } from './maps';

// Some photo spots sit much closer to trees and buildings than a rotor span.
// Test the whole automatic climb, then try progressively wider rings while
// keeping the original subject, route ID and the map's stored pad intact.
export function launchSpot(
  map: TrainingMap,
  spot: PhotoSpot,
  aircraft: AircraftEnvelope,
  obstacles: Obstacle[],
): PhotoSpot {
  const { bounds, ground } = map;
  const { pad, target } = spot;
  const clear = (x: number, z: number, heading: number) => {
    if (
      x < bounds.minX ||
      x > bounds.maxX ||
      z < bounds.minZ ||
      z > bounds.maxZ ||
      (bounds.footprint && !pointInPolygon(x, z, bounds.footprint))
    )
      return false;
    const start = ground(x, z) + aircraft.restHeight;
    // Tree crowns and branches use ellipsoids. Expanding the height of
    // a single box at mid-climb misses contact near the top of the crown.
    for (let rise = 0; rise <= TAKEOFF_HEIGHT; rise += 0.25) {
      if (findObstacle(obstacles, { x, y: start + rise, z }, aircraft, heading)) return false;
    }
    return true;
  };
  if (clear(pad.x, pad.z, spot.heading)) return spot;
  for (let distance = 1; distance <= 120; ++distance) {
    const samples = Math.max(16, Math.ceil(Math.PI * distance));
    for (let i = 0; i < samples; i++) {
      const angle = spot.heading + (2 * Math.PI * i) / samples;
      const x = pad.x - Math.sin(angle) * distance,
        z = pad.z + Math.cos(angle) * distance;
      const heading = Math.atan2(target[0] - x, z - target[2]);
      if (clear(x, z, heading)) return { ...spot, pad: { x, z }, heading };
    }
  }
  return spot;
}
