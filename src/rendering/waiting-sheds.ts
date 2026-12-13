import { lettering } from './campus-facades';
import type { TrainingEnvironment } from './training-environment';
import type { WaitingShed } from '../maps/waiting-sheds';

const blue='#164474',ivory='#eee9dc',steel='#52616b',wood='#925d39';

export function buildWaitingShed(env: TrainingEnvironment,s: WaitingShed) {
  const {frame,width:w,depth:d,eave:h,base,rise,existing}=s;
  const {vertex,yaw}=frame;
  const at=(x:number,y:number,z:number)=>vertex(x,y+base,-z);
  const box=(x:number,y:number,z:number,width:number,height:number,depth:number,color:string,tilt=0)=>{
    const m=env.box([width,height,depth],color,at(x,y,z));
    m.rotation.set(tilt,yaw,0,'YXZ');
    return m;
  };
  const face=d/2;
  const low=Math.min(...s.footprint.map(p=>env.map.ground(...p)));
  const plinth=Math.max(.18,base-low+.09);
  box(0,.035-plinth/2,0,w-.08,plinth,d-.08,'#aaa89e');
  if(plinth>.39)box(0,.035-plinth*.5,d*.5,w-.66,plinth*.55,.54,'#898981');
  for (const x of [-1,0,1])box(x*w*.25,.039,0,.018,.006,d-.09,'#7f7c75');
  box(0,.042,face-.145,w-.1,.012,.088,'#e2b352');
  if (!existing) {
    const tilt=Math.atan2(rise,face);
    const slope=Math.hypot(rise,face);
    for(const sign of [-1,1]){
      box(0,h+rise/2-.08,sign*face/2,w,.16,slope,'#924449',sign*tilt);
      for(let i=0;i<=Math.round(w/.53);i++) {
        const x=w*(i/Math.round(w/.53)-.5);
        box(x,h+rise/2+.025,sign*face/2,.034,.061,slope,'#773e42',sign*tilt);
      }
      box(0,h-.145,sign*(face-.04),w+.04,.235,.126,ivory);
      box(0,h-.18,sign*(face-.27),w-.51,.18,.16,steel);
      for(const side of [-1,1]){
        const u=side*(w/2-.37),z=sign*(face-.36);
        box(u,h/2,z,.17,h,.17,ivory);
        box(u,.345,z,.29,.66,.29,blue);
        box(u,h-.47,z-sign*.29,.12,.095,.91,steel,sign*.78);
        box(u,h+rise/2-.215,sign*face/2,.12,.13,slope,ivory,sign*tilt);
      }
    }
    box(0,h+rise,0,w+.06,.136,.18,'#773e42');
  }
  // Exposed ties, pendant tube lights and gutter downpipes.
  for(const side of [-1,1]) {
    box(side*(w/2-.37),h-.27,0,.13,.12,d-.53,steel);
    box(side*(w/2-.22),h/2,-face+.18,.084,h,.1,steel);
    box(side*w*.24,h-.18,0,1.24,.18,.14,steel);
    box(side*w*.24,h-.276,0,1.17,.084,.10,'#f6f3df');
  }
  // A full-width open aisle in front of two independent slatted benches.
  for(const x of s.seats) {
    const z=-s.benchDepth,l=s.benchWidth;
    for(const side of [-1,1]) {
      const u=x+side*l*.36;
      box(u,.25,z,.092,.44,.39,steel);
      box(u,.652,z-.24,.078,.68,.068,steel,-.13);
      box(u,.40,z,.096,.086,.56,steel);
    }
    for(let j=0;j<5;j++)box(x,.476,z-.21+.102*j,l,.065,.088,wood);
    for(let j=0;j<3;j++)box(x,.68+j*.117,z-.216-j*.015,l,.092,.06,wood,-.13);
  }
  const boardX=w*.243;
  for(const side of [-1,1]) {
    box(boardX+side*.46,h/2,-face+.28,.065,h-.05,.065,steel);
    box(0,1.06+side*.13,-face+.23,w-.56,.055,.063,steel);
  }
  box(boardX,1.82,-face+.34,1.11,1.21,.14,steel);
  box(boardX,1.82,-face+.42,1.03,1.12,.04,ivory);
  box(boardX,2.27,-face+.452,1.03,.21,.024,blue);
  for(let i=0;i<5;i++){
    box(boardX-.35,2.05-i*.16,-face+.46,.06,.15,.023,i===0?blue:'#219987');
    box(boardX-.006,2.05-i*.16,-face+.46,.5+i%2*.1,.039,.022,'#6b7779');
  }
  const signHeight=h-(existing?.625:.50);
  const signWidth=Math.min(w-.92,4.32);
  for(const side of [-1,1])box(side*signWidth*.38,h-.24,face-.105,.06,.48,.084,steel);
  box(0,signHeight,face-.105,signWidth,.52,.14,blue);
  box(0,signHeight-.24,face-.025,signWidth,.042,.023,'#f1b548');
  lettering(existing?'Waiting Shed  ·  Parade Loop':'E-Jeep  /  '+s.name,signWidth-.18,.45,
    at(0,signHeight,face-.023),yaw,(g,c,p)=>env.mesh(g,c,p),true);
}
