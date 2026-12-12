import * as THREE from 'three';
import { pointInPolygon } from '../flight/simulation';
import type { BuildingPart, Vertex } from '../maps/landmarks';
import type { DrawMesh } from './campus-buildings';

const cream = '#eee9dc',
  brick = '#ad5844',
  glass = '#365c70',
  shade = '#243e4d';

function lettering(
  text: string,
  width: number,
  height: number,
  position: Vertex,
  yaw: number,
  draw: DrawMesh,
  onBrick = false,
) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * height) / width);
  const ctx = canvas.getContext('2d')!;
  if (!onBrick) {
    ctx.fillStyle = cream;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = onBrick ? cream : '#373b3b';
  ctx.font = '600 ' + Math.floor(canvas.height * 0.56) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), 512, canvas.height / 2, 960);
  const sign = draw(new THREE.PlaneGeometry(width, height), cream, position);
  sign.rotation.y = yaw;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  sign.material = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.9,
    alphaTest: onBrick ? 0.25 : 0,
  });
  sign.userData.ownedTexture = sign.userData.ownedMaterial = true;
}

// Work in metres along each exposed wall. Glass is a single outward-facing
// plane per opening. Only projecting piers, sills and sunshades need depth.
export function buildFacades(
  model: BuildingPart,
  parts: BuildingPart[],
  base: number,
  draw: DrawMesh,
) {
  const { kind, points, floors, underside = 0 } = model;
  const h = model.wallHeight - underside;
  base += underside;
  const level = h / floors;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i],
      [bx, bz] = points[(i + 1) % points.length];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1.1) continue;
    const dx = (bx - ax) / length,
      dz = (bz - az) / length,
      mid = length / 2;
    const flip = pointInPolygon((ax + bx) / 2 + dz * 0.05, (az + bz) / 2 - dx * 0.05, points)
      ? -1
      : 1;
    const nx = dz * flip,
      nz = -dx * flip;
    const at = (u: number, y: number, offset: number): Vertex => [
      ax + dx * u + nx * offset,
      base + y,
      az + dz * u + nz * offset,
    ];
    const outside = at(mid, 0, 0.08);
    if (
      parts.some(
        (p) =>
          p !== model &&
          !p.underside &&
          p.wallHeight >= model.wallHeight &&
          pointInPolygon(outside[0], outside[2], p.points),
      )
    )
      continue;
    const yaw = Math.atan2(nx, nz);
    const panel = (
      width: number,
      height: number,
      depth: number,
      color: string,
      u: number,
      y: number,
      offset = depth / 2,
    ) => {
      const geo = depth
        ? new THREE.BoxGeometry(width, height, depth)
        : new THREE.PlaneGeometry(width, height);
      if (color === brick || color === '#b3664c') {
        // BoxGeometry defaults to a single texture per face. Scale each face
        // in metres so wide spandrels and narrow columns use the same bricks.
        const uv = geo.getAttribute('uv'),
          normal = geo.getAttribute('normal');
        for (let j = 0; j < uv.count; j++) {
          const w = normal.getX(j) ? depth : width,
            h = normal.getY(j) ? depth : height;
          uv.setXY(j, uv.getX(j) * w, uv.getY(j) * h);
        }
      }
      const object = draw(geo, color, at(u, y, offset));
      object.rotation.y = yaw;
      return object;
    };
    const band = (y: number, height: number, depth: number, color = cream) =>
      panel(length, height, depth, color, mid, y);
    const opening = (
      u: number,
      y: number,
      w: number,
      high: number,
      color = glass,
      offset = 0.035,
    ) => {
      panel(w, high, 0, color, u, y, offset);
      panel(0.065, high, 0, cream, u, y, offset + 0.012);
      if (kind !== 'generic') panel(w, 0.055, 0, cream, u, y + high * 0.22, offset + 0.014);
    };
    const name = model.sign?.[0] === i ? model.sign[1] : undefined;
    const entry = (u: number, title: string, width: number, y = level - 0.38) => {
      const span = Math.min(width, length * 0.9);
      panel(span, 0.76, 0.72, cream, u, y);
      const door = Math.min(4, span * 0.7);
      opening(u, (y - 0.38) / 2, door, y - 0.38, shade, 0.25);
      for (const side of [-1, 1]) panel(0.36, y, 0.5, brick, u + side * (span / 2 - 0.25), y / 2);
      lettering(title, span - 0.15, 0.72, at(u, y, 0.74), yaw, draw);
    };
    if (kind === 'belfry') {
      panel(length * 0.4, 5.3, 0, shade, mid, h - 4.3, 0.04);
      for (let row = 0; row < 12; row++)
        panel(length * 0.4, 0.09, 0.15, cream, mid, h - 1.85 - row * 0.43);
      for (const side of [-1, 1])
        panel(0.2, h, 0.18, cream, mid + side * (length / 2 - 0.12), h / 2);
      continue;
    }
    if (kind === 'stair') {
      band(h - 0.32, 0.5, 0.22);
      if (length > 4.5) {
        const u = length * 0.68;
        panel(1.5, h - 1.35, 0.11, cream, u, h / 2);
        opening(u, h / 2, 1.15, h - 1.8, shade, 0.13);
        for (let f = 1; f < floors; f++) panel(1.2, 0.12, 0, cream, u, f * level, 0.16);
      }
      continue;
    }
    band(h - 0.13, 0.25, kind === 'generic' ? 0.13 : 0.38);
    if (kind === 'arete') {
      if (length > 5) {
        for (let f = 0; f < floors; f++) band((f + 0.54) * level, level * 0.58, 0.05, glass);
        const fins = Math.round(length / 0.98);
        for (let j = 0; j < fins; j++)
          panel(0.14, h - 0.65, 0.75, '#c8c5bc', ((j + 0.5) * length) / fins, h / 2).rotation.y +=
            0.38;
      }
    } else if (kind === 'library' && (name || length < 14)) {
      // First Pacific Hall has broad, largely blank stone panels on the entry face.
      if (name) {
        panel(3, h, 0.3, brick, mid - 4, h / 2);
        opening(mid - 4, h / 2, 1.8, h - 1.6, shade, 0.32);
        panel(11, 11.8, 0.45, '#cfcfc6', mid + 6.3, 12.8);
        opening(mid + 6.3, 14.8, 9.9, 2.2, shade, 0.47);
        panel(6.5, 3.4, 0, glass, mid + 0.8, 14.8, 0.04);
      } else if (length > 5) {
        panel(length * 0.45, h, 0.18, brick, mid, h / 2);
      }
    } else if (kind === 'oldLibrary' && name) {
      // The Special Collections facade along Red Brick Road is screened
      // above a colonnade and recessed horizontal louvers.
      band(1.6, 3.2, 0.08, shade);
      band(5.25, 2.6, 0.09, '#856351');
      for (let j = 0; j < 10; j++) band(4.1 + j * 0.25, 0.08, 0.16, '#baa896');
      for (let j = 0; j < 5; j++) {
        const u = 0.4 + (j * (length - 0.8)) / 4;
        panel(0.6, 7.5, 0.55, cream, u, 3.75);
      }
      band(7.1, 0.36, 0.64);
      for (let j = 0; j < 14; j++) panel(0.24, 3.9, 0.62, cream, ((j + 0.5) * length) / 14, 9.15);
    } else if (kind === 'pavilion') {
      band(h * 0.43, h * 0.77, 0.045, shade);
      const bays = Math.ceil(length / 5);
      for (let j = 0; j <= bays; j++)
        panel(0.29, h - 0.2, 0.27, brick, (length * j) / bays, h / 2 - 0.1);
    } else {
      const quad = kind === 'quad' || kind === 'xavier';
      const science = kind === 'science',
        som = kind === 'som';
      const gallery = [
        'faura',
        'delaCosta',
        'mvp',
        'leong',
        'gallery',
        'library',
        'ricci',
      ].includes(kind);
      const spacing = quad ? 5.1 : science ? 6.1 : som ? 5.4 : kind === 'residence' ? 3.2 : 4.6;
      const bays = Math.max(1, Math.round(length / spacing));
      const step = (length - 0.56) / bays;
      const endWall = length < 5 || (kind === 'laboratory' && length < 17);
      if (!endWall) {
        for (let f = 0; f < floors; f++) {
          const y = f * level;
          const arcade =
            (f === 0 && (quad || science || gallery)) || (kind === 'mvp' && f === floors - 1);
          const tall = som || kind === 'leong';
          const high = level * (arcade ? 0.82 : tall ? 0.72 : science ? 0.41 : 0.51);
          const center = y + (arcade ? high / 2 : level * 0.58);
          if (quad && f > 0) band(y + level * 0.22, level * 0.35, 0.065, '#b3664c');
          if (f > 0 && (gallery || quad || science || kind === 'residence')) {
            const fascia =
              kind === 'faura' || kind === 'delaCosta' ? 1.04 : kind === 'leong' ? 0.78 : 0.38;
            band(y - fascia * 0.38, fascia, gallery ? 0.4 : 0.26);
          }
          for (let j = 0; j < bays; j++) {
            const u = 0.28 + (j + 0.5) * step;
            const w =
              step * (arcade ? 0.99 : quad || science || gallery ? 0.94 : som ? 0.77 : 0.74);
            opening(
              u,
              center,
              w,
              high,
              arcade ? shade : (j + f) % 4 === 0 ? '#284859' : glass,
              0.085,
            );
            if (science || som || kind === 'library') {
              panel(w + 0.15, 0.12, 0.59, som ? '#626665' : cream, u, center + high / 2 + 0.1);
            }
          }
        }
        if (quad || science || som || kind === 'faura' || kind === 'mvp' || kind === 'library') {
          const pier = som || kind === 'mvp' ? brick : cream;
          for (let j = 0; j <= bays; j++) {
            const width = som ? Math.min(1, step * 0.21) : quad ? 0.34 : 0.3;
            const ph = som ? h - level : h - 0.24;
            panel(width, ph, quad ? 0.56 : 0.35, pier, 0.28 + j * step, ph / 2);
          }
        }
        if (kind === 'leong' || kind === 'delaCosta' || kind === 'faura') {
          const u = length * (kind === 'faura' ? 0.63 : 0.25);
          const width = Math.min(5.4, length * 0.36);
          panel(width, h - 0.16, 0.48, brick, u, h / 2);
          if (kind === 'faura') {
            for (let j = -3; j <= 3; j++)
              panel(0.13, h - 1.4, 0.64, cream, u + (j * width) / 10, h / 2 + 0.25);
          } else {
            opening(u, h / 2, width * (kind === 'leong' ? 0.84 : 0.26), h - 1.4, glass, 0.5);
            for (let f = 1; f < floors; f++) panel(width * 0.9, 0.08, 0, cream, u, f * level, 0.53);
          }
        }
        if (kind === 'mvp' && name) {
          panel(17, 10.6, 0.55, brick, mid + 7, 8.5);
          opening(mid + 7, 8, 15.2, 7.3, glass, 0.58);
          for (let j = 0; j < 3; j++) band(h - level + 0.25 * j + 0.25, 0.06, 0.48);
          lettering(name, 14, 0.9, at(mid + 7, 12.65, 0.59), yaw, draw, true);
          continue;
        }
        if (kind === 'ricci') {
          for (const side of [-1, 1])
            panel(Math.min(3, length * 0.15), h, 0.44, brick, mid + side * length * 0.422, h / 2);
          if (name)
            for (let j = 0; j <= 6; j++)
              panel(0.44, level * 2, 0.55, brick, mid + (j - 3) * 5.5, level);
        }
      }
    }
    if (name) {
      const u = kind === 'xavier' ? length * 0.78 : mid;
      if (kind === 'xavier') {
        panel(7.2, h - level + 0.4, 0.58, cream, u, h - (h - level + 0.4) / 2);
        // Circular blue seal above the lettering on the University Road elevation.
        for (const [radius, color, offset] of [
          [1.05, '#b69961', 0.61],
          [0.88, '#244c80', 0.63],
          [0.45, cream, 0.65],
        ] as const) {
          const disk = draw(new THREE.CircleGeometry(radius, 24), color, at(u, 6.05, offset));
          disk.rotation.y = yaw;
        }
      }
      entry(
        u,
        name,
        Math.min(14, Math.max(7.2, name.length * 0.42)),
        kind === 'library' ? 4.3 : Math.min(3.75, level - 0.33),
      );
    }
  }
}
