import * as THREE from 'three';
import { GESU_FRONT, STATUE_OFFSET } from '../maps/landmarks';
import { sacredHeart } from './sacred-heart';
import { type BuildingPart, type Vertex } from '../maps/landmarks';
import type { DrawMesh } from './campus-buildings';
import { beam, elevation, mix, triangleMesh } from './architectural-detail';

const white = '#f4f4ef',
  glass = '#365c70';

export function churchDetail(part: BuildingPart, base: number, draw: DrawMesh) {
  const line = (a: Vertex, b: Vertex, width: number, color = white) =>
    beam(draw, base, a, b, width, color);
  if (part.kind === 'cupola') {
    for (const [sill, end, peak] of part.roof.slice(0, 2)) {
      line(end, peak, 0.21);
      line(sill, peak, 0.18);
      for (let i = 1; i < 10; i++) line(mix(sill, end, i / 10), mix(peak, end, i / 10), 0.09);
      for (let i = 1; i < 4; i++) line(mix(sill, peak, i / 4), mix(end, peak, i / 4), 0.09);
    }
    return;
  }
  const edge = part.edge!;
  const { panel, span } = elevation(part.points[1], part.points[2], base, draw);
  const h = edge[1][1];
  panel(0, h / 2, span, h, 0, glass, 0.035);
  for (let j = 0; j <= 32; j++) panel(span * (j / 32 - 0.5), h / 2, 0.095, h, 0.12, white);
  for (const y of [0.16, 3.3, h - 0.14]) panel(0, y, span, 0.17, 0.21, white);
  // Recessed entrance doors and fanlights between the white concrete fins.
  for(let i=-3;i<3;i++) {
    const x=i*6+3;
    panel(x,1.57,4.69,3.12,0.08,'#313e40',0.118);
    for(const side of [-1,1]) {
      panel(x+side*1.14,1.56,2.17,2.89,0.08,glass,0.181);
      panel(x+side*0.18,1.18,0.055,0.7,0.11,'#dec595',0.27);
      panel(x+side*2.43,1.62,0.23,3.24,0.42,white,0.24);
    }
    panel(x,3.24,5.69,0.13,0.48,'#807d72',0.24);
    panel(x,2.93,4.56,0.118,0.12,'#9c9a8c',0.23);
    panel(x,1.1,4.29,0.076,0.12,'#c2c3ab',0.236);
  }
  // The entry skylight lies in the field-facing roof plane. Its ends
  // converge at precisely the same slope as the edges of the cutaway.
  const [, , sill] = part.roof[0];
  const skylight = (side: number, t: number) => mix(edge[side < 0 ? 1 : 2], sill, t);
  const glazing = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    draw(
      triangleMesh([
        [a, b, c],
        [c, b, d],
      ]),
      glass,
      [0, base + 0.055, 0],
    );
  };
  const strip = (t: number, u: number) => mix(skylight(-1, t), skylight(1, t), u);
  glazing(strip(0.02, 0), strip(0.02, 1), strip(0.14, 0), strip(0.14, 1));
  for (let i = 0; i <= 16; i++) line(strip(0.02, i / 16), strip(0.14, i / 16), 0.14);
  line(edge[1], edge[2], 0.38);
  // Weathered standing seams on the triangular front panels.
  for(let i=1;i<12;i++){
    const t=i/12;
    const a=mix(edge[0],sill,t), b=mix(edge[3],sill,t);
    // The wide section is flush with the canopy only above its opening.
    if (t>0.31) line(a,b,0.046,'#adafa7');
    const x=(i/12)*2-1;
    if(Math.abs(x)<0.08) continue;
    const start=skylight(x<0?-1:1,0.15);
    const e=mix(strip(0.15,0.5),start,Math.abs(x));
    line(e,sill,0.042,'#b4b6ae');
  }
  // Six banks of horizontal louvers in each sloping side wall. Both
  // sides meet the lower corners of the glazed lantern.
  const [, left, right] = part.roof[1];
  for (const [corner, end, high] of [
    [edge[0], edge[5], left],
    [edge[3], edge[4], right],
  ]) {
    line(corner, high, 0.14);
    const point = (t: number, s: number) => mix(mix(corner, end, t), high, s);
    for (let j = 0; j < 6; j++) {
      const start = 0.14 + j * 0.127,
        stop = start + 0.109;
      const bottom = j < 2 ? 0.17 : 0.3;
      glazing(point(start, bottom), point(stop, bottom), point(start, 0.76), point(stop, 0.76));
      for (let r = 0; r <= 13; r++) {
        const v = bottom + ((0.76 - bottom) * r) / 13;
        line(point(start, v), point(stop, v), 0.15);
      }
      if (j >= 2)
        glazing(point(start, 0.015), point(stop, 0.015), point(start, 0.185), point(stop, 0.185));
    }
  }
}

// The statue and two pairs of plaza lamps stand on the entrance axis.
// Keep a narrow approach open between the pedestal and the sloping fins.
export function churchPlaza(base:number,draw:DrawMesh,parent:THREE.Object3D) {
  const {yaw,vertex}=GESU_FRONT;
  const at=(x:number,y:number,z:number)=>vertex(x,base+y,-z);
  const block=(x:number,y:number,z:number,w:number,h:number,d:number,color:string)=>{
    const mesh=draw(new THREE.BoxGeometry(w,h,d),color,at(x,y,z));
    mesh.rotation.y=yaw;
    return mesh;
  };
  const stone='#6f695f',trim='#999589',dark='#383f43';
  const z=STATUE_OFFSET;
  block(0,.145,z,1.6,.2,1.6,stone);
  const pedestal=new THREE.CylinderGeometry(.56*Math.SQRT2,.73*Math.SQRT2,1.86,4,1,false,Math.PI/4);
  draw(pedestal,stone,at(0,1.16,z)).rotation.y=yaw;
  block(0,2.12,z,1.17,.13,1.17,trim);
  block(0,2.21,z,1.055,.085,1.055,stone);
  const figure=sacredHeart();
  figure.position.set(...at(0,2.24,z));
  figure.rotation.y=yaw;
  parent.add(figure);
  const face=z+.623;
  const shaft=block(0,1.17,z+.671,.197,1.84,.05,trim);
  shaft.rotation.order='YXZ';
  shaft.rotation.x=-0.091;
  block(0,1.62,face,.93,.144,.071,trim);
  const disc=(r:number,delta:number,color:string)=>{
    const plaque=new THREE.CylinderGeometry(r,r,.043,32).rotateX(Math.PI/2);
    draw(plaque,color,at(0,1.62,face+delta)).rotation.y=yaw;
  };
  disc(.321,.06,dark);
  disc(.295,.085,'#858375');
  for(let i=-5;i<=5;i++)block(0,1.62+i*.036,face+.11,.4-.006*i*i,.01,.01,'#56564e');
  // Dark stone paving with pale, radiating inlaid lines.
  block(0,.071,2.15,47.8,.012,13.42,'#888477');
  for(let i=-4;i<=4;i++) {
    const angle=i*Math.PI/8;
    const len=Math.min(17,5/Math.max(0.05, Math.abs(Math.cos(angle))));
    const inlay=block(0,.082,z-1.73,.12,.012,len*2,'#c5bca5');
    inlay.rotation.y+=angle;
  }
  for(const s of [-1,1]) {
    for(const d of [0.65,7.35]){
      const x=s*(d>1?12:18);
      block(x,.29,d,.36,.44,.36,stone);
      block(x,1.81,d,.205,3.22,.195,dark);
      block(x,2.45,d+.104,.118,1.72,.025,'#e1d9be');
      block(x,3.43,d,.24,.099,.22,dark);
    }
  }
}
