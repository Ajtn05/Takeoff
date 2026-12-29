import { createCircuit, type RaceCircuit } from './circuit';
import { FLIGHT_CEILING, type FlightBounds, type MapPoint } from '../flight/simulation';

// Approximate centreline traced from Silverstone's published 2025 spectator map.
// https://www.silverstone.co.uk/sites/default/files/pdf/British%20Grand%20Prix%202025%20Map.pdf
// Uniformly scaled to the FIA's 5,891 m GP lap; scenery and corner radii are illustrative.
const referencePoints: MapPoint[] = [
  [980, 929],
  [935, 898],
  [861, 847], // Hamilton Straight
  [834, 815],
  [833, 774],
  [841, 720], // Abbey, Farm
  [821, 665],
  [783, 610],
  [750, 564],
  [745, 543], // Village
  [766, 530],
  [818, 512],
  [830, 496],
  [819, 477], // The Loop
  [780, 460],
  [729, 452],
  [698, 455],
  [674, 475], // Aintree
  [615, 540],
  [527, 640],
  [450, 726],
  [402, 781], // Wellington Straight
  [387, 811],
  [394, 839],
  [422, 850],
  [463, 858], // Brooklands
  [486, 878],
  [493, 902],
  [485, 926],
  [465, 941], // Luffield
  [429, 946],
  [391, 932],
  [351, 905],
  [317, 868],
  [291, 827], // Woodcote
  [277, 780],
  [269, 690],
  [258, 550],
  [248, 501], // National Pit Straight
  [252, 472],
  [277, 446],
  [316, 428],
  [403, 408], // Copse
  [550, 397],
  [597, 390],
  [632, 373],
  [656, 364], // Maggotts
  [689, 371],
  [740, 386],
  [776, 387],
  [812, 365], // Becketts
  [846, 354],
  [875, 359],
  [900, 384],
  [929, 428],
  [957, 451], // Chapel
  [1050, 499],
  [1190, 572],
  [1320, 640],
  [1398, 684], // Hangar Straight
  [1424, 713],
  [1434, 745],
  [1424, 776],
  [1397, 803], // Stowe
  [1304, 858],
  [1219, 915],
  [1199, 937],
  [1205, 959], // Vale
  [1220, 982],
  [1216, 1005],
  [1182, 1029],
  [1145, 1032], // Club
  [1119, 1023],
  [1094, 1007],
  [1053, 979],
];
const points: MapPoint[] = referencePoints.map(([x, z]) => [x - 840, z - 705]);
export const silverstoneRoad = createCircuit(points, {
  minSpeed: 30,
  maxSpeed: 85,
  cornerAcceleration: 24,
  length: 5891,
});

// Metres along the centreline and to its right. Approach wide, clip the
// inside of each bend and let the car run out to the opposite kerb.
const line: MapPoint[] = [
  [0, 0],
  [175, -4.6],
  [276, 4.8],
  [420, -4.8],
  [530, 3.7],
  [630, -4.6],
  [714, 4.4],
  [862, -4.3],
  [977, 4.7],
  [1082, -4.5],
  [1200, 4.5],
  [1670, 4.5],
  [1810, -4.7],
  [1905, -2.6],
  [2020, 4.8],
  [2250, -4.5],
  [2450, 3.5],
  [2660, -4],
  [2810, -4.8],
  [2937, 5],
  [3110, -4.7],
  [3340, 3],
  [3460, -4],
  [3565, 4.8],
  [3740, -4.8],
  [3895, 4.6],
  [4050, -4.6],
  [4200, 4.5],
  [4700, -4.5],
  [4925, 5.1],
  [5100, -4.7],
  [5285, 4.5],
  [5385, -4.3],
  [5475, 4.5],
  [5550, 1],
  [5620, 4.5],
  [5730, -3.5],
  [silverstoneRoad.length, 0],
];
export function racingOffset(distance: number) {
  const end = line.findIndex(([d]) => d >= distance);
  if (end < 1) return 0;
  const [a, x] = line[end - 1],
    [b, y] = line[end];
  const t = (distance - a) / (b - a);
  return x + (y - x) * t * t * (3 - 2 * t);
}

const { path, length } = silverstoneRoad;
const spacing = length / (path.length - 1);
const racingPath = path.map((p, i) => {
  const distance = i * spacing;
  const { heading } = silverstoneRoad.pose(distance);
  const offset = racingOffset(distance);
  return p.clone().set(p.x + Math.cos(heading) * offset, 0, p.z + Math.sin(heading) * offset);
});
const directions = racingPath.map((_, i) =>
  racingPath[(i + 1) % (path.length - 1)]
    .clone()
    .sub(racingPath[(i + path.length - 2) % (path.length - 1)])
    .normalize(),
);

// The lap counter references the measured centreline. Use the actual
// distance between racing-line samples for the wheels, speed and time gaps.
const times = new Float64Array(path.length);
const travel = new Float64Array(path.length);
for (let i = 1; i < times.length; i++) {
  const segment = racingPath[i].distanceTo(racingPath[i - 1]);
  travel[i] = travel[i - 1] + segment;
  times[i] = times[i - 1] + segment / silverstoneRoad.pose((i - 0.5) * spacing).speed;
}

// Lap progress is expressed in official circuit metres. Interpolate by
// distance actually travelled so a tight apex never changes the car's
// apparent velocity or its wheel speed.
const racingLength = travel[travel.length - 1];
const lapTime = times[times.length - 1];
const metresPerUnit = racingLength / length;

function locate(table: Float64Array, value: number) {
  let lo = 0,
    hi = table.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (table[mid] <= value) lo = mid;
    else hi = mid;
  }
  return { i: lo, t: (value - table[lo]) / (table[hi] - table[lo]) };
}

function racePose(distance: number) {
  const lap = Math.floor(distance / length);
  const { i, t } = locate(travel, (distance - lap * length) * metresPerUnit);
  const a = racingPath[i],
    b = racingPath[i + 1];
  const u = directions[i],
    v = directions[i + 1];
  const speed = silverstoneRoad.pose((i + t) * spacing).speed;
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    heading: Math.atan2(u.x + (v.x - u.x) * t, -u.z - (v.z - u.z) * t),
    lap: Math.max(0, lap) + 1,
    speed,
    wheelDistance: distance * metresPerUnit,
    progressSpeed: speed / metresPerUnit,
  };
}

// Invert the lap-time table so gaps compress under braking. Deriving every
// car from one clock also keeps pause, lap wraps and reset deterministic.
function follower(seconds: number, paint: string, number: string) {
  return {
    paint,
    number,
    distanceAt(distance: number) {
      const lap = Math.floor(distance / length);
      const { i, t } = locate(travel, (distance - lap * length) * metresPerUnit);
      const time = times[i] + t * (times[i + 1] - times[i]) - seconds;
      const { i: j, t: f } = locate(times, time < 0 ? time + lapTime : time);
      const metres = travel[j] + (travel[j + 1] - travel[j]) * f;
      return (lap - (time < 0 ? 1 : 0)) * length + metres / metresPerUnit;
    },
  };
}

export const SILVERSTONE_CIRCUIT: RaceCircuit = {
  path,
  length,
  pose: racePose,
  followers: [
    follower(0.52, '#1263c3', '27'),
    follower(1.36, '#ff9215', '63'),
    follower(2.12, '#058880', '18'),
    follower(4.8, '#e5e8ec', '54'),
  ],
  roadWidth: 15,
  car: { width: 2, length: 5.5, height: 1.15, wheelRadius: 0.36 },
  carName: 'Formula One car',
};
export const SILVERSTONE_APPROACH_MARGIN = 1000;
export const SILVERSTONE_BOUNDS: FlightBounds = {
  minX:
    Math.floor(
      (Math.min(...SILVERSTONE_CIRCUIT.path.map((p) => p.x)) - SILVERSTONE_APPROACH_MARGIN) / 10,
    ) * 10,
  maxX:
    Math.ceil(
      (Math.max(...SILVERSTONE_CIRCUIT.path.map((p) => p.x)) + SILVERSTONE_APPROACH_MARGIN) / 10,
    ) * 10,
  minZ:
    Math.floor(
      (Math.min(...SILVERSTONE_CIRCUIT.path.map((p) => p.z)) - SILVERSTONE_APPROACH_MARGIN) / 10,
    ) * 10,
  maxZ:
    Math.ceil(
      (Math.max(...SILVERSTONE_CIRCUIT.path.map((p) => p.z)) + SILVERSTONE_APPROACH_MARGIN) / 10,
    ) * 10,
  ceiling: FLIGHT_CEILING,
};
const start = SILVERSTONE_CIRCUIT.pose(0);
export const SILVERSTONE_PAD = {
  x: start.x - Math.cos(start.heading) * 16 + Math.sin(start.heading) * 9,
  z: start.z - Math.sin(start.heading) * 16 - Math.cos(start.heading) * 9,
};

export const SILVERSTONE_CORNERS = [
  ['01 · ABBEY', 834, 815],
  ['02 · FARM', 841, 720],
  ['03 · VILLAGE', 742, 544],
  ['04 · THE LOOP', 830, 496],
  ['05 · AINTREE', 698, 455],
  ['06 · BROOKLANDS', 387, 811],
  ['07 · LUFFIELD', 493, 902],
  ['08 · WOODCOTE', 317, 868],
  ['09 · COPSE', 252, 472],
  ['10–11 · MAGGOTTS', 656, 364],
  ['12–13 · BECKETTS', 776, 387],
  ['14 · CHAPEL', 900, 384],
  ['15 · STOWE', 1434, 745],
  ['16 · VALE', 1199, 937],
  ['17–18 · CLUB', 1182, 1037],
] as const;
// Convert scenery coordinates using the same uniform scale as the centreline.
const scale = start.x / (referencePoints[0][0] - 840);
export const silverstonePoint = (x: number, z: number): MapPoint => [
  (x - 840) * scale,
  (z - 705) * scale,
];

export const SILVERSTONE_STRUCTURES = [
  {
    name: 'Silverstone Wing',
    point: silverstonePoint(994, 898),
    size: [360, 25, 32],
    heading: 0.6,
    color: '#d1d8dc',
  },
  {
    name: 'Hamilton Straight grandstand',
    point: silverstonePoint(941, 950),
    size: [240, 19, 31],
    heading: 0.6 + Math.PI,
    color: '#3f5a75',
  },
  {
    name: 'Village grandstand',
    point: silverstonePoint(695, 553),
    size: [106, 15, 23],
    heading: -1.35,
    color: '#4c6983',
  },
  {
    name: 'Luffield grandstand',
    point: silverstonePoint(527, 963),
    size: [168, 16, 27],
    heading: 2.45,
    color: '#41668a',
  },
  {
    name: 'Woodcote grandstand',
    point: silverstonePoint(309, 936),
    size: [140, 15, 26],
    heading: 3.92,
    color: '#466a8a',
  },
  {
    name: 'National Straight grandstand',
    point: silverstonePoint(231, 657),
    size: [194, 15, 25],
    heading: -1.65,
    color: '#466a8a',
  },
  {
    name: 'Club grandstand',
    point: silverstonePoint(1170, 1083),
    size: [188, 17, 29],
    heading: 2.98,
    color: '#41668a',
  },
  {
    name: 'Copse grandstand',
    point: silverstonePoint(324, 372),
    size: [145, 12, 24],
    heading: -0.15,
    color: '#3f5a75',
  },
  {
    name: 'Becketts grandstand',
    point: silverstonePoint(801, 317),
    size: [190, 14, 28],
    heading: -0.1,
    color: '#3f5a75',
  },
  {
    name: 'Stowe grandstand',
    point: silverstonePoint(1487, 757),
    size: [120, 14, 24],
    heading: 1.85,
    color: '#3f5a75',
  },
] as const;
