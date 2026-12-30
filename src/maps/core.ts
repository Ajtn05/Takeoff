import {
  OBSTACLES,
  PAD,
  PRACTICE_BOUNDS,
  type FlightBounds,
  type MapPoint,
  type Obstacle,
} from '../flight/simulation';
import { FLAT_GROUND, type GroundSampler, type TerrainGrid } from './terrain';
import type { Neighborhood } from './surroundings';
import type { CoveredWalk } from './campus-roads';
import type { CampusFixtures } from './campus-fixtures';
import type { AcaciaTree } from './tree-model';
import { PRACTICE_COURSES, PRACTICE_OBSTACLES } from './practice';
import type { RaceCircuit } from './circuit';

export interface CampusFeature {
  id: number;
  kind: 'building' | 'road' | 'pitch' | 'track' | 'pool' | 'green' | 'parking';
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
export interface PowerSupport {
  id: number;
  point: MapPoint;
  kind: 'pole' | 'lattice' | 'frame';
}
export interface CampusData {
  powerLines: { id: number; supports: PowerSupport[] }[];
  boundary: MapPoint[];
  features: CampusFeature[];
  communicationTowers: MapPoint[];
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
