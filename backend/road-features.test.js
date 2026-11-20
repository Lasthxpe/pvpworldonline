import test from 'node:test';
import assert from 'node:assert/strict';
import {readRoads} from './road-features.js';
import {buildNetwork,RoadRouter} from '../navigation.js';
import {longitudeMetres} from '../assets/world-stream.js';
import {moscowSpawnPoints} from '../assets/spawn-points.js';

function vector(features){return {layers:{transportation:{length:features.length,feature:i=>({properties:features[i].properties,toGeoJSON:()=>structuredClone(features[i])})}}};}
const feature=(properties,coordinates,type='LineString')=>({type:'Feature',properties,geometry:{type,coordinates}});

test('ground routing excludes subway transit as well as other non-road transportation',()=>{
 // Frozen Moscow tiles 9903/5120 and 9903/5121 encode metro as transit, not rail.
 const excluded=[{class:'transit',subclass:'subway',brunnel:'tunnel',layer:-5},{class:'transit',subclass:'light_rail'},...['rail','aerialway','ferry','construction'].map(c=>({class:c}))];
 for(const z of [10,14])assert.deepEqual(readRoads(vector(excluded.map(p=>feature(p,[[37.6,55.76],[37.61,55.77]]))),9903,5120,z),[]);
});

test('thin streets, pedestrian roads, bridges and road tunnels stay accessible',()=>{
 const properties=[{class:'service'},{class:'path',subclass:'footway'},{class:'minor'},{class:'primary',brunnel:'bridge',layer:1},{class:'secondary',brunnel:'tunnel',layer:-1},{}];
 const output=readRoads(vector(properties.map(p=>feature(p,[[37.6,55.76],[37.61,55.77]]))),9903,5120);
 assert.equal(output.length,properties.length);assert.ok(output.every(f=>f.geometry.type==='MultiLineString'));assert.deepEqual(output.map(f=>f.properties.layer),[0,0,0,1,-1,0]);
 assert.equal(readRoads(vector([feature({class:'service'},[[[37.6,55.76],[37.61,55.77]]],'MultiLineString')]),0,0).length,1);
 assert.deepEqual(readRoads(vector([feature({class:'service'},[37.6,55.76],'Point')]),0,0),[]);assert.deepEqual(readRoads({layers:{}},0,0),[]);
});

test('a destination above a metro line uses nearby streets instead of a distant underground loop',()=>{
 const origin=moscowSpawnPoints.find(p=>p.id==='dmitrovka').center,scaleX=longitudeMetres(origin[1]),scaleY=111320,ll=([x,y])=>[origin[0]+x/scaleX,origin[1]+y/scaleY];
 const source=vector([
  feature({class:'path'},[[0,0],[0,40],[-315,40],[-315,0]].map(ll)),
  feature({class:'transit',subclass:'subway',brunnel:'tunnel',layer:-5},[[-314.6,-100],[-314.6,1000],[1000,1000],[1000,0],[0,0]].map(ll)),
 ]),projection={origin,scaleX,scaleY,joinLayersAtEndpoints:true};
 const graph=buildNetwork({features:readRoads(source,9903,5120)},[...ll([-2000,-2000]),...ll([2000,2000])],projection);
 for(const compact of [false,true])for(const mode of [0,1]){
  const router=new RoadRouter(graph,{compact}),to=ll([-314.6,0]),route=router.route(origin,to,mode);
  assert.ok(route);assert.ok(route.distance<450,'must not enter the metro for a kilometre-scale detour');assert.ok(router.nearest(to,mode).d<.6);assert.ok(route.points.every(p=>p[0]<=origin[0]+1e-8));
 }
});
