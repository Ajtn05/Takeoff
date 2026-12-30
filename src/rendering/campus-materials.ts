import * as THREE from 'three';
import {
  campusSurface,
  roofFinish,
  scannedMaterial,
  SOLAR,
  weatheredRoof,
} from './campus-surfaces';
import { residenceMaterial } from './residence-materials';
import { facadeCanvas, facadeTexture, roomLighting } from './facade-lighting';
import { nightEmission } from './night-lighting';
import { campusTextures, reflectCampus } from './campus-textures';

export const CLASSROOM = '#557079';
const foliageColors = new Set(['#325c36', '#416f3a', '#578341']);
let sharedFoliageTexture: THREE.CanvasTexture | undefined;

function foliageTexture(): THREE.CanvasTexture {
  if (sharedFoliageTexture) return sharedFoliageTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c4c4c4';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = ((((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1) * 256;
    const y = ((((Math.sin(i * 311.7) * 19341.31) % 1) + 1) % 1) * 256;
    const tone = 134 + (i % 121);
    ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + (i % 7), 1 + (i % 4), i * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.repeat.set(3, 2);
  sharedFoliageTexture = texture;
  return texture;
}

export function campusMaterial(
  color: string,
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  if (color === CLASSROOM) return classroomGlass();
  const residence = residenceMaterial(color);
  if (residence) return residence;
  const scan = scannedMaterial(color);
  if (scan) return scan;
  const map = campusSurface(color);
  if (map && color !== SOLAR) {
    const finish = new THREE.MeshLambertMaterial({ color: weatheredRoof[color] ?? color, map });
    if (roofFinish(map)) {
      finish.customProgramCacheKey = () => 'standing-seam-roof';
      finish.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
          #include <map_fragment>
          // The second, larger scale carries uneven sun bleaching from
          // one sheet to the next without repeating the fastener pattern.
          float bleach=texture2D(map,vMapUv*vec2(.319,.082)+.354).r;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.458,.345),.12*smoothstep(.56,.94,bleach));
        `,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
          #include <normal_fragment_maps>
          // Corrugations run downhill. Filter the narrow ridges down to
          // the scanned tint as soon as they fall below a pixel.
          vec2 uvX=dFdx(vMapUv),uvY=dFdy(vMapUv);
          vec3 ribDir=dFdy(vViewPosition)*uvX.y-dFdx(vViewPosition)*uvY.y;
          ribDir*=sign(uvX.x*uvY.y-uvY.x*uvX.y)*inversesqrt(max(1.e-20,dot(ribDir,ribDir)));
          float ribs=vMapUv.x*32.;
          float roll=sin(6.283185*ribs)*(1.-smoothstep(.08,.45,fwidth(ribs)));
          normal=normalize(normal+.24*roll*ribDir);
        `,
          );
      };
    }
    return finish;
  }
  const glass = ['#486873', '#365c70', '#284859', '#243e4d', SOLAR].includes(color);
  // Reserve specular environment lookups for glazing and solar panels.
  const material = glass
    ? new THREE.MeshStandardMaterial({
        color: color === SOLAR ? '#ffffff' : color,
        map: map ?? null,
        roughness: 0.28,
        metalness: 0.24,
      })
    : new THREE.MeshLambertMaterial({ color });
  if (glass) {
    // A little light through the pane in addition to sky reflections.
    material.emissive.set(color);
    material.emissiveIntensity = color === SOLAR ? 0.09 : 0.18;
    // The Church of the Gesù has a continuous glazed lantern and fanlights.
    if (color === '#365c70') nightEmission(material, '#ffcf87', 0.36);
    material.customProgramCacheKey = () => 'campus-glass';
    material.onBeforeCompile = (shader) => reflectCampus(shader, 'garden', '.32');
  }
  const foliage = foliageColors.has(color);
  const vents = color === '#869093';
  if (!foliage && !vents) return material;
  if (foliage) {
    material.emissive.set(color);
    material.emissiveIntensity = 0.16;
    material.map = foliageTexture();
    return material;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#ffffff';
  for (let j = 0; j < 10; j++) ctx.fillRect(4 + j * 23, 12, 16, 232);
  material.alphaTest = 0.26;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.7, 1);
  texture.anisotropy = 4;
  material.map = texture;
  return material;
}

// Four paired casements share one room. Store a glass mask with the
// aluminium frame so even the distant mip levels retain dark mullions.
function classroomGlass() {
  const ctx = facadeCanvas(256);
  ctx.fillStyle = '#303937';
  ctx.fillRect(0, 0, 256, 256);
  for (const x of [4, 132]) {
    for (const [y, h] of [
      [5, 51],
      [63, 189],
    ]) {
      ctx.fillStyle = '#b9bbb1';
      ctx.fillRect(x - 2, y, 122, h + 2);
      ctx.fillStyle = '#374f57';
      ctx.fillRect(x, y, 120, h);
      ctx.panes.fillStyle = '#fff';
      ctx.panes.fillRect(x, y, 120, h);
    }
  }
  const material = new THREE.MeshStandardMaterial({ map: facadeTexture(ctx), roughness: 0.34 });
  nightEmission(material, '#fff2df', 1.45);
  material.customProgramCacheKey = () => 'campus-classroom';
  material.onBeforeCompile = (shader) => {
    roomLighting(shader);
    shader.uniforms.rooms = { value: campusTextures.academic };
    shader.fragmentShader =
      'uniform sampler2D rooms;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        // Trace the eye ray to the first wall, floor or ceiling inside
        // the window. Reproject that hit into the room's frontal photo.
        vec3 view = transformDirectionByInverseViewMatrix(normalize(vViewPosition), viewMatrix);
        vec3 front = transformDirectionByInverseViewMatrix(normal, viewMatrix);
        vec3 right = vec3(front.z, 0., -front.x);
        vec3 ray = vec3(-1.65 * dot(view,right), -3.3 * view.y, max(.001, dot(view,front)));
        vec2 room = vMapUv * vec2(.25, 1.);
        vec2 pane = fract(room);
        vec2 start = 2. * pane - 1.;
        vec2 travel = (1. - sign(ray.xy) * start) / max(abs(ray.xy), vec2(.0001));
        float t = min(min(travel.x,travel.y), 1. / ray.z);
        vec2 hit = .5 + .49 * (start + ray.xy * t) / (1. + .68 * t * ray.z);

        // Integer UV offsets identify each room even after batching.
        vec3 seed = fract(vec3(floor(room), wallId) * vec3(.143, .173, .037));
        seed += dot(seed, seed.zyx + 19.19);
        vec3 pick = fract((seed.xxy + seed.yzz) * seed.zyx);
        vec2 tile = floor(pick.xy * 2.);
        vec2 atlas = .5 * (tile + hit);
        vec3 inside = textureGrad(rooms, atlas, .5*dFdx(room), .5*dFdy(room)).rgb;
        // At glancing angles the glass reflects more of the garden and
        // only a sliver of the photographed side wall is visible.
        float through = smoothstep(.37,.91,ray.z);
        inside = mix(vec3(.09,.1,.095),inside,through);
        // Projecting reveals and partly drawn, ribbed roller blinds.
        float blind = smoothstep(.25, .94, pick.z) * .82;
        float shade = smoothstep(.98, 1., pane.y + blind);
        float rib = cos(365.*pane.y) * (1.-smoothstep(.003,.024,fwidth(room.y)));
        inside = mix(inside, vec3(.32,.316,.285) * (.75+.23*pick.x+.07*rib), shade);
        vec2 edges = min(pane, 1.-pane);
        float reveal = smoothstep(0.,.115,min(edges.x*2.,edges.y));
        float glass = diffuseColor.a;
        vec3 daylight = vec3(.014,.026,.036) + vec3(.46,.54,.58)*inside;
        diffuseColor.rgb = mix(diffuseColor.rgb, daylight*(.48+.52*reveal),glass);
        totalEmissiveRadiance = emissive * roomLight(room, glass) *
          (.48+.52*reveal) * (inside * 1.95 + .055) * (1.-.68*shade);
      `,
      );
    reflectCampus(shader, 'garden', 'glass * (.58 - .22 * through - .16 * shade)');
  };
  return material;
}
