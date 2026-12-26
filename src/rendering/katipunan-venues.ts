import { roofHeight, type BuildingPart, type Vertex } from '../maps/building-geometry';
import { frontFrame } from '../maps/campus-architecture';
import type { CityBlock } from '../maps/katipunan';
import {
  LANDING,
  STAIR_DEPTH,
  steps,
  popUpFrame,
  POP_BAYS,
  ROOF_DEPTH,
  SHELL,
  type VenueDetail,
} from '../maps/katipunan-venues';
import { backlit, type AvenueBatch, type Wall } from './avenue-geometry';
import { drawTownCenter } from './town-center';

const silver = '#bfc0be',
  charcoal = '#282b30',
  steel = '#555d60',
  ivory = '#eeeae0';

function stairway(
  batch: AvenueBatch,
  part: CityBlock,
  { left, right, span, at, box }: Wall,
  { base, returnFlight, design }: VenueDetail,
) {
  const height = part.max[1] - base;
  const width = frontFrame(part.footprint!, 1).span;
  const n = steps(height),
    length = span - LANDING,
    run = length / n,
    rise = height / n;
  for (let i = 0; i <= n; i++) {
    const w = i === n ? LANDING : run;
    const x = returnFlight ? right - i * run - w : left + i * run,
      y = base + Math.min(n, i + 1) * rise;
    box(x, y - STAIR_DEPTH, w, STAIR_DEPTH, -0.02, steel, -width);
    if (i % 4 === 0 || i === n)
      box(returnFlight ? x + w : x, y - 0.18, 0.051, 1.18, 0.025, charcoal, -0.04);
  }
  // Stringers, handrail and pickets along the outside of the flight.
  for (const h of [-0.19, 0.46, 0.99]) {
    const a = base + h,
      b = a + height,
      t = h < 0 ? 0.24 : 0.065;
    const start = returnFlight ? right : left;
    const end = returnFlight ? left + LANDING : right - LANDING;
    const p = at(start, a),
      q = at(end, b),
      r = at(end, b + t),
      s = at(start, a + t);
    batch.quad(p, q, r, s, charcoal);
    batch.quad(s, r, q, p, charcoal);
    // Leave the gap across the shared landing between flights.
    if (design !== 'blackbox' || returnFlight || h < 0)
      box(returnFlight ? left : end, b, LANDING, t, 0.04, charcoal, -0.04);
  }
  box(returnFlight ? left : right - 0.13, part.max[1], 0.089, 1.03, -0.06, steel, -0.21);
}

function blackbox(batch: AvenueBatch, part: CityBlock, { kind, base }: VenueDetail) {
  const plan = part.footprint!;
  const front = batch.wall(frontFrame(plan, 0));
  const { left, right, span, face, relief, band, sign, display, box } = front;
  if (kind === 'gallery') return;
  if (kind === 'canopy') {
    band(base, 0.22, 0.04, charcoal);
    for (let j = 0; j < 7; j++)
      face(left + 0.44 + j * 1.32, base + 0.03, 0.35, 0.045, '#f0c686', 0.053);
    for (let j = 0; j < 19; j++)
      box(left + 0.15 + j * 0.465, base + 0.22, 0.047, 0.046, -0.014, steel, -1.58);
    return;
  }
  if (kind === 'shops') {
    // One broad dining room, paired doors and a dark sign band with
    // the narrow yellow rule carried across the Army Navy wordmark.
    display('retail', 2, left + 0.21, base + 0.14, span - 0.42, 2.65, 0.04);
    for (let j = 0; j <= 6; j++)
      relief(left + 0.16 + (j * (span - 0.42)) / 6, base, 0.1, 2.87, 0.11, charcoal);
    band(base + 2.34, 0.084, 0.12, charcoal);
    band(base + 0.08, 0.15, 0.15, steel);
    for (const s of [-1, 1]) relief(s * 0.128 - 0.025, base + 0.87, 0.05, 0.52, 0.19, '#b9bcbc');
    band(base + 3.04, 1.01, 0.33, '#323b35');
    relief(-2.57, base + 3.2, 5.14, 0.055, 0.354, '#ffae20');
    sign('Army Navy', base + 3.63, 5.35, 0.84, 0.37, 0, 'army');
    const side = batch.wall(frontFrame(plan, 3));
    side.display('retail', 2, -2.7, base + 0.4, 7.2, 2.22, 0.04, true);
    for (let j = -2; j <= 4; j++) side.relief(j, base + 0.4, 0.073, 2.26, 0.08, steel);
    return;
  }
  if (kind === 'crescent') {
    const brass = '#edba6d',
      indigo = '#282039',
      amber = '#ffe7aa';
    band(base, 0.56, 0.2, indigo);
    band(base + 0.46, 0.06, 0.24, brass);
    // Three arched bays, each with a brass reveal and a recessed light.
    const bay = span / 3;
    for (const j of [-1, 0, 1]) {
      const u = j * bay,
        y = base + 1.8,
        r = bay / 2 - 0.21;
      display('venues', 0, u - r, base + 0.54, 2 * r, 2.58, 0.056, j === 0);
      for (const s of [-1, 1]) {
        relief(u + s * (r + 0.09) - 0.105, base + 0.53, 0.21, 2.56, 0.15, indigo);
        face(u + s * r - 0.029, base + 0.53, 0.058, 1.29, brass, 0.174);
      }
      const arc = (i: number, radius: number) =>
        front.at(
          u + radius * Math.cos((i * Math.PI) / 24),
          y + radius * Math.sin((i * Math.PI) / 24),
          0.172,
        );
      for (let i = 0; i < 24; i++) {
        const corner = front.at(u + (i < 12 ? r : -r), y + r, 0.17);
        batch.triangle(corner, arc(i + 1, r), arc(i, r), indigo);
        batch.quad(arc(i, r), arc(i + 1, r), arc(i + 1, r - 0.052), arc(i, r - 0.052), brass);
      }
      face(u - 0.027, base + 0.55, 0.054, 2.45, '#563f49', 0.128);
      box(u - 0.86, base + 0.9, 1.72, 0.044, 0.21, '#eb9bde', 0.13);
    }
    band(base + 3.04, 1.31, 0.32, indigo);
    for (const h of [3.09, 4.24]) band(base + h, 0.044, 0.36, brass);
    // Two arcs meeting at the tips form the moon on the signboard.
    const moon = (w: Wall, x: number, y: number, size: number, d: number) => {
      const rim = (i: number, inner: boolean) => {
        const a = (i / 28 - 0.5) * Math.PI;
        const dx = inner ? 0.5 - Math.cos(a) * Math.sqrt(0.75) : -Math.cos((a * 4) / 3);
        const dy = inner ? Math.sin(a) * Math.sqrt(0.75) : Math.sin((a * 4) / 3);
        return w.at(x + size * (dx + 0.25), y - size * dy, d);
      };
      for (let i = 0; i < 28; i++)
        batch.quad(
          rim(i, true),
          rim(i, false),
          rim(i + 1, false),
          rim(i + 1, true),
          backlit(amber, 1.7),
        );
    };
    moon(front, -3.36, base + 3.69, 0.49, 0.38);
    sign('The Crescent Room', base + 3.68, 6.71, 1.01, 0.38, 0.56, 'crescent');
    const side = batch.wall(frontFrame(plan, 3));
    side.band(base, 4.35, 0.03, indigo);
    side.face(-5.02, base, 1.44, 2.46, '#141028', 0.074, 2);
    side.relief(-5.08, base + 2.46, 1.57, 0.09, 0.45, brass);
    moon(side, -2.64, base + 2.7, 0.86, 0.1);
    side.sign('Crescent Bar', base + 2.68, 6.8, 1.25, 0.09, 1.55, 'crescent');
    for (const s of [-1, 1]) box(s * 1.42 - 0.05, base + 0.54, 0.1, 2.48, 0.2, brass, 0.145);
    roofEquipment(batch, part, front);
    return;
  }
  // The lit bottle niches sit behind the dark mullions of the bar.
  band(base, 0.41, 0.18, '#1d2025');
  display('venues', 0, left + 0.24, base + 0.4, span - 0.48, 2.62, 0.045);
  band(base + 0.86, 0.086, 0.2, '#b78177');
  for (let i = 0; i <= 6; i++)
    relief(left + 0.19 + (i * (span - 0.48)) / 6, base + 0.4, 0.1, 2.63, 0.145, '#161b20');
  for (const u of [left, right - 0.25]) relief(u, base, 0.25, 4.24, 0.24, charcoal);
  band(base + 2.98, 1.26, 0.29, '#17191d');
  for (let i = 0; i < 58; i++)
    face(left + (i * span) / 58, base + 3.01, 0.042, 1.16, '#373941', 0.305);
  sign('Blackbox', base + 3.76, 6.9, 0.88, 0.34, 0, 'blackbox');
  sign('K A T I P U N A N', base + 3.23, 3.8, 0.43, 0.34);
  band(base + 4.23, 0.07, 0.36, steel);
  const side = batch.wall(frontFrame(plan, 3));
  side.face(2.5, base, 1.3, 2.43, '#111b21', 0.07, 1);
  side.relief(2.44, base + 2.43, 1.45, 0.11, 0.42, steel);
  side.sign('Blackbox', base + 2.49, 5.1, 0.85, 0.08, -1.81, 'blackbox');
}

function roofEquipment(batch: AvenueBatch, part: CityBlock, { box, face }: Wall) {
  const plan = part.footprint!;
  // Short roof curb, service louvres and paired exhaust casings.
  for (let i = 0; i < 4; i++)
    batch.wall(frontFrame(plan, i)).band(part.max[1] - 0.05, 0.16, 0.12, steel);
  for (const x of [-2.75, -0.86]) {
    box(x, part.max[1], 1.55, 0.7, -6.3, '#939998', -7.42);
    for (let i = 0; i < 5; i++)
      face(x + 0.11, part.max[1] + 0.08 + i * 0.114, 1.3, 0.065, '#42494a', -6.28);
  }
}

// Round blade sign above the external flight of stairs.
function bladeSign(batch: AvenueBatch, { span, box, at, sign }: Wall, y: number) {
  const radius = span / 2;
  box(-1.26, y + 0.75, 1.28, 0.087, -0.02, steel, -0.15);
  const rim = (i: number, d: number) =>
    at(Math.cos((i * Math.PI) / 16) * radius, y + Math.sin((i * Math.PI) / 16) * radius, d);
  for (let i = 0; i < 32; i++) {
    batch.triangle(at(0, y), rim(i, 0), rim(i + 1, 0), '#1e1f24');
    batch.triangle(at(0, y, -0.18), rim(i + 1, -0.18), rim(i, -0.18), '#1e1f24');
    batch.quad(rim(i, 0), rim(i, -0.18), rim(i + 1, -0.18), rim(i + 1, 0), silver);
  }
  sign('Black', y + 0.25, 1.07, 0.53, 0.02, 0, 'blackbox');
  sign('B', y - 0.19, 0.33, 0.53, 0.02, -0.38, 'blackbox');
  sign('X', y - 0.19, 0.33, 0.53, 0.02, 0.38, 'blackbox');
  // The O is a square with a quarter-circle cutout.
  const corner = at(0.18, y - 0.01, 0.02);
  const arc = (i: number) =>
    at(
      -0.18 + 0.36 * Math.cos((i * Math.PI) / 16),
      y - 0.37 + 0.36 * Math.sin((i * Math.PI) / 16),
      0.02,
    );
  for (let i = 0; i < 8; i++) batch.triangle(corner, arc(i + 1), arc(i), backlit(ivory, 1.8));
  sign('K A T I P U N A N', y - 0.51, 0.86, 0.16, 0.02);
}

function popUpRoof(batch: AvenueBatch, roof: BuildingPart) {
  const { points, wallHeight: eave, edge } = roof;
  const under = ([x, y, z]: Vertex): Vertex => [x, y - ROOF_DEPTH, z];
  for (const [a, b, c] of roof.roof) {
    batch.triangle(c, b, a, '#626c74');
    batch.triangle(under(a), under(b), under(c), '#c3c4bc');
  }
  for (const [i, a] of edge!.entries()) {
    const b = edge![(i + 1) % edge!.length];
    batch.quad(under(b), under(a), a, b, ivory);
  }
  const frame = popUpFrame(points);
  const { left, span, box } = batch.wall(frame);
  const bay = (span - 0.72) / POP_BAYS;
  // Trace the same shallow arch as the collision roof. Sample its height
  // once per station for all the skylights, seams and steel rafters.
  const height = (d: number) => roofHeight(roof, ...frame.point(0, d));
  for (let i = 0; i < 10; i++) {
    const d = (frame.depth * i) / 10,
      end = (frame.depth * (i + 1)) / 10;
    const y0 = height(d),
      y1 = height(end);
    const p = (u: number, v: number, lift: number) =>
      frame.vertex(u, (v === d ? y0 : y1) + lift, v);
    for (let j = 0; j < POP_BAYS; j++) {
      const u = left + 0.36 + j * bay;
      if (j % 2 === 0) {
        const x = u + 2.2,
          right = x + 1.87;
        batch.quad(
          p(x, d, 0.035),
          p(right, d, 0.035),
          p(right, end, 0.035),
          p(x, end, 0.035),
          '#a4bdc5',
        );
        batch.quad(
          p(x, end, -0.338),
          p(right, end, -0.338),
          p(right, d, -0.338),
          p(x, d, -0.338),
          '#a3bfc8',
        );
      }
      for (let k = 0; k < 4; k++) {
        const x = u + (k * bay) / 4;
        batch.quad(
          p(x, d, 0.05),
          p(x + 0.066, d, 0.05),
          p(x + 0.066, end, 0.05),
          p(x, end, 0.05),
          '#848e92',
        );
      }
    }
    for (let j = 0; j <= POP_BAYS; j++) {
      const x = left + 0.36 + j * bay;
      const a = p(x - 0.11, d, -0.67),
        b = p(x + 0.11, d, -0.67),
        c = p(x + 0.11, end, -0.67),
        f = p(x - 0.11, end, -0.67);
      batch.quad(f, c, b, a, ivory);
      batch.quad(b, c, p(x + 0.11, end, -0.3), p(x + 0.11, d, -0.3), ivory);
      batch.quad(f, a, p(x - 0.11, d, -0.3), p(x - 0.11, end, -0.3), ivory);
    }
    for (const v of [d, (d + end) / 2])
      box(left, height(v) - 0.47, span, 0.15, -v, ivory, -v - 0.073);
  }
  const half = frame.depth / 2;
  box(left, roof.height - 0.04, span, 0.19, -half + 0.26, '#d9dcdb', -half - 0.26);
  for (const d of [0, frame.depth]) {
    box(left, eave - 0.65, span, 0.43, -d + 0.06, ivory, -d - 0.3);
    box(left, eave - 2.91, span, 0.18, -d + 0.01, ivory, -d - 0.21);
  }
}

function pennants(batch: AvenueBatch, part: CityBlock) {
  const frame = frontFrame(part.footprint!, 1);
  const colors = ['#f5c844', '#14867f', '#f8ecd6', '#497ab4', '#f9f2df'];
  for (let i = 0; i < 40; i++) {
    const at = (fraction: number, drop = 0): Vertex => {
      const [x, z] = frame.point((fraction / 40 - 0.5) * frame.span, 0.021);
      return [x, part.topAt!(x, z) - drop, z];
    };
    const a = at(i),
      b = at(i + 1),
      c = at(i + 1, 0.032),
      d = at(i, 0.032);
    batch.quad(a, b, c, d, steel);
    batch.quad(d, c, b, a, steel);
    const l = at(i + 0.21),
      r = at(i + 0.79),
      tip = at(i + 0.5, 0.42);
    batch.triangle(l, r, tip, colors[i % 5]);
    batch.triangle(r, l, tip, colors[i % 5]);
  }
}

function container(
  batch: AvenueBatch,
  w: Wall,
  base: number,
  floors: number,
  seed: number,
  name: string,
) {
  const { span, left, face, relief, display, band } = w;
  for (let j = 0; j < floors; j++) {
    const y = base + j * 3.2;
    const tenant = !j && name !== 'The Pop Up';
    const grocery = name === 'Ceci Korean Grocery';
    const tile = tenant
      ? grocery || name === 'Pepper Tree' || name === 'Tipple & Slaw'
        ? 1
        : 0
      : (Math.abs(seed) + j) % 4;
    const food = !j && !grocery && (tile === 1 || tile === 2);
    const bar = tenant ? tile === 0 : j === 1 && tile % 2 === 0;
    display(
      food || bar ? 'venues' : 'shops',
      bar ? 0 : tile,
      left + 0.24,
      y + 0.16,
      span - 0.48,
      2.6,
      0.045,
      seed % 2 === 0,
    );
    // The white surrounds turn through a rounded corner into the jambs.
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const x = sx * (span / 2 - 0.24),
          v = y + 1.46 + sy * 1.3;
        const curve = (i: number) =>
          w.at(
            x - sx * 0.31 * (1 - Math.cos((i * Math.PI) / 8)),
            v - sy * 0.31 * (1 - Math.sin((i * Math.PI) / 8)),
            0.064,
          );
        const corner = w.at(x, v, 0.064);
        for (let i = 0; i < 4; i++) {
          const a = curve(i),
            b = curve(i + 1);
          if (sx === sy) batch.triangle(corner, b, a, ivory);
          else batch.triangle(corner, a, b, ivory);
        }
      }
    if (span < 3) continue;
    for (const s of [-1, 1]) relief(s * span * 0.28 - 0.035, y + 0.1, 0.07, 2.68, 0.094, steel);
    band(y + 2.74, 0.39, 0.18, ivory);
    band(y + 0.09, 0.09, 0.19, steel);
    const trim = bar ? '#3c233e' : ['#915321', '#276965', '#27405a', '#a45334'][tile];
    const board = span * (tenant ? 0.75 : 0.48);
    relief(-board / 2, y + 2.62, board, 0.5, 0.21, trim);
    if (!j)
      w.sign(
        tenant ? name : ['Coffee', 'Grill', 'Milk Tea', 'Kitchen'][tile],
        y + 2.87,
        board - 0.14,
        0.52,
        0.23,
        0,
        'shop',
      );
    if (!j && !bar && !grocery && tile !== 3) {
      relief(left + 0.38, y + 0.18, span * 0.56, 0.78, 0.1, trim);
      relief(left + 0.31, y + 0.96, span * 0.58, 0.103, 0.42, '#bf9162');
    }
    for (let i = 0; i < 5; i++)
      face(left + 0.62 + (i * (span - 1.3)) / 4, y + 2.52, 0.084, 0.1, '#ffedb3', 0.13);
  }
}

function picnicTable({ box, left, span }: Wall, base: number) {
  for (const [v, h, w] of [
    [-0.84, 0.87, 0.76],
    [-0.16, 0.49, 0.32],
    [-1.52, 0.49, 0.32],
  ]) {
    box(left, base + h - 0.105, span, 0.105, v + w / 2, '#bb8351', v - w / 2);
    for (const u of [-1.46, 1.37])
      box(u, base + 0.03, 0.09, h - 0.11, v + w * 0.37, '#334a50', v - w * 0.37);
  }
}

function fuelStation(batch: AvenueBatch, part: CityBlock, { way, kind, base }: VenueDetail) {
  const plan = part.footprint!,
    top = part.max[1],
    low = part.min[1];
  const shell = way === SHELL;
  const color = shell ? '#ffcd20' : '#133e84';
  const red = shell ? '#c82425' : '#ed3345';
  const canopy = kind === 'canopy';
  batch.cap(plan, top, canopy ? '#c8c8c5' : ivory);
  if (canopy) batch.cap(plan, low, ivory, true);
  for (let i = 0; i < plan.length; i++) {
    const w = batch.wall(frontFrame(plan, i));
    const { face, sign, left, span, box } = w;
    face(left, low, span, top - low, canopy ? backlit(color, 0.68) : ivory);
    if (canopy) {
      face(left, low, span, 0.15, backlit(red, 0.82), 0.03);
      face(left, top - 0.056, span, 0.056, ivory, 0.03);
      if (span > 7) sign(part.name, low + 0.6, 5.7, 1.04, 0.06, 0, shell ? 'dark' : 'shop');
    } else if (kind === 'column') {
      face(left, base, span, 0.38, color, 0.03);
      face(left, top - 0.28, span, 0.28, steel, 0.03);
    } else {
      face(left, low, span, base + 0.16 - low, steel, 0.035);
      face(left, base + 0.16, span, 0.87, color, 0.023);
      face(left, top - 0.12, span, 0.12, red, 0.026);
      if (i % 2) continue;
      for (const x of [-0.94, 0.94]) {
        face(x - 0.48, base + 1.15, 0.96, 0.59, charcoal, 0.03);
        face(x - 0.36, base + 1.32, 0.54, 0.3, '#88bfc3', 0.05);
        for (let j = 0; j < 3; j++) {
          const u = x - 0.38 + 0.31 * j;
          box(u, base + 0.41, 0.069, 0.81, 0.08, charcoal, 0.034);
          box(u - 0.039, base + 0.79, 0.15, 0.34, 0.12, [red, '#29944b', '#ffb417'][j], 0.065);
        }
      }
      box(-0.91, top + 0.1, 1.82, 0.11, 1.14, ivory, 0.02);
      box(-0.92, top + 0.21, 1.84, 0.15, 1.15, color, 0.02);
    }
  }
}

// Solid walls, soffits and caps follow the same plans as the simulator.
// The arched roof, stairs and tables each have a distinct profile.
export function drawVenue(batch: AvenueBatch, part: CityBlock, detail: VenueDetail) {
  const { base, design, kind, floors } = detail;
  const plan = part.footprint!,
    top = part.max[1],
    low = part.min[1];
  const wall = (i: number) => batch.wall(frontFrame(plan, i));
  if (kind === 'blade') return bladeSign(batch, wall(0), (low + top) / 2);
  if (kind === 'hall') return popUpRoof(batch, detail.roof!);
  if (kind === 'table') return picnicTable(wall(0), base);
  if (kind === 'stairs') return stairway(batch, part, wall(0), detail);
  if (kind === 'bunting') return pennants(batch, part);
  if (kind === 'railing') {
    const w = wall(0);
    const n = Math.ceil(w.span / 1.9);
    for (let i = 0; i <= n; i++)
      w.box(w.left + (i * (w.span - 0.08)) / n, base, 0.08, 1.05, 0.005, steel, -0.1);
    for (const y of [0.2, 0.62, 1.01])
      w.box(w.left, base + y, w.span, 0.07, 0.02, '#afb8b4', -0.12);
    return;
  }
  if (design === 'station') return fuelStation(batch, part, detail);
  if (design === 'mall') return drawTownCenter(batch, part, detail);
  let color = ivory;
  if (kind === 'gallery') color = steel;
  if (kind === 'marker') color = '#192e47';
  if (design === 'blackbox') color = kind === 'shops' ? '#b7ae98' : charcoal;
  batch.cap(plan, top, kind === 'crescent' ? '#797e7d' : color);
  if (low === base && kind !== 'bar' && kind !== 'crescent') batch.cap(plan, low, steel, true);
  for (let i = 0; i < plan.length; i++) {
    const f = wall(i);
    f.face(f.left, low, f.span, top - low, color);
    if (kind === 'kiosk') {
      if (i % 2 === 0 || f.span < 3)
        container(batch, f, base, floors, Math.floor(part.min[0]) + i, part.name);
      else
        for (let j = 0; j < 11; j++)
          f.face(
            f.left + ((j + 0.5) * f.span) / 11,
            base + 0.16,
            0.067,
            top - base - 0.3,
            '#b6bab8',
            0.023,
          );
    }
  }
  if (kind === 'marker') {
    const front = wall(0);
    if (!detail.roof) {
      front.sign('The Pop Up', base + 1.16, 11.3, 1.7, 0.04, 0, 'popUp');
      return;
    }
    const entry = frontFrame(plan, 0);
    for (const x of [-3.9, 3.9]) {
      const hanger = roofHeight(detail.roof, ...entry.point(x, 0.14)) - top - ROOF_DEPTH;
      front.box(x, top, 0.094, hanger, -0.08, steel, -0.19);
    }
    for (const i of [0, 2]) {
      const f = wall(i);
      f.sign('The Pop Up', base + 1.35, 8.24, 1.42, 0.047, 0, 'popUp');
      f.sign('K A T I P U N A N', base + 0.41, 5.6, 0.54, 0.047);
    }
  }
  if (design === 'blackbox') blackbox(batch, part, detail);
}
