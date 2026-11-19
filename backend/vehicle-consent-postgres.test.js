import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';
import {Runtime} from './runtime.js';
import {Engine} from '../engine.js';
import {awardXP} from '../xp-core.js';
import {xpForLevel} from '../xp-rules.js';
import {syncFirstVehicle} from '../first-vehicle-core.js';
import {acceptLegal,recoverLegal,legalRelease,legalAccepted} from './legal.js';
test('PostgreSQL reload retains one-time vehicle receipt and restores authoritative consent history',{skip:!process.env.AUTH_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore({databaseURL:process.env.AUTH_TEST_DATABASE_URL,world:'vehicle-consent-'+randomUUID()}).open();
 try{
  const g=new Engine([],{nearest:point=>({point})}),p=g.join('vehicle-consent','QA'),rt=new Runtime(g,store);
  await rt.run(g=>{const q=g.state.players[p.id];awardXP(q,xpForLevel(2),'test');syncFirstVehicle(g,q);acceptLegal(g.state,q,{hash:legalRelease.hash,adult:true},'test',123);});
  const restored=new Engine([],{nearest:point=>({point})},await store.load()),q=restored.state.players[p.id],rt2=new Runtime(restored,store);
  assert.equal(q.cash,3000);assert.ok(legalAccepted(q));
  await rt2.run(g=>{const q=g.state.players[p.id];delete q.firstVehicle;delete q.legalAcceptance;syncFirstVehicle(g,q);assert.ok(recoverLegal(g.state,q,{headers:{}}));});
  const saved=await store.load();assert.equal(saved.players[p.id].cash,3000);assert.equal(saved.players[p.id].legalAcceptance.at,123);assert.ok(saved.firstVehicleGrants[p.id]);
  await rt2.command(p.id,{type:'firstVehicleGuide',step:'start'});await rt2.command(p.id,{type:'buyVehicle',id:'primus'});
  const purchased=await store.load();assert.equal(purchased.players[p.id].vehicle,'primus');assert.equal(purchased.players[p.id].cash,0);assert.equal(purchased.players[p.id].firstVehicle.status,'completed');
 }finally{await store.close();}
});
