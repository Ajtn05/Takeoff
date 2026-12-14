import type { RoadSpan } from './campus-roads';
import type { Neighborhood } from './surroundings';
import type { GroundSampler } from './terrain';
import { between, motorWidth } from './streets';

export interface RoadPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface TrafficLane {
  poses: RoadPose[];
  length: number;
  speed: number;
}

// Katipunan runs monotonically north/south through the map. Sample by
// northing, so vehicles in neighbouring lanes stay on the same cross section.
// Both recycling points lie beyond the flight boundary.
const STEP = 2;
const NORTH = -1250,
  SOUTH = 1240;
const length = SOUTH - NORTH;

export function avenueLanes(city: Neighborhood, ground: GroundSampler): TrafficLane[] {
  const lanes: TrafficLane[] = [];
  for (const direction of [-1, 1]) {
    const roads = city.paths.filter(
      ({ street: s }) => s.avenue && Math.sign(s.points.at(-1)![1] - s.points[0][1]) === direction,
    );
    // The shorter two-lane surface roads share a node with the raised
    // route. Send the outer stream down these roads instead of the ramp.
    const split = Math.min(
      ...roads
        .filter(({ street }) => street.lanes === 2)
        .flatMap(({ street }) => street.points.map((p) => p[1])),
    );
    for (const stream of [0, 1, 2]) {
      const sections: { x0: number; x1: number; z0: number; z1: number; deck?: GroundSampler }[] =
        [];
      for (const { street, spans } of roads) {
        const n = street.lanes!;
        const service = n === 2;
        const fork = street.points.every((p) => p[1] >= split);
        if (fork && service !== (stream === 2)) continue;
        const lane = service
          ? 1
          : stream === 0
            ? 0
            : stream === 2 || fork
              ? n - 1
              : Math.floor(n / 2);
        const t = ((lane + 0.5) * motorWidth(street)) / (n * street.width);
        const add = ([a, b, c, d]: RoadSpan, deck?: GroundSampler) => {
          const [x0, z0] = between(a, d, t),
            [x1, z1] = between(b, c, t);
          sections.push({ x0, z0, x1, z1, deck });
        };
        if (street.bridge) {
          for (const d of city.decks) {
            if (d.street === street) add(d.obstacle.footprint! as RoadSpan, d.obstacle.topAt);
          }
        } else for (const span of spans) add(span);
      }
      sections.sort((a, b) => direction * (a.z0 - b.z0));
      const samples: { x: number; z: number; deck?: GroundSampler }[] = [];
      let i = 0;
      for (let distance = 0; distance <= length; distance += STEP) {
        const z = (direction > 0 ? NORTH : SOUTH) + direction * distance;
        while (i + 1 < sections.length && direction * (z - sections[i].z1) > 0) i++;
        const { x0, x1, z0, z1, deck } = sections[i];
        const x = x0 + ((x1 - x0) * (z - z0)) / (z1 - z0);
        samples.push({ x, z, deck });
      }
      // Taper lane changes across 28 m at the OSM way boundaries. Sample
      // elevation after smoothing to keep tyres on the rendered triangles.
      const poses = samples.map(({ z, deck }, i) => {
        let total = 0,
          weight = 0;
        for (let j = -7; j <= 7; j++) {
          const p = samples[i + j];
          if (!p) continue;
          total += p.x * (8 - Math.abs(j));
          weight += 8 - Math.abs(j);
        }
        const x = total / weight;
        return { x, z, y: deck ? deck(x, z) : ground(x, z) + 0.088, yaw: 0, pitch: 0 };
      });
      poses.forEach((p, i) => {
        const a = poses[i - 1] ?? p,
          b = poses[i + 1] ?? p;
        // Unwrap at south so interpolation cannot spin through 360 degrees.
        p.yaw = Math.atan((b.x - a.x) / (b.z - a.z)) + (direction > 0 ? Math.PI : 0);
        p.pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
      });
      lanes.push({ poses, length, speed: (direction > 0 ? 13.8 : 10.9) - stream * 1.65 });
    }
  }
  return lanes;
}

export function trafficPose(lane: TrafficLane, distance: number, out: RoadPose): RoadPose {
  const u = (distance % lane.length) / STEP;
  const i = Math.floor(u),
    t = u - i;
  const a = lane.poses[i],
    b = lane.poses[i + 1];
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  out.yaw = a.yaw + (b.yaw - a.yaw) * t;
  out.pitch = a.pitch + (b.pitch - a.pitch) * t;
  return out;
}
