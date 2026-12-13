import type { MapPoint, Obstacle } from '../flight/simulation';
import { facadeFrame, rectangle } from './building-geometry';
import { solid } from './katipunan';
import type { GroundSampler } from './terrain';
import type { CampusData } from './maps';
import { buildingBase } from './residences';

// The first shelter has a mapped roof and columns. The other platforms
// are fitted to the nearest kerb, leaving through roads and stairs clear.
// Coordinates are in the same local projection as the OSM campus extract.
const stops: [string,number,number,number,number,number][]=[
  // Stop, centre X/Z, bearing of the opening, canopy width and depth.
  ['Parade Loop',95.97,-116.18,-0.553,8.73,4.10], // way 287460631
  ['Leong Hall',-300.94,-101.86,-2.61,6.8,3.3], // node 3653669400
  ['Seminary Road',201.65,406.6,-1.37,6.2,3.4], // node 3228421875
  ['JSEC',-72,357.5,-3.014,6.4,3.2], // node 6026589456
  ['Grade School',-438.58,579.94,-3.124,4.18,3.6], // way 316754125
  ['Gate 2.5',-453,310.8,-1.553,8.6,3.5], // node 10264293397
  ['Blue Eagle Gym',-427.9,453.7,-3.103,6.8,3.6],
];

export function waitingSheds(data: CampusData, ground: GroundSampler, obstacles:Obstacle[]) {
  return stops.map(([name,x,z,yaw,width,depth],i)=>{
    const dx=width*Math.cos(yaw)/2,dz=-width*Math.sin(yaw)/2;
    const frame=facadeFrame([x-dx,z-dz],[x+dx,z+dz]);
    const footprint=rectangle(frame,0,0,width,depth);
    const existing=i===0;
    const eave=existing?3.35:2.92, rise=existing?.9:.61;
    const groundHeights=footprint.map(p=>ground(...p));
    const base=Math.max(...groundHeights)+0.1;
    const roofBase=existing?buildingBase(data.features.find(f=>f.id===287460631)!,ground):base;
    const posts:MapPoint[]=[];
    const label=name+' waiting shed';
    obstacles.push(solid(footprint,Math.min(...groundHeights),base+.035,label+' platform'));
    if(!existing){
      const roof=solid(footprint,base+eave-.18,base+eave+rise,label);
      const height=(x:number,z:number)=>base+eave+rise*(1-2*Math.abs(frame.local(x,z)[1])/depth);
      roof.topAt=height;
      roof.intersects=(x,y,z,_radius,halfHeight)=>y+halfHeight>height(x,z)-.18;
      obstacles.push(roof);
      for(const u of [-1,1]) for(const v of [-1,1]) {
        const p=frame.point(u*(width/2-.37),v*(depth/2-.36));
        posts.push(p);
        obstacles.push(solid(rectangle(frame,u*(width/2-.37),v*(depth/2-.36),.17,.17),
          ground(...p),base+eave,label+' column'));
      }
    }
    const benchWidth=(width-1.61)/2, benchDepth=depth/2-.78;
    const seats=[-.5,.5].map(s=>s*(benchWidth+.32));
    for(const u of seats) {
      obstacles.push(solid(rectangle(frame,u,benchDepth,benchWidth,.56),base,base+.96,label+' bench'));
    }
    return {name,existing,frame,width,depth,base,eave:eave+roofBase-base,rise,posts,benchWidth,benchDepth,seats,footprint};
  });
}

export type WaitingShed = ReturnType<typeof waitingSheds>[number];
