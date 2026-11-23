import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';import {movementWorld} from './fixtures/movement-route-world.js';import {Engine} from '../engine.js';import {Runtime} from './runtime.js';

const url=process.env.MOVEMENT_TEST_DATABASE_URL;
if(url){const target=new URL(url);if(!['127.0.0.1','localhost'].includes(target.hostname)||!/^\/pvp_movement_test_[a-z0-9_]+$/.test(target.pathname))throw Error('Dedicated local synthetic movement database required');}
async function open(t,world='synthetic-'+randomUUID()){const s=await new PostgresStore({databaseURL:url,world}).open();let closed=false;const close=s.close.bind(s);s.close=async()=>{if(!closed){closed=true;await close();}};t.after(()=>s.close());assert.match((await s.pool.query('SHOW server_version')).rows[0].server_version,/^17\./);return s;}
async function moving(f){const a={type:'move',to:f.ll(0,100),requestId:'outbound'};await f.world.prepare(f.p,a);await f.runtime.command(f.p.id,a);}
test('PG17 queued movement, rollback, durable receipts, duplicate and reconnect',{skip:!url},async t=>{
 const s=await open(t),f=movementWorld(s);await moving(f);const action={type:'move',to:f.ll(0),requestId:'reverse',inputSession:'synthetic-session',inputSeq:1};await f.world.prepare(f.p,action);await f.runtime.run(g=>g.tick(.5));
 const before=await s.load(),revision=s.revision,query=s.writer.query.bind(s.writer);let fail=true;
 s.writer.query=async(sql,...args)=>{if(fail&&String(sql).startsWith('INSERT INTO command_receipts'))throw Error('synthetic late SQL failure');return query(sql,...args);};
 await assert.rejects(f.runtime.command(f.p.id,action),/late SQL failure/);assert.equal(s.revision,revision);assert.deepEqual(await s.load(),before);assert.equal(await s.receipt(f.game.state,f.p.id,action.requestId),null);
 fail=false;await f.runtime.command(f.p.id,action);const saved=await s.load();assert.ok(await s.receipt(f.game.state,f.p.id,action.requestId));const motion=structuredClone(saved.players.synthetic.motion);
 await s.close();const s2=await open(t,s.world),restored=movementWorld(s2,await s2.load()),restartMotion=structuredClone(restored.p.motion);assert.deepEqual((await s2.load()).players.synthetic.motion,motion,'durable route survives storage round-trip');await restored.runtime.command(restored.p.id,action);assert.deepEqual(restored.p.motion,restartMotion,'duplicate cannot override existing Engine startup motion-reset behavior');
 const back={type:'move',to:f.ll(100),requestId:'after-reconnect'};await restored.world.prepare(restored.p,back);await restored.runtime.run(g=>g.tick(.5));await restored.runtime.command(restored.p.id,back);
 const checks=await s2.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1 AND request_id=$2',[s.world,action.requestId]);assert.equal(checks.rows[0].n,1);
});
test('PG17 lost COMMIT reply fences ACK and restart recovers the committed movement receipt',{skip:!url},async t=>{
 const s=await open(t),f=movementWorld(s);await moving(f);const a={type:'move',to:f.ll(0),requestId:'uncertain'};await f.world.prepare(f.p,a);await f.runtime.run(g=>g.tick(.5));
 const real=s.writer.query.bind(s.writer);let once=true;s.writer.query=async(sql,...args)=>{const result=await real(sql,...args);if(once&&String(sql)==='COMMIT'){once=false;throw Object.assign(Error('synthetic lost COMMIT reply'),{code:'08006'});}return result;};
 await assert.rejects(f.runtime.command(f.p.id,a),/COMMIT|connection|uncertain/i);assert.equal(f.runtime.failed,true);assert.equal(s.failed,true);
 await s.close();const s2=await open(t,s.world),restored=movementWorld(s2,await s2.load()),before=structuredClone(restored.p.motion);assert.ok(await s2.receipt(restored.game.state,restored.p.id,a.requestId));await restored.runtime.command(restored.p.id,a);assert.deepEqual(restored.p.motion,before);
});
