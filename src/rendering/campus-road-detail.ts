import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import type { CampusFeature } from '../maps/core';
import { campusRoadWidth, type RoadSpan } from '../maps/campus-roads';
import { MASTERSON_NORTHBOUND, MASTERSON_TWO_WAY, MASTERSON_JUNCTION } from '../maps/masterson';
import { strip } from '../maps/streets';
import { campusTextures } from './campus-textures';

export const asphalt = '#656966',
  paint = '#e4e0cb';
export type Junctions = Map<
  string,
  { point: MapPoint; width: number; count: number; walk: number }
>;
export type Pave = (points: MapPoint[], color: string, lift: number, thickness?: number) => void;
export interface PavingBatch {
  color: string;
  positions: number[];
  uv: number[];
  lanes?: number[];
}

// Recover the metre coordinates of a clipped road vertex from the centreline.
// The first and last cross-sections are mitered, so the two edges can have
// different lengths. Carry the joint pattern continuously through the bend.
export function roadCoordinates(
  road: CampusFeature,
  span: RoadSpan,
  distance: number,
  { positions, uv, lanes }: PavingBatch,
  start: number,
) {
  const width = campusRoadWidth(road);
  const [a, b, c, d] = span;
  const x = (a[0] + d[0]) / 2,
    z = (a[1] + d[1]) / 2;
  const dx = (b[0] + c[0]) / 2 - x,
    dz = (b[1] + c[1]) / 2 - z;
  const length = Math.hypot(dx, dz);
  if (!length) return 0;
  const tx = dx / length,
    tz = dz / length;
  const inset = (p: MapPoint, q: MapPoint) => ((q[0] - p[0]) * tx + (q[1] - p[1]) * tz) / width;
  const left = inset(a, d),
    right = inset(b, c);
  const cycle = road.cycleLane ? 1.35 : 0;
  const offset = road.oneway ? 0 : cycle;
  // Centre one or two full slab widths across a typical sidewalk.
  const scale = road.surface?.startsWith('brick')
    ? 1
    : (Math.max(1, Math.round(width / 2)) * 2) / width;
  for (let i = start; i < positions.length; i += 3) {
    const u = positions[i] - x,
      v = positions[i + 2] - z;
    const across = v * tx - u * tz;
    if (lanes) {
      // Keep the scan in world coordinates even when the road bends.
      const index = (i / 3) * 4;
      lanes[index] = across + width / 2;
      lanes[index + 1] = width;
      lanes[index + 2] = offset;
      lanes[index + 3] = cycle;
    } else {
      const localLength = length + across * (right - left);
      const t = localLength > 0.001 ? (u * tx + v * tz - across * left) / localLength : 0;
      const index = (i / 3) * 2;
      uv[index] = (across + width / 2) * scale;
      uv[index + 1] = distance + t * length;
    }
  }
  return length;
}

export function campusAsphalt() {
  const material = new THREE.MeshLambertMaterial({
    map: campusTextures.asphalt ?? null,
    color: '#666868',
  });
  if (!material.map) return material;
  material.customProgramCacheKey = () => 'campus-drives';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec4 lane; varying vec4 roadSection;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nroadSection=lane;',
      );
    shader.fragmentShader =
      'varying vec4 roadSection;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      vec3 aggregate = texture2D(map, vMapUv).rgb;
      // A second grain scale restores close-up aggregate below the aerial scan.
      float grit=texture2D(map, vMapUv.yx*8.65).r;
      float scaleWear=texture2D(map, vMapUv.yx*.216).g;
      diffuseColor.rgb *= vec3(1.06,1.015,.94)*(.72+grit*1.73+.77*scaleWear);
      float repair = texture2D(map, mat2(.41,.27,-.27,.41) * vMapUv).g;
      float stone = dot(aggregate, vec3(.3,.5,.2));
      diffuseColor.rgb *= (.27 + stone * 4. + repair * 1.35);
      if(roadSection.y > 0.){
        float span = roadSection.y - roadSection.z - roadSection.w;
        float carriage = roadSection.x - roadSection.z;
        float shoulder = min(carriage,span-carriage);
        float width = span > 4.95 ? span * .5 : span;
        float wheel = abs(mod(carriage + (repair-.13)*.65, width) - .5*width);
        float tread = 1. - smoothstep(.035,.42,abs(wheel-.77));
        float edge = min(roadSection.x,roadSection.y-roadSection.x);
        // Dust settles in the gutter, rubber darkens pairs of wheel tracks.
        diffuseColor.rgb *= 1. - (.08 + repair*.68)*tread*step(0.,shoulder)
          - .26*(1. - smoothstep(.04,.39,edge));
        float bike = 1. - smoothstep(-.1,.005,shoulder);
        diffuseColor.rgb *= mix(vec3(1.),vec3(.99,1.08,1.01),bike);
        // Patch edges and tar seams break up long uniform stretches.
        vec2 metres=vMapUv*25.;
        vec2 joint=abs(fract(metres*vec2(.117,.153)+vec2(repair,stone)*.13+.5)-.5);
        float cut=1.-smoothstep(.0007,.003+fwidth(metres.y)*.05,min(joint.x,joint.y));
        diffuseColor.rgb*=1.-cut*.45*smoothstep(.07,.19,scaleWear)*(1.-smoothstep(.025,.14,fwidth(metres.y)));
        float debris=1.-smoothstep(.07,.72,edge);
        float dry=smoothstep(.19,.31,grit+stone*.31);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,.204,.075),dry*debris*.76);
      }
      `,
      );
  };
  return material;
}

// Slab joints, broad stained patches and fine aggregate stay at independent
// scales. Filter the cuts so they soften as the aircraft gains height.
export function parkingConcrete() {
  const material = new THREE.MeshLambertMaterial({
    map: campusTextures.concrete ?? null,
    color: '#8e8d84',
  });
  if (!material.map) return material;
  material.customProgramCacheKey = () => 'campus-carpark';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
        vec2 panel = vMapUv * vec2(.88,.82);
        vec2 cut = abs(fract(panel+.5)-.5);
        vec2 aa = max(fwidth(panel),vec2(.001));
        vec2 groove = 1. - smoothstep(vec2(.001),.003+aa,cut);
        groove *= min(vec2(1.),.008/aa);
        float grain = texture2D(map,vMapUv).g;
        float stain = texture2D(map,vMapUv.yx * vec2(.16,-.18)).g;
        diffuseColor.rgb *= .42 + 2.1*grain + 1.32*stain;
        diffuseColor.rgb *= 1. - .56 * max(groove.x,groove.y);
      `,
    );
  };
  return material;
}

// Fill gaps at shared nodes without drawing kerbs across driveways, zebra
// crossings or footpaths. Use distances along the centreline for the paint.
export function loopDetail(f: CampusFeature, spans: RoadSpan[], junctions: Junctions, pave: Pave) {
  const width = campusRoadWidth(f);
  const motor = width - (f.oneway ? 1.35 : 2.7);
  const gap = (i: number) => {
    const join = junctions.get(f.points[i].join(','))!;
    return Math.max(
      f.crossings?.includes(i) ? 2 : 0,
      join.count > 1 ? join.width / 2 + 0.55 : 0,
      join.walk ? join.walk / 2 + 0.25 : 0,
    );
  };
  let distance = 0;
  for (const [i, span] of spans.entries()) {
    const [a, b] = [f.points[i], f.points[i + 1]];
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    const start = gap(i),
      end = length - gap(i + 1);
    if (end > start) {
      for (const side of [0, 1]) {
        const kerb = side ? 1 : -0.18 / width;
        pave(
          strip(span, kerb, kerb + 0.18 / width, start / length, end / length),
          '#b6b1a2',
          0.014,
          0.13,
        );
      }
      const divider = f.oneway ? motor * 0.5 : width * 0.5;
      for (let s = -(distance % 8); s < end; s += 8) {
        const from = Math.max(s, start),
          to = Math.min(s + 2.65, end);
        if (to > from)
          pave(
            strip(
              span,
              (divider - 0.055) / width,
              (divider + 0.055) / width,
              from / length,
              to / length,
            ),
            paint,
            0.076,
          );
      }
      // The yellow dashes along Masterson mark the bike lanes.
      if ([MASTERSON_NORTHBOUND, MASTERSON_TWO_WAY, MASTERSON_JUNCTION].includes(f.id)) {
        for (const side of f.oneway ? [1] : [-1, 1]) {
          const center = side === 1 ? 1 - 1.35 / width : 1.35 / width;
          for (let d = -(distance % 3.65); d < end; d += 3.65) {
            const lo = Math.max(start, d),
              hi = Math.min(end, d + 1.17);
            if (hi > lo)
              pave(
                strip(
                  span,
                  center - 0.057 / width,
                  center + 0.057 / width,
                  lo / length,
                  hi / length,
                ),
                '#d4ac50',
                0.077,
              );
          }
        }
      }
      // Direction markers sit in the driving lanes, clear of the cycle strip.
      for (let s = 27 - (distance % 62); s < end - 3; s += 62) {
        if (s < start + 3) continue;
        for (const lane of [0, 1]) {
          const sign = f.oneway || lane ? 1 : -1;
          const center = divider + ((lane - 0.5) * motor) / 2 - width / 2;
          const at = (along: number, across: number): MapPoint => [
            a[0] + ((s + sign * along) * dx - (center + across) * dz) / length,
            a[1] + ((s + sign * along) * dz + (center + across) * dx) / length,
          ];
          pave(
            [
              at(1.7, 0),
              at(0.16, -0.55),
              at(0.48, -0.12),
              at(-1.7, -0.12),
              at(-1.7, 0.12),
              at(0.48, 0.12),
              at(0.16, 0.55),
            ],
            paint,
            0.076,
          );
        }
      }
    }
    distance += length;
  }
}
