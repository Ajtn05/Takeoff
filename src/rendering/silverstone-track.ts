import * as THREE from 'three';
import { barriers, verge } from '../maps/silverstone-track';
import { racingOffset, silverstoneRoad as road, SILVERSTONE_CIRCUIT } from '../maps/silverstone';
import { campusSurface } from './campus-surfaces';
import { campusTextures } from './campus-textures';
import type { TrainingEnvironment } from './training-environment';

const half = SILVERSTONE_CIRCUIT.roadWidth / 2;
const white = '#e7e6da';
type Point = [number, number, number];

// One indexed surface per finish. Metre UVs keep the texel density
// consistent as the escape roads and gravel beds flare out.
class Strip {
  positions: number[] = [];
  uv: number[] = [];
  colors: number[] = [];
  index: number[] = [];
  tint = new THREE.Color();
  constructor(private worldUV = false) {}
  quad(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    color: string,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    u2 = u0,
    u3 = u1,
  ) {
    const n = this.positions.length / 3;
    this.positions.push(...a, ...b, ...c, ...d);
    if (this.worldUV) this.uv.push(a[0], a[2], b[0], b[2], c[0], c[2], d[0], d[2]);
    else this.uv.push(u0, v0, u1, v0, u2, v1, u3, v1);
    this.tint.set(color);
    for (let i = 0; i < 4; i++) this.tint.toArray(this.colors, this.colors.length);
    this.index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  draw(env: TrainingEnvironment, material: THREE.MeshLambertMaterial, name: string) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (material.vertexColors)
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.userData.ownedMaterial = true;
    mesh.receiveShadow = true;
    env.group.add(mesh);
    return mesh;
  }
}

function asphalt() {
  const material = new THREE.MeshLambertMaterial({ map: campusTextures.asphalt, color: '#646567' });
  if (!material.map) return material;
  material.customProgramCacheKey = () => 'silverstone-asphalt';
  material.onBeforeCompile = (shader) => {
    // UV.x follows the actual racing line. Use the same scan stretched
    // lengthways for tyre deposits, without stretching the stone aggregate.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec2 st = vMapUv;
      vec3 stone = texture2D(map,st*1.6).rgb;
      float smear = texture2D(map,st*vec2(18.,.48)).g - .16;
      float lane = abs(25.*st.x + .28*smear + .1*sin(1.68*st.y));
      float rubber = 1. - smoothstep(.85,2.75,lane);
      float tyre = 1. - smoothstep(.07,.43,abs(lane-.82));
      diffuseColor.rgb *= .51 + 2.95*stone + .86*smear;
      diffuseColor.rgb *= 1. - rubber*(.24 + .6*smear) - tyre*(.135+.38*smear);
    `,
    );
  };
  return material;
}

function section(i: number) {
  const d = (i * road.length) / (road.path.length - 1);
  const { x, z, heading } = road.pose(d);
  const cos = Math.cos(heading),
    sin = Math.sin(heading);
  const at = (r: number, h: number): Point => [x + cos * r, h, z + sin * r];
  return { d, at, line: racingOffset(d), edges: [verge(d, -1), verge(d, 1)] };
}

function pavement(env: TrainingEnvironment) {
  // World-aligned aggregate avoids stretching near the ends of the traps.
  const track = new Strip(),
    edge = new Strip(true),
    gravel = new Strip(true);
  let a = section(0);
  for (let i = 1; i < road.path.length; i++) {
    const b = section(i);
    track.quad(
      a.at(-half, 0.035),
      a.at(half, 0.035),
      b.at(-half, 0.035),
      b.at(half, 0.035),
      white,
      -half - a.line,
      half - a.line,
      a.d,
      b.d,
      -half - b.line,
      half - b.line,
    );
    for (const side of [-1, 1]) {
      const left = a.edges[(side + 1) / 2],
        right = b.edges[(side + 1) / 2];
      const strip = (
        start: number,
        end: number,
        start2: number,
        end2: number,
        color: string,
        h = 0.035,
        h2 = h,
        target = edge,
      ) => {
        if (start === end && start2 === end2) return;
        const p = a.at(side * start, h),
          q = a.at(side * end, h2),
          r = b.at(side * start2, h),
          s = b.at(side * end2, h2);
        if (side > 0) target.quad(p, q, r, s, color, start, end, a.d, b.d);
        else target.quad(q, p, s, r, color, end, start, a.d, b.d);
      };
      strip(half - 0.21, half - 0.025, half - 0.21, half - 0.025, white, 0.041);
      strip(half, half + 0.5, half, half + 0.5, '#777978');
      const kerb = half + 0.5;
      const k = kerb + 1.27 * left.kerb,
        k2 = kerb + 1.27 * right.kerb;
      strip(kerb, k, kerb, k2, Math.floor(i / 2) % 2 ? '#24262a' : '#eeeae0', 0.038, 0.093);
      strip(k, k + 0.29 * left.kerb, k2, k2 + 0.29 * right.kerb, '#c93530', 0.093, 0.06);
      strip(
        k + 0.29 * left.kerb,
        left.shoulder,
        k2 + 0.29 * right.kerb,
        right.shoulder,
        '#338673',
        0.06,
        0.027,
      );
      strip(left.shoulder, left.apron, right.shoulder, right.apron, '#707579', 0.027);
      strip(left.apron, left.trap, right.apron, right.trap, '#c6af8b', 0.024, 0.024, gravel);
    }
    a = b;
  }
  track.draw(env, asphalt(), 'Grand Prix asphalt');
  edge.draw(
    env,
    new THREE.MeshLambertMaterial({ map: campusSurface('#697e73'), vertexColors: true }),
    'Paint and kerbs',
  );
  gravel.draw(
    env,
    new THREE.MeshLambertMaterial({ map: campusSurface('#697e73'), vertexColors: true }),
    'Gravel traps',
  );
}

// Signs are physical panels visible through both cameras.
export function sign(
  parent: THREE.Object3D,
  text: string,
  w: number,
  h: number,
  point: Point,
  background = '#182835',
  ink = '#f4f5ed',
) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1024, Math.round((128 * w) / h));
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, 128);
  ctx.fillStyle = ink;
  ctx.font = 'italic 900 100px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, canvas.width / 2, 100, canvas.width * 0.91);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshLambertMaterial({ map }),
  );
  mesh.userData.ownedTexture = mesh.userData.ownedMaterial = true;
  mesh.position.set(...point);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function markings(env: TrainingEnvironment) {
  const stamp = (d: number, r: number, w: number, l: number, color: string) => {
    const p = road.pose(d);
    const marker = env.box([w, 0.003, l], color, [
      p.x + r * Math.cos(p.heading),
      0.042,
      p.z + r * Math.sin(p.heading),
    ]);
    marker.rotation.y = -p.heading;
    marker.castShadow = false;
  };
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 40; i++)
      stamp(
        (row - 0.5) * 0.375,
        (i - 19.5) * 0.375,
        0.375,
        0.375,
        (row + i) % 2 ? white : '#16191b',
      );
  for (let i = 0; i < 20; i++) {
    const d = -8 * (i + 1),
      r = i % 2 ? -3.8 : 3.8;
    stamp(d, r, 2.65, 0.116, white);
    for (const s of [-1, 1]) stamp(d - 0.56, r + s * 1.267, 0.116, 1.13, white);
    stamp(d + 0.39, r, 1.22, 0.1, '#efba35');
  }
  for (const [turn, side] of [
    [712, -1],
    [1810, 1],
    [2930, -1],
    [4925, -1],
    [5384, 1],
  ]) {
    for (const distance of [150, 100, 50]) {
      const p = road.pose(turn - distance - 43);
      const r = side * 13.6;
      const x = p.x + Math.cos(p.heading) * r,
        z = p.z + Math.sin(p.heading) * r;
      const panel = sign(env.group, String(distance), 2.35, 1.15, [x, 0.78, z], white, '#151b1d');
      panel.rotation.y = -p.heading;
      env.box([0.1, 0.76, 0.1], '#706f68', [x, 0.38, z]);
    }
  }
}

function catchFences(env: TrainingEnvironment) {
  const wall = new Strip(),
    fence = new Strip(),
    pitBoards = new Strip();
  for (const { points, pit } of barriers) {
    let distance = 0;
    const h = pit ? 1.15 : 0.98;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [u, v] = points[i];
      const end = distance + Math.hypot(u - x, v - z);
      const paint = i % 9 === 0 ? '#da4b2c' : Math.floor(i / 3) % 2 ? '#e5e6e0' : '#284350';
      if (pit) {
        const dx = ((v - z) * 0.21) / (end - distance),
          dz = ((x - u) * 0.21) / (end - distance);
        // The garage side is bare concrete. Face the lettering towards the track.
        pitBoards.quad(
          [u + dx, 0, v + dz],
          [x + dx, 0, z + dz],
          [u + dx, h, v + dz],
          [x + dx, h, z + dz],
          '#ffffff',
          -end / 14,
          -distance / 14,
          0,
          1,
        );
        wall.quad(
          [x - dx, 0, z - dz],
          [u - dx, 0, v - dz],
          [x - dx, h, z - dz],
          [u - dx, h, v - dz],
          '#999993',
          0,
          1,
          0,
          1,
        );
        wall.quad(
          [x - dx, h, z - dz],
          [u - dx, h, v - dz],
          [x + dx, h, z + dz],
          [u + dx, h, v + dz],
          '#c2c1b8',
          0,
          1,
          0,
          1,
        );
      } else wall.quad([x, 0, z], [u, 0, v], [x, h, z], [u, h, v], paint, distance, end, 0, h);
      if (!pit)
        fence.quad(
          [x, h, z],
          [u, h, v],
          [x, 3.5, z],
          [u, 3.5, v],
          '#ffffff',
          distance / 3,
          end / 3,
          0,
          1,
        );
      distance = end;
    }
  }
  const side = THREE.DoubleSide;
  const rails = wall.draw(
    env,
    new THREE.MeshLambertMaterial({ vertexColors: true, side }),
    'Safety barriers',
  );
  rails.castShadow = true;
  const sponsor = document.createElement('canvas');
  sponsor.width = 1024;
  sponsor.height = 96;
  const ink = sponsor.getContext('2d')!;
  ink.fillStyle = '#233647';
  ink.fillRect(0, 0, 1024, 96);
  ink.fillStyle = '#d7dad6';
  ink.fillRect(0, 0, 1024, 7);
  ink.fillRect(0, 85, 1024, 11);
  ink.fillStyle = '#ffffff';
  ink.font = 'italic 900 68px sans-serif';
  ink.fillText('SILVERSTONE', 217, 70);
  ink.transform(1, 0, -0.45, 1, 0, 0);
  for (let i = 0; i < 4; i++) {
    ink.fillStyle = i === 0 ? '#e94736' : '#86b4c9';
    ink.fillRect(810 + i * 43, 10, 33, 72);
  }
  const ad = new THREE.CanvasTexture(sponsor);
  ad.wrapS = THREE.RepeatWrapping;
  ad.anisotropy = 8;
  ad.colorSpace = THREE.SRGBColorSpace;
  const boards = pitBoards.draw(env, new THREE.MeshLambertMaterial({ map: ad, side }), 'Pit wall');
  boards.userData.ownedTexture = true;
  boards.castShadow = true;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#39434a';
  ctx.fillRect(0, 0, 7, 256);
  for (const y of [0, 246]) ctx.fillRect(0, y, 256, 4);
  ctx.strokeStyle = '#465155';
  for (let x = -256; x < 512; x += 13) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 256, 256);
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 256, 256);
  }
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  const mesh = fence.draw(
    env,
    new THREE.MeshLambertMaterial({ map, side, transparent: true, depthWrite: false }),
    'Wire catch fencing',
  );
  mesh.userData.ownedTexture = true;
  mesh.raycast = () => {};
}

export function silverstoneTrack(env: TrainingEnvironment) {
  pavement(env);
  markings(env);
  catchFences(env);
}
