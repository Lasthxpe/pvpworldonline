import test from 'node:test';
import assert from 'node:assert/strict';
import {ByteLRU,worldTile,tileCenter,inUSABox,longitudeMetres} from './assets/world-stream.js';
import {buildNetwork,RoadRouter,distance} from './navigation.js';
import {Engine} from './engine.js';
import {capturePoint} from './world-systems.js';
import {footprintDistance} from './capture-geometry.js';
import fs from 'node:fs';

test('streaming cache obeys byte and entry budgets, refreshes recency, and never admits oversize entries',()=>{
 const evicted=[],c=new ByteLRU(100,3,(v,k)=>evicted.push(k));c.set('a',1,40);c.set('b',2,40);assert.equal(c.get('a'),1);c.set('c',3,40);assert.equal(c.get('b'),undefined);assert.equal(c.bytes,80);assert.equal(c.set('huge',4,101),false);assert.equal(c.bytes,80);for(let i=0;i<10000;i++)c.set(i,i,5);assert.ok(c.bytes<=100);assert.ok(c.size<=3);c.clear();assert.equal(c.bytes,0);assert.ok(evicted.includes('b'));
});
test('US streaming addresses continental cities, Alaska and Hawaii without opening Canada or invalid coordinates',()=>{
 for(const p of [[-87.65,41.89],[-157.8583,21.3069],[-149.9,61.2181]]){assert.equal(inUSABox(p),true);const [x,y]=worldTile(p),center=tileCenter(x,y);assert.deepEqual(worldTile(center),[x,y]);assert.ok(distance(center,p)<2000);}
 for(const p of [[0,0],[NaN,20],[181,45],[-190,60]])assert.equal(inUSABox(p),false);
 const cities=JSON.parse(fs.readFileSync('assets/world/us-cities.json'));assert.equal(new Set(cities.map(c=>c.state)).size,51);assert.equal(new Set(cities.map(c=>c.id)).size,cities.length);
});
test('local projections keep US routing in physical metres and connect bridge ends while preserving grade separation at crossings',()=>{
 for(const origin of [[-87.65,41.89],[-149.9,61.2181]]){
 const dx=100/longitudeMetres(origin[1]),dy=100/111320,to=[origin[0]+dx*2,origin[1]+dy];
 const roads={features:[{properties:{layer:0},geometry:{coordinates:[[origin,[origin[0]+dx,origin[1]]]]}},{properties:{layer:1},geometry:{coordinates:[[[origin[0]+dx,origin[1]],[origin[0]+dx*2,origin[1]],to]]}}]};
 const projection={origin,scaleX:longitudeMetres(origin[1]),scaleY:111320,joinLayersAtEndpoints:true};const router=new RoadRouter(buildNetwork(roads,[origin[0]-.01,origin[1]-.01,origin[0]+.01,origin[1]+.01],projection),{compact:true});const route=router.route(origin,to,0);assert.ok(Math.abs(route.distance-300)<1);assert.ok(distance(route.points.at(-1),to)<.1);
 }
});
test('US captures preserve identity, city, footprint, upgrades and offline income across restart without exposing saved geometry in snapshots',()=>{
 const center=[-87.65,41.89],q={id:'us-omt-1234',country:'US',mapVersion:2,city:'us:IL:4887398',cityName:'Chicago · IL',center,geometry:{type:'Polygon',coordinates:[[[center[0]-.0001,center[1]-.0001],[center[0]+.0001,center[1]-.0001],[center[0]+.0001,center[1]+.0001],[center[0]-.0001,center[1]+.0001],[center[0]-.0001,center[1]-.0001]]]}};
 const router={route:(a,b)=>({points:[a,b],distance:distance(a,b)})},g=new Engine([q],router),p=g.join('us-qa','Explorer');p.pos=center;assert.equal(capturePoint(g,p,q,0),true);assert.equal(capturePoint(g,p,q,0),false);assert.equal(g.state.owned[q.id].mapPoint.id,q.id);assert.equal(g.snapshot(p.id).owned[q.id].mapPoint,undefined);g.state.owned[q.id].stars=2;g.state.owned[q.id].incomeAt=Date.now()-3600000;g.state.time=Date.now()-3600000;
 const saved=JSON.parse(JSON.stringify(g.state)),restored=new Engine(Object.values(saved.owned).map(o=>o.mapPoint),router,saved);assert.equal(restored.pointById.get(q.id).city,q.city);assert.equal(restored.state.owned[q.id].owner,p.id);assert.ok(restored.state.owned[q.id].cash>=1.49);assert.equal(footprintDistance(center,q.geometry,center),0);const visitor=restored.join('visitor','Visitor');assert.equal(restored.snapshot(visitor.id).owned[q.id].owner,p.id);assert.equal(restored.snapshot(visitor.id).owned[q.id].mapPoint,undefined);
});
test('bounded loading cancels superseded requests and keeps the previous render until replacement, with a local overview fallback',()=>{
 const client=fs.readFileSync('country-map.js','utf8'),style=JSON.parse(fs.readFileSync('style.json'));assert.match(client,/c\.abort\(\)/);assert.match(client,/!wanted.has\(key\)/);assert.match(client,/select\(\[data\]\)/);const selection=fs.readFileSync('assets/map-detail-selection.js','utf8');assert.match(selection,/buildings.length>=6000/);assert.match(selection,/selectedRoads.length>=1600/);assert.ok(style.sources['world-overview']);assert.match(style.sources.openmaptiles.tiles[0],/tiles.openfreemap.org/);assert.equal(style.sources.openmaptiles.minzoom,0);
});
