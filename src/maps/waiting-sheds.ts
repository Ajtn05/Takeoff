import type { Obstacle } from '../flight/simulation';
import { facadeFrame, rectangle } from './building-geometry';
import { solid } from './katipunan';
import type { GroundSampler } from './terrain';
import type { CampusData } from './maps';
import { buildingBase } from './residences';
import { campusRoadWidth } from './campus-roads';
import { distanceToSegmentSq } from './streets';

// The first shelter has a mapped roof and columns. The other platforms
// are fitted to the nearest kerb, leaving through roads and stairs clear.
// Coordinates are in the same local projection as the OSM campus extract.
const stops: [string, number, number, number, number, number][] = [
  // Stop, centre X/Z, bearing of the opening, canopy width and depth.
  ['Parade Loop', 95.97, -116.18, -0.553, 8.73, 4.1], // way 287460631
  ['Leong Hall', -300.94, -101.86, -2.61, 6.8, 3.3], // node 3653669400
  ['Seminary Road', 201.65, 406.6, -1.37, 6.2, 3.4], // node 3228421875
  ['JSEC', -72, 357.5, -3.014, 6.4, 3.2], // node 6026589456
  ['Grade School', -438.58, 579.94, -3.124, 4.18, 3.6], // way 316754125
  ['Gate 2.5', -453, 310.8, -1.553, 8.6, 3.5], // node 10264293397
  ['Blue Eagle Gym', -427.9, 453.7, -3.103, 6.8, 3.6],
];

// A pull-in beside Father Masterson Drive, just west of the gym stop.
// Use the axle heights for the body pitch so both tyres meet the bay.
export const GYM_SHUTTLE = facadeFrame([-437.45, 451.82], [-431.15, 451.56]);
export function shuttlePose(ground: GroundSampler) {
  const at = (u: number) => ground(...GYM_SHUTTLE.point(u, 0)) + 0.057;
  const front = at(1.79),
    rear = at(-1.59);
  const grade = (front - rear) / 3.38;
  const base = front - 1.79 * grade;
  return { base, grade };
}

export function waitingSheds(data: CampusData, ground: GroundSampler, obstacles: Obstacle[]) {
  const roads = data.features.filter((f) => f.kind === 'road');
  const { base, grade } = shuttlePose(ground);
  const vehicle = solid(
    rectangle(GYM_SHUTTLE, 0, 0, 5.56, 1.67),
    base - 3 * Math.abs(grade),
    base + 2.76 + 3 * Math.abs(grade),
    'parked e-jeep',
  );
  vehicle.topAt = (x, z) => base + 2.76 + grade * GYM_SHUTTLE.local(x, z)[0];
  obstacles.push(vehicle);
  return stops.map(([name, x, z, yaw, width, depth], i) => {
    const dx = (width * Math.cos(yaw)) / 2,
      dz = (-width * Math.sin(yaw)) / 2;
    const frame = facadeFrame([x - dx, z - dz], [x + dx, z + dz]);
    const footprint = rectangle(frame, 0, 0, width, depth);
    const existing = i === 0;
    const eave = existing ? 3.35 : 2.92,
      rise = existing ? 0.9 : 0.61;
    const groundHeights = footprint.map((p) => ground(...p));
    const base = Math.max(...groundHeights) + 0.1;
    const roofBase = existing
      ? buildingBase(
          data.features.find((f) => f.id === 287460631)!,
          ground,
        )
      : base;
    const label = name + ' waiting shed';
    const face = depth / 2;
    // Measure the apron at both corners. Seminary Road runs obliquely,
    // while Parade Loop and the grade school already open onto pavement.
    const access = (u: number) => {
      for (let t = 0; t < 3; t += 0.08) {
        const [x, z] = frame.point(u, -face - t);
        if (
          roads.some((f) =>
            f.points.some(
              (p, i) =>
                i > 0 &&
                distanceToSegmentSq(x, z, f.points[i - 1], p) < (campusRoadWidth(f) * 0.5) ** 2,
            ),
          )
        )
          return t;
      }
      return 0;
    };
    const half = width / 2 - 0.16;
    const left = access(-half),
      right = access(half);
    const apron =
      left + right > 0.25
        ? [
            frame.point(-half, -face + 0.065),
            frame.point(half, -face + 0.065),
            frame.point(half, -face - right),
            frame.point(-half, -face - left),
          ]
        : undefined;
    // A level slab can stand several steps above the downhill end of
    // the kerb. Recess the stairs wherever paving ends at the eaves.
    const top = base + 0.035;
    const drop =
      top - Math.min(...[-half, 0, half].map((u) => ground(...frame.point(u, -face)))) - 0.058;
    const count = Math.max(0, Math.ceil(drop / 0.155) - 1);
    const tread = 0.285;
    const inset = Math.max(0, count * tread - Math.min(left, right));
    const floor = Math.min(...groundHeights) - 0.2;
    const steps = Array.from({ length: count + 1 }, (_, i) => ({
      z: i === 0 ? inset / 2 : -face + inset + 0.04 - (i - 0.5) * tread,
      depth: i === 0 ? depth - inset - 0.08 : tread,
      top: top - (drop * i) / (count + 1),
    }));
    for (const step of steps) {
      obstacles.push(
        solid(
          rectangle(frame, 0, step.z, width - 0.08, step.depth),
          floor,
          step.top,
          label + ' platform',
        ),
      );
    }
    const signHeight = roofBase + eave - base - (existing ? 0.625 : 0.5);
    const signWidth = Math.min(width - 0.92, 4.32);
    const boardX = width * 0.243;
    obstacles.push(
      solid(
        rectangle(frame, 0, -face + 0.105, signWidth, 0.14),
        base + signHeight - 0.26,
        base + signHeight + 0.26,
        label + ' sign',
      ),
      solid(
        rectangle(frame, boardX, face - 0.34, 1.11, 0.14),
        base + 1.215,
        base + 2.425,
        label + ' route map',
      ),
    );
    if (!existing) {
      const roof = solid(footprint, base + eave - 0.18, base + eave + rise, label);
      const height = (x: number, z: number) =>
        base + eave + rise * (1 - (2 * Math.abs(frame.local(x, z)[1])) / depth);
      roof.topAt = height;
      roof.intersects = (x, y, z, _radius, halfHeight) => y + halfHeight > height(x, z) - 0.18;
      obstacles.push(roof);
      for (const u of [-1, 1])
        for (const v of [-1, 1]) {
          const p = frame.point(u * (width / 2 - 0.37), v * (depth / 2 - 0.36));
          obstacles.push(
            solid(
              rectangle(frame, u * (width / 2 - 0.37), v * (depth / 2 - 0.36), 0.17, 0.17),
              ground(...p),
              base + eave,
              label + ' column',
            ),
          );
        }
    }
    const benchWidth = (width - 1.61) / 2,
      benchDepth = depth / 2 - 0.78;
    const seats = [-0.5, 0.5].map((s) => s * (benchWidth + 0.32));
    for (const u of seats) {
      obstacles.push(
        solid(
          rectangle(frame, u, benchDepth, benchWidth, 0.56),
          base,
          base + 0.96,
          label + ' bench',
        ),
      );
    }
    return {
      name,
      apron,
      steps,
      floor,
      signHeight,
      signWidth,
      boardX,
      existing,
      frame,
      width,
      depth,
      base,
      eave: eave + roofBase - base,
      rise,
      benchWidth,
      benchDepth,
      seats,
      footprint,
    };
  });
}

export type WaitingShed = ReturnType<typeof waitingSheds>[number];
