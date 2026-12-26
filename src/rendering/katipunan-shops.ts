import { frontFrame } from '../maps/campus-architecture';
import type { CityBlock } from '../maps/katipunan';
import type { Shop, ShopFront } from '../maps/katipunan-shops';
import type { Frontage } from './avenue-finishes';
import { backlit, type AvenueBatch, type Wall } from './avenue-geometry';

const interiors: Record<Shop[1], [Frontage['finish'], number]> = {
  bank: ['shops', 3],
  office: ['shops', 3],
  cafe: ['shops', 0],
  tea: ['venues', 2],
  diner: ['shops', 2],
  food: ['venues', 1],
  grill: ['retail', 2],
  shop: ['venues', 3],
  pharmacy: ['retail', 1],
  books: ['retail', 0],
  market: ['shops', 1],
  kitchen: ['retail', 3],
  bar: ['venues', 0],
  church: ['shops', 3],
};

const ivory = '#fff2d8',
  metal = '#39414a',
  brass = '#dbab67';

function arches(batch: AvenueBatch, w: Wall, x: number, y: number, size: number) {
  // The two yellow arches stand proud of a red end panel.
  w.relief(
    x - size * 0.77,
    y - size * 0.67,
    size * 1.54,
    size * 1.34,
    0.55,
    backlit('#be1d21', 0.76),
  );
  for (const side of [-1, 1]) {
    const rim = (i: number, inset: number) => {
      const a = (Math.PI * i) / 18;
      return w.at(
        x + size * (side * 0.29 + (0.34 - inset) * Math.cos(a)),
        y + size * ((1.06 - inset) * Math.sin(a) - 0.53),
        0.58,
      );
    };
    for (let i = 0; i < 18; i++)
      batch.quad(rim(i, 0), rim(i + 1, 0), rim(i + 1, 0.12), rim(i, 0.12), backlit('#ffca16', 2.5));
  }
}

// A cream cup and two wisps of steam on a framed green roundel.
function coffeeRoundel(batch: AvenueBatch, w: Wall, x: number, y: number, r: number) {
  const point = (a: number, b: number, d: number) => w.at(x + r * a, y + r * b, d);
  const ring = (i: number, radius: number, d: number) =>
    point(Math.cos((i * Math.PI) / 16) * radius, Math.sin((i * Math.PI) / 16) * radius, d);
  for (let i = 0; i < 32; i++) {
    batch.quad(
      ring(i, 1, 0.43),
      ring(i + 1, 1, 0.43),
      ring(i + 1, 0.93, 0.43),
      ring(i, 0.93, 0.43),
      backlit(ivory, 1.5),
    );
    batch.triangle(
      point(0, 0, 0.43),
      ring(i, 0.93, 0.43),
      ring(i + 1, 0.93, 0.43),
      backlit('#006245', 0.84),
    );
  }
  batch.quad(
    point(-0.35, -0.45, 0.45),
    point(0.35, -0.45, 0.45),
    point(0.52, 0.11, 0.45),
    point(-0.52, 0.11, 0.45),
    backlit(ivory, 1.5),
  );
  w.face(x - 0.55 * r, y - 0.58 * r, 1.1 * r, 0.076 * r, backlit(ivory, 1.5), 0.45);
  for (const u of [-0.24, 0, 0.24]) {
    const steam = (i: number, t: number) =>
      point(u + 0.049 * Math.sin((i * Math.PI) / 3) + t, 0.21 + 0.073 * i, 0.45);
    for (let i = 0; i < 6; i++)
      batch.quad(
        steam(i, -0.039),
        steam(i, 0.039),
        steam(i + 1, 0.039),
        steam(i + 1, -0.039),
        backlit(ivory, 1.5),
      );
  }
}

export function roadSign(batch: AvenueBatch, block: CityBlock) {
  const plan = block.footprint!,
    bottom = block.min[1],
    top = block.max[1],
    name = block.name;
  const post = block.detail!.kind === 'post';
  const coffee = name === 'Starbucks',
    burgers = name === "McDonald's";
  const color = post
    ? metal
    : coffee
      ? '#075e46'
      : burgers
        ? '#be1d21'
        : name === 'Jollibee'
          ? '#d51d33'
          : '#972625';
  batch.cap(plan, top, metal);
  if (!post) batch.cap(plan, bottom, metal, true);
  for (let i = 0; i < 4; i++) {
    const w = batch.wall(frontFrame(plan, i));
    w.face(w.left, bottom, w.span, top - bottom, post || i % 2 ? color : backlit(color, 0.74));
    if (post || i % 2) continue;
    w.band(bottom, 0.13, 0.06, burgers ? '#ffc126' : ivory);
    if (burgers) arches(batch, w, 0, bottom + 1.94, 1.61);
    else if (coffee) coffeeRoundel(batch, w, 0, bottom + 1.91, 0.97);
    else {
      w.band(bottom + 2.57, 0.19, 0.061, '#ffb329');
      w.sign(name, bottom + 1.75, 3.54, 1.07, 0.07, 0, name === 'Jollibee' ? 'shop' : 'cafe');
    }
    w.sign(
      coffee ? 'Starbucks' : burgers ? "McDonald's" : name === 'Jollibee' ? 'Drive Thru' : 'Pizza',
      bottom + 0.56,
      3.46,
      0.73,
      0.08,
      0,
      'shop',
    );
  }
}

function shop(
  batch: AvenueBatch,
  w: Wall,
  tenant: Shop,
  start: number,
  width: number,
  y: number,
  h: number,
  upper: boolean,
) {
  const [name, kind, color, trim = ivory] = tenant;
  const { face, relief, box, at, sign, display } = w;
  const [finish, tile] = interiors[kind];
  const top = y + h,
    center = start + width / 2;
  const cafe = kind === 'cafe' || kind === 'tea';
  const counter = kind === 'food' || kind === 'tea';
  const restaurant = kind === 'grill' || kind === 'diner';
  const frame = cafe || kind === 'bar' ? '#332929' : metal;
  const fascia = Math.min(1.42, h * (upper ? 0.28 : 0.326));
  const sill = y + (upper ? 0.56 : 0.13),
    head = top - fascia;
  face(start, y, width, h, frame);
  // Tile larger dining rooms at their actual window pitch. Only the
  // street entrance gets handles, rather than a doorway in every pane.
  const panes = Math.max(1, Math.round(width / 6.2));
  const pitch = (width - 0.32) / panes;
  for (let i = 0; i < panes; i++) {
    const x = start + 0.16 + i * pitch;
    display(
      finish,
      kind === 'books' ? i % 2 : tile,
      x,
      sill,
      pitch - 0.04,
      head - sill,
      0.052,
      i % 2 === 1,
    );
    if (i) relief(x - 0.07, sill, 0.14, head - sill, 0.14, frame);
    const entry = !counter && !upper && i === Math.floor(panes / 2);
    if (entry) {
      const u = x + pitch / 2,
        door = Math.min(2.24, head - sill - 0.08);
      for (const s of [-1, 0, 1]) face(u + s * 0.91 - 0.036, sill, 0.072, door, frame, 0.096);
      face(u - 0.96, sill + door, 1.92, 0.073, frame, 0.096);
      for (const s of [-1, 1])
        face(u + s * 0.13 - 0.027, sill + 0.76, 0.054, 0.49, '#d7d9ce', 0.13);
    } else {
      for (let j = 1; j < 3; j++)
        face(x + (pitch * j) / 3 - 0.032, sill, 0.064, head - sill, frame, 0.093);
    }
  }
  relief(start, y, width, sill - y, 0.18, upper ? '#938b80' : '#565451');
  for (const u of [start, start + width - 0.16]) relief(u, y, 0.16, h, 0.21, frame);
  if (counter) {
    relief(start + 0.16, sill, width - 0.32, 0.77, 0.19, color);
    relief(start + 0.09, sill + 0.77, width - 0.18, 0.1, 0.47, brass);
  } else if (kind === 'market' || kind === 'bank' || kind === 'pharmacy') {
    face(start + 0.17, sill + 0.81, width - 0.34, 0.093, color, 0.106);
    face(start + 0.17, sill + 0.93, width - 0.34, 0.039, trim, 0.106);
  }
  // Sloping fabric awnings, metal canopies and the horizontal stripes
  // of the convenience stores sit below the lettering, clear of the doors.
  if (!upper && (cafe || restaurant || counter)) {
    const stripes = cafe && name !== 'Starbucks' ? Math.ceil(width / 0.64) | 1 : 1;
    const d = cafe ? 1.13 : 0.92;
    const drop = cafe ? 0.24 : 0.054;
    for (let j = 0; j < stripes; j++) {
      const x = start + (width * j) / stripes,
        end = start + (width * (j + 1)) / stripes;
      const fabric = j % 2 ? ivory : cafe ? color : frame;
      const a = at(x, head - drop, d),
        b = at(end, head - drop, d),
        c = at(end, head, 0.21),
        e = at(x, head, 0.21);
      batch.quad(a, b, c, e, fabric);
      batch.quad(e, c, b, a, fabric);
      face(x, head - drop - 0.108, end - x, 0.11, fabric, d);
    }
  }
  relief(start + 0.018, head, width - 0.036, fascia, 0.32, backlit(color, 0.62));
  face(start + 0.025, head, width - 0.05, 0.057, trim, 0.34);
  if (name === '7-Eleven') {
    for (const [i, tone] of [ivory, '#ec3927', trim].entries())
      face(start + 0.02, top - 0.24 + i * 0.079, width - 0.04, 0.078, backlit(tone, 0.86), 0.345);
  } else if (name === 'KFC') {
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++)
        face(
          center + side * (width * 0.5 - 0.36 - 0.54 * k) - 0.12,
          head,
          0.24,
          fascia,
          ivory,
          0.349,
        );
  } else if (name === 'Jollibee') {
    for (const u of [start, start + width - 0.72]) {
      relief(u, y, 0.72, h, 0.39, color);
      face(u, y + h * 0.53, 0.72, h * 0.22, trim, 0.405);
    }
  }
  let mark = 0;
  if (name === "McDonald's") {
    mark = 2.05;
    arches(batch, w, start + mark / 2, head + fascia * 0.52, 1.22);
  } else if (name === 'Starbucks') {
    mark = 1.65;
    coffeeRoundel(batch, w, start + mark / 2, head + fascia * 0.5, 0.64);
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const u = center + s * (width * 0.5 - 0.16 - i * 0.113);
        relief(u - 0.04, y, 0.08, head - y, 0.31, '#a8774b');
      }
  } else if (kind === 'pharmacy') {
    mark = 1.25;
    for (const [a, b] of [
      [0.72, 0.245],
      [0.245, 0.72],
    ])
      face(start + mark / 2 - a / 2, head + fascia / 2 - b / 2, a, b, backlit(ivory, 1.6), 0.37);
  } else if (kind === 'bank' && width > 7) {
    // Recessed cash machine with a blue display and projecting hood.
    const u = start + 0.48;
    relief(u, sill, 1.07, 1.95, 0.28, color);
    relief(u + 0.08, sill + 0.45, 0.91, 1.14, 0.35, '#adb2b7');
    face(u + 0.18, sill + 0.92, 0.54, 0.54, '#192b46', 0.365);
    face(u + 0.24, sill + 1, 0.42, 0.35, '#59acc3', 0.377);
    box(u + 0.07, sill + 0.86, 0.91, 0.059, 0.52, metal, 0.33);
    sign('ATM', sill + 1.77, 0.89, 0.34, 0.3, u + 0.54, 'shop');
  }
  const dark = ['Maybank', 'Yellow Cab', 'Egg Stop Jr', 'My Busy Bee'].includes(name);
  const style = dark
    ? 'dark'
    : (cafe && name !== 'Starbucks' && name !== "Dunkin'") || name === "Shakey's"
      ? 'cafe'
      : 'shop';
  const height = fascia * (name === '7-Eleven' ? 0.79 : 0.98);
  const space = width - mark - (name === 'KFC' ? 3.5 : 0.56);
  const signWidth = Math.min(space, height * (name.length * 0.66 + 0.5));
  if (name === "Shakey's" && width > 20) {
    for (const side of [-1, 1])
      sign(name, head + height / 2, signWidth, height, 0.38, side * width * 0.28, style);
  } else {
    sign(name, head + height * 0.5, signWidth, height, 0.38, center + mark / 2, style);
  }
}

export function drawShopFront(
  batch: AvenueBatch,
  w: Wall,
  front: ShopFront,
  base: number,
  storey: number,
  floors: number,
) {
  const { ground, upper, title } = front;
  const [name, kind, color] = ground[0];
  const { left, span, relief, face, band, sign } = w;
  if (kind === 'church') {
    const h = storey * floors;
    face(left, base, span, h, '#e6d2af');
    for (const side of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const x = side * (0.19 + k * 0.085) * span;
        relief(x - 0.56, base + 1.1, 1.12, h - 2.7, 0.19, color);
        face(x - 0.39, base + 1.31, 0.78, h - 3.12, '#466677', 0.205);
      }
    relief(-3.22, base, 6.44, 3.55, 0.17, '#573322');
    relief(-0.14, base + h * 0.52, 0.28, h * 0.37, 0.34, color);
    relief(-1.48, base + h * 0.75, 2.96, 0.28, 0.34, color);
    relief(-span * 0.39, base + 3.45, span * 0.78, 1.28, 0.44, color);
    sign(name, base + 4.09, span * 0.72, 1.13, 0.48, 0, 'army');
    band(base + h - 0.42, 0.42, 0.54, color);
    return floors;
  }
  const rows = upper && floors > 1 ? [ground, upper] : [ground];
  for (const [j, tenants] of rows.entries()) {
    const width = span / tenants.length;
    for (const [i, tenant] of tenants.entries())
      shop(batch, w, tenant, left + i * width, width, base + j * storey, storey, j > 0);
  }
  if (name === 'Jollibee') {
    // Tall red return and projecting white roof trim over the dining room.
    const top = base + storey * floors;
    for (const x of [left, span / 2 - 0.79]) {
      relief(x, base, 0.79, top - base, 0.56, color);
      face(x, base + storey * 1.67, 0.79, 0.26, '#ff8c36', 0.58);
    }
    band(top - 0.44, 0.44, 0.69, color);
    band(top - 0.58, 0.12, 0.76, ivory);
    relief(left + 0.6, top - 2.53, span - 1.2, 2.09, 0.59, backlit(color, 0.75));
    sign('Jollibee', top - 1.52, 9.7, 1.98, 0.64, 0, 'shop');
  }
  if (title && floors > rows.length) {
    // A building's own identification sits above the individual businesses.
    const h = Math.min(1.62, storey * 0.42);
    const y = base + storey * Math.min(floors, rows.length + 1) - h;
    const width = Math.min(span - 0.23, Math.max(9, title.length * 0.97));
    relief(-width / 2, y, width, h, 0.72, '#303e48');
    face(-width / 2, y, width, 0.068, brass, 0.74);
    sign(title, y + h / 2, width - 0.56, h * 0.9, 0.77, 0, 'shop');
  }
  return rows.length;
}
