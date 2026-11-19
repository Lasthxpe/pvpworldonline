import test from 'node:test';import assert from 'node:assert/strict';
import {WorldStream} from './backend/world-stream.js';
import {cachedRoadRoute} from './backend/world-road-cache.js';
import {ByteLRU} from './assets/world-stream.js';
test('US route preparation never waits for unrelated building tiles before returning a ready road route',async()=>{
 let routeReady=false,loading=false;const fake={isUS:()=>true,ensure:()=>{loading=true;return new Promise(()=>{});},prepareRoute:async()=>{routeReady=true;}},p={vehicle:'camry',pos:[-73.95,40.71]};
 await WorldStream.prototype.prepare.call(fake,p,{type:'move',to:[-73.949,40.711]});assert.ok(loading&&routeReady);
});
test('failed background geometry loading cannot reject movement along a prepared road',async()=>{
 const fake={isUS:()=>true,ensure:async()=>{throw Error('Tile unavailable');},prepareRoute:async()=>{}};await WorldStream.prototype.prepare.call(fake,{vehicle:'camry',pos:[-73.95,40.71]},{type:'move',to:[-73.949,40.711]});await new Promise(setImmediate);
});
test('nearby destinations reuse a real prepared road graph; out-of-coverage or badly snapped routes expand it',()=>{
 const cache=new ByteLRU(10000,3),from=[-73.95,40.71],to=[-73.949,40.711],route={points:[from,to]},calls=[];
 cache.set('ny',{bounds:[-73.98,40.68,-73.92,40.74],router:{route:(...args)=>{calls.push(args);return route;}}},100);
 assert.equal(cachedRoadRoute(cache,from,to,1),route);assert.equal(calls[0][2],1);assert.equal(cachedRoadRoute(cache,from,[-73.8,40.8],1),null);
 cache.set('bad',{bounds:[-74,40.6,-73.8,40.9],router:{route:()=>({points:[from,[-73.96,40.72]]})}},100);assert.equal(cachedRoadRoute(cache,from,to,0),route);
});
test('warm-up is deduplicated, bounded and independent from authoritative player movement',async()=>{
 let calls=0,finish;const p={vehicle:'camry',pos:[-73.95,40.71]},fake={isUS:()=>true,warmingRoutes:new Map(),warmedRoutes:new Map(),prepareRoute:()=>{calls++;return new Promise(r=>finish=r);}};
 WorldStream.prototype.warmRoutes.call(fake,p);WorldStream.prototype.warmRoutes.call(fake,p);assert.equal(calls,1);assert.equal(fake.warmingRoutes.size,1);finish();await new Promise(setImmediate);assert.equal(fake.warmingRoutes.size,0);WorldStream.prototype.warmRoutes.call(fake,p);assert.equal(calls,1);assert.deepEqual(p.pos,[-73.95,40.71]);
});
test('movement and building jobs are dispatched to separate workers',async()=>{
 const sent=[],fake={failedRoles:new Map(),closed:false,jobs:new Map(),sequence:0};const worker=role=>({postMessage(message){sent.push([role,message.type]);queueMicrotask(()=>{const job=fake.jobs.get(message.id);clearTimeout(job.timer);fake.jobs.delete(message.id);job.resolve(role);});}});fake.worker=worker('tiles');fake.routeWorker=worker('routing');
 assert.equal(await WorldStream.prototype.call.call(fake,'route',{from:[-73.95,40.71],to:[-73.949,40.711]}),'routing');assert.equal(await WorldStream.prototype.call.call(fake,'tile',{x:1,y:2}),'tiles');assert.deepEqual(sent,[['routing','route'],['tiles','tile']]);
});
