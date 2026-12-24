import * as THREE from 'three';
import type { Vertex } from '../maps/building-geometry';
import { reflectCampus } from './campus-textures';
import { vehicleMarkings } from './vehicle-details';

export const vehicles = {
  sedan: [1.82, 1.47, 4.55],
  suv: [1.91, 1.76, 4.78],
  van: [1.96, 2.14, 5.25],
  jeepney: [2.04, 2.32, 6.12],
} as const;
export type Vehicle = keyof typeof vehicles;

const paint = '#ffffff',
  glass = '#233947',
  chrome = '#b4c1c6',
  rubber = '#171a1e';
const running = '#ebfaff',
  brake = '#f32d1c',
  grille = '#252c31';

// Keep the whole vehicle in a single instanced draw. UV.x selects the
// body paint. Negative finish codes encode a hub, codes above 4 a decal.
export function vehicleMaterial(detail = true) {
  const material = detail
    ? new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        metalness: 0.29,
        roughness: 0.27,
      })
    : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.customProgramCacheKey = () =>
    detail ? 'campus-vehicle-close' : 'campus-vehicle-distant';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      /* glsl */ `
      #include <color_vertex>
      vColor.rgb = mix(color.rgb, vColor.rgb, uv.x);
    `,
    );
    if (!detail) {
      // Each distant wheel occupies only a few pixels. Keep the tyre and
      // alloy centre as one cutout on each side of the axle.
      shader.vertexShader =
        'varying vec2 trim;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          trim = uv;
        `,
        );
      shader.fragmentShader =
        'varying vec2 trim;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            /* glsl */ `
          #include <color_fragment>
          if (trim.y > 4.5) {
            vec2 p = 2. * (trim - vec2(.5, 5.5));
            float r2 = dot(p, p);
            if (r2 > 1.) discard;
            diffuseColor.rgb = vec3(r2 < .33 ? .18 : .009);
          }
        `,
          )
          .replace(
            '#include <emissivemap_fragment>',
            /* glsl */ `
          #include <emissivemap_fragment>
          if (trim.y > 2.5 && trim.y < 4.5) totalEmissiveRadiance = diffuseColor.rgb * .49;
        `,
          );
      reflectCampus(shader, 'street', 'abs(trim.y - 1.) < .5 ? .32 : 0.');
      return;
    }
    shader.uniforms.markings = { value: vehicleMarkings() };
    shader.vertexShader =
      'varying float finish; varying vec2 decal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      #include <begin_vertex>
      finish = uv.y;
      decal = vec2(uv.x * .5, uv.y - 5.);
      if (uv.y < 0.) {
        // The avenue runs north/south. Roll the spokes by distance along
        // the lane so pausing or switching cameras never jumps the wheel.
        float a = instanceMatrix[3].z * sign(instanceMatrix[2].z) / uv.x;
        float s = sin(a), c = cos(a);
        vec2 hub = vec2(uv.x, uv.y + 4.);
        vec2 p = mat2(c,-s,s,c) * (position.yz - hub) / uv.x;
        decal = vec2(.75,.5) + p.yx * vec2(.25,.5);
        finish = -1.;
        vColor.rgb = vec3(1.);
      } else if (uv.y > 7.5) {
        decal = vec2(uv.x, uv.y - 8.);
        finish = 8.;
        vColor.rgb = vec3(1.);
      } else if (uv.y > 4.5) {
        if (uv.y > 6.) {
          decal.y -= 1. + mod(floor(dot(instanceColor,vec3(16.,32.,47.))),3.) * .125;
        } else if (decal.y > .5 && instanceMatrix[2].z > 0.) {
          decal.y -= .125;
        }
        vColor.rgb = vec3(1.);
      }
    `,
      );
    shader.fragmentShader =
      'uniform sampler2D markings; varying float finish; varying vec2 decal;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
        #include <map_fragment>
        if (finish < 0. || finish > 4.5) diffuseColor.rgb = texture2D(markings, decal).rgb;
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
        #include <roughnessmap_fragment>
        if (finish > .5) roughnessFactor = finish < 1.5 ? .105 : .18;
        if (finish < 0.) roughnessFactor = .58;
      `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          /* glsl */ `
        #include <metalnessmap_fragment>
        if (finish > .5 && finish < 2.5) metalnessFactor = finish < 1.5 ? .46 : .78;
      `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
        #include <emissivemap_fragment>
        if (finish > 2.5 && finish < 4.5) totalEmissiveRadiance = diffuseColor.rgb * (finish < 3.5 ? .91 : .35);
        if (finish > 7.5) totalEmissiveRadiance = diffuseColor.rgb * .42;
      `,
        );
    reflectCampus(
      shader,
      'street',
      'finish < 0. ? 0. : (finish == 1. ? .29 : (finish == 2. ? .46 : .049))',
    );
  };
  return material;
}

// Local -Z is forward. The rings follow the same sill, windscreen, bonnet
// and roof profile at both levels of detail to keep transitions subtle.
export function vehicleGeometry(kind: Vehicle, detail: boolean) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const tint = new THREE.Color();
  function vertices(points: Vertex[], color: string, brightness = 1) {
    const start = positions.length / 3;
    tint.set(color).multiplyScalar(brightness);
    const finish =
      color === glass ? 1 : color === chrome ? 2 : color === running ? 3 : color === brake ? 4 : 0;
    for (const p of points) {
      positions.push(...p);
      colors.push(tint.r, tint.g, tint.b);
      uv.push(color === paint ? 1 : 0, finish);
    }
    return start;
  }
  function face(points: Vertex[], color: string, brightness = 1) {
    const start = vertices(points, color, brightness);
    for (let i = 2; i < points.length; i++) indices.push(start, start + i - 1, start + i);
  }
  function band(a: Vertex[], b: Vertex[], color: string, low = 1, high = 1) {
    const start = vertices(a, color, low),
      end = vertices(b, color, high);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(start + i, end + i, end + j, start + i, end + j, start + j);
    }
  }
  function label(corners: Vertex[], row: number) {
    const offset = uv.length;
    face(corners, paint);
    const top = (row === 4 ? 6 : 5) + 1 - row / 8 - 0.004;
    const bottom = top - 0.117;
    const right = row >= 4 ? 0.406 : 0.996;
    uv.splice(offset, 8, 0.004, bottom, right, bottom, right, top, 0.004, top);
  }
  function box(x0: number, x1: number, y: number, z: number, h: number, l: number, color: string) {
    const sheet = (t: number): Vertex[] => [
      [x0, t, z],
      [x1, t, z],
      [x1, t, z + l],
      [x0, t, z + l],
    ];
    const top = sheet(y + h);
    band(sheet(y), top, color, 0.48, 1);
    face(top, color);
  }
  function side(x: number, z: number, y: number, dz: number, dy: number, color: string) {
    face(
      [
        [x, y, z],
        [x, y, z + dz],
        [x, y + dy, z + dz],
        [x, y + dy, z],
      ],
      color,
    );
  }
  function ring(y: number, x: number, front: number, back: number, bevel: number): Vertex[] {
    if (!detail)
      return [
        [-x, y, front],
        [x, y, front],
        [x, y, back],
        [-x, y, back],
      ];
    const a = x - bevel,
      b = x - bevel * 0.29;
    const f = front + bevel * 0.29,
      r = back - bevel * 0.29;
    return [
      [-a, y, front],
      [a, y, front],
      [b, y, f],
      [x, y, front + bevel],
      [x, y, back - bevel],
      [b, y, r],
      [a, y, back],
      [-a, y, back],
      [-b, y, r],
      [-x, y, back - bevel],
      [-x, y, front + bevel],
      [-b, y, f],
    ];
  }
  const [width, height, length] = vehicles[kind];
  const w = width / 2,
    l = length / 2;
  const van = kind === 'van',
    jeep = kind === 'jeepney',
    sedan = kind === 'sedan';
  const radius = jeep ? 0.398 : sedan ? 0.319 : 0.363;
  const axles = [-l + 0.86, l - 0.925];
  const belt = sedan ? 0.875 : jeep ? 1.16 : van ? 1.06 : 1.02;
  const cut = van || jeep ? 0.146 : 0.235;
  const roofFront = van ? -l + 0.75 : jeep ? -l + 1.68 : -0.44;
  const roofRear = sedan ? l - 1.13 : l - 0.36;
  const sillFront = van ? -l + 0.16 : jeep ? -l + 1.4 : -1.18;
  const sillRear = sedan ? l - 0.43 : l - 0.095;
  const roofWidth = w - (van || jeep ? 0.09 : 0.17);
  const base = ring(0.15, w - 0.08, -l + 0.1, l - 0.085, cut);
  const bumper = ring(0.345, w, -l, l, cut);
  const waist = ring(belt - 0.11, w, -l + 0.028, l - 0.029, cut);
  const hood = ring(belt, w - 0.043, -l + 0.155, l - 0.105, cut);
  const sill = ring(belt + 0.048, w - 0.052, sillFront, sillRear, cut * 0.69);
  const eaves = ring(height - 0.104, roofWidth, roofFront, roofRear, cut * 0.7);
  const roof = ring(
    height - 0.017,
    roofWidth - 0.084,
    roofFront + 0.113,
    roofRear - 0.09,
    cut * 0.8,
  );
  if (detail && jeep) {
    // Short narrow bonnet, separate flared mudguards and a tall passenger
    // box behind the cab distinguish the traditional jeepney from a van.
    box(-0.78, 0.78, 0.22, -l + 0.13, 0.31, length - 0.24, rubber);
    box(-0.604, 0.604, 0.46, -l + 0.102, 0.64, 1.49, chrome);
    const cover = ring(1.08, 0.642, -l + 0.102, sillFront + 0.16, 0.115);
    const crown = ring(1.178, 0.582, -l + 0.14, sillFront + 0.17, 0.11);
    band(cover, crown, paint);
    face(crown, paint);
    const cab = ring(0.32, w - 0.086, sillFront - 0.025, l - 0.05, 0.1);
    band(cab, sill, chrome, 0.58, 1.02);
    band(sill, eaves, '#1a2630', 0.41, 0.61);
    for (const x of [-0.862, 0.025]) {
      const u = x + 0.837;
      face(
        [
          [x, belt + 0.048, sillFront - 0.02],
          [u, belt + 0.048, sillFront - 0.02],
          [u, height - 0.101, roofFront - 0.02],
          [x, height - 0.101, roofFront - 0.02],
        ],
        glass,
      );
      face(
        [
          [x + 0.27, belt + 0.061, sillFront - 0.031],
          [x + 0.32, belt + 0.061, sillFront - 0.031],
          [u - 0.05, belt + 0.235, sillFront + 0.018],
          [u - 0.07, belt + 0.248, sillFront + 0.023],
        ],
        rubber,
      );
    }
    const rim = ring(height - 0.14, w + 0.03, roofFront - 0.36, l + 0.019, 0.15);
    const canopy = ring(height - 0.034, w - 0.039, roofFront - 0.32, l - 0.03, 0.17);
    band(rim, canopy, paint);
    face(canopy, paint);
    box(-0.95, 0.95, height - 0.31, roofFront - 0.36, 0.18, 0.062, chrome);
    label(
      [
        [0.75, height - 0.304, roofFront - 0.37],
        [-0.75, height - 0.304, roofFront - 0.37],
        [-0.75, height - 0.094, roofFront - 0.37],
        [0.75, height - 0.094, roofFront - 0.37],
      ],
      0,
    );
    box(-1, 1, 0.295, -l - 0.104, 0.185, 0.228, chrome);
    for (const s of [-1, 1]) {
      const fender = (y: number, z: number): Vertex[] => [
        [s * 0.548, y, z],
        [s * 1.016, y, z],
        [s * 1.016, y - 0.07, z],
        [s * 0.548, y - 0.07, z],
      ];
      const p = fender(0.537, -l - 0.039),
        q = fender(0.945, -l + 0.396);
      const r = fender(0.945, -l + 1.221),
        t = fender(0.374, sillFront + 0.247);
      band(p, q, paint);
      band(q, r, paint);
      band(r, t, paint);
      face(p, chrome);
      box(s * 0.775, s * 1.035, 0.275, sillFront + 0.164, 0.076, 2.53, chrome);
      box(s * 0.869, s * 0.976, belt + 0.022, sillFront - 0.005, 0.992, 0.214, paint);
      box(s * 0.842, s * 0.947, belt + 0.02, roofRear - 0.047, 0.991, 0.326, paint);
      for (const y of [1.29, 1.414, 1.94])
        box(s * 0.956, s * 0.985, y, sillFront + 0.058, 0.037, 4.32, chrome);
      for (let i = 0; i < 8; i++)
        side(s * 0.612, -l + 0.29 + 0.075 * i, 0.799, 0.038, 0.199, grille);
    }
  } else if (detail) {
    band(base, bumper, rubber, 0.62, 1.45);
    band(bumper, waist, paint, 0.62, 1);
    band(waist, hood, paint, 0.78, 1.12);
    band(hood, sill, paint);
    band(sill, eaves, glass, 0.5, 1.78);
    band(eaves, roof, paint, 0.86, 1);
    const ridge = ring(height, roofWidth - 0.23, roofFront + 0.33, roofRear - 0.29, 0.114);
    band(roof, ridge, paint);
    face(ridge, paint);
  } else {
    band(base, bumper, rubber, 0.58, 1);
    band(bumper, hood, jeep ? chrome : paint, 0.64, 1);
    band(hood, sill, paint);
    band(sill, eaves, glass, 0.52, 1.6);
    band(eaves, roof, paint);
    face(roof, paint);
    end(-l - 0.006, -0.424, 0.34, 0.848, belt - 0.49, grille);
    end(l + 0.006, -0.218, 0.418, 0.436, 0.144, '#dfdfd9');
    for (const sign of [-1, 1]) {
      const x = sign * w;
      for (const z of axles) {
        const offset = uv.length;
        side(x + sign * 0.015, z - radius, 0, 2 * radius, 2 * radius, rubber);
        uv.splice(offset, 8, 0, 5, 1, 5, 1, 6, 0, 6);
      }
      // A painted rear pillar breaks up the wraparound glazing.
      const a = sign * (w - 0.037),
        b = sign * (roofWidth + 0.014);
      face(
        [
          [a, belt + 0.045, sillRear - 0.202],
          [a, belt + 0.045, sillRear],
          [b, height - 0.09, roofRear],
          [b, height - 0.09, roofRear - 0.15],
        ],
        paint,
      );
    }
  }
  function end(z: number, x: number, y: number, dx: number, dy: number, color: string) {
    face(
      [
        [x, y, z],
        [x + dx, y, z],
        [x + dx, y + dy, z],
        [x, y + dy, z],
      ],
      color,
    );
  }
  for (const sign of [-1, 1]) {
    const x = sign * (w * 0.58);
    if (!detail || !jeep) end(-l - 0.012, x - 0.171, belt - 0.302, 0.342, 0.112, running);
    end(l + 0.012, x - 0.165, belt - 0.293, 0.33, 0.123, brake);
  }
  if (detail) {
    const front = -l - 0.008,
      rear = l + 0.008;
    if (jeep) {
      box(-0.612, 0.612, 0.426, front + 0.036, 0.698, 0.13, paint);
      for (let k = -3; k <= 3; k++)
        end(front + 0.031, k * 0.084 - 0.022, 0.529, 0.044, 0.503, grille);
      // A rear boarding step and paired handrails flank the entrance.
      end(rear - 0.036, -0.388, 0.425, 0.776, 1.746, '#131a1e');
      box(-0.487, 0.487, 0.215, rear - 0.128, 0.082, 0.264, chrome);
      for (const s of [-1, 1]) {
        end(rear, s * 0.389 - 0.024, 0.421, 0.048, 1.72, chrome);
        end(rear, s * 0.441 - 0.073, 0.321, 0.146, 0.034, brake);
      }
    } else {
      const grilleWidth = van ? 0.61 : 0.46;
      end(front, -grilleWidth, 0.335, grilleWidth * 2, belt - 0.48, grille);
      for (let i = 0; i < 3; i++)
        end(
          front - 0.01,
          -grilleWidth + 0.035,
          belt - 0.23 - 0.077 * i,
          grilleWidth * 2 - 0.07,
          i === 0 ? 0.028 : 0.015,
          i === 0 ? chrome : '#4e5151',
        );
      end(front - 0.019, -0.06, belt - 0.297, 0.12, 0.067, chrome);
      end(rear, -0.44, belt - 0.196, 0.88, 0.042, chrome);
      end(rear, -0.044, belt - 0.155, 0.088, 0.055, chrome);
      end(rear, -0.279, 0.392, 0.558, 0.202, grille);
    }
    for (const dir of [-1, 1]) {
      const z = dir * (l + (jeep && dir < 0 ? 0.113 : 0.023));
      const x = jeep ? (dir > 0 ? 0.687 : -0.682) : 0;
      const y = jeep ? 0.328 : 0.411;
      const a = x - dir * 0.202,
        b = x + dir * 0.202;
      label(
        [
          [a, y, z],
          [b, y, z],
          [b, y + 0.127, z],
          [a, y + 0.127, z],
        ],
        jeep ? 7 : 4,
      );
    }
    if (!sedan && !jeep) {
      end(roofRear + 0.048, -0.25, height - 0.19, 0.5, 0.049, brake);
      const cap = height - 0.06;
      face(
        [
          [-roofWidth, cap, roofRear - 0.12],
          [roofWidth, cap, roofRear - 0.12],
          [roofWidth, cap - 0.02, roofRear + 0.115],
          [-roofWidth, cap - 0.02, roofRear + 0.115],
        ],
        paint,
      );
    }
    for (const sign of [-1, 1]) {
      const x = sign * w;
      const d = (v: number) => x + sign * v;
      const edge = sign * w * 0.58;
      if (jeep) {
        const lamp = (r: number, z: number): Vertex[] =>
          Array.from({ length: 20 }, (_, i) => {
            const a = (i * Math.PI) / 10;
            return [sign * 0.459 + r * Math.sin(a), 0.893 + r * Math.cos(a), front + z];
          });
        band(lamp(0.145, 0.038), lamp(0.149, -0.023), rubber);
        const lens = lamp(0.123, -0.046);
        band(lamp(0.15, -0.024), lens, chrome);
        const lensUV = uv.length;
        face(lens, running);
        lens.forEach(([x, y], i) => {
          uv[lensUV + i * 2] = (368 + (x - sign * 0.459) * 1024) / 1024;
          uv[lensUV + i * 2 + 1] = 8.25 + (y - 0.893) * 2;
        });
        end(front - 0.104, sign * 0.236 - 0.032, 0.313, 0.064, 0.149, grille);
      } else {
        end(front, edge - 0.198, belt - 0.326, 0.396, 0.155, grille);
        end(front - 0.009, edge - 0.16, belt - 0.274, 0.32, 0.046, '#fcfdff');
        end(front - 0.006, edge + 0.179 * sign - 0.021, belt - 0.285, 0.042, 0.076, '#eb9a28');
        end(front - 0.003, edge - 0.136, 0.323, 0.272, 0.071, rubber);
        end(front - 0.004, edge - 0.088, 0.332, 0.176, 0.019, running);
      }
      end(rear, edge - 0.19, belt - 0.335, 0.38, 0.194, '#851c18');
      end(rear + 0.007, edge - 0.133, belt - 0.263, 0.266, 0.031, '#ffdfae');
      end(rear + 0.003, edge - 0.127, 0.324, 0.254, 0.042, '#83151a');
      if (!jeep) side(d(0.002), -l + cut, 0.35, length - 2 * cut, 0.043, rubber);
      const divisions = jeep ? 4 : van ? 4 : 2;
      for (let j = 0; j <= divisions; j++) {
        const u = j / divisions,
          radius = j === divisions ? 0.09 : 0.046;
        const a = sillFront + 0.085 + (sillRear - sillFront - 0.17) * u;
        const b = roofFront + 0.085 + (roofRear - roofFront - 0.17) * u;
        const lower = d(-0.04),
          upper = sign * (roofWidth + 0.014);
        face(
          [
            [lower, belt + 0.036, a - radius],
            [lower, belt + 0.036, a + radius],
            [upper, height - 0.092, b + radius],
            [upper, height - 0.092, b - radius],
          ],
          j && j !== divisions && !jeep ? rubber : paint,
        );
        if (!jeep) side(d(0.003), a - 0.008, 0.395, 0.016, belt - 0.51, '#42454b');
      }
      side(
        d(-0.026),
        sillFront + 0.045,
        belt + 0.006,
        sillRear - sillFront - 0.09,
        0.03,
        jeep ? chrome : rubber,
      );
      if (jeep) {
        const a = 1.047 + 1.487 * sign,
          b = 1.047 - 1.487 * sign;
        const panel = d(-0.023);
        label(
          [
            [panel, 0.853, a],
            [panel, 0.853, b],
            [panel, 1.07, b],
            [panel, 1.07, a],
          ],
          2,
        );
        side(panel, -l + 1.46, 0.73, length - 1.7, 0.045, '#b71e1b');
        side(panel, -l + 1.46, 0.56, length - 1.7, 0.113, paint);

        if (sign < 0) {
          const spare = (dx: number, r: number): Vertex[] =>
            Array.from({ length: 16 }, (_, j) => {
              const a = (j * Math.PI) / 8;
              return [d(dx), 1.126 + Math.cos(a) * r, sillFront + 0.5 + Math.sin(a) * r];
            });
          band(spare(-0.062, 0.412), spare(0.125, 0.412), rubber);
          band(spare(0.125, 0.412), spare(0.168, 0.36), rubber);
          face(spare(0.168, 0.36), rubber);
          face(spare(0.173, 0.231), chrome);
          face(spare(0.179, 0.198), grille);
          face(spare(0.182, 0.082), chrome);
        }
      } else {
        for (const t of [0.401, 0.82])
          side(
            d(0.011),
            sillFront + (sillRear - sillFront) * t,
            belt - 0.192,
            0.165,
            0.038,
            chrome,
          );
      }
      // Door mirror and support, plus roof rails on the taller vehicles.
      const m = sillFront + (jeep ? 0.143 : 0.32);
      const mirrorBase = belt + (jeep ? 0.51 : 0);
      box(d(-0.095), d(0.092), mirrorBase + 0.079, m, 0.045, 0.073, rubber);
      box(d(0.043), d(0.21), mirrorBase + 0.112, m - 0.043, 0.102, 0.12, paint);
      end(m + 0.079, d(0.127) - 0.07, mirrorBase + 0.126, 0.14, 0.068, chrome);
      if (!sedan && !jeep)
        box(
          sign * (roofWidth - 0.146),
          sign * (roofWidth - 0.105),
          height - 0.04,
          roofFront + 0.21,
          0.091,
          roofRear - roofFront - 0.43,
          rubber,
        );
      for (const z of axles) {
        const circle = (offset: number, r: number, count = 20): Vertex[] =>
          Array.from({ length: count }, (_, i) => {
            const a = (i * 2 * Math.PI) / count;
            return [d(offset), radius + r * Math.sin(a), z + r * Math.cos(a)];
          });
        const tread = circle(-0.002, radius);
        const wall = circle(0.031, radius * 0.949);
        band(circle(-0.18, radius), tread, rubber);
        band(tread, wall, '#333539', 0.35, 1);
        const wheelUV = uv.length;
        face(wall, rubber);
        // The material rotates the wheel artwork around this hub without
        // spinning the tyre silhouette or the reflection of the sun.
        for (let j = wheelUV; j < uv.length; j += 2) {
          uv[j] = radius;
          uv[j + 1] = z - 4;
        }
        // A dark arch over the tyre cuts into the painted doors.
        const inner = circle(0.008, radius * 0.992, 16),
          outer = circle(0.005, radius * 1.146, 16);
        for (let i = 0; i < 8; i++) face([inner[i], outer[i], outer[i + 1], inner[i + 1]], rubber);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
