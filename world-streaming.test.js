import test from 'node:test';
import assert from 'node:assert/strict';
import {ByteLRU,worldTile,tileCenter,inUSABox,longitudeMetres} from './assets/world-stream.js';
import {buildNetwork,RoadRouter,distance} from './navigation.js';
import {Engine} from './engine.js';
import {capturePoint} from './world-systems.js';
import {footprintDistance} from './capture-geometry.js';
import fs from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {WorldStream} from './backend/world-stream.js';
import {readStreamedBuildingShapes,classifyStreamedBuildings} from './backend/streamed-buildings.js';
import {individualBuilding} from './backend/us-building-geometry.js';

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

const rectangle=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]];
const polygon=(...coordinates)=>({type:'Polygon',coordinates});
function sourceShapes(rows){
 const layer={length:rows.length,feature:i=>({
  id:33, // A tile batch can contain many unrelated buildings.
  properties:rows[i].props,
  toGeoJSON:()=>({geometry:rows[i].geometry})
 })};
 return readStreamedBuildingShapes(layer,0,0,(_geometry,point)=>point);
}

test('streamed building parts share the marked footprint and keep distinct visible heights',async()=>{
 const outline=polygon(rectangle(0,0,10,10)),base=polygon(rectangle(1,1,8,9)),upper=polygon(rectangle(2,2,6,6));
 const detached=polygon(rectangle(12,0,16,3)),adjacent=polygon(rectangle(10,0,12,3));
 const rows=await sourceShapes([
  {geometry:outline,props:{hide_3d:true,render_height:40}},
  {geometry:base,props:{render_height:8}},
  {geometry:upper,props:{render_min_height:8,render_height:20}},
  {geometry:upper,props:{render_min_height:18,render_height:25}},
  {geometry:detached,props:{render_min_height:10,render_height:15}},
  {geometry:adjacent,props:{render_height:9}}
 ]);
 const {points,buildings,aliases}=await classifyStreamedBuildings(rows);
 const id=individualBuilding(outline).id;
 assert.deepEqual(points.map(q=>q.id),[id,individualBuilding(adjacent).id]);
 assert.deepEqual(new Map(aliases),new Map([[individualBuilding(base).id,id],[individualBuilding(upper).id,id]]));
 assert.equal(buildings.filter(f=>f.properties.id===id&&f.properties.hide_3d).length,1);
 assert.deepEqual(buildings.filter(f=>f.properties.id===id&&f.properties.part).map(f=>[f.properties.min_height,f.properties.h]),[[0,8],[8,25]]);
 assert.equal(buildings.filter(f=>f.properties.id==null).length,1);
});

test('containment respects holes, independent ground buildings and competing outlines',async()=>{
 const block=polygon(rectangle(0,0,10,10),rectangle(3,3,7,7));
 const competitor=polygon(rectangle(1,.5,11,2.5));
 const courtyard=polygon(rectangle(3.5,3.5,6.5,6.5));
 const ambiguous=polygon(rectangle(2,1,4,2));
 const separate=polygon(rectangle(13,0,17,5)),overlap=polygon(rectangle(14,1,16,3));
 const rows=await sourceShapes([
  {geometry:block,props:{hide_3d:true}},
  {geometry:competitor,props:{hide_3d:true}},
  {geometry:courtyard,props:{render_height:5}},
  {geometry:ambiguous,props:{render_min_height:2,render_height:6}},
  {geometry:separate,props:{render_height:5}},
  {geometry:overlap,props:{render_height:6}}
 ]);
 const {points,buildings,aliases}=await classifyStreamedBuildings(rows);
 assert.deepEqual(points.map(q=>q.id),[block,competitor,courtyard,separate,overlap].map(g=>individualBuilding(g).id));
 assert.deepEqual(aliases,[]);
 assert.ok(buildings.some(f=>f.properties.id===individualBuilding(block).id&&f.properties.outline_only===1));
 assert.ok(buildings.some(f=>f.properties.id==null&&f.properties.min_height===2));
});

test('a known outline across a tile edge owns the parts, including ground-level geometry',async()=>{
 const outline=polygon(rectangle(1,0,8,10)),part=polygon(rectangle(2,1,4,5));
 const neighbors=await sourceShapes([{geometry:outline,props:{hide_3d:true}}]);
 const local=await sourceShapes([{geometry:part,props:{render_height:18}}]);
 const data=await classifyStreamedBuildings(local,neighbors);
 assert.deepEqual(data.points,[]);
 assert.deepEqual(data.aliases,[[individualBuilding(part).id,individualBuilding(outline).id]]);
 assert.equal(data.buildings[0].properties.id,individualBuilding(outline).id);
});

test('owned legacy building parts remain manageable but cannot create another capture',async()=>{
 const [x,y]=worldTile([-73.985,40.75]),seam=(x+1)/2**14*360-180,center=[seam-.00012,40.75];
 const ground=individualBuilding(polygon(rectangle(seam-.00025,center[1]-.001,seam+.001,center[1]+.001)));
 const part=individualBuilding(polygon(rectangle(seam-.00018,center[1]-.0001,seam-.00008,center[1]+.0001)));
 const router={nearest:point=>({point})},original=new Engine([part],router);
 const p=original.join('legacy-owner','Legacy Owner');
 p.pos=center;p.firstCollect=true;
 assert.equal(capturePoint(original,p,part,0),true);
 const owned=original.state.owned[part.id];owned.stars=2;owned.cash=41;owned.mine={level:1,cash:7};owned.security=true;
 const saved=structuredClone(original.state),game=new Engine([saved.owned[part.id].mapPoint],router,saved);
 const dir=await mkdtemp(path.join(os.tmpdir(),'pvp-legacy-building-test-'));
 const world=new WorldStream(process.cwd(),game,{cacheDir:dir});game.world=world;
 try{
  const visitor=game.join('visitor','Visitor');visitor.pos=center;
  const groundTile=worldTile(ground.center).join(','),partTile=x+','+y;
  // Model an adjacent tile's point arriving before the saved part is classified.
  assert.notEqual(groundTile,partTile);
  world.register({points:[ground]},groundTile);
  assert.equal(world.allowsCapture(ground),false);
  assert.equal(capturePoint(game,visitor,part,0),false);
  world.register({points:[],aliases:[[part.id,ground.id]]},partTile);
  assert.equal(world.allowsCapture(ground),false);
  assert.equal(capturePoint(game,visitor,ground,0),false);
  assert.equal(capturePoint(game,visitor,part,0),false);
  visitor.jobs=[{id:part.id,slot:0,duration:0,elapsed:0}];
  game.tick(.05);
  assert.deepEqual(visitor.jobs,[]);
  assert.equal(game.pointDetails(visitor,part.id).capturable,false);
  const row=game.state.owned[part.id];
  assert.equal(row.owner,p.id);assert.equal(row.stars,2);assert.ok(row.mine.cash>=7);assert.equal(row.security,true);
  const owner=game.state.players[p.id],before=owner.cash;
  game.command(owner,{type:'collectPoint',id:part.id});
  assert.ok(owner.cash-before>=41);
  assert.equal(row.cash,0);
 }finally{await world.close();await rm(dir,{recursive:true,force:true});}
});

test('equal-height roofs share a surface without losing an elevated overhang',async()=>{
 const outline=polygon(rectangle(0,0,10,10)),base=polygon(rectangle(1,1,6,9)),upper=polygon(rectangle(4,1,9,9));
 const shapes=await sourceShapes([
  {geometry:upper,props:{render_height:12,render_min_height:6}},
  {geometry:outline,props:{hide_3d:true}},
  {geometry:base,props:{render_height:12}}
 ]);
 const {points,buildings}=await classifyStreamedBuildings(shapes);
 const roof=buildings.filter(f=>f.properties.h===12);
 assert.equal(points.length,1);
 assert.equal(roof.length,2);
 assert.equal(roof[1].properties.min_height,6);
 const actual=roof.map(f=>f.geometry.coordinates),intended=globalThis.polygonClipping.union(base.coordinates,upper.coordinates);
 assert.deepEqual(globalThis.polygonClipping.intersection(...actual),[]);
 assert.deepEqual(globalThis.polygonClipping.union(...actual),intended);
 assert.ok(actual[1][0].every(([x])=>x>=6));
});

test('render tiles on opposite sides of a seam keep one shared roof surface',async()=>{
 const outline=polygon(rectangle(0,0,10,10)),base=polygon(rectangle(1,1,6,9)),upper=polygon(rectangle(4,1,9,9));
 const west=await sourceShapes([{geometry:outline,props:{hide_3d:true}},{geometry:base,props:{render_height:12}}]);
 const east=await sourceShapes([{geometry:upper,props:{render_height:12,render_min_height:6}}]);
 const left=await classifyStreamedBuildings(west,east),right=await classifyStreamedBuildings(east,west);
 assert.equal(left.points.length,1);
 assert.equal(right.points.length,0);
 const roof=[...left.buildings,...right.buildings].filter(f=>f.properties.h===12);
 assert.equal(roof.length,2);
 assert.ok(roof.every(f=>f.properties.id===left.points[0].id));
 assert.deepEqual(globalThis.polygonClipping.intersection(...roof.map(f=>f.geometry.coordinates)),[]);
 assert.deepEqual(globalThis.polygonClipping.union(...roof.map(f=>f.geometry.coordinates)),globalThis.polygonClipping.union(base.coordinates,upper.coordinates));
});
