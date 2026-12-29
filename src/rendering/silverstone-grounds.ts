import * as THREE from 'three';
import { SILVERSTONE_STRUCTURES, silverstonePoint as point } from '../maps/silverstone';
import { paddock, randomSequence } from '../maps/silverstone-grounds';
import type { MapPoint } from '../flight/simulation';
import { campusTextures } from './campus-textures';
import { buildCampusTrees } from './trees';
import { vehicleGeometry, vehicleMaterial } from './road-vehicles';
import type { TrainingEnvironment } from './training-environment';

const span = 4600;
function fields(env: TrainingEnvironment) {
  // Low-frequency field colour spans the whole airfield. The second,
  // metre-scaled grass scan supplies texture down to the launch pad.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;
  const random = randomSequence(5639);
  ctx.translate(1024, 1024);
  ctx.scale(2048 / span, 2048 / span);
  ctx.fillStyle = '#7a8a52';
  ctx.fillRect(-span, -span, span * 2, span * 2);
  const palette = [
    '#869156',
    '#929455',
    '#737f45',
    '#ae9e62',
    '#828c4c',
    '#637b47',
    '#b2a668',
    '#718647',
  ];
  ctx.save();
  ctx.rotate(0.31);
  // Shared, irregular field boundaries and broken hedgerows.
  const columns = Array.from({ length: 32 }, (_, i) => (i - 15) * 244 + random() * 135);
  const rows = Array.from({ length: 42 }, (_, i) => (i - 20) * 178 + random() * 91);
  const node = (i: number, j: number): MapPoint => [
    columns[i + 15] + Math.sin(j * 1.12 + i * 0.86) * 47,
    rows[j + 20] + Math.cos(i * 0.86 - j * 0.17) * 38,
  ];
  const hedge = (a: MapPoint, b: MapPoint) => {
    if (random() < 0.26) return;
    const width = 2 + random() * 4;
    for (let k = 0; k < 44; k++) {
      const t = random();
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t;
      ctx.beginPath();
      ctx.arc(x, z, width * (0.6 + random() ** 3 * 1.6), 0, 2 * Math.PI);
      ctx.fillStyle = random() < 0.5 ? '#394f2aa1' : '#455f2aab';
      ctx.fill();
    }
  };
  ctx.lineJoin = 'round';
  for (let i = -15; i <= 15; i++)
    for (let j = -20; j <= 20; j++) {
      ctx.beginPath();
      ctx.moveTo(...node(i, j));
      ctx.lineTo(...node(i + 1, j));
      ctx.lineTo(...node(i + 1, j + 1));
      ctx.lineTo(...node(i, j + 1));
      ctx.closePath();
      ctx.fillStyle = palette[Math.floor(random() * palette.length)];
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#546939';
      ctx.stroke();
      if ((i * 244) ** 2 + (j * 178) ** 2 < 3600 ** 2) {
        hedge(node(i, j), node(i + 1, j));
        hedge(node(i, j), node(i, j + 1));
      }
      ctx.save();
      ctx.clip();
      ctx.translate(i * 244, j * 178);
      ctx.rotate(random() * 0.45);
      ctx.fillStyle = '#192a1719';
      for (let x = -160; x <= 410; x += 17) ctx.fillRect(x, -130, 2.6, 440);
      ctx.restore();
    }
  ctx.restore();
  ctx.beginPath();
  const perimeter: MapPoint[] = [
    [194, 422],
    [280, 320],
    [870, 275],
    [1010, 405],
    [1440, 604],
    [1547, 699],
    [1523, 837],
    [1280, 1050],
    [1210, 1145],
    [1093, 1127],
    [733, 1005],
    [541, 1045],
    [303, 1014],
    [171, 807],
  ];
  ctx.moveTo(...point(...perimeter[0]));
  for (const p of perimeter.slice(1)) ctx.lineTo(...point(...p));
  ctx.closePath();
  ctx.fillStyle = '#71894d';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.rotate(0.61);
  for (let i = -1500; i < 1500; i += 11) {
    ctx.fillStyle = i % 2 ? '#ced69210' : '#3846240b';
    ctx.fillRect(i, -1500, 11, 3000);
  }
  ctx.restore();
  // Concrete service aprons and the strips worn by support vehicles.
  for (const [x, z, w, d, angle] of [
    [335, 641, 324, 134, 1.49],
    [429, 555, 184, 165, -0.18],
    [1007, 858, 382, 123, 0.6],
    [1152, 744, 187, 93, 0.5],
    [634, 740, 147, 107, 0.6],
    [792, 989, 207, 81, 0.56],
  ]) {
    ctx.save();
    ctx.translate(...point(x, z));
    ctx.rotate(angle);
    ctx.fillStyle = '#818581';
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.fillStyle = '#565a592b';
    for (let i = 0; i < w; i += 13) ctx.fillRect(i - w / 2, -d / 2, 1.8, d);
    ctx.restore();
  }
  for (const {
    point: [x, z],
    size: [w, , d],
    heading,
  } of [...SILVERSTONE_STRUCTURES, ...paddock]) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(heading);
    for (let i = 9; i > 0; i -= 2) {
      ctx.fillStyle = '#151c2322';
      ctx.fillRect(-w / 2 - i, -d / 2 - i, w + 2 * i, d + 2 * i);
    }
    ctx.restore();
  }
  for (const tree of env.map.trees!) {
    const { x, z, height } = tree;
    const shade = ctx.createRadialGradient(x, z, 0, x, z, height * 0.61);
    shade.addColorStop(0, '#1e290fce');
    shade.addColorStop(1, '#19200d00');
    ctx.fillStyle = shade;
    ctx.fillRect(x - height, z - height, height * 2, height * 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  const material = new THREE.MeshLambertMaterial({ map });
  if (campusTextures.grass) {
    material.customProgramCacheKey = () => 'silverstone-grass';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.turf = { value: campusTextures.grass };
      shader.fragmentShader =
        'uniform sampler2D turf;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
        #include <map_fragment>
        vec2 p = vMapUv * 4600.;
        vec3 fine = texture2D(turf,p / 8.3).rgb;
        vec3 broad = texture2D(turf,p.yx / 83.).rgb;
        float variation = texture2D(turf,p / 416.).g;
        diffuseColor.rgb *= .29 + fine.g * 2.48 + broad.g * 1.65 + variation * 1.05;
        diffuseColor.r += max(0.,broad.r-broad.g-.02)*.39;
      `,
        );
    };
  }
  const geo = new THREE.PlaneGeometry(12200, 12200, 80, 80).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position,
    uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    uv.setXY(i, 0.5 + x / span, 0.5 - z / span);
    const outside = Math.max(Math.abs(x) - 2030, Math.abs(z) - 1670);
    pos.setY(
      i,
      -0.035 +
        THREE.MathUtils.smoothstep(outside, 0, 700) *
          (42 + 23 * Math.sin(x / 244) + 17 * Math.cos(z / 261)),
    );
  }
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, material);
  ground.userData.ownedMaterial = ground.userData.ownedTexture = true;
  ground.receiveShadow = true;
  ground.name = 'Northamptonshire fields';
  env.group.add(ground);
}

function roads(env: TrainingEnvironment) {
  function route(width: number, points: MapPoint[], closed = false, height = -0.018) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, z]) => {
        const [a, b] = point(x, z);
        return new THREE.Vector3(a, 0, b);
      }),
      closed,
    );
    const count = Math.ceil(curve.getLength() / 5);
    const xyz: number[] = [],
      uv: number[] = [],
      index: number[] = [];
    for (let i = 0; i <= count; i++) {
      const p = curve.getPointAt(i / count),
        t = curve.getTangentAt(i / count);
      for (const r of [-width / 2, width / 2]) {
        const x = p.x - r * t.z,
          z = p.z + r * t.x;
        xyz.push(x, height, z);
        uv.push(x, z);
      }
      const n = i * 2;
      if (i) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    env.mesh(geo, '#656966', [0, 0, 0]).castShadow = false;
  }
  // Pit entry and blend lane meet the two ends of the fast lane.
  route(
    8,
    [
      [1143, 1029],
      [1118, 1011],
      [1082, 984],
    ],
    false,
    0.006,
  );
  route(
    8,
    [
      [881, 846],
      [862, 833],
      [846, 816],
      [835, 797],
    ],
    false,
    0.006,
  );
  // Perimeter service road, taxiways, national paddock and Stowe circuit.
  route(
    7,
    [
      [229, 421],
      [342, 348],
      [632, 331],
      [806, 286],
      [946, 369],
      [1024, 471],
      [1369, 636],
      [1497, 699],
      [1513, 771],
      [1401, 864],
      [1280, 958],
      [1252, 1099],
      [1141, 1115],
      [981, 1015],
      [729, 849],
      [634, 825],
      [533, 914],
      [473, 1010],
      [291, 961],
      [217, 803],
      [201, 560],
    ],
    true,
  );
  route(17, [
    [310, 764],
    [337, 719],
    [349, 651],
    [404, 616],
    [514, 590],
    [547, 503],
    [533, 442],
  ]);
  route(10, [
    [286, 767],
    [285, 682],
    [280, 550],
    [327, 475],
    [533, 442],
    [642, 423],
    [694, 429],
  ]);
  route(18, [
    [873, 741],
    [1042, 855],
    [1174, 944],
  ]);
  route(8, [
    [861, 804],
    [897, 736],
    [995, 654],
    [1212, 681],
    [1346, 722],
  ]);
  route(
    9,
    [
      [558, 676],
      [647, 572],
      [684, 603],
      [753, 645],
      [798, 701],
      [763, 787],
      [681, 809],
      [558, 742],
    ],
    true,
  );
  route(
    7,
    [
      [986, 649],
      [1069, 667],
      [1246, 758],
      [1278, 807],
      [1198, 866],
      [1094, 798],
      [983, 723],
    ],
    true,
  );
  route(7, [
    [946, 462],
    [936, 494],
    [949, 537],
    [1137, 625],
    [1214, 681],
  ]);
  route(8, [
    [457, 693],
    [380, 719],
    [331, 742],
    [320, 759],
    [364, 786],
    [370, 809],
  ]);
  route(10, [
    [-72, 1780],
    [150, 1108],
    [220, 922],
    [205, 709],
    [140, 410],
    [158, 251],
    [354, 183],
    [767, 130],
    [1112, 154],
    [1518, 336],
    [1984, 408],
    [2291, 578],
  ]);
  route(9, [
    [489, 1841],
    [565, 1440],
    [611, 1044],
    [661, 894],
    [703, 838],
  ]);
  route(8, [
    [611, 1044],
    [807, 1095],
    [1115, 1182],
    [1360, 1124],
    [1623, 904],
    [1827, 850],
    [2292, 947],
  ]);
  route(7, [
    [611, 1044],
    [734, 950],
    [872, 1006],
    [973, 1010],
  ]);
  route(8, [
    [965, 1009],
    [946, 1044],
    [1020, 1144],
    [1115, 1182],
  ]);
  route(6, [
    [533, 914],
    [568, 958],
    [611, 1044],
  ]);
  route(6, [
    [1281, 586],
    [1308, 530],
    [1353, 477],
    [1518, 336],
  ]);
  route(6, [
    [598, 330],
    [622, 298],
    [603, 176],
  ]);
  route(6, [
    [201, 560],
    [161, 519],
    [140, 410],
  ]);
}

function paddockBuildings(env: TrainingEnvironment) {
  for (const {
    point: [x, z],
    size: [w, h, d],
    heading,
  } of paddock) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = -heading;
    env.group.add(group);
    env.box([w + 12, 0.01, d + 20], '#888b85', [0, -0.003, 0], group).castShadow = false;
    env.box([w, h - 1, d], '#b3b6b4', [0, (h - 1) / 2, 0], group);
    for (const side of [-1, 1]) {
      env.box(
        [w + 1, 0.21, d * 0.51],
        h === 7 ? '#79967c' : h === 9 ? '#aab5b6' : '#c7d0d3',
        [0, h - 0.49, side * d * 0.25],
        group,
      ).rotation.x = side * 0.068;
      env.box([w - 1, 1.65, 0.12], '#365361', [0, h - 2.5, side * (d / 2 + 0.03)], group);
    }
    for (let i = 6 - w / 2; i < w / 2; i += 10) {
      env.box([7.5, 3.4, 0.12], '#465058', [i, 1.7, d / 2 + 0.03], group);
      env.box([3, 0.58, 1.5], '#989d9b', [i, h - 0.02, 3.1], group);
    }
    env.batchStaticMeshes(group);
  }
}

function parking(env: TrainingEnvironment) {
  const random = randomSequence(458);
  const geometry = vehicleGeometry('sedan', false),
    material = vehicleMaterial(false);
  const colors = ['#e4e9ed', '#b9bdbf', '#34414b', '#d0d8df', '#b44430', '#476893', '#31383d'];
  for (const [x, z, heading, rows, cols] of [
    [306, 523, 1.47, 3, 24],
    [480, 509, -0.15, 5, 26],
    [327, 655, 1.49, 2, 39],
    [1008, 819, 0.6, 4, 46],
    [1185, 687, 0.5, 3, 32],
    [564, 971, -0.68, 5, 35],
    [739, 927, 0.6, 4, 45],
    [906, 1035, 0.6, 5, 42],
    [601, 285, -0.09, 4, 47],
    [1302, 544, 0.5, 4, 39],
    [1207, 1144, -0.24, 4, 34],
  ]) {
    const group = new THREE.Group();
    const [px, pz] = point(x, z);
    group.position.set(px, 0, pz);
    group.rotation.y = -heading;
    env.group.add(group);
    env.box([cols * 2.94 + 7, 0.01, rows * 8.8 + 4], '#757975', [0, -0.012, 0], group).castShadow =
      false;
    const cars = new THREE.InstancedMesh(geometry, material, rows * cols);
    const matrix = new THREE.Matrix4(),
      color = new THREE.Color();
    let i = 0;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        if (random() < 0.23) continue;
        const u = (col - (cols - 1) / 2) * 2.94,
          v = (row - (rows - 1) / 2) * 8.8;
        matrix
          .makeRotationY((row % 2) * Math.PI + random() * 0.1 - 0.05)
          .setPosition(u, 0, v + random() * 0.45);
        cars.setMatrixAt(i, matrix);
        cars.setColorAt(i++, color.set(colors[Math.floor(random() * colors.length)]));
      }
    cars.count = i;
    cars.userData.ownedMaterial = true;
    cars.castShadow = cars.receiveShadow = true;
    group.add(cars);
  }
}

export function silverstoneGrounds(env: TrainingEnvironment) {
  fields(env);
  roads(env);
  paddockBuildings(env);
  parking(env);
  // Keep the trees visible as collision obstacles even if the canopy texture fails.
  const forest = buildCampusTrees(
    env.map.trees!,
    env.group,
    (color) => env.material(campusTextures.bark ? color : '#695741'),
    { leaves: campusTextures.leaves },
  );
  forest.name = 'Silverstone woodland';
}
