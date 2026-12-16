import { frontFrame } from '../maps/campus-architecture';
import type { CityBlock } from '../maps/katipunan';
import {
  EVENTS_CENTER,
  MALL_ENTRANCE,
  MALL_FLOOR,
  mallAwning,
  GALLERY_EDGES,
  UPTC_EAST,
  UPTC_NORTH,
  UPTC_WEST,
  type VenueDetail,
} from '../maps/katipunan-venues';
import type { AvenueBatch, Wall } from './avenue-geometry';

const stone = '#e6cfab',
  graphite = '#434348',
  silver = '#bbbdbb',
  umber = '#634c43';
const cladding = ['#684e46', '#a07a66', '#d9be98', '#efd5ae', '#886555', '#c19c7c'];

// Approximate shop bays, grouped by wing, facade edge and bay number.
const tenants: Record<number, Record<number, string[][]>> = {
  [UPTC_WEST]: {
    1: [['Doc Ferds', 'Tres Pemanah', '7-Eleven', 'Mercury Drug']],
    5: [['Lola Nena’s', "Shakey's", 'S&R Pizza', 'Dogs and the City', "Frankie's", 'J.CO']],
    7: [['Bench', 'Kinetix']],
    8: [['Salu Salo', 'Barcino', "Ba Noi's"], ['Boon Tong Kee']],
    9: [
      [
        'Hap Chan',
        'Kos Greek',
        'Red Onion Café',
        'SaladStop!',
        'Ginza Bairin',
        'Shrimp Bucket',
        'Popeyes',
      ],
      ['Dulcelin Gourmet', 'Pinac', 'Liberty Steak House', 'The Primary'],
    ],
    15: [
      ['TGI Fridays', 'Tea Rock Café', 'BLK 513', 'Serenitea'],
      ['Skull and Bones', '8 Cuts', 'Pandora'],
    ],
  },
  [UPTC_EAST]: {
    1: [['Mad Mark’s', 'Pepper Lunch', 'Bistro Ravioli', 'Sbarro', 'Ramen Nagi']],
    5: [
      [
        'Dencios',
        'The Clean Plate',
        'Silantro',
        'Kyu Kyu Ramen',
        'Seventh Strip',
        'Chapter',
        'Modern Shanghai',
      ],
    ],
    6: [['Pancake House', 'Fish & Co.', 'Jamba', 'Coco', 'Mama Lou’s', 'BreadTalk', 'Footzone']],
    11: [['Café Mary Grace', 'Nono’s']],
  },
};

const finishes: Partial<Record<VenueDetail['kind'], string>> = {
  shops: stone,
  skylight: '#648696',
  column: graphite,
  awning: graphite,
  plant: '#8e8981',
};

// The split-colour lozenges sit above and to the right of the lettering.
function mosaic(batch: AvenueBatch, w: Wall, x: number, y: number, unit: number, depth: number) {
  const colors = [
    '#8cc647',
    '#48ad6a',
    '#f0a02e',
    '#e96844',
    '#f7844b',
    '#31b8bc',
    '#1ca7bd',
    '#eab838',
  ];
  for (let j = -1; j <= 1; j++) {
    const inset = j === 0 ? 0 : 2;
    for (let i = inset; i < 8 - inset; i++) {
      const at = (u: number, v: number) =>
        w.at(x + (i - 4 + u) * unit, y + (j + v) * unit * 0.76, depth);
      const a = at(0.05, -0.43),
        b = at(0.93, -0.43),
        c = at(0.93, 0.43),
        d = at(0.05, 0.43);
      batch.triangle(a, b, c, colors[i]);
      batch.triangle(
        a,
        c,
        d,
        ['#699d39', '#a2d343', '#ffcc53', '#cb5351', '#f39d34', '#76c5bc', '#007f9b', '#ffda47'][i],
      );
    }
  }
}

// Katipunan has a folded two-tone wall above the shaded shop windows.
// Split the panels at diagonal joints rather than continuing apartment glass.
function streetScreen(batch: AvenueBatch, w: Wall, y: number, h: number, edge: number) {
  const count = Math.max(2, Math.round(w.span / 3.5)),
    width = w.span / count;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < count; i++) {
      const x = w.left + i * width,
        base = y + (h * j) / 2;
      const color = cladding[(i * 5 + j * 2 + edge) % cladding.length];
      const a = w.at(x, base, 0.12),
        b = w.at(x + width - 0.032, base, 0.12);
      const c = w.at(x + width - 0.032, base + h / 2 - 0.035, 0.12),
        d = w.at(x, base + h / 2 - 0.035, 0.12);
      if ((i + j) % 3 === 0) batch.quad(a, b, c, d, color);
      else {
        const cut = w.at(x + width - 0.032, base + h * 0.29, 0.12);
        const start = w.at(x, base + h * 0.088, 0.12);
        batch.quad(a, b, cut, start, color);
        batch.quad(start, cut, c, d, cladding[(i + j * 5 + 1) % cladding.length]);
      }
    }
  }
  w.band(y + h - 0.19, 0.26, 0.33, graphite);
  w.band(y + h + 0.07, 0.11, 0.38, silver);
}

function shops(batch: AvenueBatch, w: Wall, edge: number, way: number, base: number, top: number) {
  const { left, span, face, relief, band, display, sign } = w;
  if (span < 3.5) return;
  const west = way === UPTC_WEST;
  const overhang = mallAwning(way, edge);
  const court = GALLERY_EDGES[way]?.includes(edge);
  if (overhang || court || (west && edge === 3)) {
    const count = Math.max(1, Math.round(span / 7.5)),
      pitch = span / count;
    for (let j = 0; j < (court ? 2 : 1); j++) {
      const y = base + j * MALL_FLOOR;
      band(y + 3.12, 1.41, 0.19, graphite);
      for (let i = 0; i < count; i++) {
        const x = left + i * pitch;
        const tenant = tenants[way]?.[edge]?.[j]?.[i];
        const bay = (i + edge * 3 + j * 7) % 4;
        const boutique = tenant
          ? ['Bench', 'Kinetix', 'Pandora', 'Seventh Strip'].includes(tenant)
          : overhang && bay === 1 && way !== UPTC_EAST;
        display(
          boutique ? 'venues' : 'shops',
          boutique ? 3 : bay,
          x + 0.13,
          y + 0.14,
          pitch - 0.28,
          3.14,
          0.066,
          i % 3 === 2,
        );
        relief(x, y, 0.19, 4.51, 0.34, stone);
        face(
          x + 0.18,
          y + 3.36,
          pitch - 0.3,
          0.93,
          ['#574038', '#34474a', '#9e4337', '#49423d'][bay],
          0.21,
        );
        for (const s of [-1, 0, 1])
          face(x + pitch / 2 + s * 0.93, y + 0.12, 0.072, 2.39, graphite, 0.096);
        face(x + 0.14, y + 2.48, pitch - 0.27, 0.076, graphite, 0.11);
        if (tenant) sign(tenant, y + 3.83, pitch - 0.52, 0.98, 0.246, x + pitch / 2, 'shop');
      }
    }
    if (!court) {
      streetScreen(batch, w, base + 4.65, top - base - 4.65, edge);
      if (!overhang) return;
      for (let i = 0; i < count; i++) {
        const x = left + pitch * i + 0.2;
        relief(x, base + 4.22, 0.16, 0.17, overhang + 0.09, silver);
        for (const s of [1, -1]) {
          const a = w.at(x, base + 4.58, overhang - 0.18),
            b = w.at(x + s * 0.092, base + 4.58, overhang - 0.18);
          const c = w.at(x + s * 0.092, base + 6.38, 0.14),
            d = w.at(x, base + 6.38, 0.14);
          batch.quad(a, b, c, d, graphite);
        }
      }
      if (west && (edge === 1 || edge === 5)) {
        // Upper corner glazing rises out of the patterned screen.
        for (const s of [-1, 1]) {
          const start = s < 0 ? left + 0.32 : span / 2 - pitch * 1.83 - 0.32;
          face(start, base + 4.81, pitch * 1.83, 5.4, '#284858', 0.17, 7);
          for (let i = 0; i <= 7; i++)
            relief(start + (i * pitch * 1.83) / 7, base + 4.81, 0.095, 5.4, 0.26, graphite);
          relief(start, base + 7.96, pitch * 1.83, 0.11, 0.26, graphite);
        }
      }
    } else {
      const y = base + 2 * MALL_FLOOR;
      face(left, y, span, top - y, '#caa981', 0.053);
      face(left, y + 0.12, span, (top - y) * 0.45, '#29434b', 0.089, Math.ceil(span / 1.8));
      band(top - 0.38, 0.38, 0.84, graphite);
    }
    if ((west && edge === 7) || (way === UPTC_NORTH && edge === 0)) {
      const scale = span < 30 ? 0.79 : 1;
      const y = top - 3.9;
      relief(-12.7 * scale, y - 1.68 * scale, 25.4 * scale, 3.48 * scale, 0.32, '#544541');
      sign('U.P. Town Center', y, 18 * scale, 2.58 * scale, 0.37, -3.51 * scale, 'town');
      mosaic(batch, w, 9.1 * scale, y + 0.41 * scale, 0.78 * scale, 0.4);
    }
  } else {
    // Solid rear service walls, clerestory vents and articulated pilasters.
    const bays = Math.ceil(span / 8.4);
    for (let i = 0; i < bays; i++) {
      const x = left + (i * span) / bays;
      face(x, base, span / bays - 0.08, top - base - 0.22, cladding[(i % 3) + 2], 0.03);
      relief(x, base, 0.3, top - base, 0.25, stone);
    }
    for (const y of [base + 3.7, base + 8.56, top - 2.3]) {
      face(left + 0.32, y, span - 0.64, 1.24, '#405458', 0.068, Math.round(span / 2));
      band(y + 1.25, 0.22, 0.44, graphite);
    }
    band(top - 0.22, 0.22, 0.48, silver);
  }
}

function roofPlant(batch: AvenueBatch, w: Wall, depth: number, top: number, skylight: boolean) {
  const { span, left, at } = w;
  // Repetitive raised seams are visible in the overhead camera.
  for (let i = 0; i < span; i += skylight ? 1.55 : 3.2) {
    const x = left + i;
    batch.quad(
      at(x, top + 0.03),
      at(x + 0.096, top + 0.03),
      at(x + 0.096, top + 0.03, -depth),
      at(x, top + 0.03, -depth),
      silver,
    );
  }
  if (skylight) {
    for (let i = 0; i <= 4; i++) {
      const d = (-i * depth) / 4;
      w.box(left, top, span, 0.084, d, silver, d - 0.09);
    }
  } else {
    for (let i = 0; i < Math.floor(span / 8); i++) {
      const x = left + 2.5 + i * 8;
      w.box(x, top, 3.52, 0.47, -3.12, '#b2b5b1', -6.25);
      for (let j = 0; j < 7; j++) {
        const d = -3.32 - j * 0.39;
        batch.quad(
          at(x + 0.23, top + 0.5, d),
          at(x + 3.26, top + 0.5, d),
          at(x + 3.26, top + 0.5, d - 0.28),
          at(x + 0.23, top + 0.5, d - 0.28),
          '#52595a',
        );
      }
    }
  }
}

export function drawTownCenter(
  batch: AvenueBatch,
  part: CityBlock,
  { way, kind, base }: VenueDetail,
) {
  const plan = part.footprint!,
    low = part.min[1],
    top = part.max[1];
  const wall = (i: number) => batch.wall(frontFrame(plan, i));
  if (kind === 'marker') {
    const w = wall(0);
    w.box(w.left, low, w.span, base - low + 0.58, 0.02, '#934f3c', -0.86);
    for (let i = 0; i < 12; i++)
      w.box(w.left + 0.5 + i * 1.71, base + 0.58, 0.14, 3.5, -0.35, silver, -0.58);
    w.box(w.left, base + 2.72, w.span, 0.13, -0.26, graphite, -0.46);
    w.box(w.left, base + 3.69, w.span, 0.13, -0.26, graphite, -0.46);
    w.sign('U.P. Town Center', base + 3.15, 14.7, 2.29, -0.14, -2.45, 'townMarker');
    mosaic(batch, w, 7.14, base + 3.75, 0.69, -0.12);
    return;
  }
  const portal = way === UPTC_WEST ? '#c25e36' : '#24698b';
  const color = kind === 'portal' ? portal : (finishes[kind] ?? umber);
  let roof = color;
  if (kind === 'shops') roof = way === UPTC_EAST || way === UPTC_NORTH ? '#b88562' : '#bfbdb1';
  if (kind === 'gallery') roof = '#ded9c8';
  if (kind === 'canopy') roof = '#788588';
  batch.cap(plan, top, roof);
  if (base === low && kind !== 'plant' && kind !== 'skylight') batch.cap(plan, low, graphite, true);
  for (let i = 0; i < plan.length; i++) {
    const w = wall(i);
    w.face(w.left, low, w.span, top - low, color);
    if (kind === 'shops') {
      shops(batch, w, i, way, base, top);
      // Standing-seam coping follows the turns in the two roof outlines.
      const { left, right, at } = w;
      batch.quad(
        at(left, top + 0.21, 0.15),
        at(right, top + 0.21, 0.15),
        at(right, top + 0.21, -0.45),
        at(left, top + 0.21, -0.45),
        silver,
      );
      batch.quad(
        at(right, top, -0.45),
        at(left, top, -0.45),
        at(left, top + 0.21, -0.45),
        at(right, top + 0.21, -0.45),
        graphite,
      );
    }
    if (kind === 'canopy') w.band(top - 0.14, 0.16, 0.15, silver);
    if (kind === 'plant')
      for (let j = 0; j < 5; j++)
        w.face(w.left + 0.65, base + 0.44 + j * 0.28, w.span - 1.3, 0.14, graphite, 0.065);
  }
  const w = wall(0);
  if (kind === 'plant' || kind === 'skylight')
    roofPlant(batch, w, wall(1).span, top, kind === 'skylight');
  if (kind === 'gallery') w.band(top - 0.19, 0.19, 0.22, stone);
  if (kind === 'canopy') {
    if (way === EVENTS_CENTER) {
      roofPlant(batch, w, wall(1).span, top, true);
    } else {
      const f = wall(2);
      if (way === MALL_ENTRANCE) {
        f.band(top - 0.68, 0.77, 0.14, graphite);
        f.sign('U.P. Town Center', top - 0.29, 8.3, 0.86, 0.19, 0, 'town');
      } else {
        for (let i = 0; i < 5; i++) {
          const [x, z] = plan[i],
            [u, v] = plan[11 - i];
          batch.quad(
            [x, top + 0.025, z],
            [u, top + 0.025, v],
            [u, top + 0.025, v - 0.15],
            [x, top + 0.025, z - 0.15],
            silver,
          );
        }
        // The roof bends with the drop-off. Span between its two rows
        // of posts without closing off the drive through the middle.
        for (let i = -13; i <= 13; i += 2) {
          f.box(i, low - 0.21, 0.18, 0.23, -1.53, graphite, -10.12);
          for (const d of [-3, -8.6])
            f.box(i - 0.023, low - 0.245, 0.23, 0.06, d, '#ffe7b0', d - 0.59);
        }
        for (const d of [-1.85, -9.3])
          f.box(-13, low - 0.5, 26, 0.31, d + 0.13, graphite, d - 0.13);
        f.box(-5, top - 0.65, 10, 0.82, 0.36, graphite, -0.14);
        f.sign('Drop-off', top - 0.22, 6.1, 0.91, 0.42);
      }
    }
  }
}
