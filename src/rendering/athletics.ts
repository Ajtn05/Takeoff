import * as THREE from 'three';
import type { MapPoint } from '../flight/simulation';
import { pitchFrame } from '../maps/campus-fixtures';
import { campusTextures } from './campus-textures';
import { terrainSurface } from './terrain';
import type { TrainingEnvironment } from './training-environment';

// Use the same rotated, metre-scale frame as the goals, lamps and fencing.
// The paint is filtered in screen space. Separate thin ribbons of geometry
// disappear between pixels when the aircraft looks across the field.
export function buildAthletics(env: TrainingEnvironment, points: MapPoint[]) {
  const { at, length, oval } = pitchFrame(points);
  const [cx, cz] = at(0, 0);
  const [x, z] = at(1, 0);
  const width = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]);
  const geometry = terrainSurface(oval(44.7).slice(0, -1), env.map, 0.048);
  const material = new THREE.MeshLambertMaterial({ map: campusTextures.grass });
  material.customProgramCacheKey = () => 'moro-lorenzo';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fieldFrame = { value: new THREE.Vector4(cx, cz, x - cx, z - cz) };
    shader.uniforms.halfPitch = { value: new THREE.Vector2(width / 2, length / 2) };
    shader.vertexShader =
      'varying vec2 field; uniform vec4 fieldFrame;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        /* glsl */ `
        #include <uv_vertex>
        vec2 offsetXZ = position.xz - fieldFrame.xy;
        field = vec2(dot(offsetXZ,fieldFrame.zw), dot(offsetXZ,vec2(-fieldFrame.w,fieldFrame.z)));
      `,
      );
    shader.fragmentShader =
      /* glsl */ `
      varying vec2 field;
      uniform vec2 halfPitch;

      float stripe(float d, float width, float pixel) {
        pixel = max(.002,pixel);
        return clamp(.5 + (.5*width-abs(d))/pixel, 0., min(1.,width/pixel));
      }
      float goalArea(vec2 p, vec2 size, vec2 pixel) {
        return max(stripe(p.x-size.x,.125,pixel.x) * step(p.y,size.y),
                   stripe(p.y-size.y,.125,pixel.y) * step(p.x,size.x));
      }
    ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
      vec2 q = abs(field), px = fwidth(field);
      vec2 fromGoal = vec2(q.x,halfPitch.y-q.y);
      vec2 toCorner = halfPitch-q;
      float circle = length(field);
      float penalty = length(fromGoal-vec2(0.,11.));
      float bend = length(vec2(q.x,max(q.y-44.,0.)))-41.;
      float bendPx = fwidth(bend);
      float grain = texture2D(map,vMapUv*4.21).g;
      float grass = texture2D(map,vMapUv).g;
      float clumps = texture2D(map,vMapUv.yx*vec2(.137,-.137)).g;
      float mowing = smoothstep(-.09,.09,cos(field.y*3.14159/5.71));
      vec3 turf = vec3(.087,.195,.039)*(.39+2.65*grass+1.75*clumps)*(.887+.113*mowing);
      float border = min(toCorner.x,toCorner.y);
      float chalk = max(stripe(field.y,.125,px.y),stripe(circle-9.15,.125,fwidth(circle)));
      chalk = max(chalk,goalArea(fromGoal,vec2(20.16,16.5),px));
      chalk = max(chalk,goalArea(fromGoal,vec2(9.16,5.5),px));
      chalk = max(chalk,stripe(penalty-9.15,.125,fwidth(penalty))*step(16.5,fromGoal.y));
      chalk = max(chalk,stripe(length(toCorner)-1.,.125,fwidth(length(toCorner))));
      chalk = max(chalk,stripe(min(circle,penalty),.34,max(px.x,px.y)));
      chalk *= step(0.,border);
      chalk = max(chalk,max(stripe(toCorner.x,.13,px.x)*step(0.,toCorner.y),
                            stripe(toCorner.y,.13,px.y)*step(0.,toCorner.x)));
      vec3 surround = vec3(.145,.241,.072)*(.45+2.7*grass+1.3*clumps);
      vec3 finish = mix(surround,turf,smoothstep(-1.5,.0,border));
      // Six lanes, a finish stripe and staggered starts on the bends.
      float lane = bend/1.18;
      float track = 1.-smoothstep(3.57,3.65,abs(bend));
      float wear = .79+.16*smoothstep(-3.,2.,lane)+.045*cos(lane*6.283);
      vec3 rubber = vec3(.042,.163,.321)*wear*(.88+.95*grain);
      float white = stripe((lane-round(lane))*1.18,.085,bendPx);
      white = max(white,stripe(field.y-43.,.12,px.y)*step(0.,field.x));
      float start = field.y-43.+(floor(lane)+3.)*7.41;
      white = max(white,stripe(start,.091,px.y)*step(0.,field.x));
      finish = mix(finish,rubber,track);
      chalk = max(chalk,white*track);
      diffuseColor.rgb = mix(finish,vec3(.876,.868,.789),chalk*(.88+.24*grain));
    `,
      );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Moro Lorenzo field and oval';
  mesh.receiveShadow = mesh.userData.ownedMaterial = mesh.userData.ground = true;
  env.group.add(mesh);
}
