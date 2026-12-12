import { overlapsFootprint, type MapPoint, type Obstacle } from '../flight/simulation';
import { facadeFrame, type Vertex } from './landmarks';

// Shallow relief on the Katipunan elevation. The raised near wing sweeps
// higher than the far wing. Individual flight feathers overlap the tail.
function reliefLayers() {
  const layers: { points: MapPoint[]; color: string; depth: number }[] = [];
  const navy = '#153969',
    cobalt = '#255a96',
    light = '#4078af',
    gold = '#e9b965',
    blue = '#214f89';
  const relief = (points: MapPoint[], color: string, depth: number) =>
    layers.push({ points, color, depth });
  relief(
    [
      [-0.4, -0.7],
      [-1.5, 0.9],
      [-3.2, 1.65],
      [-5.1, 2.2],
      [-3.5, 2.53],
      [-1.9, 2.3],
      [-0.65, 1.6],
      [0.55, 0.1],
    ],
    navy,
    0.28,
  );
  for (let i = 0; i < 7; i++) {
    const x = -5.3 + 0.43 * i,
      y = 2.3 - 0.35 * i;
    relief(
      [
        [-0.3, -0.6],
        [-1.4, y * 0.55],
        [x, y],
        [x + 0.32, y + 0.13],
        [-1.6, 1.5 - i * 0.22],
      ],
      i % 2 ? cobalt : blue,
      0.32 + i * 0.025,
    );
  }
  for (let i = 0; i < 6; i++) {
    const x = 1 + i * 0.45,
      y = -3.15 + i * 0.1;
    relief(
      [
        [0.4, -0.4],
        [x - 0.43, y + 0.28],
        [x, y],
        [x + 0.05, y + 0.42],
        [1.3, -1.1],
      ],
      i % 2 ? blue : navy,
      0.44 - i * 0.035,
    );
  }
  relief(
    [
      [-2.96, -1.3],
      [-2.16, -0.44],
      [-1.03, -0.06],
      [0.54, -0.36],
      [1.23, 1.72],
      [2.56, 2.55],
      [4.7, 4.15],
      [4.18, 2.13],
      [3.14, 0.47],
      [1.28, -1.28],
      [0.65, -2],
      [-0.9, -1.55],
      [-1.84, -1.22],
    ],
    cobalt,
    0.55,
  );
  for (let i = 0; i < 11; i++) {
    const x = 4.75 - i * i * 0.021,
      y = 4.39 - 0.43 * i;
    relief(
      [
        [0.45, -0.84],
        [1.54, 1.33 - i * 0.172],
        [x - 0.62, y - 0.85],
        [x, y],
        [x + 0.03, y - 0.36],
        [x - 0.42, y - 1.12],
        [1.48, -0.08 - i * 0.109],
      ],
      i % 2 ? light : cobalt,
      0.58 + i * 0.019,
    );
  }
  relief(
    [
      [-2.94, -1.27],
      [-2, -0.46],
      [-1.04, -0.33],
      [0.15, -0.63],
      [1.9, 1.3],
      [1.36, -0.65],
      [0.4, -1.55],
      [-0.65, -1.64],
      [-1.81, -1.14],
      [-2.56, -1.56],
    ],
    blue,
    0.84,
  );
  relief(
    [
      [-2.8, -1.25],
      [-3.19, -1.81],
      [-3.07, -2.09],
      [-2.96, -1.83],
      [-2.49, -1.54],
    ],
    gold,
    0.79,
  );
  relief(
    [
      [-2.54, -1.15],
      [-2.12, -1.05],
      [-2.43, -1.28],
    ],
    gold,
    0.92,
  );
  for (const u of [-1.46, 0.12]) {
    relief(
      [
        [u + 0.34, -1.48],
        [u + 0.79, -1.06],
        [u + 0.72, -2.35],
        [u, -2.92],
        [u - 0.34, -2.56],
      ],
      cobalt,
      0.87,
    );
    for (let j = -1; j <= 1; j++) {
      const x = u + j * 0.37;
      relief(
        [
          [u, -2.55],
          [x - 0.28, -2.93],
          [x - 0.29, -3.09],
          [x - 0.13, -2.99],
          [x + 0.09, -3.07],
          [x + 0.22, -3.34],
          [x + 0.27, -2.97],
        ],
        gold,
        0.93,
      );
    }
  }
  return layers;
}

export const EAGLE = { height: 14.7, offset: 0.07, bevel: 0.045, layers: reliefLayers() };

// Project the aircraft onto the vertical end wall. Test only the layers that
// reach the aircraft, leaving the spaces between the wings and feet open.
export function eagleObstacle(points: MapPoint[], base: number): Obstacle {
  const frame = facadeFrame(points[0], points[3]);
  const y0 = base + EAGLE.height;
  const vertices = EAGLE.layers.flatMap((layer) =>
    layer.points.flatMap(([u, y]) =>
      [0, EAGLE.offset + layer.depth + EAGLE.bevel].map((offset) =>
        frame.vertex(u, y0 + y, -offset),
      ),
    ),
  );
  const bounds = (fn: typeof Math.min): Vertex => [
    fn(...vertices.map((p) => p[0])),
    fn(...vertices.map((p) => p[1])),
    fn(...vertices.map((p) => p[2])),
  ];
  return {
    name: 'Blue Eagle Gym',
    min: bounds(Math.min),
    max: bounds(Math.max),
    intersects(x, y, z, radius, halfHeight) {
      const [u, depth] = frame.local(x, z);
      if (depth > radius) return false;
      return EAGLE.layers.some(
        (layer) =>
          -depth <= layer.depth + EAGLE.offset + EAGLE.bevel + radius &&
          overlapsFootprint(u, y - y0, layer.points, Math.max(radius, halfHeight) + 0.035),
      );
    },
  };
}
