import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from '../maps/maps';
import { type BuildingPart } from '../maps/building-geometry';
import {
  CERVINI,
  ELIAZO,
  NORTH,
  SOUTH,
  LOBBY,
  DORM_CIRCLE,
  TOWER_STOREY,
  entrance,
  towerStair,
} from '../maps/residences';
import { elevation } from './architectural-detail';
import { lettering } from './campus-facades';
import type { DrawMesh } from './campus-buildings';
import {
  CERVINI_SCREEN,
  ELIAZO_SCREEN,
  JALOUSIE,
  SASH,
  CASEMENT,
  GALLERY,
  SCREEN_BACKING,
} from './residence-materials';

type Wall = ReturnType<typeof elevation>;
const cream = '#eee9dc',
  white = '#f4f1e8',
  dark = GALLERY,
  trim = '#b7ad98',
  terracotta = '#a34e38';

function screen({ panel }: Wall, u: number, y: number, w: number, h: number, star: boolean) {
  const back = panel(u, y, w + 0.12, h + 0.12, 0.05, SCREEN_BACKING);
  const tile = panel(u, y, w, h, 0, star ? ELIAZO_SCREEN : CERVINI_SCREEN, 0.23);
  const uv = tile.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      uv.getX(i) * Math.round(w / (star ? 0.65 : 0.34)),
      uv.getY(i) * Math.round(h / (star ? 0.77 : 0.33)),
    );
  const backUv = back.geometry.getAttribute('uv');
  const cols = Math.max(1, Math.round(w / 2.2)),
    rows = Math.max(1, Math.round(h / 2.2));
  const tileX = Math.round(back.position.x + back.position.z),
    tileY = Math.round(back.position.y);
  for (let i = 0; i < backUv.count; i++)
    backUv.setXY(i, tileX + backUv.getX(i) * cols, tileY + backUv.getY(i) * rows);
  for (const side of [-1, 1]) {
    panel(u + side * (w / 2 + 0.24), y, 0.48, h + 0.45, 0.39, cream);
    panel(u, y + side * (h / 2 + 0.1), w + 0.12, 0.2, 0.37, cream);
  }
}

function glassDoors({ panel }: Wall, u: number, y: number, w: number, offset: number) {
  panel(u, y, w + 0.22, 2.62, 0.12, trim, offset);
  panel(u, y, w, 2.46, 0, CASEMENT, offset + 0.07);
  for (let i = -2; i <= 2; i++) panel(u + (i * w) / 4, y, 0.063, 2.47, 0.07, cream, offset + 0.12);
  for (const side of [-1, 1])
    panel(u + side * 0.13, y - 0.23, 0.035, 0.53, 0.1, trim, offset + 0.2);
}

// The broad west elevations of the two older halls have different screens,
// glazing and carports. Both return to shaded galleries along the long walls.
function oldHalls(feature: CampusFeature, base: number, draw: DrawMesh) {
  const p = feature.points;
  const cervini = feature.id === CERVINI;
  const { point, span, yaw } = entrance(feature);
  const front = elevation(point(-span / 2, 0), point(span / 2, 0), base, draw);
  const { panel, at } = front;
  const wall = (i: number, j: number) => elevation(p[i], p[j], base, draw);
  const height = cervini ? 10.95 : 10.55;
  if (cervini) {
    const face = wall(0, 1);
    screen(face, 0, 6.05, 7.24, 9.35, false);
    face.panel(0, 11.43, face.span + 0.5, 0.43, 0.77, white);
    for (let i = -1; i <= 1; i++) face.panel(i * 2.48, 0.74, 2.07, 0.61, 0, '#352e27', 0.08);
    const west = wall(2, 3);
    const bay = west.span / 9;
    for (let floor = 0; floor < 3; floor++) {
      const y = 1.99 + 3.56 * floor;
      west.panel(0, y + 1.61, west.span + 0.12, 0.24, 0.67, cream);
      for (let i = 0; i < 9; i++) {
        if (!floor && i < 4) continue;
        west.panel((i - 4) * bay, y + 0.22, bay * 0.69, 1.46, 0, JALOUSIE, 0.055);
      }
    }
    for (let i = 1; i < 9; i++) {
      const bottom = i <= 3 ? 3.61 : 0;
      west.panel((i - 4.5) * bay, (height + bottom) / 2, 0.21, height - bottom, 0.55, cream);
    }
    panel(-1.46, 2.02, 1.96, 1.86, 0, JALOUSIE, 0.055);
    glassDoors(front, 1.88, 2.04, 3.05, 0.08);
    lettering('Cervini Hall', 2.85, 0.42, at(-4.73, 2.27, 0.08), yaw, draw);
    // Folded soffit and burgundy fascia, including both returns.
    panel(0, 3.79, 10.31, 0.35, 0.14, '#712e29', 7.52);
    for (let j = 0; j < 6; j++)
      panel((j - 2.5) * 1.69, 3.53, 1.73, 0.09, 7.2, cream).rotateZ(j % 2 ? 0.12 : -0.12);
    for (const s of [-1, 1]) panel(s * 5.1, 3.79, 0.13, 0.35, 7.6, '#712e29');
    const side = wall(5, 6);
    side.panel(0, 5.35, side.span, 9.68, 0.16, '#b3664c');
  } else {
    for (const s of [-1, 1]) {
      screen(front, s * 6.46, 5.53, 4.84, 8.85, true);
      panel(s * 9.74, 5.22, 0.7, 10.43, 0.24, '#ae7258');
      // Splayed capitals on the two ochre posts.
      front.place(
        new THREE.CylinderGeometry(0.66, 0.31, 0.8, 4, 1, false, Math.PI / 4),
        '#d6a379',
        s * 3.95,
        3.15,
        6.35,
      );
    }
    for (const y of [5.47, 8.88]) {
      panel(0, y, 3.87, 1.37, 0, JALOUSIE, 0.06);
      panel(0, y + 0.94, 7.42, 0.15, 0.81, cream);
      for (let j = -3; j <= 3; j++)
        panel(j * 1.02, y + 0.88, 0.09, 0.28, 0.83, cream).rotateX(0.13);
    }
    glassDoors(front, 0, 1.56, 5.43, 0.11);
    lettering('Eliazo Hall', 3.46, 0.48, at(0, 3.14, 0.12), yaw, draw);
    panel(0, 10.44, 20.75, 0.34, 0.64, cream);
    panel(0, 3.76, 10.76, 0.1, 0.2, '#716d61', 7.5);
  }
  if (!cervini) {
    const east = wall(5, 6);
    east.panel(0, 5.31, east.span, 10.5, 0.05, '#ae7258');
  }
  const galleries = cervini
    ? [wall(3, 4), wall(6, 7), wall(7, 0)]
    : [wall(1, 2), wall(7, 0), wall(4, 5)];
  for (const side of galleries) {
    const { panel, span } = side;
    const n = Math.max(2, Math.round(span / 4.72));
    if (!cervini && span > 30)
      for (const sign of [-1, 1])
        panel(sign * (span / 2 - 0.8), height / 2, 1.66, height, 0.63, '#ae7258');
    const w = span / n,
      storey = height / 3;
    for (let f = 0; f < 3; f++) {
      const y = f * storey;
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5 - n / 2) * w;
        panel(x, y + 1.83, w - 0.48, 1.79, 0, JALOUSIE, 0.09);
        if (!cervini && (i === 0 || i === n - 1)) panel(x, y + 0.4, w, 0.78, 0.14, '#ae7258');
      }
      panel(0, y + storey - 0.19, span + 0.12, 0.36, 0.62, cream);
      if (!cervini) panel(0, y + 0.64, span, 0.51, 0.54, cream);
    }
    for (let i = 0; i <= n; i++) panel((i - n / 2) * w, height / 2, 0.26, height, 0.41, cream);
  }
}

function court(corners: MapPoint[], levels: number, h: number, base: number, draw: DrawMesh) {
  for (let j = 0; j < 4; j++) {
    const { panel, span } = elevation(corners[j], corners[(j + 1) % 4], base, draw);
    const n = Math.max(1, Math.round(span / 4));
    for (let f = 0; f < levels; f++) {
      const y = ((f + 0.55) * h) / levels;
      for (let i = 0; i < n; i++)
        panel(
          ((i + 0.5 - n / 2) * span) / n,
          y,
          span / n - 0.4,
          1.58,
          0,
          levels === 3 ? JALOUSIE : CASEMENT,
          0.045,
        );
      panel(0, y - 0.92, span, 0.19, 0.25, cream);
    }
  }
}

function towers(feature: CampusFeature, parts: BuildingPart[], base: number, draw: DrawMesh) {
  const p = feature.points;
  const north = feature.id === NORTH;
  const h = parts[0].wallHeight;
  const wall = (i: number, j: number) => elevation(p[i], p[j], base, draw);
  const front = wall(7, 0),
    core = towerStair(feature.id);
  const plinth = 2 * TOWER_STOREY;
  const window = (side: Wall, u: number, y: number, w: number, offset = 0) => {
    side.panel(u, y, w, 1.51, 0, SASH, offset + 0.09);
    side.panel(u, y - 0.79, w + 0.13, 0.12, 0.24, trim, offset + 0.125);
  };
  function bands({ panel, span }: Wall) {
    panel(0, plinth / 2, span, plinth, 0.05, '#c2ab93');
    panel(0, plinth, span + 0.22, 0.4, 0.36, '#ae927d');
    panel(0, plinth + 0.24, span + 0.32, 0.11, 0.45, '#856954');
    for (let f = 3; f < 7; f++) panel(0, f * TOWER_STOREY, span, 0.045, 0.04, '#bcb5a7');
    panel(0, h - 0.21, span + 1.51, 0.44, 0.82, white);
    panel(0, h + 0.04, span + 1.58, 0.09, 0.87, '#914339');
  }
  bands(front);
  const stair = parts.find((part) => part.kind === 'dormStair')!;
  // The short end mirrors between towers. Five square windows flank a
  // projecting, rust-coloured stair with taller glazing and an oversailing cap.
  const sign = north ? 1 : -1;
  for (let f = 0; f < 7; f++) {
    const y = (f + 0.55) * TOWER_STOREY;
    for (const [slot, w] of [
      [-0.41, 1.51],
      [-0.259, 1.51],
      [-0.111, 1.51],
      [0.04, 2.14],
      [0.414, 1.5],
    ])
      window(front, sign * slot * front.span, y, w);
    front.panel(core, y + 0.65, 1.14, 1.62, 0, CASEMENT, 1.11);
    front.panel(core, y + 0.65, 1.15, 0.07, 0.14, trim, 1.14);
  }
  front.panel(core, stair.height - 0.21, 5.16, 0.44, 5.8, white, -1.22);
  front.panel(core, stair.height + 0.055, 5.24, 0.11, 5.86, '#914339', -1.22);
  for (const [i, j, reverse] of [
    [0, 1, 1],
    [6, 7, -1],
  ]) {
    const side = wall(i, j);
    const { span, panel } = side;
    bands(side);
    // The middle two openings are longer than the end bays. Deep
    // continuous spandrels and slim steel sunshades separate the levels.
    const edges = [-0.37, -0.21, 0.055, 0.314, 0.443].map((t) => t * span * reverse);
    for (const u of edges) panel(u, h / 2, 0.58, h - 0.25, 0.25, cream);
    for (let f = 0; f < 7; f++) {
      const y = (f + 0.604) * TOWER_STOREY;
      window(side, reverse * span * 0.47, y, 1.26);
      for (let k = 0; k < 4; k++) {
        const u = (edges[k] + edges[k + 1]) / 2;
        const w = Math.abs(edges[k + 1] - edges[k]) - 0.49;
        panel(u, y, w, 1.45, 0, dark, 0.085);
        panel(u, y - 0.29, w, 0.045, 0.09, '#485055', 0.155);
        if (f < 6) panel(u, y + 0.45, w + 0.14, 0.095, 0.64, '#595857').rotateX(0.09);
        panel(u, y - 0.89, w + 0.15, 0.35, 0.29, f < 2 ? '#c2ab93' : cream);
      }
    }
  }
  for (const side of [wall(1, 2), wall(3, 4), wall(5, 6)]) {
    const n = Math.max(1, Math.floor(side.span / 3));
    for (let f = 0; f < 7; f++)
      for (let k = 0; k < n; k++)
        window(side, ((k + 0.5 - n / 2) * side.span) / n, (f + 0.55) * TOWER_STOREY, 1.48);
  }
}

function lobby(feature: CampusFeature, base: number, draw: DrawMesh) {
  const { point, span } = entrance(feature);
  const front = elevation(point(-span / 2, 0), point(span / 2, 0), base, draw);
  const { panel, place } = front;
  const p = feature.points;
  for (const [i, j] of [
    [0, 6],
    [6, 5],
    [5, 4],
  ]) {
    const side = elevation(p[i], p[j], base, draw);
    side.panel(0, 5.91, side.span + 0.25, 0.19, 0.45, '#783b32');
    side.panel(0, 5.08, side.span + 0.12, 1.31, 0.21, terracotta);
    if (i !== 6) side.panel(0, 2.37, 3.84, 1.43, 0, CASEMENT, 0.12);
  }
  panel(0, 2.49, 7.66, 4.44, 1.44, '#863e30');
  panel(0, 6.02, 10.25, 0.96, 1.82, terracotta);
  panel(0, 6.52, 10.58, 0.18, 1.94, '#783b32');
  glassDoors(front, 0, 2.08, 6.86, 1.47);
  const link = elevation([232.25, 43.04], p[0], base, draw);
  link.panel(0, 2.41, 3.47, 1.46, 0, SASH, 0.08);
  link.panel(0, 4.71, link.span + 0.11, 0.2, 0.32, '#783b32');
  // Guardrail along the approach beside the steps.
  for (let j = 0; j <= 6; j++) {
    const u = -3.6 - j * 1.36;
    panel(u, 1.22 - j * 0.11, 0.065, 0.94, 0.065, '#7c807a', 3.05);
  }
  for (const y of [0.98, 1.38, 1.7])
    panel(-7.68, y - 0.33, 8.24, 0.057, 0.057, '#7c807a', 3.05).rotateZ(0.081);

  // The white beam sits behind the metal edge of the hip roof.
  panel(0, 4.53, 12.71, 0.09, 0.15, '#8d4035', 6.84);
  const [x, z] = DORM_CIRCLE;
  draw(new THREE.CylinderGeometry(1.69, 1.69, 0.04, 48), '#284859', [x, base + 0.49, z]);
  for (const s of [-1, 1]) {
    panel(s * 4.95, 0.5, 0.72, 1, 0.72, '#9e8069', 5.65);
    panel(s * 4.95, 2.71, 0.15, 0.45, 0.13, '#474950', 6.01);
  }
  // Round medallion on the white fascia.
  place(new THREE.CircleGeometry(0.5, 32), '#aa8d62', 0, 4.005, 6.865);
  place(new THREE.CircleGeometry(0.422, 32), '#25435c', 0, 4.005, 6.879);
  place(new THREE.RingGeometry(0.275, 0.305, 32), cream, 0, 4.005, 6.894);
  panel(0, 4.005, 0.22, 0.28, 0, cream, 6.905);
}

function international(
  feature: CampusFeature,
  parts: BuildingPart[],
  base: number,
  draw: DrawMesh,
) {
  const p = feature.points;
  // This way winds in the opposite direction to the other halls.
  const wall = (i: number, j: number) => elevation(p[j], p[i], base, draw);
  // Shallow parapets return around the roof, stepping up at the stair.
  for (let i = 0; i < p.length; i++) {
    const h = i < 7 || i >= 35 ? 14.1 : 17.35;
    const ledge = wall(i, (i + 1) % p.length);
    ledge.panel(0, h - 0.03, ledge.span + 0.12, 0.21, 0.25, white, -0.09);
  }
  const wings = parts.filter((part) => part.kind === 'residence' && part.underside);
  for (const [index, part] of wings.entries()) {
    const h = part.height;
    const n = part.points.length / 2;
    const back = part.points.slice(n).reverse();
    for (let i = 0; i < n - 1; i++) {
      const recess = elevation(back[i + 1], back[i], base, draw);
      recess.panel(0, 2.26, recess.span - 0.1, 2.07, 0, CASEMENT, 0.043);
    }
    const sides =
      index === 0
        ? [
            [0, 1],
            [1, 2],
            [5, 6],
            [6, 7],
            [35, 36],
            [36, 37],
            [37, 38],
            [38, 39],
          ]
        : [
            [7, 8],
            [8, 9],
            [11, 12],
            [12, 13],
            [16, 17],
            [17, 18],
            [21, 22],
            [22, 23],
            [23, 24],
            [28, 29],
            [29, 30],
            [30, 31],
            [31, 32],
          ];
    let sequence = 0;
    for (const [i, j] of sides) {
      const { panel, span } = wall(i, j);
      const fieldSide = i >= 28;
      const bays = Math.max(1, Math.round(span / 2.28)),
        step = span / bays;
      for (let k = 0; k < bays; k++) {
        const u = (k + 0.5 - bays / 2) * step;
        const small = Math.floor(sequence++ / 2) % 2 === 0;
        panel(u - step / 2, (h + 4.16) / 2, 0.17, h - 4.16, 0.51, cream);
        for (let f = 0; f < part.floors; f++) {
          const y = 4.35 + f * 3.25 + 1.62;
          panel(u, y, step * (small ? 0.51 : 0.78), 1.76, 0, CASEMENT, 0.055);
          if (small && step > 1.6) {
            const s = sequence % 2 ? 1 : -1;
            panel(u + s * step * 0.31, y, 0.125, 3.24, 0.42, cream);
            panel(u, y + 0.52, step + 0.03, 0.13, 0.69, cream);
            panel(u + s * step * 0.32, y + 0.83, 0.67, 0.49, 0.55, white);
            panel(u + s * step * 0.32, y + 0.83, 0.58, 0.36, 0, '#4d91a5', 0.56);
          }
        }
        if (!fieldSide) panel(u, 2.22, step * 0.8, 1.9, 0, CASEMENT, 0.075);
      }
      for (let f = 0; f <= part.floors; f++)
        panel(0, 4.27 + f * 3.25, span + 0.13, 0.31, 0.55, cream);
    }
  }
  const stair = wall(33, 34);
  for (let f = 0; f < 5; f++) {
    stair.panel(0, 2.12 + 3.37 * f, stair.span - 0.36, 2.82, 0, CASEMENT, 0.08);
    for (let j = -1; j <= 1; j++) {
      stair.panel(j * 0.67, 2.12 + 3.37 * f, 0.045, 2.82, 0.14, trim);
      stair.panel(0, 2.12 + 3.37 * f + j * 0.69, stair.span - 0.36, 0.036, 0.145, trim);
    }
  }
  for (const [i, j, h] of [
    [40, 0, 14.1],
    [3, 4, 14.85],
    [14, 15, 18.2],
    [19, 20, 18.2],
  ]) {
    const { panel, span } = wall(i, j);
    for (const s of [-1, 1]) panel((s * span) / 4, h / 2, 0.075, h, 0.1, trim);
    panel(0, 2.04, 2.01, 2.33, 0, CASEMENT, 0.045);
    panel(0, h - 0.22, span + 0.11, 0.36, 0.17, cream);
  }
}

const windowColors = new Set([JALOUSIE, SASH, CASEMENT, GALLERY]);

export function residenceDetail(
  feature: CampusFeature,
  parts: BuildingPart[],
  base: number,
  draw: DrawMesh,
) {
  const detail: DrawMesh = (geometry, color, position) => {
    const mesh = draw(geometry, color, position);
    if (windowColors.has(color)) {
      const uv = geometry.getAttribute('uv');
      // Integer offsets preserve the window texture while giving each panel
      // its own room cell for night lighting.
      const tileX = Math.round(mesh.position.x + mesh.position.z);
      const tileY = Math.round(mesh.position.y);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, tileX + uv.getX(i), tileY + uv.getY(i));
    }
    return mesh;
  };
  for (const part of parts)
    if (part.kind === 'planter') {
      const [left, right] = part.points;
      const { span, place } = elevation(left, right, base, detail);
      const n = Math.ceil(span / 0.7);
      for (let i = 0; i < n; i++) {
        const shrub = new THREE.IcosahedronGeometry(0.53, 0);
        shrub.scale(1, 0.51 + 0.17 * Math.cos(i * 2.4), 0.87);
        place(
          shrub,
          i % 3 ? '#416f3a' : '#578341',
          ((i + 0.5) / n - 0.5) * span,
          0.57,
          -0.48,
        ).rotateY(i * 1.72);
      }
    }
  if (feature.courtyard)
    court(feature.courtyard, parts[0].floors, parts[0].wallHeight, base, detail);
  switch (feature.id) {
    case CERVINI:
    case ELIAZO:
      return oldHalls(feature, base, detail);
    case NORTH:
    case SOUTH:
      return towers(feature, parts, base, detail);
    case LOBBY:
      return lobby(feature, base, detail);
    default:
      return international(feature, parts, base, detail);
  }
}
