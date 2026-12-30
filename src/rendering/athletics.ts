import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import {
  FIELD_LIFT,
  MORO_LORENZO,
  SEAT_DEPTH,
  SEAT_RISE,
  SEAT_ROWS,
  TENNIS_CENTERS,
  TRACK,
  TRACK_EDGE,
  pitchFrame,
  stadiumLayout,
  tennisLayout,
  trackOutline,
} from '../maps/athletics';
import { facadeFrame, rectangle } from '../maps/building-geometry';
import type { CampusFeature } from '../maps/core';
import { lettering } from './campus-facades';
import { lawnMaterial } from './campus-surfaces';
import { campusTextures } from './campus-textures';
import { terrainSurface } from './terrain';
import type { TrainingEnvironment } from './training-environment';

// Keep markings in local metres while sampling grass and contact shadows
// in world space. Filter the paint across a pixel in either camera.
function surface(
  env: TrainingEnvironment,
  points: MapPoint[],
  frame: ReturnType<typeof facadeFrame>,
  name: string,
  key: string,
  paint: string,
  halfPitch?: THREE.Vector2,
) {
  const geometry = terrainSurface(points, env.map, FIELD_LIFT);
  const vertices = geometry.getAttribute('position');
  const field = new THREE.BufferAttribute(new Float32Array(vertices.count * 2), 2);
  for (let i = 0; i < vertices.count; i++)
    field.setXY(i, ...frame.local(vertices.getX(i), vertices.getZ(i)));
  geometry.setAttribute('localField', field);
  const material = new THREE.MeshLambertMaterial({ map: campusTextures.grass });
  material.userData.playingSurface = true;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    if (halfPitch) shader.uniforms.halfPitch = { value: halfPitch };
    shader.vertexShader =
      'attribute vec2 localField; varying vec2 field;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nfield = localField;',
      );
    shader.fragmentShader =
      /* glsl */ `
      varying vec2 field;
      uniform vec2 halfPitch;
      float stripe(float d, float width, float pixel) {
        pixel = max(.002,pixel);
        return clamp(.5 + (.5*width-abs(d))/pixel, 0., min(1.,width/pixel));
      }
      float boxLine(vec2 p, vec2 size, float line, vec2 pixel) {
        return max(stripe(p.x-size.x,line,pixel.x) * step(p.y,size.y),
                   stripe(p.y-size.y,line,pixel.y) * step(p.x,size.x));
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', paint);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = mesh.userData.ownedMaterial = mesh.userData.ground = true;
  env.group.add(mesh);
}

const pitchPaint = /* glsl */ `
  vec2 q = abs(field), px = fwidth(field);
  vec2 fromGoal = vec2(q.x,halfPitch.y-q.y);
  vec2 toCorner = halfPitch-q;
  float circle = length(field);
  float penalty = length(fromGoal-vec2(0.,11.));
  float grain = texture2D(map,vMapUv*4.21).g;
  float grass = texture2D(map,vMapUv).g;
  float clumps = texture2D(map,vMapUv.yx*vec2(.137,-.137)).g;
  float blotches = texture2D(soil,vMapUv*.17).r;
  float scuffs = texture2D(soil,vMapUv.yx*.56).r;
  float mottling = .62*blotches+.38*scuffs;
  float mowing = smoothstep(-.09,.09,cos(field.y*3.14159/5.71));
  vec3 turf = vec3(.113,.194,.042)*(.39+2.65*grass+1.75*clumps)*(.906+.094*mowing);
  // Concentrate broken turf around the goalmouths and centre spot.
  float traffic = max(1.-smoothstep(.4,1.,length(fromGoal/vec2(7.5,5.))),
                      .76-.6*smoothstep(.1,1.,circle/16.));
  float bare = smoothstep(.66,.99,.46*traffic + .77*mottling + .39*grass + .47*clumps + .39*grain);
  turf *= .78+.49*mottling;
  turf = mix(turf,vec3(.23,.207,.08)*(.67+2.*grass),.46*smoothstep(.4,.83,blotches));
  turf = mix(turf,vec3(.295,.22,.116)*(.51+2.6*grass),bare*.76);
  float border = min(toCorner.x,toCorner.y);
  float chalk = max(stripe(field.y,.119,px.y),stripe(circle-9.15,.119,fwidth(circle)));
  chalk = max(chalk,boxLine(fromGoal,vec2(20.16,16.5),.119,px));
  chalk = max(chalk,boxLine(fromGoal,vec2(9.16,5.5),.119,px));
  chalk = max(chalk,stripe(penalty-9.15,.119,fwidth(penalty))*step(16.5,fromGoal.y));
  chalk = max(chalk,stripe(length(toCorner)-1.,.119,fwidth(length(toCorner))));
  chalk = max(chalk,stripe(min(circle,penalty),.34,max(px.x,px.y)));
  chalk *= step(0.,border);
  chalk = max(chalk,boxLine(q,halfPitch,.12,px));
  vec3 surround = vec3(.121,.184,.053)*(.47+2.7*grass+1.3*clumps);
  vec3 finish = mix(surround,turf,smoothstep(-1.5,.0,border));
  chalk *= .53+.81*grain+.21*scuffs;
`;

const rubberTrack = /* glsl */ `
  const float radius = ${TRACK.radius};
  const float straight = ${TRACK.halfStraight};
  const float laneWidth = ${TRACK.laneWidth};
  vec2 oval = vec2(field.x, -field.y - ${TRACK.offset.toFixed(1)});
  vec2 radial = vec2(oval.x, max(abs(oval.y)-straight,0.));
  float bend = length(radial) - radius;
  float lane = bend / laneWidth;
  float bendPx = fwidth(bend);
  float edge = ${TRACK.lanes.toFixed(1)} * laneWidth - bend;
  float running = smoothstep(-.05,.04,bend);
  float rubber = max(running,smoothstep(halfPitch.y+3.,halfPitch.y+3.2,q.y));
  float faded = smoothstep(.48,.9,mottling+.12*smoothstep(25.,44.,field.x)+.13*grain);
  float wear = .73+.043*running*cos(lane*6.283)+.40*grain+.32*scuffs;
  vec3 blue = mix(vec3(.027,.116,.249),vec3(.163,.188,.183),faded)*wear;
  finish = mix(finish,blue,rubber);
  // Stagger starts along the actual bend. Lane one is measured at 30 cm,
  // the other seven at 20 cm from their respective inside lines.
  float arc = atan(max(.0001,-oval.y-straight), oval.x);
  float measure = floor(lane)*laneWidth+.2;
  float start = arc*(radius+measure) - 6.2831853*(measure-.3);
  float white = stripe((lane-round(lane))*laneWidth,.067,bendPx);
  white = max(white,stripe(oval.y+straight,.135,px.y)*step(0.,oval.x));
  white = max(white,stripe(start,.12,max(px.x,px.y))*step(.99,lane)*step(oval.y,-straight));
  white = max(white,stripe(oval.y-straight,.08,px.y)*step(0.,oval.x));
  float kerb = max(stripe(bend,.17,bendPx),stripe(edge,.16,bendPx));
  chalk = max(chalk,max(white*running*step(0.,edge)*(.59-.35*faded),kerb));
  finish = mix(finish,vec3(.16,.161,.146)*wear,smoothstep(-.01,.04,-edge));
`;

export function buildFootball(env: TrainingEnvironment, f: CampusFeature) {
  const { at, length, width } = pitchFrame(f.points);
  const frame = facadeFrame(at(-1, 0), at(1, 0));
  const stadium = f.id === MORO_LORENZO;
  const points = stadium
    ? trackOutline(f.points, TRACK_EDGE + 0.65)
    : rectangle(frame, 0, 0, width + 4, length + 5);
  const paint =
    pitchPaint +
    (stadium ? rubberTrack : '') +
    `
    diffuseColor.rgb = mix(finish,vec3(.862,.849,.747),chalk);
  `;
  surface(
    env,
    points,
    frame,
    stadium ? 'Moro Lorenzo field and oval' : f.name || 'High School football field',
    stadium ? 'moro-lorenzo' : 'football',
    paint,
    new THREE.Vector2(width / 2, length / 2),
  );
  if (stadium) stadiumDetail(env, f.points);
}

function stadiumDetail(env: TrainingEnvironment, points: MapPoint[]) {
  const { scoreboard, stands } = stadiumLayout(points);
  const base = env.map.ground(...points[0]);
  const steel = '#848883';
  const { at } = pitchFrame(points);
  const finish = facadeFrame(
    at(-1, TRACK.offset - TRACK.halfStraight),
    at(1, TRACK.offset - TRACK.halfStraight),
  );
  for (let i = 0; i < TRACK.lanes; i++) {
    const u = TRACK.radius + (i + 0.5) * TRACK.laneWidth;
    lettering(
      String(i + 1),
      0.86,
      1.7,
      finish.vertex(u, base + FIELD_LIFT + 0.009, -1.13),
      finish.yaw,
      (g, c, p) => env.mesh(g.rotateX(-Math.PI / 2), c, p),
      true,
    );
  }
  function panel(
    frame: ReturnType<typeof facadeFrame>,
    u: number,
    y: number,
    d: number,
    w: number,
    h: number,
    thick: number,
    color: string,
  ) {
    env.box([w, h, thick], color, frame.vertex(u, base + y, d)).rotation.y = frame.yaw;
  }
  const board = (u: number, y: number, d: number, w: number, h: number, t: number, color: string) =>
    panel(scoreboard, u, y, d, w, h, t, color);
  for (const u of [-1.45, 1.45]) {
    board(u, 1.3, 0, 0.24, 2.6, 0.24, steel);
    board(u, 0.14, 0, 0.46, 0.28, 0.46, '#aaa89e');
    board(u, 4.5, 0.2, 0.13, 3.95, 0.1, steel);
  }
  board(0, 4.5, 0, 5, 4, 0.38, '#1c2329');
  board(0, 6.37, -0.18, 5, 0.24, 0.07, '#d6dcdc');
  for (const u of [-1.6, 0, 1.6]) {
    board(u, 5.31, -0.2, 1.49, 0.8, 0.04, '#12191e');
    lettering(
      u === 0 ? 'TIME' : u < 0 ? 'HOME' : 'GUEST',
      1.27,
      0.33,
      scoreboard.vertex(u, base + 5.97, -0.22),
      scoreboard.yaw,
      (g, c, p) => env.mesh(g, c, p),
      true,
    );
  }
  for (let i = 0; i < 13; i++) board(0, 2.65 + i * 0.164, -0.2, 4.92, 0.043, 0.045, '#323a3c');
  for (const frame of stands) {
    for (let i = 0; i < SEAT_ROWS; i++) {
      const h = (i + 1) * SEAT_RISE;
      panel(frame, 0, h / 2, (i + 0.5) * SEAT_DEPTH, frame.span, h, SEAT_DEPTH, '#aaa89e');
      panel(frame, 0, h - 0.027, i * SEAT_DEPTH, frame.span, 0.055, 0.054, '#d2cdbf');
    }
    const top = SEAT_ROWS * SEAT_RISE,
      back = SEAT_ROWS * SEAT_DEPTH - 0.08;
    for (let i = -9; i <= 9; i += 2) panel(frame, i, top + 0.5, back, 0.056, 1, 0.056, steel);
    for (const h of [0.55, 0.98]) panel(frame, 0, top + h, back, frame.span, 0.05, 0.05, steel);
  }
}

// Retain the surveyed asymmetry of the grass oval. Interpolate between
// its 14 vertices, with a softer worn verge on either side of the path.
export function buildGrassTrack(env: TrainingEnvironment, points: MapPoint[]) {
  const course = new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
  );
  const positions: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const base = env.map.ground(...points[0]) + 0.036;
  const rows = [
    [-0.2, 0.04],
    [0.8, 0.44],
    [1.82, 0.72],
    [3.1, 0.55],
    [4.2, 0.42],
    [4.9, 0.04],
  ];
  for (let i = 0; i <= 128; i++) {
    const p = course.getPoint(i / 128),
      t = course.getTangent(i / 128);
    for (const [j, [r, worn]] of rows.entries()) {
      const x = p.x - t.z * r,
        z = p.z + t.x * r;
      const idx = positions.length / 3;
      positions.push(x, base, z);
      uv.push(x, z);
      colors.push(1 + worn * 1.47, 1 + worn * 0.08, 1 - worn * 0.21);
      if (i && j)
        indices.push(
          idx - rows.length - 1,
          idx,
          idx - 1,
          idx - rows.length - 1,
          idx - rows.length,
          idx,
        );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = lawnMaterial(false, true);
  material.vertexColors = true;
  const track = new THREE.Mesh(geometry, material);
  track.name = 'High School grass oval';
  track.receiveShadow = track.userData.ground = track.userData.ownedMaterial = true;
  env.group.add(track);
}

export function buildTennis(env: TrainingEnvironment, points: MapPoint[]) {
  const { frame, depth } = tennisLayout(points);
  const paint = /* glsl */ `
    vec2 p=abs(vec2(abs(field.x)-${TENNIS_CENTERS[1].toFixed(1)},field.y-${depth / 2}));
    vec2 px=fwidth(field);
    float key = max(p.x-5.485,p.y-11.885);
    float lines = boxLine(p, vec2(5.485,11.885),.065,px);
    lines=max(lines,boxLine(p,vec2(4.115,6.4),.055,px));
    lines=max(lines,stripe(p.x-4.115,.055,px.x)*step(p.y,11.885));
    lines=max(lines,stripe(p.x,.055,px.x)*max(step(p.y,6.4),step(11.75,p.y)*step(p.y,11.885)));
    vec3 acrylic=mix(vec3(.027,.115,.203),vec3(.043,.152,.094),smoothstep(-.02,.02,key));
    float fade=.11*smoothstep(7.,11.8,p.y)*exp(-.08*p.x*p.x);
    vec3 paint=mix(acrylic,vec3(.86,.86,.80),lines);
    diffuseColor.rgb=paint*(.77+.55*texture2D(map,vMapUv*2.51).g+.29*texture2D(soil,vMapUv*.28).r+fade);
  `;
  surface(
    env,
    rectangle(frame, 0, depth / 2, frame.span, depth),
    frame,
    'Loyola Schools tennis courts',
    'ls-tennis',
    paint,
  );
}
