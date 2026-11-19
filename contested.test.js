import {xpForLevel} from './xp-rules.js';
import test from 'node:test';
import fs from 'node:fs';
import {RoadRouter,distance} from './navigation.js';
import {districtRoute} from './assets/contested-routing.js';
import {migrateRealDistricts} from './contested-migration.js';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {contestedZones,contestedRules,contestedZoneAt,pointBaseRate,playablePosition,sectorKey} from './assets/contested-world.js';
import {capturePoint} from './world-systems.js';
import {capturePermit,contestedCount,challengeTarget,initContested} from './contested-core.js';
import {protectedPoint,cities,quote} from './empire-core.js';
import {captureGear} from './gear-core.js';
import {startBattle,surrenderBattle,currentBattle} from './combat-core.js';
import {travelQuote} from './travel-core.js';
const districtData=z=>JSON.parse(fs.readFileSync(new URL('.'+z.dataUrl,import.meta.url)));
const routers=new Map(contestedZones.map(z=>[z.id,new RoadRouter(JSON.parse(fs.readFileSync(new URL('.'+z.networkUrl,import.meta.url))))]));
const setup=()=>{const points=[...districtData(contestedZones[0]).points,...districtData(contestedZones[1]).points,{id:'ordinary',center:[35,32],city:'ordinary'}];const router={nearest:p=>({point:p}),route:(p,to)=>({points:[to]})};const g=new Engine(points,router),a=g.join('a','Alpha'),b=g.join('b','Beta');g.districtRouters=routers;a.xp=b.xp=xpForLevel(6);a.pos=[...points[0].center];b.pos=[35,32];return {g,a,b,points};};
test('eleven real OSM districts have exactly 1000 unique houses and twenty 50-house sectors each',()=>{
 const ids=new Set();assert.equal(contestedZones.length,11);
 for(const z of contestedZones){const d=districtData(z);assert.equal(d.points.length,1000);assert.equal(d.buildings.length,1000);const sectors=new Map();for(const q of d.points){assert.ok(!ids.has(q.id));ids.add(q.id);assert.equal(contestedZoneAt(q.center)?.id,z.id);sectors.set(q.sector,(sectors.get(q.sector)||0)+1);}assert.equal(sectors.size,20);assert.ok([...sectors.values()].every(n=>n===50));assert.deepEqual(d,districtData(z));}
 assert.equal(ids.size,contestedZones.length*1000);
});
test('cross-zone cap counts live captures atomically and excludes ordinary houses',()=>{
 const {g,a,points}=setup();for(const q of points.slice(0,999))g.state.owned[q.id]={owner:a.id,cash:0};initContested(g);a.captured=999;
 a.pos=[...points[1000].center];assert.equal(capturePoint(g,a,points[1000],0),true);assert.equal(contestedCount(g,a),1000);
 a.pos=[...points[1001].center];assert.equal(capturePoint(g,a,points[1001],0),false);assert.equal(g.state.owned[points[1001].id],undefined);
 a.pos=[35,32];assert.equal(capturePoint(g,a,points.at(-1),0),true);assert.equal(contestedCount(g,a),1000);
});
test('simultaneous crew completions cannot exceed cap and do not award captures or loot on failure',()=>{
 const {g,a,points}=setup(),first=points[0],second=points.slice(1,1000).sort((x,y)=>distance(x.center,first.center)-distance(y.center,first.center))[0];
 for(const q of [...points.slice(0,1000).filter(q=>q!==first&&q!==second),points[1000]])g.state.owned[q.id]={owner:a.id};initContested(g);a.captured=999;a.pos=first.center.map((n,i)=>(n+second.center[i])/2);a.crew=2;
 a.jobs=[first,second].map((q,slot)=>({id:q.id,slot,elapsed:1,duration:1}));g.tick(.01);assert.equal(contestedCount(g,a),1000);assert.equal(a.captured,1000);
});
test('capture requires physical presence, a matching defense victory and a nonexpired capture window',()=>{
 const {g,a,b,points}=setup(),q=points[0],now=Date.now();g.state.owned[q.id]={owner:b.id,cash:12};initContested(g);
 assert.equal(capturePoint(g,a,q,0),false);assert.equal(capturePermit(g,a,q).challenge,true);
 g.state.contestedWindows={[sectorKey(q)]:{attacker:a.id,owner:b.id,until:now+300000}};
 a.pos=[35,32];assert.equal(capturePoint(g,a,q,0),false);a.pos=[...q.center];assert.equal(capturePermit(g,a,q,now+300001).allowed,false);
 assert.equal(capturePoint(g,a,q,0),true);assert.equal(g.state.owned[q.id].cash,12);assert.equal(a.box,12);assert.equal(contestedCount(g,a),1);assert.equal(contestedCount(g,b),0);
});
test('district houses ignore regular protection and reject personal home and protection purchase',()=>{
 const {g,a,points}=setup(),q=points[0];g.state.owned[q.id]={owner:a.id,cash:0};initContested(g);a.protection={[q.city]:Date.now()+86400000};assert.equal(protectedPoint(g,q),false);assert.throws(()=>g.command(a,{type:'setHome',id:q.id}),/личный дом/);assert.throws(()=>quote(cities(g,a),a,{city:'all',hours:6}),/Нет своих точек/);
});
test('contested houses earn $10 and ordinary houses $2; restart rebuilds cap',()=>{
 const {g,a,points}=setup();g.state.owned[points[0].id]={owner:a.id,cash:0,stars:2,security:true};g.state.owned.ordinary={owner:a.id,cash:0};initContested(g);g.accrue(3600);assert.equal(g.state.owned[points[0].id].cash,10);assert.equal(g.state.owned.ordinary.cash,2);assert.equal(g.pointRate(a),12);
 const restored=new Engine(points,g.router,JSON.parse(JSON.stringify(g.state)));assert.equal(contestedCount(restored,restored.state.players.a),1);assert.equal(pointBaseRate(points[0],{}),10);
});
test('retired house release command cannot remove ownership',()=>{
 const {g,a,points}=setup(),q=points[0];g.state.owned[q.id]={owner:a.id,cash:12};initContested(g);
 try{g.executeCommand(a,{type:'releaseContested',id:q.id});}catch{}
 assert.equal(g.state.owned[q.id].owner,a.id);assert.equal(g.state.owned[q.id].cash,12);
});
test('remote offline defense leaves defender location and movement unchanged; victory opens owner-specific window',()=>{
 const {g,a,b,points}=setup(),q=points[0];g.state.owned[q.id]={owner:b.id,cash:7};initContested(g);b.pos=[35,32];b.route=[[35.01,32]];const route=structuredClone(b.route),pos=[...b.pos],now=Date.now();const t=challengeTarget(g,a,q,now);startBattle(g,a,b.id,now,{territory:t});assert.deepEqual(b.pos,pos);assert.deepEqual(b.route,route);assert.ok(b.territoryFight);assert.equal(b.activeFight,undefined);assert.ok(currentBattle(g,b).territory);assert.throws(()=>challengeTarget(g,a,q),/оспаривают/);surrenderBattle(g,b,now+3500);assert.deepEqual(b.route,route);assert.deepEqual(b.pos,pos);assert.equal(b.territoryFight,undefined);assert.equal(g.state.contestedWindows[t.sector].attacker,a.id);assert.equal(capturePermit(g,a,q).allowed,true);
});
test('losing a sector challenge transfers no houses and starts sector cooldown',()=>{
 const {g,a,b,points}=setup(),q=points[0],now=Date.now();g.state.owned[q.id]={owner:b.id,cash:7};initContested(g);const t=challengeTarget(g,a,q,now);startBattle(g,a,b.id,now,{territory:t});surrenderBattle(g,a,now+3500);assert.equal(g.state.owned[q.id].owner,b.id);assert.equal(capturePermit(g,a,q).allowed,false);assert.throws(()=>challengeTarget(g,a,q,now+5000),/восстанавливается/);
});
test('world destinations support district roads and travel; unplayable world coordinates are rejected',()=>{
 const {g,a}=setup();for(const z of contestedZones){assert.equal(playablePosition(z.center),true);a.pos=[35,32];const quote=travelQuote(g,a,z.center);assert.equal(contestedZoneAt(quote.to)?.id,z.id);const route=districtRoute(g,z.center,districtData(z).points[999].center);assert.ok(route.points.length>0);assert.ok(route.points.every(p=>p.every(Number.isFinite)));}assert.equal(playablePosition([0,0]),false);assert.throws(()=>travelQuote(g,a,[0,0]));assert.equal(districtRoute(g,contestedZones[0].center,contestedZones[1].center),null);
});
test('boosted drops are capped per player and cannot be farmed by recapturing the same house',()=>{
 const {g,a,points}=setup(),q=points[0],now=Date.now();g.state.owned[q.id]={owner:a.id};const drop=captureGear(g,a,q,now,()=>.02);assert.ok(drop);assert.equal(captureGear(g,a,q,now+1000,()=>0),null);a.contestedLootCount=contestedRules.rewardedCaptures;const next=points[1];g.state.owned[next.id]={owner:a.id};assert.equal(captureGear(g,a,next,now,()=>0),null);
});
test('real footprints reproduce OSM node coordinates exactly without generated geometry',()=>{
 for(const z of contestedZones.filter(z=>z.id!=='moscow')){const data=districtData(z),raw=JSON.parse(fs.readFileSync(new URL('./qa-artifacts/real-zones/raw/'+z.id+'-chosen.json',import.meta.url))).data;
  const nodes=new Map(raw.elements.filter(e=>e.type==='node').map(e=>[e.id,[e.lon,e.lat]])),ways=new Map(raw.elements.filter(e=>e.type==='way').map(e=>[e.id,e]));
  for(const f of data.buildings){const way=ways.get(f.properties.osmId);assert.ok(way?.tags?.building);assert.deepEqual(f.geometry.coordinates[0],way.nodes.map(n=>nodes.get(n)));assert.equal(f.properties.id,`pvp:${z.id}:osm-way-${way.id}`);}
  for(const f of data.roads){const way=ways.get(f.properties.osmId);assert.ok(way?.tags?.highway);assert.deepEqual(f.geometry.coordinates[0],way.nodes.map(n=>nodes.get(n)));}
 }
});
test('migration preserves temporary district ownership, cash and character identity on real OSM IDs',()=>{
 const z=contestedZones[0],data=districtData(z),state={players:{p:{id:'p',name:'Main',session:'private-test-session',pos:[35,32],cash:1234,captured:2,gear:[{uid:'keep'}]}},owned:{['pvp:'+z.id+':0']:{owner:'p',cash:43,gearRewardAt:123},['pvp:'+z.id+':999']:{owner:'p',cash:17},ordinary:{owner:'p',cash:5}}};
 const p=structuredClone(state.players.p);assert.equal(migrateRealDistricts(state,new Map([[z.id,data]]),routers).moved,2);assert.deepEqual(state.players.p,p);assert.equal(state.owned[data.points[0].id].cash,43);assert.equal(state.owned[data.points[999].id].cash,17);assert.equal(state.owned.ordinary.cash,5);assert.equal(state.owned['pvp:'+z.id+':0'],undefined);assert.equal(migrateRealDistricts(state,new Map([[z.id,data]]),routers).moved,0);
});
