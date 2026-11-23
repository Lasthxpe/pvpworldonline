import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';import {Engine} from '../engine.js';import {Runtime} from './runtime.js';
import {initialOnlineBlock} from './fixtures/startup-eligibility-source.js';
const url=process.env.MOVEMENT_TEST_DATABASE_URL;
if(url){const target=new URL(url);if(!['127.0.0.1','localhost'].includes(target.hostname)||!/^\/pvp_movement_test_[a-z0-9_]+$/.test(target.pathname))throw Error('Dedicated local synthetic movement database required');}
async function open(t,world='synthetic-'+randomUUID()){const s=await new PostgresStore({databaseURL:url,world}).open();let closed=false;const close=s.close.bind(s);s.close=async()=>{if(!closed){closed=true;await close();}};t.after(()=>s.close());assert.match((await s.pool.query('SHOW server_version')).rows[0].server_version,/^17\./);return s;}
async function moving(f){const a={type:'move',to:f.ll(0,100),requestId:'outbound'};await f.world.prepare(f.p,a);await f.runtime.command(f.p.id,a);}
test('PG17 startup empty eligibility preserves accrued income across commit and restart without new offline captures',{skip:!url},async t=>{
 const s=await open(t),points=[{id:'target',center:[35,32]},{id:'income',center:[36,33]}],router={nearest:p=>({point:p}),route:(a,b)=>({points:[a,b]})},g=new Engine(points,router),p=g.join('offline-synthetic','Synthetic');p.pos=[35,32];p.homePoint=null;p.jobs=[];g.state.owned.income={owner:p.id,stars:1,cash:0,incomeAt:g.clock};
 const initialize=new Function('game',initialOnlineBlock);initialize(g);const r=new Runtime(g,s);await r.run(g=>g.tick(1),{reason:'simulation'});assert.equal(p.jobs.length,0);assert.ok(p.box>0);
 const restored=new Engine(points,router,await s.load());initialize(restored);const prior=restored.state.players[p.id].box;await new Runtime(restored,s).run(g=>g.tick(1),{reason:'simulation'});assert.equal(restored.state.players[p.id].jobs.length,0);assert.ok(restored.state.players[p.id].box>=prior);
});
