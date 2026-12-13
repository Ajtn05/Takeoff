import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { DRONE_ENVELOPE, findObstacle, pointInPolygon, type MapPoint } from '../src/flight/simulation';
import { GESU_FRONT, STATUE_OFFSET } from '../src/maps/landmarks';
import { loadCampus, type TrainingMap } from '../src/maps/maps';
import { motorWidth, strip } from '../src/maps/streets';
import { avenueLanes, trafficPose } from '../src/maps/traffic';
import { avenueGeometry } from '../src/rendering/katipunan';
import { CampusTraffic } from '../src/rendering/traffic';

let map:TrainingMap;
before(async()=>{
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async url=>new Response(await readFile(new URL('../public'+url,import.meta.url)));
    map=await loadCampus();
  }finally{
    globalThis.fetch=original;
  }
});

test('traffic stays inside the motor lanes, follows the flyover and recycles outside the flight area',()=>{
  const city=map.surroundings!;
  const lanes=avenueLanes(city,map.ground);
  assert.equal(lanes.length,6);
  for(const [index,lane] of lanes.entries()) {
    const direction=index<3?-1:1;
    const spans=city.paths.filter(({street:s})=>s.avenue &&
      Math.sign(s.points.at(-1)![1]-s.points[0][1])===direction)
      .flatMap(({street,spans})=>spans.map(span=>strip(span,0,motorWidth(street)/street.width)));
    const decks=city.decks.filter(({street})=>street?.avenue);
    const pose={...lane.poses[0]};
    assert.deepEqual(trafficPose(lane,lane.length,pose),lane.poses[0]);
    assert.ok(Math.abs(pose.z)>map.bounds.maxZ);
    assert.ok(Math.abs(lane.poses.at(-1)!.z)>map.bounds.maxZ);
    const p = trafficPose(lane,100.5,pose);
    assert.equal(p.z,lane.poses[0].z+direction*100.5);
    let maxHeight=0;
    for(const [i,p] of lane.poses.entries()){
      const {x,y,z,yaw,pitch}=p;
      assert.ok(-Math.cos(yaw)*direction>0.96);
      assert.ok(Math.abs(pitch)<0.16);
      if(i)assert.ok(Math.abs(yaw-lane.poses[i-1].yaw)<.07);
      for(const offset of [-.96,0,.96])
        assert.ok(spans.some(s=>pointInPolygon(x+offset,z,s)), 'Lane '+index+' at '+z);
      const height=y-map.ground(x,z);
      maxHeight=Math.max(maxHeight,height);
      assert.ok(Math.abs(height-.088)<.02 || decks.some(({obstacle:o})=>
        pointInPolygon(x,z,o.footprint!)&&Math.abs(y-o.topAt!(x,z))<.001));
      if(index%3!==2)assert.ok(Math.abs(x-lanes[index+1].poses[i].x)>2.7);
    }
    if(index%3===2)assert.ok(maxHeight<.1);
    else assert.ok(maxHeight>8);
  }
});

test('traffic motion is time based, stationary while paused and independent of parked vehicles',()=>{
  const group=new THREE.Group();
  const traffic=new CampusTraffic(map,[{x:-435,y:55,z:398,yaw:0,pitch:0}],group);
  const eye=new THREE.Vector3(-465,66,400);
  const models=group.children.filter(c=>c.name.startsWith('Katipunan')) as THREE.InstancedMesh[];
  function sample(seconds:number) {
    traffic.update(seconds,eye,eye);
    const positions: number[][]=[];
    for(const mesh of models){
      const m=new THREE.Matrix4();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,m);
        positions.push(m.elements.slice(12,15));
      }
    }
    return positions;
  }
  const start=sample(0);
  assert.ok(start.length>200);
  assert.deepEqual(sample(0),start);
  const moving=sample(.5);
  assert.notDeepEqual(moving,start);
  assert.deepEqual(sample(0),moving);
  assert.ok(moving.some(([x,y,z])=>x===-435&&y===55&&z===398));
  for(const mesh of group.children as THREE.InstancedMesh[]){
    const material=mesh.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
    mesh.geometry.dispose();
    mesh.dispose();
  }
});

test('both tree settings preserve the statue, shelter roofs, seats, lamps and open aisles',()=>{
  const fixtures=map.fixtures!;
  assert.equal(fixtures.poles.filter(p=>p.type==='stadium').length,6);
  assert.ok(fixtures.shelters.length>=5);
  for(const obstacles of [map.obstacles,map.obstaclesWithoutTrees!]){
    const hit=([x,z]:MapPoint,y:number)=>findObstacle(obstacles,{x,y,z},DRONE_ENVELOPE,0)?.name;
    const statue=GESU_FRONT.point(0,-STATUE_OFFSET);
    assert.equal(hit(statue,map.ground(...statue)+3.8),'Sacred Heart statue');
    assert.equal(hit(statue,map.ground(...statue)+5.2),undefined);
    for(const {frame,name,base,eave,rise,seats,benchDepth} of fixtures.shelters) {
      const middle=frame.point(0,0);
      assert.equal(hit(middle,base+1.7),undefined,name);
      assert.ok(hit(middle,base+eave+rise-.085),name);
      assert.match(hit(frame.point(seats[0],benchDepth),base+.48)??'',/bench/,name);
    }
    for(const {point,type} of fixtures.poles.filter(p=>p.type==='stadium'))
      assert.equal(hit(point,map.ground(...point)+16),'field floodlight',type);
  }
});

test('commercial frontages include all four mounted campaigns and four shop interiors',()=>{
  const {panels,geometry}=avenueGeometry(map.surroundings!.buildings.filter(b=>b.detail));
  for(const finish of ['billboards','shops']) {
    const faces=panels.filter(p=>p.finish===finish);
    assert.deepEqual(new Set(faces.map(p=>p.tile)),new Set([0,1,2,3]));
    for(const {corners:[a,b,c,d]} of faces){
      assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
      assert.ok(c[1]>a[1]&&c[1]===d[1]);
      assert.ok(Math.hypot(a[0]-b[0],a[2]-b[2])>0.5);
    }
  }
  assert.ok(geometry.attributes.position.array.every(Number.isFinite));
  geometry.dispose();
});
