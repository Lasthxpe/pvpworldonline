import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {Engine} from './engine.js';import {Runtime} from './backend/runtime.js';import {capturePoint,settleOwnerIncome} from './world-systems.js';import {interestSnapshot} from './backend/interest.js';import {CaptureIndex} from './backend/capture-index.js';import {newCityProtectionNotice} from './assets/protection-rules.js';import {xpForLevel} from './xp-rules.js';
import {syncProtection} from './empire-core.js';import {WorldStream} from './backend/world-stream.js';
function setup(n=12){const points=Array.from({length:n},(_,i)=>({id:String(i),center:[35+i*.000001,32],city:'city',cityName:'Город'})),router={nearest:point=>({point}),route:(a,b)=>({points:[a,b]})},g=new Engine(points,router),p=g.join('a','A');p.firstCollect=true;p.xp=xpForLevel(12);return {g,p,points,router};}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test('bounded income materialization preserves exact offline/online houses, mines, collection, bonuses and caps',()=>{
 const {g,p,points,router}=setup();for(const q of points)g.state.owned[q.id]={owner:p.id,stars:1,cash:0,mine:{level:1,cash:0},incomeAt:g.clock};p.captured=points.length;
 const ref=new Engine(points,router,structuredClone(g.state)),r=ref.state.players[p.id];g.indexOwnership=true;g.passiveIncomeBatchSize=2;
 for(const elapsed of [3600,3600,86400]){g.clock+=elapsed*1000;ref.clock=g.clock;g.accrue(elapsed,g.clock);ref.accrue(elapsed,ref.clock);settleOwnerIncome(g,p);close(p.box,r.box);close(p.mineBox,r.mineBox);g.command(p,{type:'collect'});ref.command(r,{type:'collect'});close(p.cash,r.cash);}
 g.online=new Set([p.id]);g.clock+=3600000;g.accrue(3600,g.clock);ref.clock=g.clock;ref.accrue(3600,ref.clock);close(p.box,r.box);close(p.mineBox,r.mineBox);
});
test('a failed sliced income transaction rolls back balances and restarts its work cursor safely',async()=>{
 const {g,p,points}=setup();for(const q of points)g.state.owned[q.id]={owner:p.id,cash:0,incomeAt:g.clock};g.passiveIncomeBatchSize=2;let fail=true;
 const runtime=new Runtime(g,{commit:async()=>{if(fail)throw Error('failed save');}}),before=structuredClone(g.state);
 await assert.rejects(runtime.run(()=>{g.clock+=3600000;g.accrue(3600,g.clock);}),/failed save/);assert.deepEqual(g.state,before);fail=false;await runtime.run(()=>{g.clock+=3600000;g.accrue(3600,g.clock);});assert.ok(p.box>0);
});
test('production-scoped snapshots never enumerate global ownership and strip private US geometry before encoding',()=>{
 const {g,p,points}=setup(1);g.state.owned['0']={owner:p.id,cash:2,mapPoint:{geometry:{secret:true}},captureOrigin:{private:true}};new Runtime(g,{commit:async()=>{}});g.snapshot(p.id,{scoped:true});
 // Ownership index is warm; the scoped path must use indexed local candidates.
 g.state.owned=new Proxy(g.state.owned,{ownKeys(){throw Error('global enumeration');}});g.ownershipIndex.owned=g.state.owned;p.pos=points[0].center;const result=interestSnapshot(g.snapshot(p.id,{scoped:true}),g);
 assert.equal(result.owned['0'].cash,2);assert.equal(result.owned['0'].mapPoint,undefined);assert.equal(result.owned['0'].captureOrigin,undefined);
});
test('first-city protection introductions persist once, skip contested/AI territory, and acknowledge only the requested notice',()=>{
 const {g,p,points,router}=setup();p.pos=points[0].center;assert.ok(capturePoint(g,p,points[0],0));assert.equal(p.cityProtectionNotices.length,1);assert.ok(capturePoint(g,p,points[1],0));assert.equal(p.cityProtectionNotices.length,1);
 const restored=new Engine(points,router,structuredClone(g.state)),r=restored.state.players[p.id],notice=r.cityProtectionNotices[0];newCityProtectionNotice(r,{id:'new',city:'second',cityName:'Второй'},g.clock+1);newCityProtectionNotice(r,{city:'contested',contestedZone:'zone'},g.clock);assert.equal(r.cityProtectionNotices.length,2);restored.command(r,{type:'protectionNoticeSeen',cityIntroduction:notice.id});assert.equal(r.cityProtectionNotices.length,1);newCityProtectionNotice(r,points[0],g.clock+1000);assert.equal(r.cityProtectionNotices.length,1);r.ai=true;newCityProtectionNotice(r,{city:'ai-only'},g.clock);assert.equal(r.cityProtectionNotices.length,1);
});
test('legacy accounts seed existing cities without receiving historical expansion prompts',()=>{
 const {g,p,points,router}=setup();delete p.cityProtectionIntroduced;g.state.owned['0']={owner:p.id,cash:0};const restored=new Engine(points,router,structuredClone(g.state)),r=restored.state.players[p.id];assert.equal(r.cityProtectionIntroduced.city,true);newCityProtectionNotice(r,points[1],g.clock);assert.equal(r.cityProtectionNotices,undefined);newCityProtectionNotice(r,{city:'new-city'},g.clock);assert.equal(r.cityProtectionNotices.length,1);
});
test('stationary capture queries reuse candidates while US dynamic candidates remain live',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'capture-query-'));try{const point={id:'house',center:[35,32]},index=new CaptureIndex(root,[],new Map([['house',point]]));let reads=0;index.get=()=>{reads++;return {cells:new Map([['35000,32000',[{id:'house'}]]])};};assert.ok(index.nearby([35,32],80).some(p=>p.id==='house'));const first=reads;assert.ok(index.nearby([35.00001,32],80).some(p=>p.id==='house'));assert.equal(reads,first);index.world={nearby:()=>[{id:'arrived',center:[35,32]}]};assert.ok(index.nearby([35,32],80).some(p=>p.id==='arrived'));assert.ok(index.cache.bytes<=index.cache.maxBytes);}finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('protection maintenance reuses unchanged territory and charges a new house immediately after ownership changes',async()=>{
 const {g,p}=setup(2);p.cash=1000;g.state.owned['0']={owner:p.id,stars:1,cash:0};p.protectionPolicy={city:{auto:true,paused:false,until:Date.now()+3600000,hours:6,covered:{'0':Date.now()+3600000}}};const runtime=new Runtime(g,{commit:async()=>{}});let reads=0;const get=g.pointById.get.bind(g.pointById);g.pointById.get=(...args)=>{reads++;return get(...args);};
 await runtime.run(()=>syncProtection(g));const first=reads;await runtime.run(()=>syncProtection(g));assert.equal(reads,first);const before=p.cash;await runtime.run(()=>{g.state.owned['1']={owner:p.id,stars:1,cash:0};syncProtection(g);});assert.ok(p.cash<before);assert.equal(p.protectionPolicy.city.covered['1'],p.protectionPolicy.city.until);
});
test('stationary US players do not reload evicted visual tiles every second; moving players still prefetch',async()=>{
 const p={id:'a',pos:[-73.95,40.71]},fake={ensuredPositions:new Map(),dynamic:new Map(),refs:new Map(),game:{online:new Set(['a']),state:{players:{a:p}}},isUS:()=>true,critical:()=>true,warmRoutes(){},ensure:async()=>{fake.calls++;},calls:0};
 WorldStream.prototype.refresh.call(fake);await new Promise(setImmediate);WorldStream.prototype.refresh.call(fake);WorldStream.prototype.refresh.call(fake);assert.equal(fake.calls,1);p.pos=[-73.947,40.71];WorldStream.prototype.refresh.call(fake);assert.equal(fake.calls,2);fake.game.online.clear();WorldStream.prototype.refresh.call(fake);assert.equal(fake.ensuredPositions.size,0);
});
test('map eviction retains a large building when its footprint is nearby even if its center is distant',()=>{
 const p={id:'a',pos:[-73.95,40.71],jobs:[]},fake={game:{online:new Set(['a']),state:{players:{a:p}}}},large={id:'large',center:[-73.94,40.71],bounds:[-73.9501,40.7099,-73.9399,40.7101]};assert.equal(WorldStream.prototype.critical.call(fake,large),true);assert.equal(WorldStream.prototype.critical.call(fake,{id:'far',center:[-74,40.71]}),false);
});
