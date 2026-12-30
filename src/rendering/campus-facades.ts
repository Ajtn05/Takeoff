import * as THREE from 'three';
import { frontFrame } from '../maps/campus-architecture';
import { JALOUSIE, SASH } from './residence-materials';
import { nightEmission } from './night-lighting';
import { CLASSROOM } from './campus-materials';
import { pointInPolygon } from '../flight/simulation';
import type { BuildingPart, Vertex } from '../maps/landmarks';
import type { DrawMesh } from './campus-buildings';

const cream = '#eee9dc',
  brick = '#ad5844',
  shade = '#243e4d';

const ATLAS_SIZE = 2048;
const SLOT_WIDTH = 512;
const SLOT_HEIGHT = 64;
const ATLAS_COLS = ATLAS_SIZE / SLOT_WIDTH;
const ATLAS_ROWS = ATLAS_SIZE / SLOT_HEIGHT;
const ATLAS_CAPACITY = ATLAS_COLS * ATLAS_ROWS;

interface SignAtlasPage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  material: THREE.MeshLambertMaterial;
  count: number;
}
interface SignSlot {
  material: THREE.MeshLambertMaterial;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

const signPages = {
  illuminated: [] as SignAtlasPage[],
  opaque: [] as SignAtlasPage[],
  cutout: [] as SignAtlasPage[],
};
const signSlots = new Map<string, SignSlot>();

export type SignStyle =
  | 'crown'
  | 'town'
  | 'townMarker'
  | 'army'
  | 'blackbox'
  | 'popUp'
  | 'crescent'
  | 'shop'
  | 'cafe'
  | 'dark';

function allocateSignSlot(
  text: string,
  width: number,
  height: number,
  onBrick: boolean,
  illuminated: boolean,
  style?: SignStyle,
): SignSlot {
  const upper = text.toUpperCase();
  const aspectBucket = Math.round((height / Math.max(0.01, width)) * 200);
  const key = `${illuminated ? 2 : onBrick ? 1 : 0}|${aspectBucket}|${style ?? ''}|${upper}`;
  const existing = signSlots.get(key);
  if (existing) return existing;

  const list = illuminated ? signPages.illuminated : onBrick ? signPages.cutout : signPages.opaque;
  let page = list.at(-1);
  if (!page || page.count >= ATLAS_CAPACITY) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = ATLAS_SIZE;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.MeshLambertMaterial({
      map: texture,
      // Preserve fractional coverage of thin strokes at skyline distances.
      alphaTest: illuminated ? 0.015 : onBrick ? 0.25 : 0,
      transparent: illuminated,
      depthWrite: !illuminated,
      emissiveMap: illuminated ? texture : null,
    });
    if (illuminated) nightEmission(material, '#fff4df', 2.35);
    page = { canvas, ctx, texture, material, count: 0 };
    list.push(page);
  }

  const index = page.count++;
  const col = index % ATLAS_COLS;
  const row = Math.floor(index / ATLAS_COLS);
  const x0 = col * SLOT_WIDTH;
  const y0 = row * SLOT_HEIGHT;
  const pad = 2;
  const innerW = SLOT_WIDTH - pad * 2;
  const innerH = SLOT_HEIGHT - pad * 2;
  const drawH = Math.min(innerH, Math.max(16, Math.round((innerW * height) / width)));
  const drawW = Math.min(innerW, Math.max(16, Math.round((drawH * width) / height)));
  const dx = x0 + Math.floor((SLOT_WIDTH - drawW) / 2);
  const dy = y0 + Math.floor((SLOT_HEIGHT - drawH) / 2);

  const ctx = page.ctx;
  if (!onBrick) {
    ctx.fillStyle = cream;
    ctx.fillRect(x0, y0, SLOT_WIDTH, SLOT_HEIGHT);
  }
  ctx.fillStyle = style ? '#fffdf2' : onBrick ? cream : '#373b3b';
  const fontSize = Math.floor(drawH * (style ? 0.89 : 0.56));
  ctx.font =
    style === 'army' ? `bold ${fontSize}px serif` : `${style ? 700 : 600} ${fontSize}px sans-serif`;
  if (style === 'crescent') {
    ctx.fillStyle = '#ffe7aa';
    ctx.font = `bold ${fontSize}px serif`;
  } else if (style === 'cafe') ctx.font = `italic bold ${fontSize}px serif`;
  else if (style === 'dark') ctx.fillStyle = '#252837';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const town = style === 'town' || style === 'townMarker';
  const label =
    town || style === 'shop' || style === 'cafe' || style === 'dark'
      ? text
      : style === 'blackbox'
        ? [...upper].join(' ')
        : upper;
  const cx = dx + drawW / 2,
    cy = dy + drawH / 2,
    maxWidth = Math.max(1, drawW - 12);
  if (style === 'townMarker') {
    // Metal letters against open sky and foliage need a dark return.
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#252432';
    ctx.strokeText(label, cx, cy + 1, maxWidth);
    ctx.fillStyle = '#dbdce2';
  }
  if (illuminated) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(dx, dy, drawW, drawH);
    ctx.clip();
    ctx.shadowColor = 'rgba(255,211,146,.46)';
    ctx.shadowBlur = drawH * 0.09;
  }
  ctx.fillText(label, cx, cy, maxWidth);
  if (illuminated) ctx.restore();
  page.texture.needsUpdate = true;

  // CanvasTexture uses flipY=true, so canvas top (dy) maps to v1 and bottom (dy+drawH) to v0.
  const slot: SignSlot = {
    material: page.material,
    u0: dx / ATLAS_SIZE,
    u1: (dx + drawW) / ATLAS_SIZE,
    v0: 1 - (dy + drawH) / ATLAS_SIZE,
    v1: 1 - dy / ATLAS_SIZE,
  };
  signSlots.set(key, slot);
  return slot;
}

export function lettering(
  text: string,
  width: number,
  height: number,
  position: Vertex,
  yaw: number,
  draw: DrawMesh,
  onBrick = false,
  style?: SignStyle,
  illuminated = false,
) {
  if (typeof document === 'undefined') return;
  const slot = allocateSignSlot(
    text,
    width,
    height,
    onBrick,
    illuminated && style !== 'dark',
    style,
  );
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.getAttribute('uv');
  uv.setXY(0, slot.u0, slot.v1);
  uv.setXY(1, slot.u1, slot.v1);
  uv.setXY(2, slot.u0, slot.v0);
  uv.setXY(3, slot.u1, slot.v0);
  const sign = draw(geometry, cream, position);
  sign.castShadow = false;
  sign.rotation.y = yaw;
  sign.material = slot.material;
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
  if (kind === 'canopy' && model.sign) {
    const { span, yaw, vertex } = frontFrame(points, model.sign[0]);
    lettering(
      model.sign[1],
      span - 0.52,
      0.64,
      vertex(0, base + model.height - 0.34, -0.025),
      yaw,
      draw,
    );
  }
  if (
    [
      'column',
      'canopy',
      'cross',
      'crown',
      'pool',
      'dome',
      'court',
      'buttress',
      'ramp',
      'gym',
      'gesu',
      'cupola',
    ].includes(kind)
  )
    return;
  const h = model.wallHeight - underside;
  base += underside;
  const level = h / floors;
  for (let i = 0; i < points.length; i++) {
    const { span: length, vertex, yaw } = frontFrame(points, i);
    if (length < 1.1) continue;
    const mid = length / 2;
    const at = (u: number, y: number, offset: number) => vertex(u - mid, base + y, -offset);
    const outside = at(mid, 0, 0.08);
    const cover = parts.find(
      (p) => p !== model && !p.underside && pointInPolygon(outside[0], outside[2], p.points),
    );
    if (cover && (cover.wallHeight >= model.wallHeight || kind === 'library')) continue;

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
      if (!depth) object.castShadow = false;
      object.rotation.y = yaw;
      return object;
    };
    const band = (y: number, height: number, depth: number, color = cream) =>
      panel(length, height, depth, color, mid, y);
    const window = (
      u: number,
      y: number,
      w: number,
      high: number,
      color = CLASSROOM,
      offset = 0.054,
    ) => {
      const pane = panel(w, high, 0, color, u, y, offset);
      const uv = pane.geometry.getAttribute('uv');
      // Integer offsets preserve the repeating glass texture and give each
      // window run its own stable set of occupied rooms.
      // Keep a full room behind the four casements of a classroom bay.
      // Narrow strips such as stair lights see just the middle panes.
      const classroom = color === CLASSROOM;
      const columns =
        classroom && w >= 3.6 ? 4 * Math.round(w / 6) : Math.max(1, Math.round(w / 1.5));
      const seed = Math.round(pane.position.x + pane.position.z);
      const tileX = classroom ? seed * 4 + Math.floor(Math.max(0, 4 - columns) / 2) : seed;
      const tileY = Math.round(pane.position.y);
      for (let k = 0; k < uv.count; k++)
        uv.setXY(
          k,
          tileX + uv.getX(k) * columns,
          tileY + uv.getY(k) * Math.max(1, Math.round(high / 2.8)),
        );
    };
    const name = model.sign?.[0] === i ? model.sign[1] : undefined;
    const entry = (u: number, title: string, width: number, y = 3.24) => {
      const span = Math.min(width, length * 0.92);
      const portico = parts.find((p) => p.kind === 'canopy' && p.sign?.[1] === title);
      if (portico) y = portico.underside! - 0.05;
      const door = Math.min(4.6, span * 0.72),
        top = y - (portico ? 0.01 : 0.35);
      const trim = '#c3bca9';
      panel(door + 0.36, top, 0.19, '#565652', u, top / 2, 0.67);
      window(u, top / 2, door, top - 0.14, CLASSROOM, 0.78);
      for (const side of [-1, 1]) {
        panel(0.31, y, 0.51, brick, u + side * (span / 2 - 0.22), y / 2, 0.52);
        for (const offset of [0, 0.245, 0.49])
          panel(0.057, top, 0.085, trim, u + side * door * offset, top / 2, 0.8);
        panel(0.055, 0.67, 0.135, cream, u + side * 0.16, 1.18, 0.86);
      }
      panel(door, 0.085, 0.11, trim, u, Math.min(top * 0.8, 2.34), 0.81);
      if (!portico) {
        panel(span, 0.7, 0.91, cream, u, y);
        lettering(title, span - 0.15, 0.63, at(u, y, 0.94), yaw, draw);
      }
    };
    const seal = (u: number, y: number, r: number, offset: number) => {
      for (const [scale, tone] of [
        [1, '#9d7545'],
        [0.92, '#203b61'],
        [0.73, '#c9b58a'],
        [0.66, '#244c80'],
      ] as const) {
        const disk = draw(new THREE.CircleGeometry(scale * r, 40), tone, at(u, y, offset));
        disk.rotation.y = yaw;
        disk.castShadow = false;
        offset += 0.018;
      }
      for (const side of [-1, 1]) {
        panel(r * 0.48, r * 0.68, 0, cream, u + r * side * 0.24, y, offset);
        for (let j = 0; j < 3; j++)
          panel(
            0.055,
            r * 0.32,
            0,
            side === 1 ? '#a34e38' : '#244c80',
            u + r * side * (0.1 + 0.12 * j),
            y + r * side * 0.16,
            offset + 0.02,
          );
      }
      panel(r * 0.26, r * 0.16, 0, '#c9a566', u, y, offset + 0.04);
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
      band(h - 0.17, 0.31, 0.72);
      band(h - 0.57, 0.13, 0.47);
      band(h - 1.14, 0.55, 0.07, shade);
      for (let j = 0; j < 4; j++) band(h - 1.36 + 0.155 * j, 0.075, 0.18);
      if (length > 4.5) {
        const u = length * 0.68;
        panel(1.5, h - 1.35, 0.11, cream, u, (h - 1.35) / 2);
        window(u, h / 2 - 0.68, 1.18, h - 1.6, CLASSROOM, 0.13);
        for (let f = 1; f < floors; f++) panel(1.2, 0.12, 0, cream, u, f * level, 0.16);
      }
      continue;
    }
    band(h - 0.13, 0.25, 0.38);
    if (kind === 'arts') {
      // The theater shells have a nearly continuous upper veil, raised
      // over the glazed lobby. Follow each chord of the mapped perimeter.
      window(mid, 1.93, length, 3.81);
      band(4.2, 0.72, 0.69);
      const fins = Math.round(length / 0.65);
      for (let j = 0; j < fins; j++) {
        const u = ((j + 0.5) * length) / fins;
        panel(0.115, h - 5.1, 0.54, '#c8c5bc', u, h / 2 + 1.98).rotation.y += 0.36;
      }
      for (let j = 0; j < length; j += 4.4) panel(0.24, 4, 0.4, cream, j, 2);
      continue;
    }
    if (kind === 'innovation') {
      if (length > 5) {
        for (let f = 0; f < floors; f++) {
          const y = (f + 0.48) * level;
          window(mid, y, length - 0.6, 1.7, CLASSROOM);
          band(y + 1, 0.11, 0.42);
          band(y - 1.1, 0.044, 0.06, '#bab9af');
        }
        if (length < 14) {
          for (let j = 0; j < 18; j++)
            panel(0.1, h - 0.33, 0.58, '#888d89', ((j + 0.5) * length) / 18, h / 2).rotation.y +=
              0.42;
        }
      }
      if (name) entry(mid, name, 6.4, 3.72);
      continue;
    }
    if (kind === 'observatory') {
      // The lawn side has slim sunshades over the laboratory windows.
      // The recessed galleries and brick screens face the drive instead.
      if (floors === 3 && i === 0) {
        band(h - 3.57, 0.17, 1.04);
        window(mid, h - 1.82, length * 0.74, 1.04, JALOUSIE);
        for (let j = 0; j < 12; j++) {
          const u = ((j + 0.5) * length) / 12;
          window(u, (h - 3.95) / 2, 0.56, h - 4.42, SASH);
          panel(0.17, h - 3.64, 0.74, cream, u - 0.49, (h - 3.64) / 2);
        }
        continue;
      }
      const terrace = model.color === brick;
      const bays = Math.max(1, Math.round(length / (floors === 3 ? 6.86 : 4.5)));
      const w = length / bays;
      const stair = name ? Math.floor(bays * 0.57) : -1;
      for (let j = 0; j < bays; j++) {
        const u = (j + 0.5) * w;
        if (j === stair) {
          panel(w, h, 0.93, '#c8caca', u, h / 2);
          lettering(name!, w - 0.16, 0.6, at(u, h - 1.72, 0.95), yaw, draw);
          continue;
        }
        for (let f = 0; f < floors; f++) {
          const y = f * level;
          if (name && f) {
            window(u, y + level * 0.52, w - 0.3, level * 0.92, CLASSROOM);
            panel(w - 0.28, 0.92, 0.14, brick, u, y + 0.51, 0.66);
            panel(w, 0.11, 0.2, cream, u, y + 1.02, 0.66);
          } else {
            const high = !f || terrace ? 1.27 : level * 0.49;
            window(u, y + level * 0.61, w - 0.46, high, JALOUSIE);
          }
          if (f) panel(w - 0.08, 0.14, name ? 1 : 0.71, cream, u, y);
        }
      }
      for (let j = 0; j <= bays; j++) panel(0.32, h, 0.76, cream, j * w, h / 2);
      if (terrace) {
        const posts = Math.ceil(length / 2.6);
        for (let j = 0; j <= posts; j++)
          panel(0.067, 0.51, 0.067, cream, (j * length) / posts, h + 0.88, -0.15);
      }
      continue;
    }
    if (kind === 'library') {
      if (name) {
        // First Pacific Hall, viewed from Katipunan and the west parking.
        const tower = 3.1,
          rizal = 10.6,
          hall = 21.75;
        panel(5.9, h, 0.42, brick, tower, h / 2);
        window(tower, 8.9, 2.5, 17.4, CLASSROOM, 0.44);
        for (const side of [-1, 1]) panel(0.42, 17.9, 0.6, cream, tower + side * 1.46, 8.95);
        for (let f = 1; f < floors; f++) panel(2.5, 0.08, 0.06, '#4e585b', tower, f * level, 0.465);
        panel(0.07, 17.4, 0.06, '#4e585b', tower, 8.9, 0.465);
        seal(tower, 19.22, 1.12, 0.48);
        window(rizal, 16.4, 5.2, 1.65, CLASSROOM, 0.08);
        panel(5.9, 0.32, 1.5, '#d8d4c7', rizal, 17.5);
        panel(5.5, 0.09, 1.32, '#8f8b7f', rizal, 17.3);
        lettering('Rizal Library', 4.8, 0.74, at(rizal, 13.9, 0.12), yaw, draw);
        panel(13.5, 15.85, 0.58, '#dcd9ce', hall, 13.1);
        for (let j = 0; j < 12; j++) panel(13.44, 0.04, 0, '#b5b0a2', hall, 5.4 + j * 1.35, 0.593);
        for (let j = 1; j < 5; j++) panel(0.035, 15.75, 0, '#b5b0a2', 15 + j * 2.7, 13.1, 0.597);
        const winU = 23.7,
          winY = 14.1,
          winW = 8.2,
          winH = 2.2,
          frameTone = '#e9e6da';
        window(winU, winY, winW, winH, CLASSROOM, 0.62);
        panel(winW + 0.6, 0.18, 0.22, frameTone, winU + 0.1, winY + winH / 2 + 0.09, 0.69);
        panel(winW + 0.6, 0.18, 0.22, frameTone, winU + 0.1, winY - winH / 2 - 0.09, 0.69);
        panel(0.18, winH, 0.22, frameTone, winU - winW / 2 - 0.09, winY, 0.69);
        panel(0.36, winH, 0.22, frameTone, winU + winW / 2 + 0.18, winY, 0.69);
        lettering('First Pacific Hall', 7.8, 0.8, at(22.9, 11.75, 0.66), yaw, draw);
        window(hall, 4.4, 12.4, 1.2, CLASSROOM, 0.1);
        window(14.7, 1.65, 16.2, 3, CLASSROOM, 0.12);
        panel(9.1, 16.2, 0.3, brick, 33.1, 8.1);
        window(33.1, 17.65, 8.7, 2.35, CLASSROOM, 0.085);
        panel(9.2, 1.3, 0.44, '#ece8dc', 33.1, 19.6);
        continue;
      }
      const nx = Math.sin(yaw),
        nz = Math.cos(yaw),
        joints = (cols: number) => {
          for (let f = 1; f < floors; f++)
            panel(length - 0.2, 0.03, 0, '#c9c5b7', mid, f * level, 0.03);
          for (let j = 1; j < cols; j++)
            panel(0.03, h - 0.3, 0, '#c9c5b7', (j * length) / cols, h / 2, 0.033);
        };
      if (model.sign) {
        if (length < 10) {
          // Recessed full-height glazed atrium link.
          window(mid, h / 2, length - 0.5, h - 0.4, CLASSROOM, 0.06);
          for (const u of [0.17, length - 0.17]) panel(0.34, h, 0.5, cream, u, h / 2);
          for (let j = 1; j < 4; j++)
            panel(0.14, h - 0.4, 0.22, '#bfc0b8', (j * length) / 4, h / 2, 0.15);
          for (let f = 1; f < floors; f++)
            panel(length - 0.6, 0.14, 0.22, '#bfc0b8', mid, f * level, 0.15);
        } else {
          // South Wing: lobby colonnade, ribbon windows and open fifth-floor loggia.
          const inset = 1,
            inner = length - inset * 2,
            bays = Math.max(3, Math.round(length / 5.4));
          window(mid, 1.72, inner - 0.5, 3.15, CLASSROOM, 0.07);
          for (let j = 0; j <= bays; j++) {
            const u = 0.55 + (j * (length - 1.1)) / bays;
            panel(0.48, 3.75, 0.56, cream, u, 1.875);
          }
          panel(inner + 0.1, 0.56, 0.62, cream, mid, 3.92);
          for (let f = 1; f < 4; f++) {
            const y = f * level + level * 0.55,
              high = level * 0.45;
            window(mid, y, inner, high, CLASSROOM, 0.075);
            panel(inner + 0.3, 0.16, 0.48, cream, mid, y + high / 2 + 0.08);
            panel(inner + 0.24, 0.14, 0.38, cream, mid, y - high / 2 - 0.07);
          }
          const topY = 4 * level + level * 0.5,
            topHigh = level * 0.62,
            posts = Math.max(3, Math.round(length / 4.2));
          panel(inner + 0.2, 0.38, 0.58, cream, mid, 16.56);
          window(mid, topY, inner - 0.1, topHigh, CLASSROOM, 0.06);
          for (let j = 0; j <= posts; j++) {
            const u = 0.55 + (j * (length - 1.1)) / posts;
            panel(0.26, topHigh + 0.15, 0.32, cream, u, topY);
          }
          panel(inner + 0.1, 0.34, 0.56, cream, mid, h - 0.38);
        }
      } else if (nx < -0.5) {
        // North Wing west facade: cream panels and a tall glazed stair strip.
        joints(4);
        panel(2.9, 15.2, 0.24, cream, 3.3, 11);
        window(3.3, 11, 2.25, 14.6, CLASSROOM, 0.27);
        for (let f = 1; f < floors; f++) panel(2.25, 0.09, 0.1, '#4e585b', 3.3, f * level, 0.29);
        panel(0.07, 14.6, 0.1, '#4e585b', 3.3, 11, 0.29);
      } else if (nx > 0.5) {
        // North Wing east facade: recessed horizontal louvered bays.
        const margin = 1.8,
          bayW = (length - margin * 2 - 0.8) / 2,
          centers = [margin + bayW / 2, length - margin - bayW / 2];
        for (let f = 1; f < floors; f++) {
          const y = f * level + level * 0.54,
            high = level * 0.52;
          for (const u of centers) {
            window(u, y, bayW, high, JALOUSIE, 0.075);
            panel(bayW + 0.26, 0.16, 0.4, cream, u, y + high / 2 + 0.08);
            panel(bayW + 0.26, 0.16, 0.4, cream, u, y - high / 2 - 0.08);
          }
        }
        for (const u of [margin * 0.55, mid, length - margin * 0.55])
          panel(0.46, h - 0.4, 0.48, cream, u, (h - 0.4) / 2);
      } else if (nz > 0.5 && length > 5) {
        // North Wing courtyard return wall carries the library lettering.
        joints(3);
        lettering('Rizal Library', 4.4, 0.58, at(mid, 7.2, 0.1), yaw, draw);
      } else {
        // Plain paneled cream returns and the north elevation.
        joints(length > 8 ? Math.round(length / 4.9) : 2);
      }
      continue;
    }
    if (kind === 'xavier' || kind === 'quad' || kind === 'faber' || kind === 'oldLibrary') {
      if (length < 4) continue;
      const old = kind === 'oldLibrary',
        xavier = kind === 'xavier',
        faber = kind === 'faber';
      const bays = Math.max(1, Math.round(length / (faber ? 5.65 : 5.1)));
      const span = (length - 0.52) / bays;
      for (let f = 0; f < floors; f++) {
        const y = f * level;
        if (!f && !underside) {
          // At the back of an arcade, break the window runs at the lobby
          // doors. Keep a clear passage between the glazing and the piers.
          const recessed = parts.some(
            (p) =>
              p.kind === kind && p.underside && pointInPolygon(outside[0], outside[2], p.points),
          );
          if (recessed) {
            band(level * 0.42, level * 0.85, 0.06, '#c5bdab');
            for (let j = 0; j < bays; j++) {
              const u = 0.26 + (j + 0.5) * span;
              if (j === Math.floor(bays / 2) || j % 5 === 2) {
                window(u, 1.51, span - 0.42, 2.98, CLASSROOM, 0.1);
                for (const side of [-1, 1])
                  panel(0.058, 0.74, 0.1, cream, u + side * 0.15, 1.16, 0.17);
              } else {
                window(u, 1.9, span - 0.42, 1.88, CLASSROOM, 0.1);
                panel(span - 0.3, 0.12, 0.32, cream, u, 0.92);
              }
            }
          } else window(mid, level * 0.5, length - 0.38, level * 0.71, JALOUSIE);
          band(level - 0.22, 0.43, 0.56);
          continue;
        }
        band(y + 0.15, 0.32, 0.52);
        if (old) {
          if (f === floors - 1) {
            window(mid, y + level * 0.5, length - 0.25, level * 0.85, SASH);
            const n = Math.ceil(length / 1.4);
            for (let j = 0; j < n; j++)
              panel(0.19, level - 0.13, 0.75, cream, ((j + 0.5) * length) / n, y + level / 2);
          } else {
            band(y + level * 0.51, level * 0.83, 0.075, '#785548');
            for (let j = 0; j < 12; j++) band(y + 0.47 + j * 0.255, 0.085, 0.27, '#b7a38c');
          }
          continue;
        }
        band(y + level * 0.22, level * 0.31, 0.085, '#b3664c');
        for (let j = 0; j < bays; j++) {
          const u = 0.26 + (j + 0.5) * span;
          window(
            u,
            y + level * 0.595,
            span - 0.21,
            level * (faber ? 0.61 : 0.465),
            xavier ? JALOUSIE : faber || (j + f) % 4 === 0 ? SASH : CLASSROOM,
            0.105,
          );
          panel(span - 0.16, 0.095, 0.37, cream, u, y + level * 0.36);
          if (underside) {
            panel(span - 0.19, 0.16, 0.52, cream, u, y + level * 0.866);
            panel(span - 0.24, 0.085, 0.18, '#655b51', u, y + level * 0.817);
          }
        }
      }
      for (let j = 0; j <= bays; j++) {
        const u = 0.26 + j * span;
        if (faber) for (const side of [-1, 1]) panel(0.16, h, 0.54, cream, u + side * 0.26, h / 2);
        else panel(xavier ? 0.21 : 0.32, h, 0.54, cream, u, h / 2);
      }
      if (name) {
        if (xavier) {
          const u = mid + length * 0.17;
          panel(8.4, h, 0.75, cream, u, h / 2);
          seal(u, h * 0.636, 1.46, 0.79);
          lettering('Ateneo de Manila', 7.4, 0.78, at(u, 1.66, 0.8), yaw, draw);
          lettering('University', 4.3, 0.67, at(u, 0.96, 0.8), yaw, draw);
        } else if (underside) {
          const u = name === 'Gonzaga Hall' ? mid + 13 : mid;
          const w = Math.min(11, name.length * 0.4 + 1);
          panel(w, 0.76, 0.69, cream, u, 0.08);
          lettering(name, w - 0.14, 0.62, at(u, 0.08, 0.71), yaw, draw);
        } else entry(mid, name, 8.4);
      }
      continue;
    }
    if (kind === 'pavilion' || kind === 'theater' || kind === 'service' || kind === 'chapel') {
      if (length < 3.4) continue;
      if (kind === 'pavilion') {
        band(h * 0.43, h * 0.77, 0.045, shade);
        const bays = Math.ceil(length / 4.6);
        for (let j = 0; j < bays; j++) {
          const u = (j * length) / bays;
          panel(0.29, h - 0.2, 0.27, brick, u, h / 2 - 0.1);
          panel(length / bays - 0.28, 0.22, 0.47, cream, u + length / bays / 2, 1.06);
          panel(
            length / bays - 0.3,
            0.49,
            0.23,
            j % 2 ? '#984a35' : '#436770',
            u + length / bays / 2,
            2.9,
          );
        }
      } else if (kind === 'chapel') {
        const n = Math.ceil(length / 3.1);
        for (let j = 0; j < n; j++) {
          const u = ((j + 0.5) * length) / n;
          window(u, h * 0.54, 0.58, h * 0.69, CLASSROOM);
          panel(0.22, h - 0.1, 0.43, cream, (j * length) / n, h / 2);
        }
      } else if (kind === 'service') {
        window(mid, h * 0.57, length * 0.64, h * 0.36, JALOUSIE);
        panel(length * 0.71, 0.1, 0.49, cream, mid, h * 0.78);
      } else if (length > 6) {
        window(mid, 1.72, length - 0.6, 3.22);
        band(3.54, 0.35, 0.89);
        for (let u = 0.5; u < length; u += 4.8) panel(0.47, 3.51, 0.64, cream, u, 1.74);
      }
      if (name)
        entry(mid, name, Math.min(12, Math.max(6, name.length * 0.4)), Math.min(h - 0.44, 3.45));
      continue;
    }
    if (length < 4.2) continue;
    const som = kind === 'som',
      science = kind === 'science',
      lab = kind === 'laboratory',
      school = kind === 'school' || kind === 'grade',
      gallery = ['mvp', 'gallery', 'delaCosta', 'faura', 'leong', 'social', 'ricci'].includes(kind);
    const bays = Math.max(1, Math.round(length / (science ? 6.1 : som ? 5.4 : school ? 5.9 : 4.8)));
    const step = (length - 0.52) / bays;
    const spacing = (j: number) => 0.26 + j * step;
    if (kind === 'ricci' && length < 18) {
      band(h / 2, h - 0.22, 0.3, brick);
      window(mid, h / 2, Math.min(2.4, length * 0.58), h - 0.58, CLASSROOM, 0.31);
      continue;
    }
    if ((lab && length < 16) || (kind === 'delaCosta' && name)) {
      // The PIPAC laboratory ends are blind. Schmitt has a high corner
      // stair beside the exposed fins of the long classroom wall.
      if (name && kind === 'delaCosta') {
        panel(length * 0.55, h, 0.24, brick, mid, h / 2);
        window(mid, h / 2, 1.38, h - 0.35, CLASSROOM, 0.26);
        for (const side of [-1, 1]) {
          panel(0.14, h, 0.46, cream, mid + side * 0.83, h / 2);
          panel(0.64, h, 0.56, brick, mid + side * (length / 2 - 0.38), h / 2);
        }
        band(3.74, 0.53, 0.6);
      } else if (!lab || length > 12) window(mid, h - 0.97, length * 0.81, 0.94, SASH);
    } else {
      for (let f = 0; f < floors; f++) {
        const y = f * level;
        const arcade = !underside && !f && (gallery || science || som || school);
        const high =
          level * (arcade ? 0.82 : som || kind === 'leong' ? 0.71 : science ? 0.42 : 0.52);
        const center = y + (arcade ? high / 2 : level * 0.565);
        const color = arcade ? CLASSROOM : science || school ? JALOUSIE : lab ? SASH : CLASSROOM;
        const fascia = kind === 'faura' || kind === 'delaCosta' ? 1.07 : gallery ? 0.73 : 0.29;
        if (f || underside) band(y + fascia * 0.31, fascia, gallery ? 0.54 : 0.38);
        if (kind === 'grade') band(y + 0.53, 1.05, 0.11, brick);
        if (kind === 'ricci' || kind === 'mvp') band(y + 0.58, 1.1, 0.15, brick);
        for (let j = 0; j < bays; j++) {
          const u = spacing(j + 0.5),
            w = step * (som ? 0.77 : lab ? 0.82 : 0.94);
          window(u, center, w, high, color, 0.17);
          if (science || som || lab || kind === 'institute')
            panel(w + 0.22, 0.14, 0.68, som ? '#737871' : cream, u, center + high / 2 + 0.1);
        }
        if (arcade || gallery) band(y + level - 0.18, 0.34, 0.55);
      }
      const pier = som || kind === 'mvp' || kind === 'ricci' ? '#ad5844' : cream;
      for (let j = 0; j <= bays; j++) {
        const w = som ? Math.min(1.2, step * 0.23) : lab ? 0.51 : 0.31;
        const ph = som ? h - level : h - 0.2;
        panel(w, ph, lab ? 0.76 : 0.46, pier, spacing(j), ph / 2);
        if (som) panel(0.28, level, 0.35, cream, spacing(j), ph + level / 2);
      }
      if (som) {
        band(h - 0.22, 0.24, 1.23);
        band(h - level, 0.36, 0.62);
        if (length >= 25) {
          // Low brick parapets and paired fins below the lighter top floor.
          for (let f = 1; f < floors - 1; f++) {
            band(f * level + 0.44, 0.7, 0.22, brick);
            band(f * level + 0.83, 0.11, 0.4);
          }
          for (let j = 1; j < bays; j++) {
            const u = spacing(j);
            panel(1.47, level - 0.14, 0.53, brick, u, level / 2);
            for (const side of [-1, 1])
              panel(0.09, h - level, 0.56, '#b3664c', u + side * 0.62, (h - level) / 2);
          }
        }
        if (length < 25) {
          const w = length * 0.52;
          panel(w + 0.96, level * 2 + 0.82, 0.56, brick, mid, h - level * 2 - 0.1);
          window(mid, h - level * 2 - 0.14, w, level * 1.56, CLASSROOM, 0.6);
          panel(w, 0.25, 0.12, cream, mid, h - level * 2 - 0.1, 0.66);
        }
      }
      if (kind === 'mvp') {
        for (let j = 0; j < 3; j++) band(h - level + 0.26 * j + 0.26, 0.06, 0.48);
        if (name) {
          const u = mid + 7;
          panel(17, 10.6, 0.64, brick, u, 8.5);
          window(u, 8, 15.2, 7.3, CLASSROOM, 0.68);
          panel(15.2, 2.35, 0, '#344363', u, 8, 0.71);
          lettering(name, 14, 0.9, at(u, 12.65, 0.71), yaw, draw, true);
          continue;
        }
      }
      if ((kind === 'leong' || kind === 'faura') && name) {
        const u = kind === 'faura' ? mid - 6.8 : mid;
        const width = kind === 'faura' ? 5.7 : 8.4;
        panel(width, h - 0.17, 0.58, brick, u, h / 2);
        window(u, h / 2, width - 0.98, h - 1.36, CLASSROOM, 0.6);
        if (kind === 'faura') {
          for (let j = -5; j <= 5; j++)
            panel(0.16, h - 4.25, 0.37, cream, u + j * 0.4, (h + 3.65) / 2, 0.78);
          for (const side of [-1, 1]) panel(0.45, h, 0.81, brick, u + side * width * 0.46, h / 2);
        } else
          for (let j = 1; j < 4; j++) panel(width - 0.96, 0.18, 0.14, cream, u, j * level, 0.67);
      }
    }
    if (name) {
      const u = kind === 'faura' ? mid - 6.8 : mid;
      entry(u, name, Math.min(14, Math.max(7.2, name.length * 0.42)), Math.min(3.45, level - 0.39));
    }
  }
}
