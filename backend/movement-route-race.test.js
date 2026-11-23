import test from 'node:test';import assert from 'node:assert/strict';
import {movementWorld} from './fixtures/movement-route-world.js';
import {distance} from '../navigation.js';
import {approachTarget,joinPreparedApproach} from './route-approach.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function moving(f){await f.world.prepare(f.p,{type:'move',to:f.ll(0,100)});await f.runtime.command(f.p.id,{type:'move',to:f.ll(0,100)});}
test('moving-player queued reversal uses a checked road approach and ACK waits for COMMIT',async()=>{
 let commits=0,releaseCommit;const f=movementWorld({async commit(){if(++commits===3)await new Promise(r=>releaseCommit=r);},async receipt(){return null;}});await moving(f);
 const action={type:'move',to:f.ll(0),requestId:'reverse-1'};await f.world.prepare(f.p,action);const before=[...f.p.pos],calls=f.world.calls.length;
 let releaseTick;const prior=f.runtime.run(async g=>{await new Promise(r=>releaseTick=r);g.tick(.5);});
 let ack=false;const queued=f.runtime.command(f.p.id,action).then(()=>ack=true);await sleep(20);releaseTick();await prior;
 while(!releaseCommit)await sleep(1);assert.ok(distance(before,f.p.pos)>1);assert.equal(ack,false);assert.equal(f.world.calls.length,calls,'execution never awaits/retries worker routing');
 assert.ok(distance(f.p.motion.points.at(-1),f.ll(0))<.01);assert.ok(distance(f.p.motion.points[0],f.p.pos)<.01);
 releaseCommit();await queued;assert.equal(ack,true);await f.runtime.drain();
});
test('concurrent prepared destinations execute in FIFO order from authoritative positions',async()=>{
 const f=movementWorld();await moving(f);const a={type:'move',to:f.ll(0),requestId:'left'},b={type:'move',to:f.ll(100,100),requestId:'right'};
 await Promise.all([f.world.prepare(f.p,a),f.world.prepare(f.p,b)]);await f.runtime.run(g=>g.tick(.5));
 const order=[];await Promise.all([f.runtime.command(f.p.id,a).then(()=>order.push('left')),f.runtime.command(f.p.id,b).then(()=>order.push('right'))]);
 assert.deepEqual(order,['left','right']);assert.ok(distance(f.p.motion.points.at(-1),b.to)<.01);
});
test('approach follows the U-shaped road, never a straight shortcut through its missing edge',async()=>{
 const f=movementWorld();await moving(f);const a={type:'move',to:f.ll(0)};await f.world.prepare(f.p,a);await f.runtime.run(g=>g.tick(10));
 const r=f.world.cachedRoute(f.p.pos,a.to,1);assert.ok(r);for(const p of r.points){const x=(p[0]-f.ll(0)[0])*111320*Math.cos(p[1]*Math.PI/180),y=(p[1]-f.ll(0)[1])*111320;assert.ok(Math.abs(y)<.1||Math.abs(x-100)<.1||Math.abs(y-100)<.1);}
 assert.equal(f.world.cachedRoute(f.ll(50,50),a.to,1),null,'cannot connect a nearby point across water/off road');
 assert.equal(f.world.cachedRoute(f.p.pos,a.to,0),null,'mode does not leak');
});
test('primary routing failures and stale/changed destinations fail rather than teleporting',async()=>{
 const f=movementWorld();await moving(f);await assert.rejects(f.world.prepare(f.p,{type:'move',to:f.ll(1000,1000)}),/connected road/);
 const a={type:'move',to:f.ll(0)};await f.world.prepare(f.p,a);a.to=f.ll(1000,1000);const before=structuredClone(f.p);
 await assert.rejects(f.runtime.command(f.p.id,a),/No road route/);assert.deepEqual(f.p,before);
 await Promise.allSettled(f.world.pendingRoutes.values());
});
test('late persistence failure rolls back route, position and input sequence; retry can reuse road preparation',async()=>{
 let fail=false;const f=movementWorld({async commit(){if(fail)throw Error('late SQL');},async receipt(){return null;}});await moving(f);
 const a={type:'move',to:f.ll(0),requestId:'retry',inputSession:'synthetic-session',inputSeq:1};await f.world.prepare(f.p,a);await f.runtime.run(g=>g.tick(.5));const before=structuredClone(f.p);fail=true;
 await assert.rejects(f.runtime.command(f.p.id,a),/late SQL/);assert.deepEqual(f.p,before);fail=false;await f.runtime.command(f.p.id,a);assert.equal(f.p.navigationInputs[a.inputSession],1);
 const restored=movementWorld(undefined,structuredClone(f.game.state));await restored.world.prepare(restored.p,{type:'move',to:f.ll(100)});await restored.runtime.command(restored.p.id,{type:'move',to:f.ll(100)});assert.ok(distance(restored.p.motion.points.at(-1),f.ll(100))<.01);
});
test('optional approach failure is bounded; unsupported positions do not get an unchecked fallback',async()=>{
 const f=movementWorld();await moving(f);const real=f.world.call;let n=0;f.world.call=async(...args)=>{if(++n===2)throw Error('worker unavailable');return real(...args);};
 await f.world.prepare(f.p,{type:'move',to:f.ll(0)});assert.equal(n,2);await f.runtime.run(g=>g.tick(.5));assert.equal(f.world.cachedRoute(f.p.pos,f.ll(0),1),null);
 const end=approachTarget({pos:f.ll(0),route:[f.ll(1000)]});assert.ok(distance(f.ll(0),end)<=250.01);
 assert.equal(joinPreparedApproach(f.ll(0),{points:[f.ll(0),f.ll(1)]},{points:[f.ll(2),f.ll(3)]}),null);
});
test('approach metadata respects the four-path and encoded-byte budgets without mutating rejected entries',async()=>{
 const f=movementWorld();await moving(f);const a={type:'move',to:f.ll(0)};
 for(let i=0;i<8;i++)await f.world.prepare(f.p,a);
 const entries=[...f.world.routes.rows.values()];assert.ok(entries.some(r=>r.value.approaches?.length===4));assert.ok(entries.every(r=>(r.value.approaches?.length||0)<=4));assert.ok(f.world.routes.bytes<=f.world.routes.maxBytes);
 const q=movementWorld();await moving(q);const real=q.world.call;let n=0;q.world.call=async(...args)=>{const result=await real(...args);if(++n===2)result.points=Array.from({length:3000},()=>q.ll(25));return result;};
 await q.world.prepare(q.p,a);assert.ok([...q.world.routes.rows.values()].every(r=>!r.value.approaches));assert.ok(q.world.routes.bytes<=q.world.routes.maxBytes);
});
