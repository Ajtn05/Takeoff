import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vertex } from '../maps/building-geometry';

// A stone study of the Sacred Heart at the Gesù. Local +Z faces the
// forecourt. Bake the deeper shadows in the folds into the vertex colours
// since the centimetre-scale detail is smaller than the sun shadow texels.
const stone = '#e1dbcf',
  recess = '#988f81',
  raised = '#f4ecdc',
  hair = '#c1bcaf';
const tau = Math.PI * 2;
const profile = [
  // height, half-width, half-depth and distance forward
  [0.03, 0.39, 0.3, 0],
  [0.12, 0.38, 0.3, 0],
  [0.38, 0.35, 0.26, 0.006],
  [0.73, 0.32, 0.22, 0.028],
  [0.98, 0.29, 0.205, 0.006],
  [1.25, 0.268, 0.213, 0],
  [1.42, 0.246, 0.184, 0],
  [1.49, 0.215, 0.16, 0],
  [1.57, 0.256, 0.178, 0],
  [1.82, 0.324, 0.213, 0],
  [1.97, 0.357, 0.193, 0],
  [2.035, 0.31, 0.17, 0],
  [2.09, 0.12, 0.116, 0],
];
function drape(angle: number, y: number, fold: number): Vertex {
  let i = 1;
  while (i < profile.length - 1 && profile[i][0] < y) i++;
  const a = profile[i - 1],
    b = profile[i];
  const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  const sample = (j: number) => THREE.MathUtils.lerp(a[j], b[j], t);
  return [
    0.023 * Math.sin(y * 2.71) + (sample(1) + fold) * Math.sin(angle),
    y,
    sample(3) + (sample(2) + fold) * Math.cos(angle),
  ];
}

function sculpture(detail: boolean, material: THREE.Material) {
  const pieces: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  function piece(g: THREE.BufferGeometry, color: string, shade?: (u: number, v: number) => number) {
    const pos = g.getAttribute('position'),
      normals = g.getAttribute('normal'),
      uv = g.getAttribute('uv');
    const colors = new Float32Array(pos.count * 3);
    tint.set(color);
    for (let i = 0; i < pos.count; i++) {
      const grain = 0.021 * Math.sin(135 * pos.getX(i) + 61 * pos.getY(i));
      const ambient = 0.85 + 0.125 * normals.getY(i) - 0.06 * normals.getX(i);
      const l = (ambient + grain) * (shade?.(uv.getX(i), uv.getY(i)) ?? 1);
      colors.set([l * tint.r, l * tint.g, l * tint.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    pieces.push(g);
  }
  function form(at: Vertex, scale: Vertex, color = stone, tilt = 0, roll = 0) {
    const g = new THREE.SphereGeometry(1, detail ? 12 : 6, detail ? 8 : 4);
    g.scale(...scale)
      .rotateX(tilt)
      .rotateZ(roll)
      .translate(...at);
    piece(g, color);
  }
  function line(points: Vertex[], r: number, color = stone) {
    const spline = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    piece(new THREE.TubeGeometry(spline, points.length * 2, r, 6), color);
  }

  form([0, 0.03, 0], [0.47, 0.095, 0.37]);
  const pleat = (u: number, v: number) => {
    const t = u * tau + 0.054 * Math.sin(4 * v + 2 * tau * u) + 0.21 * v;
    return 0.7 * Math.cos(12 * t) + 0.34 * Math.sin(15 * t);
  };
  piece(
    new ParametricGeometry(
      (u, v, p) => {
        const y = 0.03 + v * 2.06;
        p.set(...drape(u * tau, y, 0.031 * pleat(u, v)));
      },
      detail ? 66 : 10,
      detail ? 38 : 12,
    ),
    stone,
    (u, v) => 0.88 + 0.21 * pleat(u, v),
  );
  // The mantle sweeps from the right shoulder down to the opposite knee.
  // Sample the robe under it to avoid open seams and floating raised trim.
  {
    const ripple = (u: number, v: number) =>
      Math.sin(32 * u + 2 * v + 1.2 * Math.sin(7 * u - 2 * v));
    function mantle(u: number, v: number): Vertex {
      const a = (u - 0.5) * 3.39;
      const high = 1.637 + 0.345 * Math.sin(a) - 0.021 * Math.cos(a * 3);
      const low = 0.131 + 0.911 * Math.pow(u, 1.76) + 0.06 * Math.sin(u * 21);
      const y = low + (high - low) * v;
      const seam = 0.044 * Math.cos(52 * (1 - v)) * Math.exp(-9 * (1 - v));
      const relief = 0.071 + 0.026 * ripple(u, v) + seam + 0.031 * Math.pow(1 - v, 7);
      const edge = THREE.MathUtils.smoothstep(Math.sin(Math.PI * u), 0, 0.35);
      return drape(a, y, THREE.MathUtils.lerp(-0.025, relief, edge));
    }
    piece(
      new ParametricGeometry(
        (u, v, p) => p.set(...mantle(u, v)),
        detail ? 52 : 12,
        detail ? 40 : 8,
      ),
      stone,
      (u, v) =>
        0.87 + 0.16 * ripple(u, v) + 0.145 * Math.cos(52 * (1 - v)) * Math.exp(-6 * (1 - v)),
    );
    if (detail)
      for (const v of [0, 1])
        line(
          Array.from({ length: 26 }, (_, j) => mantle(j / 25, v)),
          0.014,
          raised,
        );
    // The end of the sash doubles over the viewer's right side.
    piece(
      new ParametricGeometry(
        (u, v, p) => {
          const a = 0.33 + 0.978 * u + 0.068 * Math.sin(v * 6.2);
          const y = 0.692 + 0.145 * u + 0.04 * Math.sin(9 * u) + v * 1.11;
          const fold = 0.12 + 0.034 * Math.cos(16 * u + v * 1.7) + 0.012 * (1 - v);
          p.set(...drape(a, y, fold * THREE.MathUtils.smoothstep(Math.sin(u * Math.PI), 0, 0.62)));
        },
        detail ? 21 : 6,
        detail ? 15 : 4,
      ),
      stone,
      (u, v) => 0.89 + 0.18 * Math.cos(16 * u + v * 1.7),
    );
  }

  for (const side of [-1, 1]) {
    const x = (v: number) => v * side;
    form([x(0.152), 0.115, 0.24], [0.085, 0.067, 0.161], stone, 0, -side * 0.08);
    form([x(0.328), 1.79, 0.033], [0.156, 0.288, 0.172], stone, -0.24, -side * 0.48);
    const drop = side === 1 ? 0.348 : 0.197;
    const sleeve = (u: number, v: number): Vertex => {
      const a = u * tau;
      const r = 0.16 + 0.028 * v + 0.022 * Math.sin(7 * a + 2 * v);
      const rim = v * drop * (1 - Math.cos(a));
      return [
        x(0.353 + 0.216 * v + r * Math.sin(a)),
        1.84 - 0.134 * v - 0.059 * Math.sin(v * Math.PI) + r * Math.cos(a) - rim * 0.76,
        0.017 + 0.447 * v - 0.25 * rim,
      ];
    };
    piece(
      new ParametricGeometry((u, v, p) => p.set(...sleeve(u, v)), detail ? 32 : 8, detail ? 15 : 4),
      stone,
      (u, v) => 0.94 + 0.15 * Math.sin(7 * u * tau + 2 * v),
    );
    if (detail) {
      // Fold the cuff back into the sleeve and shade the deep hollow.
      piece(
        new ParametricGeometry(
          (u, v, p) => {
            const [a, b, c] = sleeve(u, 1);
            p.set(
              THREE.MathUtils.lerp(a, x(0.464), v),
              THREE.MathUtils.lerp(b, 1.63, v),
              c - 0.22 * v,
            );
          },
          32,
          6,
        ),
        stone,
        (_, v) => 0.82 - 0.62 * v,
      );
      line(
        Array.from({ length: 33 }, (_, i) => sleeve(i / 32, 1)),
        0.016,
        raised,
      );
    }
    piece(
      new ParametricGeometry(
        (u, v, p) => {
          const r = 0.109 - 0.058 * v,
            a = u * tau;
          p.set(
            x(0.446 + 0.194 * v + r * Math.sin(a)),
            1.594 + 0.096 * v + r * Math.cos(a),
            0.13 + 0.494 * v,
          );
        },
        detail ? 16 : 6,
        5,
      ),
      stone,
      (_, v) => 0.48 + 0.54 * v,
    );
    form([x(0.675), 1.714, 0.656], [0.073, 0.041, 0.112], stone, -0.32, side * 0.3);
    if (!detail) continue;
    for (let j = 0; j < 4; j++) {
      const u = 0.625 + j * 0.031,
        l = [0.071, 0.095, 0.092, 0.067][j];
      const tip: Vertex = [x(u + 0.033), 1.75 + l * 0.54, 0.7 + l * 0.56];
      line([[x(u), 1.717, 0.687], [x(u + 0.024), 1.735, 0.712 + l * 0.38], tip], 0.0149, stone);
      form(tip, [0.0149, 0.0149, 0.0149]);
    }
    line(
      [
        [x(0.628), 1.709, 0.627],
        [x(0.588), 1.753, 0.654],
        [x(0.597), 1.8, 0.668],
      ],
      0.022,
      stone,
    );
    form([x(0.025), 1.901, 0.218], [0.034, 0.044, 0.024], raised, 0, -side * 0.48);
    line(
      [
        [x(0.225), 2.038, 0.155],
        [x(0.11), 1.983, 0.221],
        [x(0.04), 2.021, 0.191],
        [0, 2.046, 0.152],
      ],
      0.014,
      raised,
    );
  }
  form([0, 2.077, 0], [0.117, 0.165, 0.108]);
  form([0, 2.282, -0.01], [0.16, 0.202, 0.137], hair);
  if (detail) {
    line(
      [
        [-0.046, 1.907, 0.236],
        [0, 1.86, 0.24],
        [0.046, 1.907, 0.236],
      ],
      0.012,
      raised,
    );
    line(
      [
        [0, 1.941, 0.228],
        [-0.01, 1.977, 0.233],
        [0.005, 2, 0.207],
      ],
      0.011,
      raised,
    );
    const face = (u: number, v: number) => {
      const a = u * tau,
        t = (v - 0.5) * Math.PI;
      const x = 0.137 * Math.sin(a) * Math.cos(t);
      const y = 0.187 * Math.sin(t);
      const bump = (cx: number, cy: number, dx: number, dy: number) =>
        Math.exp(-(((Math.abs(x) - cx) / dx) ** 2 + ((y - cy) / dy) ** 2));
      const eyes = bump(0.057, -0.008, 0.039, 0.02);
      const relief =
        0.018 * bump(0.063, 0.019, 0.05, 0.019) -
        0.019 * eyes +
        0.009 * bump(0.078, -0.047, 0.041, 0.035) +
        0.035 * bump(0, -0.03, 0.019, 0.064) +
        0.03 * bump(0.004, -0.056, 0.025, 0.018);
      const z =
        0.037 + 0.135 * Math.cos(t) * Math.cos(a) + relief * Math.max(0, Math.cos(a)) - 0.11 * y;
      return { x, y, z, eyes };
    };
    piece(
      new ParametricGeometry(
        (u, v, p) => {
          const { x, y, z } = face(u, v);
          p.set(x, 2.281 + y, z);
        },
        64,
        46,
      ),
      stone,
      (u, v) => 1 - 0.47 * face(u, v).eyes,
    );
    for (const sign of [-1, 1]) {
      const x = (v: number) => v * sign;
      line(
        [
          [x(0.026), 2.267, 0.164],
          [x(0.052), 2.268, 0.152],
          [x(0.087), 2.269, 0.143],
        ],
        0.005,
        recess,
      );
      line(
        [
          [x(0.027), 2.295, 0.18],
          [x(0.061), 2.303, 0.169],
          [x(0.094), 2.295, 0.147],
        ],
        0.006,
        stone,
      );
      form([x(0.017), 2.219, 0.194], [0.017, 0.013, 0.016]);
      form([x(0.013), 2.21, 0.196], [0.009, 0.003, 0.005], recess);
      line(
        [
          [x(0.002), 2.194, 0.176],
          [x(0.036), 2.189, 0.166],
          [x(0.061), 2.166, 0.147],
        ],
        0.011,
        hair,
      );
      // Taper the beard around the chin and overlap the cheek and jaw.
      for (let j = 0; j < 6; j++) {
        const u = j / 5;
        line(
          [
            [x(0.011 + 0.099 * u), 2.148 + 0.104 * u, 0.152 - 0.038 * u],
            [x(0.015 + 0.085 * u), 2.117 + 0.042 * u, 0.159 - 0.042 * u],
            [x(0.01 + 0.077 * u), 2.059 + 0.079 * u, 0.146 - 0.024 * u],
          ],
          0.015,
          j % 2 ? hair : '#b1aa9b',
        );
      }
      for (let i = 0; i < 8; i++) {
        const z = 0.12 - i * 0.033;
        line(
          [
            [x(0.006), 2.452, z * 0.71],
            [x(0.103), 2.427, z],
            [x(0.139), 2.309, z * 1.053],
            [x(0.152 + 0.008 * Math.sin(i)), 2.212, z + 0.01],
            [x(0.145), 2.149, z + 0.035],
            [x(0.181), 2.09, z + 0.042],
            [x(0.169), 2.035 + 0.012 * Math.cos(i), z + 0.066],
          ],
          0.021 + i * 0.0015,
          i % 3 === 0 ? stone : hair,
        );
      }
    }
    form([0, 2.13, 0.111], [0.087, 0.071, 0.044], hair);
    line(
      [
        [-0.036, 2.164, 0.154],
        [0, 2.162, 0.163],
        [0.036, 2.164, 0.154],
      ],
      0.004,
      recess,
    );
    form([0, 2.153, 0.153], [0.031, 0.007, 0.012], stone);
  } else {
    form([0, 2.269, 0.057], [0.133, 0.181, 0.126]);
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = mesh.userData.ownedMaterial = true;
  mesh.name = 'Sacred Heart • Church of the Gesù';
  return mesh;
}

export function sacredHeart() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.73,
  });
  const lod = new THREE.LOD();
  lod.addLevel(sculpture(true, material), 0);
  // At the launch pad the figure is only about 23 pixels high. Preserve
  // the mantle and sleeves but save the individual fingers for closeups.
  lod.addLevel(sculpture(false, material), 42, 0.08);
  return lod;
}
