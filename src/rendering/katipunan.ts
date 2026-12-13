import * as THREE from 'three';
import { facadeFrame, type Vertex } from '../maps/building-geometry';
import { BLUE_FRONT, type CityBlock, type Design } from '../maps/katipunan';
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
  prince: ['#998475', '#35584c', '#d8d6c5', 3.25],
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

function towerMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#90999a';
  ctx.fillRect(21, 23, 86, 70);
  const glass = ctx.createLinearGradient(0, 25, 0, 89);
  glass.addColorStop(0, '#1d303d');
  glass.addColorStop(1, '#7595a4');
  ctx.fillStyle = glass;
  ctx.fillRect(23, 26, 82, 64);
  ctx.fillStyle = '#bfd0d2';
  ctx.fillRect(63, 25, 3, 66);
  ctx.fillRect(23, 42, 82, 2);
  ctx.fillStyle = '#a8b0af';
  ctx.fillRect(17, 93, 94, 4);
  ctx.fillRect(85, 97, 22, 15);
  ctx.fillStyle = '#636f73';
  for (let y = 99; y < 111; y += 3) ctx.fillRect(88, y, 16, 1.5);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map, vertexColors: true });
}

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
  const shade = new THREE.Color();
  function vertex(p: Vertex, u = 0.065, v = 0.94) {
    positions.push(...p);
    colors.push(shade.r, shade.g, shade.b);
    uv.push(u, v);
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: string, bays = 0, floors = 0) {
    shade.set(color);
    const start = positions.length / 3;
    if (bays) {
      vertex(a, 0, 0);
      vertex(b, bays, 0);
      vertex(c, bays, floors);
      vertex(d, 0, floors);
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
    cap(high, kind === 'podium' ? '#b9b6a9' : '#c0c2bc');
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
        face(left, base, span, high - base, dark ? accent : wall);
        for (let j = 0; j < floors; j++) {
          const y = base + j * storey;
          const glass = shops || (j === 0 && low < base);
          const h = storey * (glass ? 0.76 : 0.43);
          const sill = y + (glass ? 0.12 : storey * 0.32);
          face(left, sill, span, h, glass ? '#375765' : '#333e45', 0.035);
          if (design === 'blue' && !shops)
            for (const x of [left, right - span * 0.21])
              face(x, sill, span * 0.21, h, accent, 0.08);
          band(y + storey - 0.21, 0.21, glass ? 0.48 : 0.19, dark ? '#78858b' : trim);
        }
        const n = dark ? Math.ceil(span / 2) : Math.ceil(span / (shops ? 3.8 : 6));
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
        if (design === 'blue' && !shops && i === 1) {
          band(base, 1.28, 0.34, accent);
          sign('Blue Residences', base + 0.64, 16, 1.25, 0.38);
        }
        if (shops && span > 9) {
          const h = Math.min(1.1, storey * 0.29);
          band(base + storey - h, h, 0.55, accent);
          if (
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
        // Three solid piers frame the two exposed stair stacks on the south.
        face(left, base, span, high - base, '#4e5251', 0.08);
        for (const s of [-1, 0, 1]) pier(s * span * 0.39, span * 0.21, '#817365', 0.44);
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
              '#c0c2be',
            );
            relief(x - w / 2, y, w, 0.16, 0.4, '#b6bfba');
            face(x - w / 2, y + 0.92, w, 0.11, '#abb4b6', 0.36);
            for (const offset of [-0.44, 0, 0.44])
              face(x + offset * w - 0.045, y, 0.09, storey, '#858d8d', 0.37);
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
      band(high - 0.28, 0.28, 0.16, trim);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, signs };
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
  for (const section of sections.values()) {
    const { geometry, signs } = avenueGeometry(section);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.ownedTexture = mesh.userData.ownedMaterial = true;
    env.group.add(mesh);
    for (const s of signs)
      lettering(s.text, s.width, s.height, s.position, s.yaw, (g, c, p) => env.mesh(g, c, p), true);
  }
}
