import * as THREE from 'three';
import type { CampusFeature } from '../maps/core';
import { frontFrame } from '../maps/campus-architecture';
import {
  LANES,
  POOL_LIGHTS,
  POOL_LENGTH,
  POOL_SEATS,
  POOL_SPAN,
  TRUSSES,
  TRUSS_DEPTH,
  WATER,
  poolLayout,
  trussTop,
} from '../maps/swimming';
import { beam } from './architectural-detail';
import { reflectCampus } from './campus-textures';
import { nightEmission } from './night-lighting';
import { rippleTexture } from './river';
import type { TrainingEnvironment } from './training-environment';

// Distort the submerged T marks, keeping their ends fixed to the real
// lane spacing. The roofed pool picks up the roof lights and steelwork.
function poolWater(
  env: TrainingEnvironment,
  width: number,
  covered: boolean,
  ripples: THREE.Texture,
) {
  const material = new THREE.MeshStandardMaterial({ map: ripples, roughness: 0.2 });
  material.customProgramCacheKey = () => (covered ? 'pool-indoor' : 'pool-outdoor');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = env.animationTime;
    shader.uniforms.laneWidth = { value: width / LANES };
    shader.fragmentShader =
      'uniform float seconds, laneWidth;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
        vec2 metres = (vMapUv-.5)*vec2(${POOL_LENGTH}.,laneWidth*${LANES}.);
        vec2 rippleUv = metres*vec2(.19,.27);
        vec3 swell = texture2D(map,rippleUv + seconds*vec2(.034,-.025)).rgb;
        vec3 wake = texture2D(map,rippleUv.yx*1.61 + seconds*vec2(-.023,.046)).rgb;
        vec2 ripple = swell.rg + wake.gr - 1.;
        vec2 pool = metres + ripple*.22;
        float end = 12.5-abs(pool.x);
        float lane = abs(fract(pool.y/laneWidth)-.5)*laneWidth;
        float aa = clamp(.5*fwidth(pool.x)+.5*fwidth(pool.y),.012,.25);
        float stem = max(lane-.115,1.85-end);
        float crossbar = max(lane-.5,abs(end-1.95)-.1);
        float mark = 1.-smoothstep(-aa,aa,min(stem,crossbar));
        float edge = min(12.5-abs(metres.x),4.*laneWidth-abs(metres.y));
        float sun = pow(max(0.,1.-abs(swell.b+wake.b-1.)),8.);
        vec3 tiles = mix(vec3(.055,.373,.435),vec3(.004,.046,.096),mark);
        diffuseColor.rgb=tiles*(.87+.29*sun+.27*swell.b)*(.71+.29*smoothstep(0.,.7,edge));
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
        normal = normalize(mat3(viewMatrix)*vec3(.17*ripple.x,1.,.17*ripple.y));
      `,
        );
    if (covered) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 eye=normalize(vViewPosition);
        float sheen=pow(1.-saturate(dot(normal,eye)),3.);
        float glint=smoothstep(.37,.68,swell.b)*smoothstep(.43,.7,wake.b);
        outgoingLight += vec3(.047,.083,.09)*(.07+sheen+glint*.91);
        #include <opaque_fragment>
      `,
      );
    } else reflectCampus(shader, 'garden', '.21');
  };
  return material;
}

function roofDetail(env: TrainingEnvironment, f: CampusFeature, base: number) {
  const frame = frontFrame(f.points, 11);
  const point = (u: number, d: number, drop: number) =>
    frame.vertex(u, base + trussTop(d) - drop, d);
  const draw = env.mesh.bind(env);
  const steel = '#8a9fa4';
  const lamp = new THREE.MeshLambertMaterial({ color: '#f3f3eb' });
  nightEmission(lamp, '#f4fbff', 2);
  for (const [index, u] of TRUSSES.entries()) {
    // Twin sloping chords and alternating diagonals. Keep the lower
    // chord on the same V profile used by the collision test.
    for (let i = 0; i < 16; i++) {
      const a = (i * POOL_SPAN) / 16,
        b = ((i + 1) * POOL_SPAN) / 16;
      beam(
        draw,
        0,
        point(u, a, i % 2 ? 0.08 : TRUSS_DEPTH - 0.07),
        point(u, b, i % 2 ? TRUSS_DEPTH - 0.07 : 0.08),
        0.082,
        steel,
      );
    }
    for (const side of [0, POOL_SPAN]) {
      for (const drop of [0.08, TRUSS_DEPTH - 0.07])
        beam(draw, 0, point(u, side, drop), point(u, POOL_SPAN / 2, drop), 0.14, steel);
      if (index === 0 || index === TRUSSES.length - 1)
        beam(draw, 0, point(u, side, -0.025), point(u, POOL_SPAN / 2, -0.025), 0.28, '#a24442');
    }
  }
  for (const [u, d] of POOL_LIGHTS) {
    const center = point(u, d, 0.92);
    const light = env.box([0.34, 0.09, 1.25], '#ffffff', center);
    light.rotation.y = frame.yaw;
    light.material = lamp;
    light.castShadow = false;
    light.userData.ownedMaterial = true;
  }
  for (let i = 0; i <= 10; i++) {
    const d = (i * POOL_SPAN) / 10;
    beam(
      draw,
      0,
      point(-17, d, 0.04),
      point(17, d, 0.04),
      0.095,
      i === 0 || i === 10 ? '#a24442' : steel,
    );
  }
}

export function buildPools(env: TrainingEnvironment, features: CampusFeature[]) {
  const ripples = rippleTexture();
  for (const [index, f] of features.entries()) {
    const { frame, covered, width, lanes } = poolLayout(f);
    const base = env.map.ground(...f.points[0]);
    const box = (
      u: number,
      h: number,
      d: number,
      w: number,
      y: number,
      t: number,
      color: string,
    ) => {
      const obj = env.box([w, y, t], color, frame.vertex(u, base + h, d));
      obj.rotation.y = frame.yaw;
      obj.userData.ground = true;
    };
    const geo = new THREE.PlaneGeometry(POOL_LENGTH, width);
    geo
      .rotateX(-Math.PI / 2)
      .rotateY(frame.yaw)
      .translate(...frame.vertex(0, base + WATER, 0));
    const water = new THREE.Mesh(geo, poolWater(env, width, covered, ripples));
    water.name = f.name;
    water.receiveShadow = water.userData.ownedMaterial = water.userData.ground = true;
    water.userData.ownedTexture = index === 0; // Shared by the two water sheets.
    env.group.add(water);
    if (covered) {
      roofDetail(env, f, base);
      for (const { d, height } of POOL_SEATS) {
        box(0, height / 2, d, 24, height, 0.84, '#c9c2b1');
        box(0, height - 0.03, d - 0.41, 24, 0.056, 0.057, '#f2ede4');
      }
      box(0, 2.15, 16.43, 25.4, 4.3, 0.2, '#e9e6d9');
      box(0, 4.3, 16.43, 25.4, 0.12, 0.32, '#a24442');
      for (const u of [-11.2, -5.6, 0, 5.6, 11.2]) box(u, 3.33, 16.27, 0.3, 1.93, 0.28, '#dad7cb');
      for (const u of [-8.4, -2.8, 2.8, 8.4]) {
        box(u, 3.7, 16.3, 4.9, 0.72, 0.09, '#38494b');
        for (const h of [3.47, 3.69, 3.91]) box(u, h, 16.2, 4.9, 0.062, 0.23, '#92a3a4');
      }
      for (const d of lanes) {
        box(12.84, 0.49, d, 0.39, 0.62, 0.35, '#ebe8da');
        box(12.84, 0.81, d, 0.64, 0.1, 0.55, '#f2ede4');
        box(12.84, 0.868, d, 0.58, 0.016, 0.49, '#356288');
      }
    } else box(0, 0.063, 0, 25.96, 0.17, 19.1, '#c9c2b1');
    for (const s of [-1, 1]) {
      box(s * 12.63, 0.2, 0, 0.26, 0.08, width + 0.52, '#f2ede4');
      box(0, 0.2, s * (width / 2 + 0.13), 25, 0.08, 0.26, '#f2ede4');
      box(0, 0.173, s * (width / 2 + 0.4), 25, 0.036, 0.14, '#81999f');
    }
    for (let i = 1; i < LANES; i++) {
      const d = (i / LANES - 0.5) * width;
      for (let n = -12; n <= 12; n++) {
        const color =
          Math.abs(n) > 7 ? '#cc4b3f' : n % 2 ? '#f6f5e6' : i === 4 ? '#eac35a' : '#316fa2';
        box(n, WATER + 0.022, d, 0.987, 0.055, 0.076, color);
      }
    }
  }
}
