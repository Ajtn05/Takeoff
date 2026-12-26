import * as THREE from 'three';

// Keep the glass mask in the unused alpha channel of the opaque wall atlas.
// Mipmaps then preserve the light from small windows in aerial views.
export function facadeCanvas(size: number) {
  function layer() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return canvas.getContext('2d')!;
  }
  return Object.assign(layer(), { panes: layer() });
}

export type FacadeContext = ReturnType<typeof facadeCanvas>;

// Fabric transmits a little indoor light. Keep overlapping curtains and
// blinds darker than either alone.
export function shadeGlass(ctx: FacadeContext, x: number, y: number, w: number, h: number) {
  ctx.panes.save();
  ctx.panes.globalCompositeOperation = 'destination-out';
  ctx.panes.globalAlpha = 0.8;
  ctx.panes.fillRect(x, y, w, h);
  ctx.panes.restore();
}

export function facadeTexture(ctx: FacadeContext) {
  const size = ctx.canvas.width;
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const mask = ctx.panes.getImageData(0, 0, size, size).data;
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = mask[i];
  const map = new THREE.DataTexture(new Uint8Array(rgba.buffer), size, size);
  map.flipY = true;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Batched walls have independent, flat normals. Their plane offset is constant
// across a face and distinguishes buildings sharing the same atlas coordinates.
export function roomLighting(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.vertexShader =
    'flat varying float wallId;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
    wallId = floor(dot(position, normal) * 4. + .5);`,
    );
  shader.fragmentShader =
    /* glsl */ `
    flat varying float wallId;
    vec3 roomLight(vec2 room, float transmission) {
      vec3 p = fract(vec3(floor(room), wallId) * vec3(.1031,.1030,.0973));
      p += dot(p, p.yzx + 33.33);
      vec2 pick = fract((p.xx + p.yz) * p.zy);
      float brightness = smoothstep(.43, .72, pick.x) * (.42 + .58 * pick.x);
      vec3 tint = mix(vec3(1.,.48,.18), vec3(.78,.89,1.), pow(pick.y, 3.));
      return tint * brightness * transmission;
    }
  ` + shader.fragmentShader;
}
