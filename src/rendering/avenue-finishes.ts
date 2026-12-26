import * as THREE from 'three';
import { facadeCanvas, facadeTexture, roomLighting, shadeGlass } from './facade-lighting';
import { nightEmission } from './night-lighting';
import type { Vertex } from '../maps/building-geometry';
import { campusTextures, reflectCampus } from './campus-textures';

export const WINDOW_GRID = 8;
let windows: THREE.DataTexture | undefined;

// One repeat covers 64 apartments. Vary the glazing, curtain occupancy,
// blind height and cooling units independently of the structural grid.
export function apartmentWindows() {
  if (windows) return windows;
  const ctx = facadeCanvas(WINDOW_GRID * 128);
  const panes = ctx.panes;
  let seed = 43972;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  function rect(color: string, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < WINDOW_GRID ** 2; i++) {
    ctx.setTransform(1, 0, 0, 1, (i % WINDOW_GRID) * 128, Math.floor(i / WINDOW_GRID) * 128);
    panes.setTransform(ctx.getTransform());
    const wall = ctx.createLinearGradient(0, 0, 0, 128);
    wall.addColorStop(0, '#c3c2bf');
    wall.addColorStop(0.12, '#ebebea');
    wall.addColorStop(0.87, '#faf9f6');
    wall.addColorStop(1, '#e4e4e3');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 128, 128);
    rect('#888f90', 0, 125, 128, 2);
    rect('#b5b5b2', 14, 18, 99, 81);
    rect('#313736', 17, 19, 94, 77);
    const frame = random() > 0.38 ? '#96a2a2' : '#565858';
    const tint = 0.55 + random() * 0.5;
    for (const x of [20, 65]) {
      const glass = ctx.createLinearGradient(x, 20, x + 6, 94);
      glass.addColorStop(0, '#243e50');
      glass.addColorStop(0.35, '#4d7385');
      glass.addColorStop(1, '#233444');
      ctx.fillStyle = glass;
      ctx.fillRect(x, 22, 43, 72);
      panes.fillRect(x, 22, 43, 72);
      rect('rgba(0,6,13,' + (1 - tint) + ')', x, 22, 43, 72);
      if (random() < 0.58) {
        const w = 4 + random() * 27;
        const edge = x === 20 ? x : x + 43 - w;
        shadeGlass(ctx, edge, 24, w, 70);
        rect('#e8decd77', edge, 24, w, 70);
        for (let k = 0; k < w - 2; k += 4) rect('#faf5de47', edge + k, 24, 1.4, 70);
      }
      if (random() < 0.52) {
        const h = 6 + random() * 54;
        shadeGlass(ctx, x, 23, 43, h);
        rect('#f2eddd66', x, 23, 43, h);
        for (let y = 24; y < 22 + h; y += 3) rect('#2835396b', x, y, 43, 1);
      }
      rect('#111a2090', x, 22, 43, 7);
      rect('#101e2688', x, 29, 4, 65);
      panes.clearRect(x, 42, 43, 2);
      rect(frame, x, 42, 43, 2);
    }
    rect(frame, 63, 21, 2, 74);
    rect('#848684', 13, 97, 102, 4);
    rect('#41434267', 16, 101, 96, 3);
    if (random() < 0.63) {
      const left = random() < 0.76 ? 84 : 19;
      rect('#5e635d99', left - 3, 106, 29, 18);
      rect('#cbc9be', left, 104, 26, 16);
      for (let y = 106; y < 118; y += 2) rect('#525a5a', left + 2, y, 19, 1.1);
      rect('#817e7b', left + 22, 105, 2, 13);
    }
  }
  windows = facadeTexture(ctx);
  return windows;
}

export function towerMaterial() {
  const material = new THREE.MeshStandardMaterial({ map: apartmentWindows(), vertexColors: true });
  material.userData.streetFacade = true;
  nightEmission(material, '#ffffff', 1.05);
  material.customProgramCacheKey = () => 'campus-tower';
  // Positive U samples the apartments, -1 selects painted relief and
  // values from -2 downwards count the glass bays above the shopfronts.
  material.onBeforeCompile = (shader) => {
    roomLighting(shader);
    shader.uniforms.facadePaint = { value: campusTextures.plaster };
    shader.vertexShader =
      'varying vec2 finishUv;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        /* glsl */ `
      #include <uv_vertex>
      finishUv = abs(normal.y) > 0.9 ? position.xz/5. :
        vec2(dot(position.xz, vec2(-normal.z,normal.x)),position.y) / 6.;
    `,
      );
    shader.fragmentShader =
      'uniform sampler2D facadePaint; varying vec2 finishUv;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
        float glazing = 0.;
        totalEmissiveRadiance = vec3(0.);
        if (vMapUv.x < -1.5) {
          float pane = -vMapUv.x + .5;
          float height = mod(vMapUv.y, 2.);
          // Shade the slab above each window. Roller blinds sit behind
          // the glass so the street reflection continues over them.
          float seed = dot(vec2(floor(pane),floor(vMapUv.y*.5)),vec2(1.732,45.61));
          float blind = fract(sin(seed)*348.82);
          float valance = 1.-smoothstep(.18,.26,blind);
          float drop = 1.-valance*(.23 + .46*fract(seed));
          float slat = clamp(1.-fwidth(height)*26.,0.,1.)*sin(height*155.);
          diffuseColor.rgb *= mix(.59,1.24,height) * (.78+.36*fract(seed*.373));
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.32,.35,.34)*(.88+.12*slat),
            smoothstep(drop-.01,drop+.01,height));
          diffuseColor.rgb *= 1.-.41*smoothstep(.77,1.,height);
          glazing = .91;
          totalEmissiveRadiance = emissive * roomLight(vec2(pane, vMapUv.y * .5),
            .53 * (1. - smoothstep(drop-.03,drop+.01,height)));
        } else if(vMapUv.x < 0.0) {
          totalEmissiveRadiance = emissive * vColor.rgb * vMapUv.y;
          vec3 plaster = texture2D(facadePaint, finishUv).rgb * vec3(3.38,4.1,4.95);
          diffuseColor.rgb *= mix(vec3(0.96),plaster,0.32);
        } else {
          vec4 apartment = texture2D(map, vMapUv);
          diffuseColor.rgb *= apartment.rgb;
          totalEmissiveRadiance = emissive * roomLight(vMapUv * ${WINDOW_GRID}., apartment.a);
          glazing = 1.0 - smoothstep(0.05, 0.28, apartment.g);
        }
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(.84, .23, glazing);
      `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          /* glsl */ `
        #include <metalnessmap_fragment>
        metalnessFactor = glazing * .31;
      `,
        );
    reflectCampus(shader, 'street', 'glazing * .37');
  };
  return material;
}

export interface Frontage {
  corners: [Vertex, Vertex, Vertex, Vertex];
  tile: number;
  mirror: boolean;
  finish: 'shops' | 'retail' | 'venues' | 'billboards';
}

// Shopfronts and ad campaigns are each packed in a 2 by 2 atlas. An inset
// keeps the next print out of the filter footprint at grazing angles.
export function addFrontages(frontages: Frontage[], parent: THREE.Group) {
  for (const finish of ['shops', 'retail', 'venues', 'billboards'] as const) {
    const positions: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (const panel of frontages) {
      if (panel.finish !== finish) continue;
      const start = positions.length / 3;
      for (const p of panel.corners) positions.push(...p);
      const u = (panel.tile % 2) * 0.5 + 0.006,
        v = 0.506 - Math.floor(panel.tile / 2) * 0.5;
      // Crop a narrow end bay instead of compressing the whole shop.
      const [a, b, c] = panel.corners;
      const aspect = Math.hypot(a[0] - b[0], a[2] - b[2]) / (c[1] - b[1]);
      const span = finish === 'billboards' ? 0.488 : 0.488 * Math.min(1, aspect / 2);
      const left = u + (panel.mirror ? span : 0),
        right = u + (panel.mirror ? 0 : span);
      uv.push(left, v, right, v, right, v + 0.488, left, v + 0.488);
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    if (!indices.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const map = campusTextures[finish];
    const ads = finish === 'billboards';
    const material = new THREE.MeshStandardMaterial({
      map,
      roughness: ads ? 0.62 : 0.19,
      metalness: ads ? 0 : 0.18,
      emissiveMap: map,
    });
    if (ads) nightEmission(material, '#ffffff', 0.38, 0.26);
    else {
      nightEmission(material, '#fff1db', 0.55, 0.31);
      material.customProgramCacheKey = () => 'storefront-glass';
      material.onBeforeCompile = (shader) => reflectCampus(shader, 'street', '.26');
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = ads ? 'Katipunan billboards' : 'Storefront glazing and interiors';
    mesh.receiveShadow = mesh.userData.ownedMaterial = true;
    parent.add(mesh);
  }
}
