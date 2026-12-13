import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vertex } from '../maps/building-geometry';

// Original stone study of the Sacred Heart for the Gesù forecourt. Work
// in metres, facing local +Z. All the sculpted details share one draw.
export function sacredHeart() {
  const stone='#dedad0', recess='#a6a294', raised='#eee9df', hair='#bbb7ab';
  const pieces:THREE.BufferGeometry[]=[];
  const tint=new THREE.Color();
  const tau=2*Math.PI;
  function piece(g:THREE.BufferGeometry,color:string) {
    const position=g.getAttribute('position');
    const colors = new Float32Array(position.count*3);
    tint.set(color);
    for(let i=0;i<position.count;i++) {
      const v=0.97+0.025*Math.sin(135*position.getX(i)+61*position.getY(i));
      colors.set([v*tint.r,v*tint.g,v*tint.b],i*3);
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    pieces.push(g);
  }
  function form(at:Vertex,scale:Vertex,color=stone,tilt=0,roll=0) {
    const g=new THREE.SphereGeometry(1,12,9);
    g.scale(...scale).rotateX(tilt).rotateZ(roll).translate(...at);
    piece(g,color);
  }
  function line(points:Vertex[],r:number,color=stone) {
    const spline = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    piece(new THREE.TubeGeometry(spline,points.length*3,r,6), color);
  }
  // Profiles are [height, half-width, half-depth, forward offset].
  function drapery(profile:number[][],color:string,folds:number,depth:number) {
    const cloth=new ParametricGeometry((u,v,p)=>{
      const a=u*tau;
      const t=v*(profile.length-1);
      const j=Math.min(Math.floor(t),profile.length-2);
      const sample=(i:number)=>THREE.MathUtils.lerp(profile[j][i],profile[j+1][i],t-j);
      const y=sample(0),turn=a+0.12*Math.sin(4*v+1.8*a)+0.44*v;
      const fold=depth*(0.7*Math.cos(folds*turn)+0.34*Math.sin((folds+3)*turn));
      const offset=0.038*Math.sin(y*2.71);
      p.set(offset+(sample(1)+fold)*Math.sin(a),y,sample(3)+(sample(2)+fold)*Math.cos(a));
    },72,profile.length*3);
    piece(cloth,color);
  }
  form([0,0.03,0],[0.49,0.09,0.39]);
  drapery([[0.03,.39,.30,0],[.12,.38,.30,0],[.38,.35,.26,.006],[.73,.32,.22,.028],
    [.98,.29,.205,.006],[1.25,.268,.213,0],[1.42,.246,.184,0],[1.49,.215,.16,0],
    [1.57,.256,.178,0],[1.82,.324,.213,0],[1.97,.357,.193,0],[2.035,.31,.17,0],[2.09,.12,.116,0]],
    stone,12,.022);
  // The mantle falls to one side. Pull its top edge diagonally across
  // the chest and gather the lower folds into the left sleeve.
  piece(new ParametricGeometry((u,v,p)=>{
    const x=-.35+.72*u;
    const y=.06+1.26*Math.pow(u,1.55)+v*(1.34-0.54*u);
    const hem=Math.sin(7*u+2.1*v);
    const z=.092+.174*Math.sin(Math.PI*u)+.031*hem+.018*Math.sin(29*u-4*v);
    p.set(x-.025*Math.sin(2.3*y),y,z);
  },36,23),raised);
  for (const d of [0,.06,.16])line([[-.34,1.36-d,.064],[-.195,1.54-d,.231],[.094,1.74-d,.271],[.29,1.97-d,.162],[.32,2.034-d,.095]],.018+d*.049,stone);
  for(const side of [-1,1]) {
    const x=(v:number)=>v*side;
    form([x(.151),.115,.248],[.087,.066,.17],stone,0,-side*.07);
    form([x(.32),1.815,0],[.161,.289,.175],stone,.09,-side*.38);
    // Bell sleeves with scalloped lower folds. The wrist emerges from
    // the top of the opening and the fingers curl up from the open palm.
    piece(new ParametricGeometry((u,v,p)=>{
      const a=u*tau;
      const drop=side===1?.42:.27;
      const r=.151+v*.045+.023*Math.sin(7*a+2*v);
      const rim=drop*v*(1-Math.cos(a));
      p.set(x(.345+.26*v+r*Math.sin(a)),1.833-.048*Math.sin(v*Math.PI)+r*Math.cos(a)-rim*.76,
        .004+.46*v-rim*.28);
    },32,16),stone);
    const cuff:Vertex[]=[];
    for(let j=0;j<=25;j++) {
      const a=j*tau/25, r=.196+.023*Math.sin(7*a+2);
      const rim=(side===1?.42:.27)*(1-Math.cos(a));
      cuff.push([x(.605+r*Math.sin(a)),1.833+r*Math.cos(a)-rim*.76,.46-rim*.28]);
    }
    line(cuff,.016,raised);
    line([[x(.48),1.77,.195],[x(.58),1.82,.392],[x(.68),1.825,.569]],.075,recess);
    form([x(.709),1.85,.612],[.079,.04,.101],raised,-.31,side*.25);
    for(let j=0;j<4;j++) {
      const u=.664+j*.032;
      const l=[.077,.096,.09,.067][j];
      line([[x(u),1.862,.64],[x(u+.019),1.89,.68+l*.59],[x(u+.024),1.926,.68+l]],.0152,raised);
    }
    line([[x(.674),1.844,.594],[x(.619),1.884,.64],[x(.612),1.945,.672]],.023,stone);
  }

  form([0,2.079,0],[.123,.15,.099]);
  form([0,2.285,-.012],[.166,.209,.148],hair);
  // Brow, cheekbones, eye sockets and bridge carved out of one oval.
  piece(new ParametricGeometry((u,v,p)=>{
    const a=u*tau, t=(v-.5)*Math.PI;
    const x=.143*Math.sin(a)*Math.cos(t);
    const y=.187*Math.sin(t);
    const bump=(u:number,v:number,dx:number,dy:number)=>
      Math.exp(-(((Math.abs(x)-u)/dx)**2+((y-v)/dy)**2));
    const relief=.016*bump(.064,.023,.051,.018)-.019*bump(.059,-.01,.039,.021)+
      .012*bump(.08,-.049,.046,.035)+.029*bump(0,-.033,.017,.058)+.026*bump(.005,-.065,.022,.018);
    p.set(x,2.281+y,.038+.14*Math.cos(t)*Math.cos(a)+relief*Math.max(0,Math.cos(a))-.11*y);
  },56,38),stone);
  form([0,2.136,.124],[.105,.109,.065],hair,.24);
  for (const sign of [-1,1]) {
    const x=(v:number)=>sign*v;
    line([[x(.028),2.268,.172],[x(.058),2.264,.153],[x(.09),2.271,.144]],.006,recess);
    line([[x(.024),2.295,.18],[x(.064),2.305,.165],[x(.102),2.296,.14]],.009,raised);
    line([[0,2.195,.19],[x(.036),2.19,.191],[x(.065),2.167,.18]],.012,hair);
    for(let j=0;j<4;j++) {
      line([[x(.012+j*.021),2.144,.18-j*.005],[x(.014+j*.018),2.102,.181-j*.006],[x(.007+j*.012),2.061+j*.009,.168-j*.009]],.012,hair);
    }
    // Swept locks fall over the back of the shoulders.
    for(let i=0;i<8;i++) {
      const z=.113-i*.033;
      line([[x(.006),2.459,z*.64],[x(.105),2.423,z],[x(.139),2.28,z*1.17],
        [x(.151+.016*Math.sin(i)),2.18,z+.018],[x(.198),2.073,z+.027],[x(.183),2.021+.014*Math.cos(i),z+.042]],
        .027,i%3===0?stone:hair);
    }
    form([x(.025),1.925,.207],[.034,.044,.024],raised,0,-sign*.48);
    line([[x(.23),2.03,.145],[x(.112),1.989,.218],[x(.06),2.012,.189],[0,2.05,.146]],.014,raised);
  }
  // The raised heart and flame on the robe.
  line([[-.046,1.922,.228],[0,1.878,.233],[.046,1.922,.228]],.011,raised);
  line([[0,1.965,.217],[-.009,1.994,.218],[.004,2.026,.2]],.012,raised);
  const geometry=mergeGeometries(pieces);
  pieces.forEach(piece=>piece.dispose());
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.73}));
  mesh.castShadow=mesh.receiveShadow=mesh.userData.ownedMaterial=true;
  mesh.name='Sacred Heart • Church of the Gesù';
  return mesh;
}
