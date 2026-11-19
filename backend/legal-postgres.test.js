import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';import {Engine} from '../engine.js';import {Runtime} from './runtime.js';import {ChatStore} from './chat-store.js';import {runRetention} from './privacy-retention.js';import {acceptLegal,legalRelease,legalAccepted} from './legal.js';
test('Postgres retention redacts quote copies, respects outbox FK, preserves balances and durable acceptance',{skip:!process.env.AUTH_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore({databaseURL:process.env.AUTH_TEST_DATABASE_URL,world:'legal-'+randomUUID()}).open();
 try{
  const g=new Engine([],{nearest:point=>({point})}),p=g.join('legal-a','Legal QA'),q=g.join('legal-b','Other QA'),runtime=new Runtime(g,store);p.cash=12345;
  acceptLegal(g.state,p,{hash:legalRelease.hash,adult:true},'test');await store.commit(g.state,{reason:'legal.test'});const chat=new ChatStore(store),now=Date.now();
  const old=await chat.send(p.id,{channel:'global',peer:null},'old body','old-request',now-181*86400000),recent=await chat.send(q.id,{channel:'global',peer:null},'new body','new-request',now,old.id);
  await store.pool.query('UPDATE game_events SET occurred_at=$2 WHERE world_id=$1',[store.world,new Date(now-91*86400000)]);
  await store.pool.query('UPDATE outbox SET processed_at=now() WHERE event_id IN (SELECT id FROM game_events WHERE world_id=$1)',[store.world]);
  await runRetention({runtime,store,chat},now);const history=await chat.history(p.id,{channel:'global',peer:null});assert.equal(history.messages.length,1);assert.equal(history.messages[0].id,recent.id);assert.equal(history.messages[0].reply,null);
  const restored=await store.load();assert.equal(restored.players[p.id].cash,12345);assert.ok(legalAccepted(restored.players[p.id]));assert.equal(restored.legalAcceptanceHistory[p.id+':'+legalRelease.hash].adult,true);
  assert.equal((await store.pool.query('SELECT count(*) FROM game_events WHERE world_id=$1 AND occurred_at<$2',[store.world,new Date(now-90*86400000)])).rows[0].count,'0');
 }finally{await store.close();}
});
