import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ProviderScheduler} from './provider-scheduler.js';
import {QuoteCache} from './quote-cache.js';
import {WorkGate} from './work-gate.js';
const pause=()=>new Promise(resolve=>setImmediate(resolve));

test('quote traffic cannot use the reserved rolling budget; high-priority reads continue',async()=>{
 let now=1000;const scheduler=new ProviderScheduler({limit:6,reserve:2,now:()=>now,waitMs:15});
 for(let i=0;i<4;i++)await scheduler.run('quote','wallet',async()=>i);
 await assert.rejects(scheduler.run('quote','wallet',async()=>0),/queue_timeout/);
 assert.equal(await scheduler.run('verification','wallet',async()=>7),7);
 assert.equal(await scheduler.run('recovery','wallet',async()=>8),8);
 await assert.rejects(scheduler.run('verification','wallet',async()=>0),/queue_timeout/);
 now+=60001;scheduler.pump();assert.equal(await scheduler.run('quote','wallet',async()=>9),9);scheduler.stop();
});
test('per-wallet lanes allow unrelated wallets and maintain a bounded registry',async()=>{
 const scheduler=new ProviderScheduler({concurrency:2,perWallet:1});let release;
 const slow=scheduler.run('verification','slow',()=>new Promise(resolve=>{release=resolve;}));await pause();
 assert.equal(await scheduler.run('verification','other',async()=>1),1);release(2);assert.equal(await slow,2);await pause();
 assert.equal(scheduler.diagnostics().walletLanes,0);scheduler.stop();
});
test('queue saturation, cancellation and stop reject queued work without dispatch',async()=>{
 const scheduler=new ProviderScheduler({concurrency:1,perWallet:1,maxQueue:2,quoteQueue:1});let release;
 const active=scheduler.run('creation','wallet',()=>new Promise(resolve=>{release=resolve;}));await pause();
 const cancel=new AbortController(),queued=scheduler.run('quote','wallet',async()=>99,{signal:cancel.signal});
 await assert.rejects(scheduler.run('quote','wallet',async()=>0),/queue_full/);cancel.abort();await assert.rejects(queued,/cancelled/);
 const waiting=scheduler.run('verification','wallet',async()=>99);scheduler.stop();await assert.rejects(waiting,/emergency_stop/);
 release(1);await active;await pause();assert.equal(scheduler.diagnostics().dispatched,1);assert.equal(scheduler.count(),0);
});
test('429 cooldown is shared, bounded and observes supplied retry delay',async()=>{
 let now=1000;const scheduler=new ProviderScheduler({now:()=>now,waitMs:15});
 await assert.rejects(scheduler.run('verification','one',async()=>{throw Object.assign(Error('429'),{code:'coinremitter_provider_rate_limit',retryAfterMs:5000});}));
 await assert.rejects(scheduler.run('verification','two',async()=>1),/provider_cooldown/);
 assert.equal(scheduler.diagnostics().rateLimits,1);now+=5001;scheduler.pump();assert.equal(await scheduler.run('verification','two',async()=>2),2);scheduler.stop();
});
test('single-flight quote cache shares refreshes, expires strictly and bounds waiters',async()=>{
 let now=10,calls=0,release;const cache=new QuoteCache({now:()=>now,maxWaiters:2,maxEntries:2});
 const loader=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 const a=cache.get('rate',20,loader),b=cache.get('rate',20,loader);await pause();
 await assert.rejects(cache.get('rate',20,loader),/waiters_full/);release({rate:'1'});const results=await Promise.all([a,b]);assert.equal(calls,1);
 results[0].value.rate='mutated';assert.equal((await cache.get('rate',20,loader)).value.rate,'1');
 now=30;assert.equal((await cache.get('rate',20,async()=>{calls++;return {rate:'2'};})).value.rate,'2');assert.equal(calls,2);
 await assert.rejects(cache.get('failed',20,async()=>{throw Error('outage');}));assert.equal(cache.pending.size,0);
});
test('cache namespaces change with wallet, network, confirmation policy and credentials',()=>{
 const cache=new QuoteCache(),policy={asset:'LTC',wallet:'synthetic',network:'Mainnet',minimumConfirmations:3,key:'synthetic-key'};
 for(const key of ['wallet','network','minimumConfirmations','key'])assert.notEqual(cache.key(policy,'rate'),cache.key({...policy,[key]:'different'},'rate'));
});
test('work gate serializes each order but permits independent orders; key state drains',async()=>{
 const gate=new WorkGate({concurrency:2}),events=[];let release;
 const first=gate.run('order-a',async()=>{events.push('a');await new Promise(resolve=>{release=resolve;});events.push('a-done');});await pause();
 const duplicate=gate.run('order-a',async()=>events.push('a-next'));
 await gate.run('order-b',async()=>events.push('b'));assert.deepEqual(events,['a','b']);release();await Promise.all([first,duplicate]);await pause();
 assert.deepEqual(events,['a','b','a-done','a-next']);assert.equal(gate.diagnostics().keys,0);gate.stop();
});
test('work gate stop and queue deadline do not execute prohibited queued mutations',async()=>{
 const gate=new WorkGate({concurrency:1,maxQueue:1,waitMs:15});let release;
 const active=gate.run('a',()=>new Promise(resolve=>{release=resolve;}));await pause();
 await assert.rejects(gate.run('a',async()=>99),/queue_timeout/);
 const queued=gate.run('b',async()=>99);gate.stop();await assert.rejects(queued,/emergency_stop/);release();await active;
});
