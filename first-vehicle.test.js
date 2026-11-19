import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,runChapter} from './scripts/simulate-campaign.js';
import {Engine} from './engine.js';
import {awardXP} from './xp-core.js';
import {xpForLevel} from './xp-rules.js';
import {syncFirstVehicle} from './first-vehicle-core.js';
import {firstVehicleRules as rules} from './assets/first-vehicle-rules.js';
import {Runtime} from './backend/runtime.js';

test('real level crossing gives one separate grant; purchase auto-equips Primus and completes guide',()=>{
 const {g,p}=fixture();runChapter(g,p,0);
 assert.equal(p.firstVehicle.status,'available');assert.equal(g.snapshot(p.id).me.firstVehicle.cash,3000);assert.equal(p.cash,1800+rules.cash);
 assert.equal(p.ledger.filter(r=>r.type==='firstVehicleGrant').length,1);
 const before=p.cash;g.command(p,{type:'firstVehicleGuide',step:'start'});
 g.command(p,{type:'firstVehicleGuide',step:'garage'});g.command(p,{type:'buyVehicle',id:'primus'});
 assert.equal(p.cash,before-3000);assert.equal(p.vehicle,'primus');assert.equal(p.firstVehicle.status,'completed');
 for(let n=0;n<5;n++){syncFirstVehicle(g,p);g.command(p,{type:'firstVehicleGuide',step:'start'});}
 assert.equal(p.cash,before-3000);
});
test('grant survives save restore, deferral and removal of tutorial state without paying twice',()=>{
 let {g,p,points,router}=fixture();awardXP(p,xpForLevel(2),'test');syncFirstVehicle(g,p);
 g.command(p,{type:'firstVehicleGuide',step:'later'});const cash=p.cash;
 g=new Engine(points,router,JSON.parse(JSON.stringify(g.state)));p=g.state.players[p.id];
 assert.equal(p.firstVehicle.status,'deferred');syncFirstVehicle(g,p);assert.equal(p.cash,cash);
 delete p.firstVehicle;syncFirstVehicle(g,p);assert.equal(p.cash,cash);assert.ok(p.firstVehicle.grantedAt);
 assert.equal(p.ledger.filter(r=>r.type==='firstVehicleGrant').length,1);
});
test('existing higher-level accounts and manually changed XP cannot farm the level-up grant',()=>{
 const {g,p,points,router}=fixture();p.xp=xpForLevel(12);delete p.firstVehicle;
 const restored=new Engine(points,router,structuredClone(g.state)),q=restored.state.players[p.id];
 syncFirstVehicle(restored,q);assert.equal(q.cash,0);assert.equal(q.firstVehicle.status,'legacy');
 assert.throws(()=>restored.command(q,{type:'firstVehicleGuide',step:'start'}));
 const fresh=fixture();fresh.p.xp=xpForLevel(2);syncFirstVehicle(fresh.g,fresh.p);assert.equal(fresh.p.cash,0);
 assert.throws(()=>fresh.g.command(fresh.p,{type:'firstVehicleGuide',step:'fabricated'}));
});
test('independent vehicle purchase is recognized and AI accounts are excluded',()=>{
 const {g,p}=fixture();p.cash=3000;g.command(p,{type:'buyVehicle',id:'primus'});
 awardXP(p,xpForLevel(2),'test');syncFirstVehicle(g,p);assert.equal(p.firstVehicle.status,'completed');assert.equal(p.cash,3000);
 const bot=g.join('vehicle-bot','Bot');bot.ai=true;awardXP(bot,xpForLevel(2),'test');syncFirstVehicle(g,bot);assert.equal(bot.cash,0);
});
test('failed persistence rolls back the grant and receipt; a retry grants once',async()=>{
 const {g,p}=fixture(),bad=new Runtime(g,{commit:async()=>{throw Error('disk unavailable');}});
 await assert.rejects(bad.run(g=>{awardXP(g.state.players[p.id],xpForLevel(2),'test');syncFirstVehicle(g,g.state.players[p.id]);}),/disk unavailable/);
 assert.equal(p.cash,0);assert.equal(p.xp,0);assert.ok(!g.state.firstVehicleGrants?.[p.id]);
 const good=new Runtime(g,{commit:async()=>{}});await good.run(g=>{awardXP(g.state.players[p.id],xpForLevel(2),'test');syncFirstVehicle(g,g.state.players[p.id]);});
 assert.equal(p.cash,3000);await good.run(g=>syncFirstVehicle(g,g.state.players[p.id]));assert.equal(p.cash,3000);
});
