import type { MapPoint } from '../flight/simulation';
import { FLAT_GROUND } from './terrain';
import { RALLY_BOUNDS, RALLY_PAD, RALLY_CIRCUIT, rallyPose } from './rally';
import {
  SILVERSTONE_BOUNDS,
  SILVERSTONE_CIRCUIT,
  SILVERSTONE_PAD,
  SILVERSTONE_STRUCTURES,
} from './silverstone';
import type { TrainingMap } from './core';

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
