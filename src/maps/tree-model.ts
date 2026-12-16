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
