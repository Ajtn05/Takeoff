import { overlapsFootprint, type MapPoint, type Obstacle } from '../flight/simulation';
import { campusRoadWidth, isWalk, roadSpans } from './campus-roads';
import type { CampusData, PhotoSpot } from './maps';
import { GESU_FRONT, STATUE_OFFSET } from './landmarks';
import { rectangle } from './building-geometry';
import { solid } from './katipunan';
import { avenueMedian, between, distanceToSegmentSq } from './streets';
import type { Neighborhood } from './surroundings';
import type { GroundSampler } from './terrain';
import { waitingSheds, type WaitingShed } from './waiting-sheds';
import type { AcaciaTree } from './vegetation';

export const MORO_LORENZO = 25775205;

export function pitchFrame(points: MapPoint[]) {
  const [a,,c,d] = points;
  const dx=d[0]-a[0], dz=d[1]-a[1], length=Math.hypot(dx,dz);
  const cx=(a[0]+c[0])/2, cz=(a[1]+c[1])/2;
  const at=(x:number,z:number): MapPoint=>[
    cx+(dz*x+dx*z)/length,
    cz+(-dx*x+dz*z)/length,
  ];
  const oval=(r:number)=>{
    const path: MapPoint[]=[];
    for (const side of [1,-1]) for (let i=0;i<=24;i++) {
      const angle=i*Math.PI/24;
      path.push(at(side*r*Math.cos(angle),side*(44+r*Math.sin(angle))));
    }
    return [...path,path[0]];
  };
  return {at,length,oval};
}

interface Pole {
  point: MapPoint;
  height: number;
  yaw: number;
  type: 'stadium'|'avenue'|'median'|'campus';
}

export interface CampusFixtures {
  shelters: WaitingShed[];
  poles: Pole[];
  fences: {a: MapPoint; b: MapPoint; height:number; perimeter:boolean}[];
  obstacles: Obstacle[];
}

// The lights and fence runs are estimates along mapped kerbs and the
// running track. Store them in metres so flight and rendering agree.
export function campusFixtures(data: CampusData, city: Neighborhood, ground: GroundSampler,
  trees: AcaciaTree[], spots: PhotoSpot[]): CampusFixtures {
  const obstacles:Obstacle[]=[];
  const shelters=waitingSheds(data,ground,obstacles);
  const fixtures: CampusFixtures={poles:[],fences:[],shelters,obstacles};
  const {poles, fences}=fixtures;
  const base=ground(...GESU_FRONT.point(0,-STATUE_OFFSET));
  obstacles.push(solid(rectangle(GESU_FRONT,0,-STATUE_OFFSET,1.6,1.6),base,base+4.75,'Sacred Heart statue'));
  for(const x of [-18,-12,12,18]){
    const d=Math.abs(x)===12?7.35:0.65;
    obstacles.push(solid(rectangle(GESU_FRONT,x,-d,.24,.24),base,base+3.48,'plaza lamp'));
  }
  const streets = data.features.filter(f=>f.kind==='road'&&!f.area);
  const entries=streets.flatMap(f=>f.points.slice(1).map((b,i)=>({
    a:f.points[i],b,r:campusRoadWidth(f)/2,
  })));
  for (const {street:s} of city.paths) {
    if (s.avenue||s.bridge) continue;
    for (let i=1;i<s.points.length;i++) entries.push({a:s.points[i-1],b:s.points[i],r:s.width/2});
  }
  const blocked = (x:number,z:number,margin:number) =>
    entries.some(({a,b,r})=>distanceToSegmentSq(x,z,a,b)<(r+margin)**2) ||
    city.decks.some(d=>!d.street&&overlapsFootprint(x,z,d.obstacle.footprint!,margin)) ||
    shelters.some(s=>overlapsFootprint(x,z,s.footprint,margin+0.45)) ||
    spots.some(({pad})=>(pad.x-x)**2+(pad.z-z)**2<25);

  function pole(point: MapPoint, yaw:number, type:Pole['type'], height:number) {
    const [x,z]=point, y=ground(x,z), stadium=type==='stadium';
    if (!stadium && (blocked(x,z,0.32) || trees.some(t=>(t.x-x)**2+(t.z-z)**2<2.25) ||
      poles.some(p=>(p.point[0]-x)**2+(p.point[1]-z)**2<15**2))) return;
    poles.push({point,yaw,type,height});
    const r=stadium?0.27:0.115;
    const name=stadium?'field floodlight':'street lamp';
    obstacles.push({name,min:[x-r,y,z-r],max:[x+r,y+height,z+r]});
    const end = (u:number,v:number): MapPoint=>[x+Math.cos(yaw)*u+Math.sin(yaw)*v,z-Math.sin(yaw)*u+Math.cos(yaw)*v];
    const w=stadium?2.3:0.18, d=stadium?0.5:type==='campus'?1.65:3.55;
    const back=stadium?-0.5:type==='median'?-d:0;
    obstacles.push(solid([end(-w,back),end(w,back),end(w,d),end(-w,d)],y+height-(stadium?1.18:0.68),y+height+(stadium?1.13:0.23),name));
  }
  function fence(points:MapPoint[],perimeter:boolean) {
    for (let i=1;i<points.length;i++) {
      const u=points[i-1], v=points[i];
      const n=Math.ceil(Math.hypot(u[0]-v[0],u[1]-v[1])/3.25);
      for(let j=0;j<n;j++) {
        const a=between(u,v,j/n), b=between(u,v,(j+1)/n);
        const [x,z]=between(a,b,0.5);
        // Leave access to the gates, footbridges and both track straights.
        if (perimeter ? blocked(x,z,2.1) : Math.abs(z-301)<2.6 || Math.abs(z-396)<2.4) continue;
        const height=perimeter?2.16:1.35;
        fences.push({a,b,height,perimeter});
        obstacles.push(solid(roadSpans([a,b],0.12)[0],
          Math.min(ground(...a),ground(...b)), Math.max(ground(...a),ground(...b))+height,'fence'));
      }
    }
  }
  const pitch = data.features.find(f=>f.id===MORO_LORENZO)!;
  const {at,oval,length} = pitchFrame(pitch.points);
  const [cx,cz]=at(0,0);
  for (const side of [-1,1]) {
    for (const z of [-50,0,50]) {
      const p=at(48.1*side,z);
      pole(p,Math.atan2(cx-p[0],cz-p[1]),'stadium',22.5);
    }
    const z = side*length/2;
    const footprint=[at(-3.72,z),at(3.72,z),at(3.72,z+side*1.9),at(-3.72,z+side*1.9)];
    const y=ground(...at(0,z));
    const goal=solid(footprint,y,y+2.56,'goal net');
    goal.intersects=(x,h,v,r,hh)=>h+hh>y+2.36 || [0,1,2].some(i=>
      distanceToSegmentSq(x,v,footprint[i+1],footprint[(i+2)%4])<(0.1+r)**2);
    obstacles.push(goal);
  }
  fence(oval(46.3),false);
  for (const {street,spans} of city.paths) {
    if(!street.avenue || street.bridge || !street.cycleLane)continue;
    const north=street.points[0][1]>street.points.at(-1)![1];
    for(const [a,b,c,d] of spans) {
      // Chainage by northing keeps lamps aligned across split ways.
      const low=Math.min(c[1],d[1]),high=Math.max(c[1],d[1]);
      const offset=north?0:16;
      for (let z=32*Math.ceil((low-offset)/32)+offset;z<high;z+=32) {
        const t=(z-d[1])/(c[1]-d[1]);
        const l=between(a,b,t),r=between(d,c,t);
        pole(between(r,l,-0.68/street.width),Math.atan2(l[0]-r[0],l[1]-r[1]),'avenue',10.4);
      }
      if(north&&low<585&&high>-157) {
        const t=1+2.62/street.width;
        fence([between(a,d,t),between(b,c,t)],true);
      }
    }
  }
  for(const [i,row] of avenueMedian(city.paths).entries())
    if(i%7===0 && row.right[0]-row.left[0]>1.1)
      pole(between(row.left,row.right,0.5),Math.PI/2,'median',11.8);

  for(const f of streets) {
    if(isWalk(f) || !f.name || campusRoadWidth(f)<4.5)continue;
    for (const [a,b,c,d] of roadSpans(f.points,campusRoadWidth(f))) {
      const length=Math.hypot(c[0]-d[0],c[1]-d[1]);
      for(let t=13;t<length-5;t+=32) {
        const l=between(a,b,t/length),r=between(d,c,t/length);
        const p=between(r,l,-0.95/campusRoadWidth(f));
        if(data.features.some(f=>f.kind==='building' && overlapsFootprint(...p,f.points,1.5)))continue;
        pole(p,Math.atan2(l[0]-r[0],l[1]-r[1]),'campus',6.2);
      }
    }
  }
  return fixtures;
}
