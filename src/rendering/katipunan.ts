import * as THREE from 'three';
import { pointInPolygon } from '../flight/simulation';
import { facadeFrame, type Vertex } from '../maps/building-geometry';
import { BLUE_FRONT, type CityBlock, type Design } from '../maps/katipunan';
import { addFrontages, towerMaterial, WINDOW_GRID, type Frontage } from './avenue-finishes';
import { lettering } from './campus-facades';
import type { TrainingEnvironment } from './training-environment';

// Wall, deep vertical accent, projecting sill, and typical window pitch.
// Projecting ribs are solid geometry. Each window bay shares one repeat
// of a small tiled image so a 40-storey facade still costs one quad.
const elevations: Record<Design, [string, string, string, number]> = {
  blue: ['#fafbfa', '#233f95', '#d1dce7', 3.15],
  berkeley: ['#e7e7df', '#6b8494', '#bed4da', 2.8],
  pointe: ['#e5e6e2', '#555d67', '#a4aeb3', 3.05],
  burgundy: ['#dcc4b3', '#8e5e52', '#faf0df', 3.4],
  regis: ['#465961', '#9b795e', '#dfdac2', 2.4],
  xanland: ['#d4e3e7', '#38688a', '#f1eee7', 3.5],
  oracle: ['#edece3', '#5ba2bb', '#c7dce6', 3.4],
  vista: ['#b3c3d0', '#454f5e', '#e6e7df', 3.2],
  oneBurgundy: ['#ebdace', '#a58d82', '#f8ece2', 3.2],
  prince: ['#d4ac94', '#41665e', '#d78675', 3.25],
  lorenzo: ['#7f8a90', '#383f48', '#edece8', 3.0],
  xavierville: ['#bfd6e1', '#233c54', '#76a8c6', 2.7],
  studio: ['#dbdedf', '#536978', '#e5cfaa', 3.2],
  regina: ['#e4d2bb', '#9c705d', '#fcf1db', 3.5],
  bellagio: ['#efece2', '#395e93', '#b0cbd7', 3.2],
  hawthorne: ['#d4dcde', '#385570', '#faf8ec', 2.95],
  oneKatipunan: ['#eadfce', '#354959', '#f1ebdc', 3.1],
  arton: ['#ece9e2', '#8e8881', '#c5bfb3', 3.55],
  arcade: ['#e7dbc6', '#8a5344', '#f7edd7', 3.7],
  mall: ['#eee5d2', '#886b51', '#be9b6d', 4],
};
const fascia: Record<string, string> = {
  Starbucks: '#185946',
  "Shakey's": '#a52725',
  BPI: '#a52725',
  Metrobank: '#1e5180',
  'National Book Store': '#c22921',
  'Army Navy': '#494e45',
  'Center for Culinary Arts': '#374858',
};

interface Sign {
  text: string;
  width: number;
  height: number;
  position: Vertex;
  yaw: number;
}

// One mesh per stretch of the avenue. Use the same world-space polygons
// as collision, including the soffit above the Blue drop-off.
export function avenueGeometry(blocks: CityBlock[]) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const signs: Sign[] = [];
  const panels: Frontage[] = [];
  const shade = new THREE.Color();
  function vertex(p: Vertex, u = -1, v = 0) {
    positions.push(...p);
    colors.push(shade.r, shade.g, shade.b);
    uv.push(u, v);
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: string, bays = 0, floors = 0) {
    shade.set(color);
    const start = positions.length / 3;
    if (bays && !floors) {
      // Give each ribbon its own range so the blind pattern stays
      // constant across a pane, even on floors of different heights.
      const row = 2 * Math.floor(a[1]);
      vertex(a, -2, row);
      vertex(b, -2 - bays, row);
      vertex(c, -2 - bays, row + 1);
      vertex(d, -2, row + 1);
    } else if (bays) {
      vertex(a, 0, 0);
      vertex(b, bays / WINDOW_GRID, 0);
      vertex(c, bays / WINDOW_GRID, floors / WINDOW_GRID);
      vertex(d, 0, floors / WINDOW_GRID);
    } else {
      vertex(a);
      vertex(b);
      vertex(c);
      vertex(d);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  for (const block of blocks) {
    const { design, kind, base, floors } = block.detail!;
    const [wall, accent, trim, pitch] = elevations[design];
    const high = block.max[1],
      low = block.min[1];
    const plan = block.footprint!;
    const faces = THREE.ShapeUtils.triangulateShape(
      plan.map((p) => new THREE.Vector2(...p)),
      [],
    );
    const cap = (y: number, color: string, under = false) => {
      const start = positions.length / 3;
      shade.set(color);
      for (const [x, z] of plan) vertex([x, y, z]);
      for (const [a, b, c] of faces)
        indices.push(start + a, start + (under ? b : c), start + (under ? c : b));
    };
    const roof = design === 'arcade' ? high - 0.21 : high;
    cap(roof, kind === 'podium' ? '#b9b6a9' : '#c0c2bc');
    if (design === 'blue' && kind === 'podium') {
      cap(low, '#bbbdb5', true);
      // The pool and planted court occupy the notch between the two
      // residential wings. Tile bands run diagonally across the water.
      const garden = (
        x: number,
        z: number,
        w: number,
        d: number,
        y: number,
        color: string,
        skew = 0,
      ) => {
        const at = (u: number, v: number) => BLUE_FRONT.vertex(u, high + y, v);
        quad(at(x, z), at(x + w, z), at(x + w + skew, z + d), at(x + skew, z + d), color);
      };
      garden(-22, 1, 41, 12, 0.025, '#d9c7a6');
      garden(-18, 3, 29, 6.7, 0.05, '#447991');
      garden(-17.6, 3.4, 28.2, 5.9, 0.07, '#50acbc');
      for (let i = 0; i < 7; i++) garden(-17.5 + i * 3.7, 3.4, 1.75, 5.9, 0.083, '#317f9d', 3.15);
      garden(-23, 0.4, 43, 1.25, 0.06, '#648448');
      garden(-16, 13.2, 28, 4.3, 0.06, '#759957');
      garden(-19, 13.2, 2, 4.3, 0.06, '#61824c');
      garden(-16, 17.7, 28, 2.8, 0.06, '#e0d1b6');
      garden(-39, 1, 11, 2, 0.06, '#759957');
      garden(28, 1, 14, 3.1, 0.06, '#74984c');
    }
    const reverse =
      plan.reduce((area, [x, z], i) => {
        const [u, v] = plan[(i + 1) % plan.length];
        return area + x * v - u * z;
      }, 0) > 0;
    for (let i = 0; i < plan.length; i++) {
      const a = plan[i],
        b = plan[(i + 1) % plan.length];
      const frame = reverse ? facadeFrame(b, a) : facadeFrame(a, b);
      const { span, yaw } = frame;
      const left = -span / 2,
        right = span / 2;
      const at = (x: number, y: number, d = 0) => frame.vertex(x, y, -d);
      const face = (
        x: number,
        y: number,
        w: number,
        h: number,
        color: string,
        d = 0,
        bays = 0,
        n = 0,
      ) => {
        quad(at(x, y, d), at(x + w, y, d), at(x + w, y + h, d), at(x, y + h, d), color, bays, n);
      };
      // Open backs lie against the facade. Return the four exposed sides.
      const relief = (x: number, y: number, w: number, h: number, depth: number, color: string) => {
        face(x, y, w, h, color, depth);
        const X = x + w,
          Y = y + h;
        quad(at(x, y), at(x, y, depth), at(x, Y, depth), at(x, Y), color);
        quad(at(X, y, depth), at(X, y), at(X, Y), at(X, Y, depth), color);
        quad(at(x, Y, depth), at(X, Y, depth), at(X, Y), at(x, Y), color);
        quad(at(x, y), at(X, y), at(X, y, depth), at(x, y, depth), color);
      };
      const sign = (text: string, y: number, w: number, h: number, d: number) => {
        signs.push({
          text,
          position: at(0, y, d),
          width: Math.min(w, span * 0.92),
          height: h,
          yaw,
        });
      };
      const display = (
        finish: Frontage['finish'],
        tile: number,
        x: number,
        y: number,
        w: number,
        h: number,
        d: number,
        mirror = false,
      ) => {
        panels.push({
          finish,
          tile,
          mirror,
          corners: [at(x, y, d), at(x + w, y, d), at(x + w, y + h, d), at(x, y + h, d)],
        });
      };
      const billboard = (tile: number, center: number, y: number, w: number, depth: number) => {
        const h = w / 1.56;
        const x = center - w / 2;
        relief(x - 0.22, y - 0.22, w + 0.44, h + 0.44, depth, '#313839');
        display('billboards', tile, x, y, w, h, depth + 0.025);
        for (const offset of [0.13, 0.5, 0.87]) {
          const u = x + w * offset;
          relief(u - 0.04, y - 0.39, 0.08, 0.17, depth + 0.48, '#3e474a');
          face(u - 0.32, y - 0.36, 0.64, 0.22, '#191e22', depth + 0.49);
        }
      };
      // The blue fins sit between pairs of windows. Fit complete pairs
      // to each wing so the fins never run through a pane at the corners.
      const paired =
        design === 'blue' && kind === 'tower' && (span > 18 || i === 11 || i === 13 || i === 15);
      const bays = paired
          ? 2 * Math.round(span / (2 * pitch))
          : Math.max(1, Math.round(span / pitch)),
        storey = (high - base) / Math.max(1, floors);
      const band = (y: number, h: number, d: number, color: string) =>
        relief(left, y, span, h, d, color);
      if (low < base) face(left, low, span, base - low, '#a49d8f');
      if (kind === 'crown' || span < 2.4) {
        face(
          left,
          base,
          span,
          high - base,
          kind === 'crown' && design === 'lorenzo' ? accent : wall,
        );
        if (kind === 'crown' && span > 7) {
          band(high - 0.28, 0.28, 0.14, trim);
          if (design === 'lorenzo' && span > 15) sign('Torre Lorenzo', high - 2.4, 15, 2.4, 0.06);
          else
            for (let j = 0; j < 4; j++)
              face(-span * 0.33, base + 0.4 + j * 0.19, span * 0.66, 0.1, '#737f83', 0.04);
        }
        continue;
      }
      if (kind === 'shops' || kind === 'podium') {
        const shops = kind === 'shops',
          dark = design === 'lorenzo' || design === 'regis';
        const facesRoad = Math.sin(yaw) > 0.64 || (design === 'blue' && i === 7);
        const bookStore = block.name === 'National Book Store';
        const shopColor = fascia[block.name] ?? accent;
        const baysPerShop = dark ? 3 : 2;
        const n = Math.max(1, Math.round(span / (dark ? 2.1 : shops ? 3.8 : 5.1)));
        face(left, base, span, high - base, dark ? accent : wall);
        for (let j = 0; j < floors; j++) {
          const y = base + j * storey;
          const glass = shops || (j === 0 && low < base);
          const h = storey * (glass ? 0.76 : 0.43);
          const sill = y + (glass ? 0.12 : storey * 0.32);
          const panes = Math.ceil(span / 1.8);
          face(left, sill, span, h, glass ? '#375765' : '#333e45', 0.035, glass ? panes : 0);
          if (j === 0 && glass && span > 4 && (facesRoad || Math.cos(yaw) > 0.65)) {
            for (let k = 0; k < n; k += baysPerShop) {
              const x = left + (k * span) / n;
              const w = (Math.min(baysPerShop, n - k) * span) / n;
              const bay = k / baysPerShop;
              let finish: Frontage['finish'] = 'shops';
              let tile = Math.abs(Math.floor(block.min[2] + bay)) % 4;
              if (bookStore) {
                finish = 'retail';
                tile = bay % 2;
              } else if (block.name === 'Army Navy' || block.name === 'Center for Culinary Arts') {
                finish = 'retail';
                tile = block.name === 'Army Navy' ? 2 : 3;
              } else if (block.name === 'Starbucks' || block.name === 'Beanleaf Katipunan')
                tile = 0;
              else if (block.name === "Shakey's") {
                finish = bay % 2 ? 'retail' : 'shops';
                tile = 2;
              } else if (!shops || design === 'blue' || block.name === 'BPI') tile = 3;
              const mirrored = block.name === 'Starbucks' ? bay % 2 === 1 : bay % 4 >= 2;
              display(finish, tile, x + 0.11, sill, w - 0.14, h, 0.063, mirrored);
              face(x, sill, w, 0.13, '#535456', 0.084);
              if (shops && facesRoad && w > 4) {
                // The aluminium door frame sits proud of the glazing.
                const entry = x + w * 0.5,
                  head = sill + Math.min(2.25, h * 0.94);
                const frame = '#454e53';
                face(entry - 1.04, head, 2.08, 0.072, frame, 0.092);
                for (const offset of [-1, 0, 1])
                  face(entry + offset - 0.029, sill, 0.058, head - sill, frame, 0.092);
                for (const side of [-1, 1])
                  relief(entry + side * 0.126 - 0.027, sill + 0.81, 0.054, 0.472, 0.166, '#b8bdbc');
              }
            }
          } else if (glass) {
            for (let k = 0; k < panes; k++)
              face(left + ((k + 0.5) * span) / panes, sill, 0.078, h, '#b9c0ba', 0.082);
            face(left, sill + 0.71 * h, span, 0.091, '#97a196', 0.09);
            relief(left, sill - 0.12, span, 0.14, 0.31, '#aaa490');
          }
          if (design === 'blue' && !shops)
            for (const x of [left, right - span * 0.21])
              face(x, sill, span * 0.21, h, accent, 0.08);
          band(y + storey - 0.21, 0.21, glass ? 0.48 : 0.19, dark ? '#78858b' : trim);
        }

        for (let j = 0; j < n; j++) {
          const w = dark ? 0.34 : 0.28;
          relief(
            left + (j * span) / n,
            base,
            w,
            high - base,
            dark ? 0.46 : 0.15,
            dark && j % 3 !== 0 ? '#9fa7aa' : wall,
          );
        }
        // Road-facing garage screens, projecting canopies and equipment
        // on the parapets add depth without changing the mapped masses.
        if (facesRoad && span > 7 && (shops || low < base)) {
          relief(left, base + storey * 0.7, span, 0.18, 1.65, shopColor);
          for (let k = 0; k <= n; k += baysPerShop) {
            const u = left + 0.17 + (k * (span - 0.34)) / n;
            const y = base + storey * 0.7;
            quad(
              at(u - 0.044, y, 1.56),
              at(u + 0.044, y, 1.56),
              at(u + 0.044, y + 0.64, 0.21),
              at(u - 0.044, y + 0.64, 0.21),
              '#525758',
            );
          }
        }
        if (design === 'lorenzo' && i === 1) {
          for (let k = 0; k < 23; k++) {
            const x = left + (span * (k + 0.4)) / 23;
            relief(
              x,
              base + storey,
              0.35,
              high - base - storey,
              0.62,
              k % 4 === 0 ? '#e3e0dc' : '#757b87',
            );
          }
          billboard(0, 5.6, high - 14.5, 19.3, 0.96);
        }
        if (design === 'regis' && i === 4) billboard(3, -8, base + 7.6, 16, 0.81);
        if (design === 'xavierville' && i === 1) billboard(0, -6, base + 9.3, 18.5, 0.8);
        if (design === 'pointe' && i === 4 && low < base) billboard(2, 0, base + 4.8, 12, 0.72);
        if (block.name === 'Alcal Building' && i === 1) billboard(3, 1, base + 3.94, 12.6, 0.8);
        if (design === 'blue' && !shops && i === 1) {
          band(base, 1.28, 0.34, accent);
          sign('Blue Residences', base + 0.64, 16, 1.25, 0.38);
        }
        if (shops && span > 8) {
          const h = Math.min(1.1, storey * 0.29);
          band(base + storey - h, h, 0.55, shopColor);
          band(high - 0.25, 0.25, 0.48, '#c3c0b4');
          if (bookStore && facesRoad) {
            // Deep red fascia, raised corner pilasters and metal coping.
            band(high - 1.62, 1.54, 0.62, shopColor);
            band(high - 0.085, 0.095, 0.68, '#ede9da');
            sign(block.name, high - 0.816, 18, 1.47, 0.668);
            for (const u of [left, right - 0.76])
              relief(u, base, 0.76, high - base, 0.66, shopColor);
          } else if (
            (design === 'blue' && i === 7) ||
            (design === 'regis' && i === 4) ||
            (design === 'arcade' && Math.sin(yaw) > 0.7 && block.name !== 'Loyola Heights building')
          )
            sign(
              design === 'blue' ? 'Blue Residences' : block.name,
              base + storey - h / 2,
              14,
              h,
              0.59,
            );
        }
        if (shops && design === 'arcade') {
          // Coping and the inward return of the parapet are visible when
          // looking down from above the first row of shops.
          quad(
            at(left, high + 0.015, 0.19),
            at(right, high + 0.015, 0.19),
            at(right, high + 0.015, -0.24),
            at(left, high + 0.015, -0.24),
            '#e5e1d7',
          );
          quad(
            at(left, high, -0.24),
            at(right, high, -0.24),
            at(right, roof, -0.24),
            at(left, roof, -0.24),
            '#817e74',
          );
          if (facesRoad && span > 12) {
            // Fit paired condensing units inside the roof even on irregular
            // corner lots. Keep the service strip clear of the billboard feet.
            for (let k = 0; k < Math.min(4, Math.floor(span / 7)); k++) {
              const x = left + 3.4 + 2.35 * k;
              const depth = 5.1;
              if (
                ![x - 1, x + 1].every((u) =>
                  [depth - 1, depth + 1].every((d) => pointInPolygon(...frame.point(u, d), plan)),
                )
              )
                continue;
              const unit = (u: number, h: number, d: number) => at(x + u, roof + h, -depth + d);
              const body = '#b8bcb6',
                side = '#777e7c',
                dark = '#414846';
              quad(
                unit(-1, 0.017, 0.83),
                unit(1, 0.017, 0.83),
                unit(1, 0.017, -0.83),
                unit(-1, 0.017, -0.83),
                side,
              );
              quad(
                unit(-0.87, 0, 0.63),
                unit(0.87, 0, 0.63),
                unit(0.87, 0.84, 0.63),
                unit(-0.87, 0.84, 0.63),
                body,
              );
              quad(
                unit(0.87, 0, -0.63),
                unit(-0.87, 0, -0.63),
                unit(-0.87, 0.84, -0.63),
                unit(0.87, 0.84, -0.63),
                side,
              );
              for (const s of [-1, 1]) {
                const p = 0.87 * s;
                quad(
                  unit(p, 0, 0.63 * s),
                  unit(p, 0, -0.63 * s),
                  unit(p, 0.84, -0.63 * s),
                  unit(p, 0.84, 0.63 * s),
                  side,
                );
              }
              quad(
                unit(-0.87, 0.84, 0.63),
                unit(0.87, 0.84, 0.63),
                unit(0.87, 0.84, -0.63),
                unit(-0.87, 0.84, -0.63),
                body,
              );
              for (let j = 0; j < 6; j++) {
                const h = 0.16 + 0.1 * j;
                quad(
                  unit(-0.76, h, 0.644),
                  unit(0.42, h, 0.644),
                  unit(0.42, h + 0.064, 0.644),
                  unit(-0.76, h + 0.064, 0.644),
                  dark,
                );
              }
              for (const p of [-0.393, 0.393]) {
                const fan = (j: number, r: number) =>
                  unit(
                    p + Math.cos((j * Math.PI) / 6) * r,
                    0.853,
                    -Math.sin((j * Math.PI) / 6) * r,
                  );
                for (let j = 0; j < 12; j++)
                  quad(
                    fan(j, 0.34),
                    fan(j + 1, 0.34),
                    fan(j + 1, 0.067),
                    fan(j, 0.067),
                    j % 3 === 1 ? side : dark,
                  );
              }
            }
          }
        }
        // A rooftop board on the low shops in front of Prince David.
        // The two posts and rear bracing are visible from campus flyovers.
        if (
          (block.name === 'Loyola Heights building' &&
            i === 8 &&
            block.max[2] > 260 &&
            block.max[2] < 270) ||
          (block.name === 'FBR Arcade' && i === 4) ||
          (block.name === "Shakey's" && i === 1)
        ) {
          const w = block.name === 'FBR Arcade' ? 10.4 : 11.8;
          const h = w / 1.56;
          const x = block.name === "Shakey's" ? -2.1 : right - 8.6;
          const y = high + 1.74;
          for (const s of [-1, 1]) {
            const u = x + s * w * 0.34;
            face(u - 0.15, high, 0.3, h + 1.63, '#494b48', -0.19);
            quad(
              at(u - 0.15, high, -0.19),
              at(u - 0.15, high, -0.46),
              at(u - 0.15, y + h, -0.46),
              at(u - 0.15, y + h, -0.19),
              '#414446',
            );
            quad(
              at(u, high, -3.5),
              at(u, high, -3.22),
              at(u, y + h * 0.53, -0.33),
              at(u, y + h * 0.53, -0.57),
              '#505658',
            );
            quad(
              at(u, high, -3.22),
              at(u, high, -3.5),
              at(u, y + h * 0.53, -0.57),
              at(u, y + h * 0.53, -0.33),
              '#505658',
            );
          }
          billboard(
            block.name === "Shakey's" ? 2 : block.name === 'FBR Arcade' ? 3 : 1,
            x,
            y,
            w,
            0.22,
          );
          const l = x - w / 2 - 0.22,
            r = x + w / 2 + 0.22;
          quad(
            at(r, y - 0.22),
            at(l, y - 0.22),
            at(l, y + h + 0.22),
            at(r, y + h + 0.22),
            '#757978',
          );
          for (let j = 0; j < 5; j++)
            quad(
              at(r, y + (h * j) / 4, -0.11),
              at(l, y + (h * j) / 4, -0.11),
              at(l, y + (h * j) / 4 + 0.11, -0.11),
              at(r, y + (h * j) / 4 + 0.11, -0.11),
              '#343c41',
            );
        }
        continue;
      }
      if (design === 'blue' && !paired) {
        face(left, base, span, high - base, wall);
        for (let j = 0; j < floors; j++) {
          const y = base + j * storey;
          face(left, y, span, 0.1, trim, 0.04);
          for (let k = 0; k < bays; k++)
            face(
              left + ((k + 0.3) * span) / bays,
              y + storey * 0.43,
              (span / bays) * 0.4,
              storey * 0.31,
              '#436077',
              0.06,
            );
        }
        continue;
      }
      face(left, base, span, high - base, wall, 0, bays, floors);
      const pier = (x: number, w: number, color: string, d = 0.25) =>
        relief(x - w / 2, base, w, high - base, d, color);
      const lines = (every: number, color: string, depth: number, h: number) => {
        for (let j = 1; j < floors; j += every) band(base + j * storey, h, depth, color);
      };
      if (design === 'blue') {
        for (let j = 1; j < bays; j += 2) {
          const x = left + (j * span) / bays;
          pier(x - 0.09, 0.76, accent, 0.42);
          pier(x + 0.4, 0.22, '#879ac0', 0.23);
        }
        lines(1, trim, 0.09, 0.085);
      } else if (design === 'lorenzo') {
        lines(1, trim, 0.52, 0.19);
        if (span > 12) {
          for (const s of [-1, 1]) {
            pier(s * span * 0.46, span * 0.08, trim, 0.59);
            pier(s * span * 0.39, span * 0.053, accent, 0.33);
          }
          if (span < 25) pier(0, span * 0.24, accent, 0.58);
        }
      } else if (design === 'prince' && i === 2) {
        // Sage tiled cores and the coral open galleries on the south return.
        face(left, base, span, high - base, '#223236', 0.08);
        for (const s of [-1, 0, 1]) {
          const w = span * 0.214,
            x = s * span * 0.393 - w / 2;
          relief(x, base, w, high - base, 0.73, '#90a59b');
          face(x, base, w, storey * 3.5, '#49685f', 0.753);
          for (let j = 1; j < 6; j++)
            face(x + (j * w) / 6, base, 0.076, high - base, '#687f77', 0.769);
          for (let j = 1; j < floors; j++) face(x, base + j * storey, w, 0.065, '#71867e', 0.765);
          relief(x, high - 0.73, w, 0.73, 0.86, trim);
        }
        for (const s of [-1, 1])
          for (let j = 0; j < floors; j++) {
            const x = s * span * 0.195,
              y = base + j * storey,
              w = span * 0.18;
            const start = j % 2 ? y : y + storey - 0.2;
            const end = j % 2 ? y + storey - 0.2 : y;
            quad(
              at(x - w / 2, start, 0.28),
              at(x + w / 2, end, 0.28),
              at(x + w / 2, end + 0.2, 0.28),
              at(x - w / 2, start + 0.2, 0.28),
              '#716e68',
            );
            relief(x - w / 2, y, w, 0.52, 1.12, '#b96052');
            face(x - w / 2, y + 0.52, w, 0.43, '#92554c', 1.09);
            relief(x - w / 2, y + 0.95, w, 0.13, 1.18, '#edac96');
            for (const offset of [-0.47, -0.17, 0.17, 0.47])
              relief(x + offset * w - 0.097, y + 1.08, 0.194, storey - 1.08, 0.74, '#b88f7d');
            for (let k = 0; k < 3; k++)
              face(x - w / 2, y + 1.16 + k * 0.17, w, 0.052, '#ced3ce', 1.08);
          }
      } else if (design === 'oneBurgundy' && span > 35) {
        // The long return has two stacks of narrow windows either side of
        // a recessed centre. The upper setbacks open into full balconies.
        if (floors > 2) {
          for (const s of [-1, 1]) {
            pier(s * span * 0.397, span * 0.2, wall, 0.43);
            pier(s * span * 0.14, span * 0.174, wall, 0.42);
          }
        } else {
          for (const s of [-1, 1]) pier(s * span * 0.28, span * 0.068, wall, 0.64);
          lines(1, trim, 0.66, 0.32);
        }
      } else if (design === 'vista' && span > 28) {
        for (const s of [-1, 1]) pier(s * span * 0.37, span * 0.26, wall, 0.35);
        pier(0, span * 0.15, accent, 0.38);
        face(-span * 0.062, base, span * 0.124, high - base, trim, 0.39, 1, floors);
        lines(3, trim, 0.39, 0.35);
      } else if (design === 'xavierville') {
        for (let j = 0; j <= bays; j++)
          pier(left + (j * span) / bays, 0.28, j % 4 === 0 ? trim : wall);
        for (const s of [-1, 1]) pier(s * span * 0.44, span * 0.11, accent, 0.34);
        band(high - 1.15, 1.15, 0.4, accent);
      } else if (design === 'oneKatipunan') {
        if (span > 12) {
          pier(0, span * 0.56, accent);
          face(
            -span * 0.22,
            base + storey * 2,
            span * 0.44,
            high - base - storey * 4,
            '#7b9ba5',
            0.32,
            bays,
            Math.max(1, floors - 4),
          );
        }
      } else {
        const balcony = design === 'arton' || design === 'oneBurgundy' || design === 'prince';
        if (span > 7) {
          const width = Math.min(span * 0.15, design === 'pointe' ? 4.2 : 2.1);
          for (const s of [-1, 1]) pier(s * (span - width) * 0.5, width, accent, 0.33);
          if (design === 'pointe' || design === 'berkeley' || design === 'hawthorne')
            pier(0, span * 0.13, accent, 0.38);
          if (design === 'oneBurgundy')
            for (const s of [-1, 1]) pier(s * span * 0.25, 1.25, wall, 0.64);
        }
        lines(
          balcony || design === 'oracle' ? 1 : 3,
          trim,
          balcony ? 0.58 : 0.24,
          balcony ? 0.25 : 0.4,
        );
      }
      // Project full balcony slabs, handrails and end walls on exposed
      // elevations. Deep mullions break up the long apartment grids.
      if (
        span > 12 &&
        floors > 3 &&
        (Math.sin(yaw) > 0.58 || Math.cos(yaw) > 0.62) &&
        design !== 'blue' &&
        !(design === 'prince' && i === 2)
      ) {
        const bay = span / bays;
        const start = design === 'prince' ? 1 : Math.max(1, Math.floor(bays / 4));
        for (let k = start; k < bays - 1; k += 5) {
          const x = left + k * bay + 0.13;
          const w = Math.min(2, bays - k - 1) * bay - 0.26;
          if (w < 1.65 || (design === 'vista' && Math.abs(x + w / 2) > span * 0.24)) continue;
          for (let j = 1; j < floors; j++) {
            const y = base + storey * j;
            relief(x, y, w, 0.22, 1.12, trim);
            face(x, y + 0.22, w, 0.64, '#47616a', 1.09);
            relief(x, y + 0.88, w, 0.087, 1.15, '#b7bdba');
            for (const u of [x, x + w / 2, x + w - 0.086]) face(u, y, 0.086, 0.95, accent, 1.14);
          }
        }
      }
      band(high - 0.28, 0.28, 0.16, trim);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, signs, panels };
}

export function buildAvenue(env: TrainingEnvironment, blocks: CityBlock[]) {
  const material = towerMaterial();
  const sections = new Map<number, CityBlock[]>();
  for (const b of blocks) {
    const key = Math.floor(b.min[2] / 220);
    const section = sections.get(key) ?? [];
    section.push(b);
    sections.set(key, section);
  }
  const allPanels: Frontage[] = [];
  for (const section of sections.values()) {
    const { geometry, signs, panels } = avenueGeometry(section);
    allPanels.push(...panels);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.ownedMaterial = true;
    env.group.add(mesh);
    for (const s of signs)
      lettering(s.text, s.width, s.height, s.position, s.yaw, (g, c, p) => env.mesh(g, c, p), true);
  }
  addFrontages(allPanels, env.group);
}
