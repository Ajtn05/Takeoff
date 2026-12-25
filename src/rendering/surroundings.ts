import * as THREE from 'three';
import type { MapPoint, Obstacle } from '../flight/simulation';
import { buildStreets } from './streets';
import { buildAvenue } from './katipunan';
import type { TrainingEnvironment } from './training-environment';
import { WINDOW_GRID } from './avenue-finishes';
import { DISTRICT_GRID, districtMaterial } from './district-textures';

export type DistrictBuilding = Obstacle & {
  storeys?: number;
  nominalHeight?: number;
};

type RGB = [number, number, number];
type UV = [number, number];
type Vec3 = [number, number, number];
type BuildingFacade = 'house' | 'walkup' | 'commercial' | 'apartment';

const houseWalls = [
  '#d8c9ad',
  '#e1ded1',
  '#bdbab0',
  '#d4c3af',
  '#c1c6bb',
  '#c7b59a',
  '#dec9b3',
  '#d9d6c8',
  '#c8d0c4',
  '#e3d5bd',
  '#cab8a4',
  '#d2cec5',
];
const walkupWalls = [
  '#d9cdb8',
  '#e2ded2',
  '#c3c1b8',
  '#d4c5b1',
  '#c5cac0',
  '#c9b79e',
  '#d6c7c0',
  '#bcc5c4',
  '#ded0b8',
  '#c8c4b8',
];
const commercialWalls = [
  '#c9c7be',
  '#d6d2c6',
  '#b9bebc',
  '#cfc9b9',
  '#b8b6ae',
  '#dbd7cc',
  '#bfc7c5',
  '#d2c7b1',
];
const apartmentWalls = ['#d8c9ad', '#e1ded1', '#c1c6bb', '#c7b59a', '#cfc8bb', '#d8d4c8'];
const metalRoofs = [
  '#93534b',
  '#8b5b4e',
  '#a16250',
  '#7a6a5c',
  '#b95849',
  '#a46a54',
  '#6a848a',
  '#74868a',
  '#5c7476',
  '#7d8d86',
  '#8f9790',
  '#a9aa9f',
  '#6e6259',
  '#5f707d',
  '#5d7768',
  '#87614f',
];
const flatRoofs = [
  '#aaa79e',
  '#b8b4a9',
  '#9da29e',
  '#b3ac9d',
  '#c0bcb0',
  '#989d99',
  '#a6a89f',
  '#b0ab9c',
  '#9ba5a2',
];
const copings = ['#c9c5b9', '#d2cec2', '#bfbcb1', '#c5c0b3'];
const ventColor = '#4f5b59';

const colorCache = new Map<string, RGB>();
function colorRgb(hex: string): RGB {
  let rgb = colorCache.get(hex);
  if (!rgb) {
    const color = new THREE.Color(hex);
    rgb = [color.r, color.g, color.b];
    colorCache.set(hex, rgb);
  }
  return rgb;
}

function hash(seed: number, salt: number) {
  let h = Math.imul(seed ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function midpoint(a: MapPoint, b: MapPoint): MapPoint {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function polygonSignedArea(points: MapPoint[]) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i],
      [u, v] = points[(i + 1) % points.length];
    area += x * v - u * z;
  }
  return area / 2;
}

function polygonPerimeter(points: MapPoint[]) {
  let perimeter = 0;
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i],
      [u, v] = points[(i + 1) % points.length];
    perimeter += Math.hypot(u - x, v - z);
  }
  return perimeter;
}

function polygonExtent(points: MapPoint[]) {
  if (points.length > 10) {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const [x, z] of points) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    return Math.hypot(maxX - minX, maxZ - minZ);
  }
  let extent = 0;
  for (let i = 0; i < points.length; i++)
    for (let j = 0; j < i; j++)
      extent = Math.max(
        extent,
        Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]),
      );
  return extent;
}

function polygonConvex(points: MapPoint[]) {
  let sign = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length],
      c = points[(i + 2) % points.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-6) continue;
    const side = cross > 0 ? 1 : -1;
    if (sign && side !== sign) return false;
    sign = side;
  }
  return sign !== 0;
}

// Offset every edge of a convex footprint inward by the same distance. The
// miter stays bounded at sharp corners and the caller falls back to a single
// roof cap when the inset ring would collapse.
function insetConvex(points: MapPoint[], signedArea: number, inset: number) {
  const n = points.length;
  const normals = points.map((a, i) => {
    const b = points[(i + 1) % n];
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz) || 1;
    return signedArea > 0 ? [-dz / length, dx / length] : [dz / length, -dx / length];
  });
  return points.map((point, i) => {
    const previous = normals[(i + n - 1) % n],
      current = normals[i];
    let mx = previous[0] + current[0],
      mz = previous[1] + current[1];
    const length = Math.hypot(mx, mz) || 1;
    mx /= length;
    mz /= length;
    const cosHalf = Math.max(0.45, mx * current[0] + mz * current[1]);
    const distance = inset / cosHalf;
    return [point[0] + mx * distance, point[1] + mz * distance] as MapPoint;
  });
}

// One indexed geometry per neighborhood cell, independent of lot count.
// Roofs are emitted first and stay in the far skyline; only the small walls
// of low-rise buildings are deferred to the close-up draw range.
export function districtGeometry(buildings: DistrictBuilding[]) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    surfaces: number[] = [],
    indices: number[] = [],
    sideWalls: number[] = [];
  const up: Vec3 = [0, 1, 0],
    zeroUv: UV = [0, 0];
  const ventRgb = colorRgb(ventColor);

  function addVertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    surface: number,
    rgb: RGB,
  ) {
    const index = positions.length / 3;
    positions.push(x, y, z);
    colors.push(rgb[0], rgb[1], rgb[2]);
    uv.push(u, v);
    surfaces.push(surface);
    return index;
  }

  function emitTri(
    a: Vec3,
    b: Vec3,
    c: Vec3,
    ua: UV,
    ub: UV,
    uc: UV,
    rgb: RGB,
    surface: number,
    facing: Vec3,
  ) {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const dot = nx * facing[0] + ny * facing[1] + nz * facing[2];
    const base = positions.length / 3;
    if (dot >= 0) {
      addVertex(a[0], a[1], a[2], ua[0], ua[1], surface, rgb);
      addVertex(b[0], b[1], b[2], ub[0], ub[1], surface, rgb);
      addVertex(c[0], c[1], c[2], uc[0], uc[1], surface, rgb);
    } else {
      addVertex(a[0], a[1], a[2], ua[0], ua[1], surface, rgb);
      addVertex(c[0], c[1], c[2], uc[0], uc[1], surface, rgb);
      addVertex(b[0], b[1], b[2], ub[0], ub[1], surface, rgb);
    }
    indices.push(base, base + 1, base + 2);
  }

  function emitQuad(
    a: Vec3,
    b: Vec3,
    c: Vec3,
    d: Vec3,
    ua: UV,
    ub: UV,
    uc: UV,
    ud: UV,
    rgb: RGB,
    surface: number,
    facing: Vec3,
  ) {
    emitTri(a, b, c, ua, ub, uc, rgb, surface, facing);
    emitTri(a, c, d, ua, uc, ud, rgb, surface, facing);
  }

  for (const o of buildings) {
    const p = o.footprint!,
      low = o.min[1],
      h = o.max[1],
      span = h - low;
    const seed = Math.abs(Math.round(o.min[0] * 37 + o.min[2] * 73)) | 0;
    const signedArea = polygonSignedArea(p),
      area = Math.abs(signedArea),
      extent = polygonExtent(p),
      perimeter = polygonPerimeter(p),
      convex = polygonConvex(p);
    const nominal = o.nominalHeight ?? Math.max(2.8, span - 0.5);
    const storeys = Math.max(1, Math.round(o.storeys ?? nominal / 3.35));
    const tower = nominal > 23;
    const facade: BuildingFacade =
      nominal <= 8.4
        ? area <= 380 && extent <= 31
          ? 'house'
          : 'commercial'
        : nominal <= 15.2
          ? 'walkup'
          : 'apartment';
    const rows =
      facade === 'house'
        ? clamp(storeys, 1, 2)
        : facade === 'commercial'
          ? clamp(storeys, 1, 2)
          : facade === 'walkup'
            ? clamp(storeys, 3, 4)
            : storeys;
    const wallPalette =
      facade === 'house'
        ? houseWalls
        : facade === 'commercial'
          ? commercialWalls
          : facade === 'walkup'
            ? walkupWalls
            : apartmentWalls;
    const wallHex = wallPalette[Math.floor(hash(seed, 1) * wallPalette.length)];
    const wallRgb = colorRgb(wallHex);
    const baseY = low + 0.5;

    let quadRatio = 0;
    let quadEdges: number[] = [];
    if (p.length === 4) {
      quadEdges = p.map((a, i) => {
        const b = p[(i + 1) % 4];
        return Math.hypot(b[0] - a[0], b[1] - a[1]);
      });
      const pairA = quadEdges[0] + quadEdges[2],
        pairB = quadEdges[1] + quadEdges[3];
      quadRatio = area / ((pairA * pairB) / 4);
    }
    const quadLike = p.length === 4 && convex && quadRatio >= 0.68;
    const triangleLike = p.length === 3 && convex;
    const compact = area <= 560 && extent <= 38;
    let pitched = false;
    if (facade === 'house') pitched = quadLike || triangleLike;
    else if (facade === 'walkup') pitched = quadLike && compact;
    else if (facade === 'commercial') pitched = quadLike && hash(seed, 6) < 0.55;

    let wallTop = h;
    if (pitched) {
      const metalRgb = colorRgb(metalRoofs[Math.floor(hash(seed, 5) * metalRoofs.length)]);
      const slopeFactor =
        facade === 'house'
          ? 0.36 + hash(seed, 12) * 0.26
          : facade === 'walkup'
            ? 0.2 + hash(seed, 12) * 0.17
            : 0.22 + hash(seed, 12) * 0.18;
      const minStorey = facade === 'house' ? 2.4 : facade === 'walkup' ? 2.6 : 2.5;
      const maxRise = Math.max(0.22, nominal - rows * minStorey);
      const metalU = hash(seed, 31) * 2;

      if (triangleLike) {
        const [cx, cz] = p.reduce(([sx, sz], [x, z]) => [sx + x / 3, sz + z / 3], [0, 0]);
        const inradius = (2 * area) / Math.max(0.1, perimeter);
        const rise = Math.min(Math.max(0.25, inradius * slopeFactor), maxRise);
        wallTop = h - rise;
        const apex: Vec3 = [cx, h, cz];
        for (let i = 0; i < 3; i++) {
          const a = p[i],
            b = p[(i + 1) % 3];
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const run = Math.hypot((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cz);
          const uOff = metalU + hash(seed, 32 + i) * 0.5;
          const vR = Math.hypot(run, rise) / 3.2;
          emitTri(
            [a[0], wallTop, a[1]],
            [b[0], wallTop, b[1]],
            apex,
            [uOff, 0],
            [uOff + length / 3.2, 0],
            [uOff + length / 6.4, vR],
            metalRgb,
            1,
            up,
          );
        }
      } else {
        const pairA = quadEdges[0] + quadEdges[2],
          pairB = quadEdges[1] + quadEdges[3];
        const eA = pairA >= pairB ? 0 : 1;
        const eB = (eA + 2) % 4;
        const s1 = (eA + 1) % 4,
          s3 = (eA + 3) % 4;
        const midS1 = midpoint(p[s1], p[(s1 + 1) % 4]);
        const midS3 = midpoint(p[s3], p[(s3 + 1) % 4]);
        const eaveMidA = midpoint(p[eA], p[(eA + 1) % 4]);
        const eaveMidB = midpoint(p[eB], p[(eB + 1) % 4]);
        const width = Math.hypot(eaveMidB[0] - eaveMidA[0], eaveMidB[1] - eaveMidA[1]);
        const ridgeSpan = Math.hypot(midS1[0] - midS3[0], midS1[1] - midS3[1]);
        const rise = Math.min(Math.max(0.25, (width / 2) * slopeFactor), maxRise);
        wallTop = h - rise;
        const hipChance = facade === 'house' ? 0.3 : facade === 'walkup' ? 0.56 : 0.5;
        const hip = hash(seed, 14) < hipChance;
        let r1: MapPoint = midS1,
          r3: MapPoint = midS3;
        if (hip) {
          if (ridgeSpan <= width * 1.02) {
            const center = midpoint(midS1, midS3);
            r1 = r3 = center;
          } else {
            const dx = (midS1[0] - midS3[0]) / ridgeSpan,
              dz = (midS1[1] - midS3[1]) / ridgeSpan;
            const inset = width / 2;
            r1 = [midS1[0] - dx * inset, midS1[1] - dz * inset];
            r3 = [midS3[0] + dx * inset, midS3[1] + dz * inset];
          }
        }

        const emitMetalSlope = (edge: number, ra: MapPoint, rb: MapPoint) => {
          const a = p[edge],
            b = p[(edge + 1) % 4];
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const tx = (b[0] - a[0]) / length,
            tz = (b[1] - a[1]) / length;
          const uOff = metalU + hash(seed, 32 + edge) * 0.5;
          const projA = clamp((ra[0] - a[0]) * tx + (ra[1] - a[1]) * tz, 0, length);
          const projB = clamp((rb[0] - a[0]) * tx + (rb[1] - a[1]) * tz, 0, length);
          const run = Math.hypot(
            (ra[0] + rb[0] - a[0] - b[0]) / 2,
            (ra[1] + rb[1] - a[1] - b[1]) / 2,
          );
          const vR = Math.hypot(run, rise) / 3.2;
          const A: Vec3 = [a[0], wallTop, a[1]],
            B: Vec3 = [b[0], wallTop, b[1]],
            RA: Vec3 = [ra[0], h, ra[1]],
            RB: Vec3 = [rb[0], h, rb[1]];
          const uvA: UV = [uOff, 0],
            uvB: UV = [uOff + length / 3.2, 0],
            uvRA: UV = [uOff + projA / 3.2, vR],
            uvRB: UV = [uOff + projB / 3.2, vR];
          if (Math.hypot(rb[0] - ra[0], rb[1] - ra[1]) < 0.08)
            emitTri(A, B, RB, uvA, uvB, uvRB, metalRgb, 1, up);
          else emitQuad(A, B, RB, RA, uvA, uvB, uvRB, uvRA, metalRgb, 1, up);
        };

        emitMetalSlope(eA, r3, r1);
        emitMetalSlope(eB, r1, r3);

        const emitHipEnd = (edge: number, ridge: MapPoint) => {
          const a = p[edge],
            b = p[(edge + 1) % 4];
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const run = Math.hypot((a[0] + b[0]) / 2 - ridge[0], (a[1] + b[1]) / 2 - ridge[1]);
          const uOff = metalU + hash(seed, 34 + edge) * 0.5;
          emitTri(
            [a[0], wallTop, a[1]],
            [b[0], wallTop, b[1]],
            [ridge[0], h, ridge[1]],
            [uOff, 0],
            [uOff + length / 3.2, 0],
            [uOff + length / 6.4, Math.hypot(run, rise) / 3.2],
            metalRgb,
            1,
            up,
          );
        };

        const emitGableEnd = (edge: number, ridge: MapPoint) => {
          const a = p[edge],
            b = p[(edge + 1) % 4];
          const outward: Vec3 =
            signedArea > 0 ? [b[1] - a[1], 0, -(b[0] - a[0])] : [-(b[1] - a[1]), 0, b[0] - a[0]];
          const A: Vec3 = [a[0], wallTop, a[1]],
            B: Vec3 = [b[0], wallTop, b[1]],
            C: Vec3 = [ridge[0], h, ridge[1]];
          emitTri(A, B, C, zeroUv, zeroUv, zeroUv, wallRgb, 3, outward);
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (length < 2.2 || rise < 0.5) return;
          const outLength = Math.hypot(outward[0], outward[2]) || 1;
          const ox = outward[0] / outLength,
            oz = outward[2] / outLength;
          const tx = (b[0] - a[0]) / length,
            tz = (b[1] - a[1]) / length;
          const mx = (a[0] + b[0]) / 2 + ox * 0.03,
            mz = (a[1] + b[1]) / 2 + oz * 0.03;
          const half = Math.min(1, length * 0.32) / 2;
          const y0 = wallTop + rise * 0.2,
            y1 = wallTop + rise * 0.6;
          const point = (side: number, y: number): Vec3 => [
            mx + tx * half * side,
            y,
            mz + tz * half * side,
          ];
          emitQuad(
            point(-1, y0),
            point(1, y0),
            point(1, y1),
            point(-1, y1),
            zeroUv,
            zeroUv,
            zeroUv,
            zeroUv,
            ventRgb,
            3,
            outward,
          );
        };

        if (hip) {
          emitHipEnd(s1, r1);
          emitHipEnd(s3, r3);
        } else {
          emitGableEnd(s1, midS1);
          emitGableEnd(s3, midS3);
        }
      }
    } else {
      const flatRgb = colorRgb(flatRoofs[Math.floor(hash(seed, 7) * flatRoofs.length)]);
      const copingRgb = colorRgb(copings[Math.floor(hash(seed, 9) * copings.length)]);
      const offU = hash(seed, 41) * 0.8,
        offV = hash(seed, 42) * 0.8;
      const flatUv = (x: number, z: number): UV => [x / 4 + offU, z / 4 + offV];
      const addFlatCap = (polygon: MapPoint[], rgb: RGB) => {
        const triangles = THREE.ShapeUtils.triangulateShape(
          polygon.map(([x, z]) => new THREE.Vector2(x, z)),
          [],
        );
        const base = positions.length / 3;
        for (const [x, z] of polygon) {
          const [u, v] = flatUv(x, z);
          addVertex(x, h, z, u, v, 2, rgb);
        }
        for (const [a, b, c] of triangles) {
          const ny =
            (polygon[b][1] - polygon[a][1]) * (polygon[c][0] - polygon[a][0]) -
            (polygon[b][0] - polygon[a][0]) * (polygon[c][1] - polygon[a][1]);
          if (ny >= 0) indices.push(base + a, base + b, base + c);
          else indices.push(base + a, base + c, base + b);
        }
      };
      const inset = Math.min(0.35, (area * 0.45) / Math.max(0.1, perimeter));
      const inner = convex ? insetConvex(p, signedArea, inset) : null;
      const innerArea = inner ? Math.abs(polygonSignedArea(inner)) : 0;
      if (inner && innerArea > area * 0.2) {
        for (let i = 0; i < p.length; i++) {
          const j = (i + 1) % p.length;
          const a = p[i],
            b = p[j],
            c = inner[j],
            d = inner[i];
          emitQuad(
            [a[0], h, a[1]],
            [b[0], h, b[1]],
            [c[0], h, c[1]],
            [d[0], h, d[1]],
            flatUv(a[0], a[1]),
            flatUv(b[0], b[1]),
            flatUv(c[0], c[1]),
            flatUv(d[0], d[1]),
            copingRgb,
            2,
            up,
          );
        }
        addFlatCap(inner, flatRgb);
      } else addFlatCap(p, flatRgb);
    }

    // Walls are textured up to the eave line. Pitched houses keep their
    // gable triangles and vents in the roof pass above, while apartment
    // blocks reuse the taller shared window sheet.
    const sides = span >= 12 ? indices : sideWalls;
    const visibleHeight = Math.max(0.1, wallTop - baseY);
    const apartment = facade === 'apartment';
    const totalRows = rows;
    const rowBase = apartment ? 0 : facade === 'house' ? 0 : facade === 'walkup' ? 2 : 6;
    const vBase = rowBase / DISTRICT_GRID;
    const vSpan = totalRows / DISTRICT_GRID;
    const vBottom = apartment ? 0 : vBase - (0.5 * vSpan) / visibleHeight;
    const vTop = apartment ? 0 : vBase + vSpan;
    const bayWidth =
      facade === 'house' ? 3.8 : facade === 'walkup' ? 4.2 : facade === 'commercial' ? 5.2 : 3.65;
    for (let i = 0; i < p.length; i++) {
      const [x, z] = p[i],
        [u, v] = p[(i + 1) % p.length];
      const length = Math.hypot(u - x, v - z);
      let u0: number, u1: number, vb: number, vt: number;
      if (apartment) {
        const panes = Math.max(1, Math.round(length / (tower ? 2.35 : 3.65)));
        u0 = ((seed + i * 5) % WINDOW_GRID) / WINDOW_GRID;
        if (u0 < 0) u0 += 1;
        const v0 = Math.floor(Math.abs(seed) / WINDOW_GRID) % WINDOW_GRID;
        u1 = u0 + panes / WINDOW_GRID;
        vb = v0 / WINDOW_GRID;
        vt = vb + rows / WINDOW_GRID;
      } else {
        const panes = Math.max(1, Math.round(length / bayWidth));
        u0 = Math.floor(hash(seed, 11 + i) * DISTRICT_GRID) / DISTRICT_GRID;
        u1 = u0 + panes / DISTRICT_GRID;
        vb = vBottom;
        vt = vTop;
      }
      const j = positions.length / 3;
      positions.push(x, low, z, x, wallTop, z, u, low, v, u, wallTop, v);
      uv.push(u0, vb, u0, vt, u1, vb, u1, vt);
      const surface = apartment ? 4 : 0;
      surfaces.push(surface, surface, surface, surface);
      const wallHexSide = apartment && tower ? (i % 3 === 1 ? '#8eaab2' : '#e6e5dc') : wallHex;
      const rgb = colorRgb(wallHexSide);
      colors.push(
        rgb[0],
        rgb[1],
        rgb[2],
        rgb[0],
        rgb[1],
        rgb[2],
        rgb[0],
        rgb[1],
        rgb[2],
        rgb[0],
        rgb[1],
        rgb[2],
      );
      if (signedArea > 0) sides.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
      else sides.push(j, j + 2, j + 1, j + 2, j + 3, j + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aSurface', new THREE.Float32BufferAttribute(surfaces, 1));
  geometry.setIndex(indices.concat(sideWalls));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, skylineCount: indices.length };
}

export function buildSurroundings(env: TrainingEnvironment) {
  const { buildings } = env.map.surroundings!;
  buildAvenue(
    env,
    buildings.filter((b) => b.detail),
  );
  const cells = new Map<string, DistrictBuilding[]>();
  for (const building of buildings) {
    if (building.detail) continue;
    const key = Math.floor(building.min[0] / 360) + ',' + Math.floor(building.min[2] / 360);
    const cell = cells.get(key) ?? [];
    cell.push(building);
    cells.set(key, cell);
  }
  const material = districtMaterial();
  const skylineMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const cell of cells.values()) {
    const { geometry, skylineCount } = districtGeometry(cell);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.ownedMaterial = true;
    mesh.receiveShadow = mesh.castShadow = true;
    // Both views reuse the same GPU buffers. Distant lots keep their roofs
    // and all tall buildings retain full silhouettes. Only close streets
    // need the small windowed walls of every house.
    const skyline = new THREE.BufferGeometry();
    for (const name of ['position', 'color', 'normal'])
      skyline.setAttribute(name, geometry.getAttribute(name));
    skyline.setIndex(geometry.index);
    skyline.setDrawRange(0, skylineCount);
    skyline.boundingSphere = geometry.boundingSphere;
    const far = new THREE.Mesh(skyline, skylineMaterial);
    far.userData.ownedMaterial = true;
    far.raycast = () => {};
    const lod = new THREE.LOD();
    lod.position.copy(geometry.boundingSphere!.center);
    mesh.position.copy(lod.position).negate();
    far.position.copy(mesh.position);
    lod.addLevel(mesh, 0);
    lod.addLevel(far, 1000, 0.05);
    // Recursive raycasts visit the visible meshes directly.
    lod.raycast = () => {};
    env.group.add(lod);
  }

  buildStreets(env);
}
