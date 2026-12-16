import {
  FLIGHT_CEILING,
  OBSTACLES,
  PAD,
  PRACTICE_BOUNDS,
  overlapsFootprint,
  pointInPolygon,
  type FlightBounds,
  type MapPoint,
  type Obstacle,
} from '../flight/simulation';
import {
  FLAT_GROUND,
  smoothTerrain,
  terrainHeight,
  type GroundSampler,
  type TerrainGrid,
} from './terrain';
import {
  type BuildingPart,
  buildingHeight,
  buildingParts,
  facadeFrame,
  GESU_PLAZA,
  GESU_ID,
  GYM_ID,
  footprintCenter,
  roofHeight,
} from './landmarks';
import {
  buildingBase,
  gradeResidences,
  CERVINI,
  ELIAZO,
  INTERNATIONAL,
  NORTH,
  SOUTH,
  LOBBY,
} from './residences';
import {
  neighborhood,
  gradeRiver,
  gradeAvenue,
  FLIGHT_AREA,
  type Neighborhood,
  type NeighborhoodData,
} from './surroundings';
import { gradeCampus } from './campus-grading';
import { gradeVenues } from './katipunan-venues';
import { eagleObstacle } from './blue-eagle';
import { coveredWalks, walkObstacles, type CoveredWalk } from './campus-roads';
import { campusFixtures, type CampusFixtures } from './campus-fixtures';
import {
  acaciaObstacle,
  campusTrees,
  gardenTrees,
  neighborhoodTrees,
  roadsidePlanting,
  type AcaciaTree,
} from './vegetation';
import { PRACTICE_COURSES, PRACTICE_OBSTACLES } from './practice';
import { RALLY_BOUNDS, RALLY_PAD, RALLY_CIRCUIT, rallyPose } from './rally';
import type { RaceCircuit } from './circuit';
import {
  SILVERSTONE_BOUNDS,
  SILVERSTONE_CIRCUIT,
  SILVERSTONE_PAD,
  SILVERSTONE_STRUCTURES,
} from './silverstone';

export interface CampusFeature {
  id: number;
  kind: 'building' | 'road' | 'pitch' | 'green' | 'parking';
  name: string;
  points: MapPoint[];
  courtyard?: MapPoint[];
  secondCourtyard?: MapPoint[];
  height?: number;
  heightEstimated?: boolean;
  type?: string;
  width?: number;
  area?: boolean;
  covered?: boolean;
  surface?: string;
  footway?: string;
  service?: string;
  cycleLane?: boolean;
  oneway?: boolean;
  crossings?: number[];
}
export interface CampusData {
  boundary: MapPoint[];
  features: CampusFeature[];
  trees: MapPoint[];
}
export interface PhotoSpot {
  id: string;
  name: string;
  pad: { x: number; z: number };
  heading: number;
  target: [number, number, number];
  featureId?: number;
  observerTarget?: [number, number, number];
  observerOffset?: [number, number, number];
  initialGimbal?: number;
  courseId?: string;
  tip: string;
}
export interface TrainingMap {
  id: 'park' | 'ateneo' | 'rally' | 'silverstone';
  name: string;
  bounds: FlightBounds;
  obstacles: Obstacle[];
  spots: PhotoSpot[];
  data?: CampusData;
  terrain?: TerrainGrid;
  surroundings?: Neighborhood;
  fixtures?: CampusFixtures;
  trees?: AcaciaTree[];
  walks?: CoveredWalk[];
  ground: GroundSampler;
  obstaclesWithoutTrees?: Obstacle[];
  circuit?: RaceCircuit;
}
export const PRACTICE_MAP: TrainingMap = {
  id: 'park',
  name: 'Practice park',
  bounds: PRACTICE_BOUNDS,
  obstacles: [...OBSTACLES, ...PRACTICE_OBSTACLES],
  ground: FLAT_GROUND,
  spots: [
    {
      id: 'sculpture',
      name: 'Sculpture plaza',
      pad: PAD,
      heading: 0,
      target: [0, 3.5, -13],
      tip: 'Practice hovering and framing the sculpture, or choose Hoop slalom, Window gaps, or Tight corridor from the route menu.',
    },
    ...PRACTICE_COURSES.map((course) => ({
      id: course.id,
      courseId: course.id,
      name: course.name,
      pad: course.pad,
      heading: course.heading,
      target: course.gates[0].center,
      tip: course.tip,
    })),
  ],
};
const rallyStart = rallyPose(0);
export const RALLY_MAP: TrainingMap = {
  id: 'rally',
  name: 'Rally circuit',
  bounds: RALLY_BOUNDS,
  obstacles: [],
  ground: FLAT_GROUND,
  circuit: RALLY_CIRCUIT,
  spots: [
    {
      id: 'rally-tracking',
      name: 'Rally tracking',
      pad: RALLY_PAD,
      heading: Math.atan2(rallyStart.x - RALLY_PAD.x, RALLY_PAD.z - rallyStart.z),
      target: [rallyStart.x, 0.95, rallyStart.z],
      tip: 'Take off to start the car. Track it around a gravel circuit at 10–22 m/s (36–79 km/h), slowing for hairpins. Climb to 10–20 m for a wider view; use yaw and camera tilt to keep it framed. The panel measures airborne time in frame and your tracking streak. Pause freezes the car; Reset restarts the lap.',
    },
  ],
};
const silverstoneStart = SILVERSTONE_CIRCUIT.pose(0);
export const SILVERSTONE_MAP: TrainingMap = {
  id: 'silverstone',
  name: 'Silverstone · Formula One',
  bounds: SILVERSTONE_BOUNDS,
  obstacles: SILVERSTONE_STRUCTURES.map(({ name, point: [x, z], size: [w, h, d], heading }) => {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    const footprint: MapPoint[] = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ].map(([right, depth]) => [x + right * c - depth * s, z + right * s + depth * c]);
    return {
      name,
      footprint,
      min: [Math.min(...footprint.map((p) => p[0])), 0, Math.min(...footprint.map((p) => p[1]))],
      max: [Math.max(...footprint.map((p) => p[0])), h, Math.max(...footprint.map((p) => p[1]))],
    };
  }),
  ground: FLAT_GROUND,
  circuit: SILVERSTONE_CIRCUIT,
  spots: [
    {
      id: 'silverstone-tracking',
      name: 'Hamilton Straight · F1 tracking',
      pad: SILVERSTONE_PAD,
      heading: Math.atan2(
        silverstoneStart.x - SILVERSTONE_PAD.x,
        SILVERSTONE_PAD.z - silverstoneStart.z,
      ),
      target: [silverstoneStart.x, 0.6, silverstoneStart.z],
      tip: 'Track a Formula One car on an approximate full-size 5.891 km Silverstone GP circuit, with 1 km of open approach space on every side. The car runs at 30–85 m/s (108–306 km/h). Select Tracking helicopter in Drone parameters to keep pace at up to 90 m/s; choose 85 m/s in the speed menu to match the car’s maximum. Use Map overview to learn the circuit, then yaw and camera tilt to frame the car. Pause freezes the car; Reset restarts the lap.',
    },
  ],
};
let campus: TrainingMap | undefined;
export async function loadCampus(): Promise<TrainingMap> {
  if (campus) return campus;
  const [response, elevation, nearby] = await Promise.all([
    fetch('/data/ateneo-campus.json'),
    fetch('/data/ateneo-elevation.json'),
    fetch('/data/ateneo-surroundings.json'),
  ]);
  if (!response.ok || !elevation.ok || !nearby.ok)
    throw new Error('Campus map could not be loaded. Try again.');
  const data = (await response.json()) as CampusData;
  const survey = (await elevation.json()) as TerrainGrid;
  const neighborhoodData = (await nearby.json()) as NeighborhoodData;
  gradeAvenue(survey, neighborhoodData.streets);
  // The 30 m radar grid rises through the buildings and slopes across the
  // entrances. Fit the two platforms to their mean perimeter elevation before
  // sampling any ground, so paving, meshes and flight share the same surface.
  for (const f of data.features) {
    if (f.id !== GESU_ID && f.id !== GYM_ID) continue;
    const level =
      f.points.reduce((sum, p) => sum + terrainHeight(survey, ...p), 0) / f.points.length;
    for (let i = 0; i < survey.heights.length; i++) {
      const x = survey.minX + (i % survey.columns) * survey.step;
      const z = survey.minZ + Math.floor(i / survey.columns) * survey.step;
      const margin = survey.step * 0.75;
      if (
        overlapsFootprint(x, z, f.points, margin) ||
        (f.id === GESU_ID && overlapsFootprint(x, z, GESU_PLAZA, margin))
      )
        survey.heights[i] = level;
    }
  }
  gradeResidences(survey);
  gradeCampus(survey, data.features);
  const terrain = smoothTerrain(survey);
  gradeRiver(terrain, neighborhoodData.river);
  gradeVenues(terrain, neighborhoodData.buildings);
  const ground: GroundSampler = (x, z) => terrainHeight(terrain, x, z);
  const surroundings = neighborhood(neighborhoodData, ground);
  const xs = FLIGHT_AREA.map(([x]) => x);
  const zs = FLIGHT_AREA.map(([, z]) => z);
  const bounds: FlightBounds = {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
    ceiling: FLIGHT_CEILING,
    footprint: FLIGHT_AREA,
  };
  const partNames: Partial<Record<BuildingPart['kind'], string>> = {
    belfry: 'Gesù bell tower',
    buttress: 'Gesù entrance support',
    cross: 'Gesù cross',
  };
  const obstacles: Obstacle[] = [];
  const owner = new Map<Obstacle, number>();
  for (const feature of data.features) {
    if (feature.kind !== 'building') continue;
    const base = buildingBase(feature, ground);
    if (feature.id === GYM_ID) {
      const eagle = eagleObstacle(feature.points, base);
      obstacles.push(eagle);
      owner.set(eagle, feature.id);
    }
    for (const part of buildingParts(feature)) {
      const footprint = part.points;
      const obstacle: Obstacle = {
        name:
          partNames[part.kind] ||
          feature.name ||
          (feature.id === LOBBY ? 'University Dormitory lobby' : 'campus building'),
        footprint,
        min: [
          Math.min(...footprint.map(([x]) => x)),
          part.underside
            ? base + part.underside
            : Math.min(base, ...footprint.map(([x, z]) => ground(x, z))) - 0.5,
          Math.min(...footprint.map(([, z]) => z)),
        ],
        max: [
          Math.max(...footprint.map(([x]) => x)),
          base + part.height,
          Math.max(...footprint.map(([, z]) => z)),
        ],
        topAt: part.roof.length ? (x, z) => base + roofHeight(part, x, z) : undefined,
        intersects: part.thickness
          ? (x, y, z, _radius, halfHeight) =>
              y + halfHeight > base + roofHeight(part, x, z) - part.thickness!
          : undefined,
      };
      obstacles.push(obstacle);
      owner.set(obstacle, feature.id);
    }
  }
  const walks = coveredWalks(data.features);
  for (const walk of walks) obstacles.push(...walkObstacles(walk, ground));
  const trees = campusTrees(data, ground).concat(neighborhoodTrees(data, surroundings, ground));
  const obstaclesWithoutTrees = obstacles.slice();
  obstacles.push(...trees.map(acaciaObstacle));
  function centeredView(id: number, end: number, distance: number, depth: number) {
    const { points } = data.features.find((f) => f.id === id)!;
    const frame = facadeFrame(points[0], points[end]);
    const [x, z] = frame.point(0, -distance);
    return { featureId: id, preferredPad: { x, z }, focus: frame.point(0, depth) };
  }
  const sites: (Pick<PhotoSpot, 'name' | 'tip' | 'observerOffset' | 'observerTarget'> & {
    featureId: number;
    approach?: number;
    preferredPad?: PhotoSpot['pad'] & { clearance?: number };
    focus?: MapPoint;
    focusHeight?: number;
  })[] = [
    {
      ...centeredView(GESU_ID, 1, 69, 24.2),
      observerOffset: [-90, 21, -44.72],
      name: 'Church of the Gesù',
      approach: 240,
      tip: 'Climb for a view of the church footprint, then lower the camera for an architectural composition.',
    },
    {
      featureId: 568930822,
      focus: [-325, -165],
      focusHeight: 7, // Center of the glazed bridge between the wings.
      preferredPad: { x: -307, z: -122, clearance: 9 },
      observerOffset: [65, 55, 90],
      name: 'Areté',
      tip: 'Try a slow sideways reveal of the arts building, keeping its facade on a thirds line.',
    },
    {
      featureId: 160456354,
      focus: [-283.4, -10.4],
      preferredPad: { x: -255, z: -30.5, clearance: 9 },
      observerOffset: [86, 37, 22],
      name: 'Rizal Library',
      approach: 90,
      tip: 'Frame the library and surrounding paths. Compare a low facade shot with a higher establishing view.',
    },
    {
      ...centeredView(GYM_ID, 3, 47, 0),
      name: 'Blue Eagle Gym',
      approach: 274,
      // Look up the avenue in Fixed while keeping the aircraft and its
      // framing exercise centred on the eagle over the west doors.
      observerTarget: [-362, 41, 318],
      observerOffset: [-78, 57, 271],
      tip: 'Choose Fixed to look north along Katipunan. Frame the blue eagle with the drone, then climb to reveal the arched roof.',
    },
    {
      featureId: 25850724,
      focus: [-121, 431],
      preferredPad: { x: -135, z: 472, clearance: 9 },
      name: 'Manila Observatory',
      tip: 'Frame the curved observatory shutters above the field, then climb to see the smaller radio dome to the east.',
    },
    {
      featureId: 25766486,
      focus: [-181, 197],
      observerOffset: [6, 64, -141],
      name: 'Science Education Complex',
      approach: 195,
      preferredPad: { x: -197, z: 223 },
      tip: 'Follow the line of the SEC roof toward the brick stair towers, then climb for a view of the curved walk.',
    },
    {
      featureId: 25766701,
      focus: [-199, -4],
      preferredPad: { x: -164, z: -4, clearance: 9 },
      name: 'Horacio de la Costa Hall',
      tip: 'Use the cream balcony bands and brick entrance tower to compose a low architectural view.',
    },
    {
      featureId: 25766779,
      focus: [-275, -100],
      preferredPad: { x: -291, z: -128, clearance: 9 },
      name: 'Ricardo & Rosita Leong Hall',
      tip: 'Frame the tall glass bay, brick piers, and cream facade bands through the surrounding acacias.',
    },
    {
      featureId: 25766555,
      focus: [-283, 155],
      preferredPad: { x: -298, z: 119, clearance: 9 },
      observerOffset: [119, 46, -61],
      name: 'JG School of Management',
      approach: 205,
      tip: 'Climb above the brick piers and follow the solar panels along the red roof toward SEC Field.',
    },
    {
      featureId: 25766748,
      focus: [-33.2, -15.6],
      preferredPad: { x: -12, z: -53, clearance: 9 },
      observerOffset: [37, 30, -66],
      name: 'Xavier Hall',
      approach: 150,
      tip: 'Look across University Road for the seal above the main entrance. Keep the horizontal bands level as you track sideways.',
    },
    {
      featureId: 25766591,
      focus: [-85, 89],
      observerOffset: [-17, 45, -95],
      name: 'Gonzaga Hall',
      approach: 180,
      preferredPad: { x: -86, z: 54 },
      tip: 'Use the trees in the Zen Garden to frame the ground floor and the brick panels of Gonzaga Hall.',
    },
    {
      featureId: 25766621,
      observerOffset: [72, 50, 31],
      name: 'Faura Hall',
      approach: 90,
      preferredPad: { x: -185, z: 42, clearance: 9 },
      focus: [-201, 38],
      tip: 'Start at College Lane and climb for a view into the central courtyard between the two classroom wings.',
    },
    {
      featureId: 25766834,
      focus: [-201, 251],
      observerOffset: [40, 53, -100],
      name: 'Matteo Ricci Hall',
      approach: 180,
      preferredPad: { x: -197, z: 223 },
      tip: 'Frame the hall down the center of Matteo Field with the two ridged SEC roofs on either side.',
    },
    {
      featureId: CERVINI,
      name: 'Cervini Hall',
      preferredPad: { x: 109, z: 79 },
      focus: [137.75, 74.98],
      observerOffset: [-50, 22, 17],
      approach: 270,
      tip: 'Face the terracotta screen and entrance canopy from Dormitory Drive. Climb above the west wing to reveal the open court.',
    },
    {
      featureId: ELIAZO,
      name: 'Eliazo Hall',
      preferredPad: { x: 117, z: 129 },
      focus: [145.84, 132.25],
      observerOffset: [-48, 19, -19],
      approach: 270,
      tip: 'Frame the paired screens above the circular drive. Move sideways to reveal the long shaded windows.',
    },
    {
      featureId: NORTH,
      name: 'University Dormitory · North Tower',
      preferredPad: { x: 206, z: 52, clearance: 7 },
      focus: [240.325, 50.61],
      observerOffset: [-55, 26, 5],
      approach: 300,
      tip: 'Follow the north wing toward its red stair tower, then rise above the roof to look down the lightwell.',
    },
    {
      featureId: SOUTH,
      name: 'University Dormitory · South Tower',
      preferredPad: { x: 218, z: 21 },
      focus: [229, 65.5],
      observerOffset: [-39, 26, -46],
      approach: 180,
      tip: 'Look across the drop-off toward the common entrance and the south wing. Climb for a view of both towers.',
    },
    {
      featureId: INTERNATIONAL,
      name: 'International Residence Halls',
      preferredPad: { x: 46, z: 64 },
      focus: [65.46, 95.19],
      observerOffset: [-45, 23, -39],
      approach: 220,
      tip: 'Look across Cervini Field at the curved windows. Follow the colonnade to the glazed stair between the two wings.',
    },
  ];
  const spots: PhotoSpot[] = sites.map(
    ({ approach = 0, preferredPad, focus, focusHeight, ...site }) => {
      const feature = data.features.find((f) => f.id === site.featureId);
      if (!feature) throw new Error(`Campus landmark missing: ${site.name}`);
      const center = footprintCenter(feature.points);
      const [x, z] = focus ?? center;
      const target: [number, number, number] = [
        x,
        buildingBase(feature, ground) + (focusHeight ?? buildingHeight(feature) / 2),
        z,
      ];
      const radius = Math.max(...feature.points.map((p) => Math.hypot(p[0] - x, p[1] - z))) + 24;
      // Prefer photographed elevations, then search either side of that bearing.
      function* candidates() {
        if (preferredPad) yield preferredPad;
        for (let ring = 0; ring < 8; ring++) {
          const distance = radius + ring * 12;
          for (let i = 0; i < 24; i++) {
            const angle = ((approach + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 15) * Math.PI) / 180;
            yield { x: x + Math.sin(angle) * distance, z: z + Math.cos(angle) * distance };
          }
        }
      }
      for (const pad of candidates()) {
        // The north entrance is in a narrow gap between the two lobbies.
        const clearance = pad === preferredPad ? (preferredPad.clearance ?? 12) : 12;
        if (
          !pointInPolygon(pad.x, pad.z, data.boundary) ||
          obstacles.some((o) => {
            if (!o.footprint && o.intersects) {
              return (
                pad.x > o.min[0] - 3 &&
                pad.x < o.max[0] + 3 &&
                pad.z > o.min[2] - 3 &&
                pad.z < o.max[2] + 3 &&
                o.intersects(pad.x, ground(pad.x, pad.z) + 1.5, pad.z, 3, 1.6)
              );
            }
            if (
              pad.x <= o.min[0] - clearance ||
              pad.x >= o.max[0] + clearance ||
              pad.z <= o.min[2] - clearance ||
              pad.z >= o.max[2] + clearance
            )
              return false;
            return o.footprint ? overlapsFootprint(pad.x, pad.z, o.footprint, clearance) : true;
          })
        )
          continue;
        // Keep another hall or nearby tree from hiding the selected facade at the 3 m hover.
        const cameraY = ground(pad.x, pad.z) + 3.065;
        const occluders = obstacles.filter(
          (o) =>
            owner.get(o) !== feature.id &&
            o.max[0] >= Math.min(pad.x, x) &&
            o.min[0] <= Math.max(pad.x, x) &&
            o.max[2] >= Math.min(pad.z, z) &&
            o.min[2] <= Math.max(pad.z, z),
        );
        let blocked = false;
        // Sample closely enough to catch thin colonnades and covered walks.
        const samples = Math.ceil(Math.hypot(pad.x - x, pad.z - z) / 0.2);
        for (let step = 1; step < samples; step++) {
          const t = step / samples;
          const px = pad.x + (x - pad.x) * t;
          const pz = pad.z + (z - pad.z) * t;
          const py = cameraY + (target[1] - cameraY) * t;
          if (
            occluders.some(
              (o) =>
                px > o.min[0] &&
                px < o.max[0] &&
                pz > o.min[2] &&
                pz < o.max[2] &&
                py > o.min[1] &&
                py < (o.topAt?.(px, pz) ?? o.max[1]) &&
                (!o.footprint || pointInPolygon(px, pz, o.footprint)) &&
                (!o.intersects || o.intersects(px, py, pz, 0, 0)),
            )
          ) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        return {
          ...site,
          id: String(site.featureId),
          // Aim at the selected facade from the initial 3 m hover.
          initialGimbal: focus
            ? Math.round(
                (Math.atan2(target[1] - cameraY, Math.hypot(x - pad.x, z - pad.z)) * 180) / Math.PI,
              )
            : undefined,
          pad: { x: pad.x, z: pad.z },
          heading: (Math.atan2(x - pad.x, pad.z - z) + Math.PI * 2) % (Math.PI * 2),
          target,
        };
      }
      throw new Error(`No open practice pad found near ${site.name}`);
    },
  );
  const approaches = spots.map(({ pad, target }): MapPoint[] => [
    [pad.x, pad.z],
    [target[0], target[2]],
  ]);
  const garden = gardenTrees(data, ground, trees, approaches);
  trees.push(...garden);
  obstacles.push(...garden.map(acaciaObstacle));
  // Choose launch sites within the surveyed campus. The surrounding
  // buildings are all outside it and belong to both flight obstacle sets.
  const fixtures = campusFixtures(data, surroundings, ground, trees, spots);
  const verge = roadsidePlanting(data, surroundings, ground, fixtures, trees, approaches);
  trees.push(...verge);
  obstacles.push(...verge.map(acaciaObstacle));
  const extra = [
    ...fixtures.obstacles,
    ...surroundings.buildings,
    ...surroundings.decks.map((d) => d.obstacle),
    ...surroundings.piers,
    ...surroundings.railings,
  ];
  const treeObstacles = obstacles.slice(obstaclesWithoutTrees.length);
  obstaclesWithoutTrees.push(...extra);
  campus = {
    fixtures,
    surroundings,
    id: 'ateneo',
    name: 'Ateneo de Manila · Loyola Heights',
    bounds,
    obstacles: obstaclesWithoutTrees.concat(treeObstacles),
    obstaclesWithoutTrees,
    spots,
    data,
    terrain,
    trees,
    walks,
    ground,
  };
  return campus;
}

export function flightObstacles(map: TrainingMap, treesVisible: boolean): Obstacle[] {
  return treesVisible ? map.obstacles : (map.obstaclesWithoutTrees ?? map.obstacles);
}

export function translationMarker(
  spot: PhotoSpot,
  ground: GroundSampler = FLAT_GROUND,
): [number, number, number] {
  const x = spot.pad.x + Math.cos(spot.heading) * 8 + Math.sin(spot.heading) * 6;
  const z = spot.pad.z + Math.sin(spot.heading) * 8 - Math.cos(spot.heading) * 6;
  return [x, ground(x, z) + 4, z];
}
