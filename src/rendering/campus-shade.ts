import * as THREE from 'three';
import type { TrainingMap } from '../maps/maps';
import type { MapPoint } from '../flight/simulation';

// Soft ambient occlusion baked once in plan view. Keep walls in red and
// tree cover in green, so removing the forest leaves no phantom shade.
function coverage(map: TrainingMap) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const ctx=canvas.getContext('2d')!;
  ctx.translate(1024,1024);
  ctx.fillStyle='#000';
  ctx.fillRect(-1024,-1024,2048,2048);
  ctx.globalCompositeOperation='lighter';
  ctx.lineJoin='round';

  function foundation(points: MapPoint[]) {
    if(Math.abs(points[0][0])>1100 || Math.abs(points[0][1])>1100)return;
    ctx.beginPath();
    for(const [x,z] of points)ctx.lineTo(x,z);
    ctx.closePath();
    for(const [width,amount] of [[19,0.052],[10,0.085],[5,0.12],[2.5,0.23],[1.2,0.28]]) {
      ctx.lineWidth=width;
      ctx.strokeStyle='rgba(255,0,0,'+amount+')';
      ctx.stroke();
    }
  }
  for (const f of map.data!.features) if(f.kind==='building')foundation(f.points);
  for(const b of map.surroundings!.buildings)
    if(!b.detail || b.min[1]<b.detail.base)foundation(b.footprint!);

  // Stamp a diffuse canopy shadow and a tighter one at the trunk.
  const stamp=document.createElement('canvas');
  stamp.width=stamp.height=64;
  const brush=stamp.getContext('2d')!;
  const gradient=brush.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#00ff00');
  gradient.addColorStop(0.24,'#00d000');
  gradient.addColorStop(0.70,'#003c00');
  gradient.addColorStop(1,'#000000');
  brush.fillStyle=gradient;
  brush.fillRect(0,0,64,64);
  for (const {x,z,height,setting,form} of map.trees!) {
    if (setting==='terrace'||Math.abs(x)>1024||Math.abs(z)>1024)continue;
    const r=height*(!setting?1.12:form==='mast'?0.44:0.66);
    ctx.globalAlpha=form==='palm'?0.23:0.53;
    ctx.drawImage(stamp,x-r,z-r,r*2,r*2);
    const contact=setting?2.05:3.1;
    ctx.globalAlpha=0.78;
    ctx.drawImage(stamp,x-contact,z-contact,contact*2,contact*2);
  }
  const mapTexture=new THREE.CanvasTexture(canvas);
  mapTexture.flipY=false;
  return mapTexture;
}

export function groundShade(map:TrainingMap, parent: THREE.Group, visible:boolean) {
  const texture=coverage(map);
  const trees={value:visible?1:0};
  const materials=new Map<THREE.Material,THREE.Material>();
  parent.traverse(object=>{
    if(!(object instanceof THREE.Mesh) || !object.userData.ground) return;
    const original=object.material as THREE.Material;
    let material=materials.get(original);
    if(!material) {
      // Some paint colours are also used on walls and other maps. Only
      // the ground batches should sample the plan-view texture.
      material=object.userData.ownedMaterial?original:original.clone();
      const compile=original.onBeforeCompile;
      const key=original.customProgramCacheKey();
      material.customProgramCacheKey=()=>key+':ground-shade';
      material.onBeforeCompile=(shader,renderer)=>{
        compile.call(original,shader,renderer);
        shader.uniforms.coverage={value:texture};
        shader.uniforms.treeCover=trees;
        shader.vertexShader='varying vec2 groundUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',/* glsl */`
          #include <begin_vertex>
          groundUv = position.xz/2048. + 0.5;
        `);
        shader.fragmentShader='varying vec2 groundUv; uniform sampler2D coverage; uniform float treeCover;\n'+
          shader.fragmentShader.replace('#include <color_fragment>',/* glsl */`
            #include <color_fragment>
            vec2 occ = texture2D(coverage, groundUv).rg;
            float boundary = max(abs(groundUv.x-.5), abs(groundUv.y-.5));
            float shade = min(.83, occ.r + treeCover * occ.g);
            diffuseColor.rgb *= 1. - shade * (1. - smoothstep(.455, .50, boundary));
          `);
      };
      materials.set(original,material);
    }
    object.material=material;
    object.userData.ownedMaterial=true;
  });
  return {texture,trees};
}
