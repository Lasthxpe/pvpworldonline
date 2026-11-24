import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';import {Runtime} from './runtime.js';
import {Engine} from '../engine.js';import {fixture} from '../scripts/simulate-campaign.js';
import {capturePoint} from '../world-systems.js';

const url=process.env.FIRST_SESSION_TEST_DATABASE_URL;
if(url){const u=new URL(url);if(!['127.0.0.1','localhost'].includes(u.hostname)||!/^\/pvp_first_session_test_[a-z0-9_]+$/.test(u.pathname))throw Error('Dedicated isolated first-session database required');}
async function store(t,world='synthetic-first-session-'+randomUUID()){
 const s=await new PostgresStore({databaseURL:url,world}).open();let closed=false;const close=s.close.bind(s);
 s.close=async()=>{if(!closed){closed=true;await close();}};t.after(()=>s.close());
 assert.match((await s.pool.query('SHOW server_version')).rows[0].server_version,/^17\./);return s;
}
async function setup(t,{income=false}={}){
 const s=await store(t),f=fixture({legacy:false});f.p.cash=5000;
 if(income){capturePoint(f.g,f.p,f.points[0],0);f.g.accrue(60);}
 await s.commit(f.g.state,{reason:'synthetic.initial'});return {...f,s,runtime:new Runtime(f.g,s)};
}
const free=requestId=>({type:'hire',expectedCrew:0,maxCost:0,requestId});

test('PG17 free-hire contract: one accepted batch intent, no paid stale request; receipts and revisions survive restart',
 {skip:!url},async t=>{
 const f=await setup(t),start=f.s.revision;
 const results=await Promise.allSettled([f.runtime.command(f.p.id,free('first')),f.runtime.command(f.p.id,free('stale'))]);
 assert.deepEqual(results.map(x=>x.status),['fulfilled','rejected']);assert.equal(f.p.cash,5000);assert.equal(f.p.crew,1);assert.equal(f.s.revision,start+1);
 const receipt=await f.s.receipt(f.g.state,f.p.id,'first');assert.ok(receipt);
 assert.equal(await f.s.receipt(f.g.state,f.p.id,'stale'),null);
 const revisions=await f.s.pool.query('SELECT revision FROM command_receipts WHERE world_id=$1 AND request_id=$2',[f.s.world,'first']);
 assert.equal(Number(revisions.rows[0].revision),f.s.revision);
 await f.s.close();const s=await store(t,f.s.world),again=new Engine(f.points,f.router,await s.load()),runtime=new Runtime(again,s),p=again.state.players[f.p.id];
 await runtime.command(p.id,free('first'));assert.equal(p.crew,1);assert.equal(p.cash,5000);
 await runtime.command(p.id,{type:'hire',expectedCrew:1,maxCost:1000,requestId:'deliberate-paid'});
 assert.equal(p.crew,2);assert.equal(p.cash,4000);
 const deltas=await s.pool.query("SELECT delta FROM currency_ledger WHERE world_id=$1 AND currency='cash' ORDER BY id",[s.world]);
 assert.equal(deltas.rows.filter(x=>Number(x.delta)<0).length,1);assert.equal(Number(deltas.rows.at(-1).delta),-1000);
});

for(const type of ['collect','collectPoint','courier'])test(`PG17 ${type} pays one bonus with its saved receipt; another surface cannot repeat it`,
 {skip:!url},async t=>{
 const f=await setup(t,{income:true}),before=f.p.cash,box=f.p.box,action={type,id:f.points[0].id,requestId:'collect-once'};
 await f.runtime.command(f.p.id,action);assert.ok(Math.abs(f.p.cash-before-box-500)<1e-7);
 await f.runtime.command(f.p.id,action);const saved=await f.s.load();assert.equal(saved.players[f.p.id].firstCollect,true);
 const cash=await f.s.pool.query("SELECT balance FROM wallets WHERE world_id=$1 AND character_id=$2 AND currency='cash'",[f.s.world,f.p.id]);
 assert.ok(Math.abs(Number(cash.rows[0].balance)-f.p.cash)<1e-7);
 const rows=await f.s.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1 AND request_id=$2',[f.s.world,'collect-once']);assert.equal(rows.rows[0].n,1);
 await f.s.close();const s=await store(t,f.s.world),g=new Engine(f.points,f.router,await s.load()),p=g.state.players[f.p.id],runtime=new Runtime(g,s);
 g.accrue(60);const next=p.cash,nextBox=p.box;await runtime.command(p.id,{type:'courier',requestId:'next-collection'});
 assert.ok(Math.abs(p.cash-next-nextBox)<1e-7);assert.equal(p.firstCollect,true);
});

test('PG17 late SQL failure rolls back all collection money, ownership cash, flags, receipts and baseline revision',
 {skip:!url},async t=>{
 const f=await setup(t,{income:true}),before=await f.s.load(),revision=f.s.revision,baseline=structuredClone(f.s.baseline),query=f.s.writer.query.bind(f.s.writer);
 f.s.writer.query=async(sql,...args)=>{if(String(sql).startsWith('INSERT INTO command_receipts'))throw Error('synthetic late collection SQL failure');return query(sql,...args);};
 await assert.rejects(f.runtime.command(f.p.id,{type:'courier',requestId:'income'}),/late collection/);
 assert.equal(f.s.revision,revision);assert.deepEqual(f.s.baseline,baseline);assert.deepEqual(await f.s.load(),before);assert.equal(f.p.firstCollect,false);
 assert.equal(await f.s.receipt(f.g.state,f.p.id,'income'),null);
 f.s.writer.query=query;await f.runtime.command(f.p.id,{type:'courier',requestId:'income'});assert.equal(f.p.firstCollect,true);
});

for(const type of ['courier','hire'])test(`PG17 ${type}: ACK waits for COMMIT; lost reply fences the writer and restart recovers once`,
 {skip:!url},async t=>{
 const f=await setup(t,{income:true}),query=f.s.writer.query.bind(f.s.writer);let entered,release,acked=false;
 const atCommit=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 f.s.writer.query=async(sql,...args)=>{if(String(sql)==='COMMIT'){entered();await gate;const result=await query(sql,...args);throw Object.assign(Error('synthetic lost COMMIT reply'),{code:'08006'});}return query(sql,...args);};
 const action=type==='hire'?free('uncertain-hire'):{type:'courier',requestId:'uncertain-income'},pending=f.runtime.command(f.p.id,action).then(()=>{acked=true;},e=>{throw e;});
 // Attach the rejection handler before allowing the deliberately failed reply.
 const rejected=assert.rejects(pending,/COMMIT|connection|uncertain/i);await atCommit;
 assert.equal(acked,false);release();await rejected;assert.equal(acked,false);assert.equal(f.s.failed,true);assert.equal(f.runtime.failed,true);
 await f.s.close();const s=await store(t,f.s.world),saved=await s.load(),g=new Engine(f.points,f.router,saved),p=g.state.players[f.p.id],runtime=new Runtime(g,s);
 const cash=p.cash,crew=p.crew;
 if(type==='hire')assert.equal(crew,1);else assert.equal(p.firstCollect,true);
 assert.ok(await s.receipt(g.state,p.id,action.requestId));
 await runtime.command(p.id,action);assert.equal(p.cash,cash);assert.equal(p.crew,crew);
});
