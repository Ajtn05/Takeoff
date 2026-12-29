import type { Obstacle } from '../flight/simulation';
import type { GroundSampler } from './terrain';

export type Point3 = [number, number, number];
export interface TreeLimb {
  from: Point3;
  to: Point3;
  bottomRadius: number;
  topRadius: number;
}
export interface TreeCrown {
  center: Point3;
  radii: Point3;
  shade: number;
}
export interface AcaciaTree {
  x: number;
  z: number;
  base: number;
  height: number;
  form?: 'palm' | 'mast' | 'narra' | 'shrub';
  setting?: 'garden' | 'median' | 'street' | 'woodland' | 'bank' | 'terrace';
  limbs: TreeLimb[];
  crowns: TreeCrown[];
}

const noise = (seed: number) => {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export function createAcacia(x: number, z: number, ground: GroundSampler): AcaciaTree {
  const seed = x * 0.71 + z * 2.13;
  const height = 13 + noise(seed) * 6;
  const base = ground(x, z);
  const fork = Math.max(5.8, height * (0.37 + 0.13 * noise(seed + 82)));
  const reach = (9.5 + noise(seed + 1) * 3) * (0.86 + (height - 13) * 0.025);
  const limbs: TreeLimb[] = [];
  const crowns: TreeCrown[] = [];
  const add = (from: Point3, to: Point3, bottomRadius: number, topRadius: number) =>
    limbs.push({ from, to, bottomRadius, topRadius });
  const trunkTop: Point3 = [
    x + (noise(seed + 2) - 0.5) * 1.4,
    base + fork,
    z + (noise(seed + 3) - 0.5) * 1.4,
  ];
  const trunkRadius = 0.47 + noise(seed + 4) * 0.24;
  const shade = Math.floor(noise(seed + 90) * 5);
  add([x, base - 0.15, z], trunkTop, trunkRadius, trunkRadius * 0.5);
  for (let i = 0; i < 4; i++) {
    const angle =
      (i * Math.PI) / 2 + noise(seed + 5) * Math.PI * 2 + (noise(seed + i + 8) - 0.5) * 0.35;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const spread = reach * (0.78 + noise(seed + i + 15) * 0.22);
    const elbow: Point3 = [
      trunkTop[0] + dx * spread * 0.37,
      base + height * 0.66,
      trunkTop[2] + dz * spread * 0.37,
    ];
    const tip: Point3 = [
      x + dx * spread,
      base + height * 0.82 + (noise(seed + i + 20) - 0.5),
      z + dz * spread,
    ];
    // Four main boughs retain the swept umbrella silhouette without tiny twig meshes.
    add(trunkTop, elbow, 0.34, 0.17);
    add(elbow, tip, 0.17, 0.085);
    const depth = 2.4 + 1.25 * noise(seed + i + 60);
    crowns.push({
      center: [
        x + dx * spread * 0.72,
        base + height - depth - noise(seed + i + 30) * 1.2,
        z + dz * spread * 0.72,
      ],
      radii: [5.2 + noise(seed + i + 40) * 1.6, depth, 5 + noise(seed + i + 50) * 1.5],
      shade,
    });
  }
  crowns.push({
    center: [trunkTop[0], base + height - 3, trunkTop[2]],
    radii: [6.5, 3, 6.5],
    shade,
  });
  return { x, z, base, height, limbs, crowns };
}

export function acaciaObstacle(tree: AcaciaTree): Obstacle {
  const { limbs, crowns } = tree;
  const min: Point3 = [Infinity, Infinity, Infinity];
  const max: Point3 = [-Infinity, -Infinity, -Infinity];
  for (const limb of limbs)
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(
        min[axis],
        limb.from[axis] - limb.bottomRadius,
        limb.to[axis] - limb.topRadius,
      );
      max[axis] = Math.max(
        max[axis],
        limb.from[axis] + limb.bottomRadius,
        limb.to[axis] + limb.topRadius,
      );
    }
  for (const crown of crowns)
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], crown.center[axis] - crown.radii[axis]);
      max[axis] = Math.max(max[axis], crown.center[axis] + crown.radii[axis]);
    }
  return {
    name:
      tree.form === 'shrub'
        ? 'shrub'
        : tree.form === 'palm' && tree.setting !== 'terrace'
          ? 'palm tree'
          : tree.setting
            ? 'broadleaf tree'
            : 'acacia tree',
    min,
    max,
    intersects(x, y, z, radius, halfHeight) {
      // Ellipsoid crowns leave genuine empty space underneath and between the lobes.
      if (
        crowns.some(
          (c) =>
            ((x - c.center[0]) / (c.radii[0] + radius)) ** 2 +
              ((y - c.center[1]) / (c.radii[1] + halfHeight)) ** 2 +
              ((z - c.center[2]) / (c.radii[2] + radius)) ** 2 <
            1,
        )
      )
        return true;
      return limbs.some((l) => {
        // Scale vertical distance to account for the much flatter aircraft envelope.
        const vertical = (l.bottomRadius + radius) / (l.bottomRadius + halfHeight);
        const dx = l.to[0] - l.from[0];
        const dy = (l.to[1] - l.from[1]) * vertical;
        const dz = l.to[2] - l.from[2];
        const px = x - l.from[0];
        const py = (y - l.from[1]) * vertical;
        const pz = z - l.from[2];
        const t = Math.max(
          0,
          Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)),
        );
        const r = l.bottomRadius + (l.topRadius - l.bottomRadius) * t + radius;
        return (px - t * dx) ** 2 + (py - t * dy) ** 2 + (pz - t * dz) ** 2 < r * r;
      });
    },
  };
}
