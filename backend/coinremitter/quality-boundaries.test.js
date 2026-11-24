import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CoinremitterAdapter,retryAfterMs} from './adapter.js';
import {ProviderScheduler} from './provider-scheduler.js';
import {config} from './testing.fixture.mjs';
import {paymentFixture} from '../fixtures/payment-infrastructure.js';
import {PaymentCheckoutRouter} from '../payment-checkout-router.js';
import {PaymentRecords} from '../payment-records.js';
import {rawPaymentAttention} from '../payment-history-page.js';

test('provider Retry-After supports HTTP dates and bounded decimal seconds without accepting malformed input',()=>{
 const now=Date.UTC(2026,10,24,12);
 for(const value of [undefined,7,'x'.repeat(129),'invalid','Sun, 99 Xxx 2026 00:00:00 GMT',new Date(now-5000).toUTCString()])assert.equal(retryAfterMs(value,now),60000);
 assert.equal(retryAfterMs('0',now),1000);assert.equal(retryAfterMs('1.5',now),1500);
 assert.equal(retryAfterMs('99999999999999',now),86400000);assert.equal(retryAfterMs(new Date(now+5000).toUTCString(),now),5000);
});

test('real adapter uses reserved scheduler classes, deadlines and cancellation with synthetic HTTP responses',async()=>{
 const scheduler=new ProviderScheduler(),classes=[],run=scheduler.run.bind(scheduler);scheduler.run=(kind,...args)=>{classes.push(kind);return run(kind,...args);};
 const adapter=new CoinremitterAdapter(config,{fetcher:async url=>Response.json({success:true,data:url.includes('/rate/')?[]:{}})}).useScheduler(scheduler,'synthetic-wallet',()=>{});
 await adapter.wallet();await adapter.wallet({priority:'creation'});await adapter.get('synthetic');await adapter.get('synthetic',{priority:'recovery'});
 await adapter.rate('TCN');await adapter.create({amount:'1'});await adapter.metadata();await adapter.metadata({priority:'creation'});
 assert.deepEqual(classes,['verification','creation','verification','recovery','quote','creation','quote','creation']);
 const plain=new CoinremitterAdapter(config,{fetcher:async()=>Response.json({success:true,data:[]})});assert.deepEqual(await plain.metadata(),[]);
 scheduler.stop();
 for(const providerFailure of [false,true]){
  const lane=new ProviderScheduler(),api=new CoinremitterAdapter(config,{timeoutMs:5,fetcher:async()=>{if(providerFailure)throw Error('synthetic provider outage');return new Promise(()=>{});}}).useScheduler(lane,'test',()=>{});
  await assert.rejects(api.wallet(),new RegExp(providerFailure?'provider_unavailable':'provider_timeout'));lane.stop();
 }
 const halted=new ProviderScheduler(),closed=new CoinremitterAdapter(config).useScheduler(halted,'test',()=>{throw Error('synthetic guard refusal');});
 await assert.rejects(closed.get('test',{priority:'recovery'}),/guard refusal/);await assert.rejects(closed.wallet(),/guard refusal/);halted.stop();
});

test('development history remains complete, owner-scoped and compatible with synchronous status providers',async()=>{
 const f=paymentFixture(),legacy={status:()=>({orders:[],enabled:false})},router=new PaymentCheckoutRouter(legacy,null);
 assert.deepEqual(await router.statusAsync('synthetic-0'),legacy.status());f.game.state.paymentOrders={};
 for(let i=0;i<21;i++)f.game.state.paymentOrders['test-'+i]={id:'test-'+i,player:'synthetic-0',cents:100,createdAt:1+i,status:'waiting',checks:[]};
 const first=await router.history(f.runtime,'synthetic-0'),last=await router.history(f.runtime,'synthetic-0',first.next);
 assert.equal(first.orders.length,20);assert.equal(last.orders.length,1);assert.equal(last.next,null);assert.equal((await router.history(f.runtime,'synthetic-1')).orders.length,0);
 f.service.stop();
});

test('financial working-set eviction rejects pinned, uncommitted and changed rows',()=>{
 const store={world:'test',baseline:{records:new Map()}},records=new PaymentRecords(store),row={id:'test'};
 assert.equal(records.canEvict('test',row),false);store.baseline.records.set('paymentOrders:test',JSON.stringify({data:row}));assert.equal(records.canEvict('test',row),true);
 records.pins.set('test',1);assert.equal(records.canEvict('test',row),false);records.pins.clear();assert.equal(records.canEvict('test',{id:'changed'}),false);
});

test('attention ordering retains financial, pending and malformed review evidence',()=>{
 for(const row of [{},{reviews:{x:null}},{reviews:{x:{state:'open'}}},{creditedAt:1,reconciliation:{halted:true}},{creditedAt:1,reconciliation:{x:{halted:true}}}])assert.ok(rawPaymentAttention(row));
 for(const row of [{creditedAt:1,reviews:{x:{state:'reviewed'}}},{creditedAt:1,reconciliation:{x:{halted:false}}},{status:'failed'}])assert.equal(!!rawPaymentAttention(row),false);
});

test('invoice binding retains review when account disappears or created response is not qualified',async()=>{
 for(const scenario of ['deleted','schema','minimum']){
  const f=paymentFixture(),create=f.adapters.BTC.create,wallet=f.adapters.BTC.wallet;let reads=0;
  if(scenario==='minimum')f.adapters.BTC.wallet=async()=>({...await wallet(),minimum_deposit_amount:++reads>1?'0.002':'0.001'});
  f.adapters.BTC.create=async fields=>{const row=await create(fields);if(scenario==='deleted')await f.runtime.run(g=>{g.state.players['synthetic-0'].deleted=true;},{reason:'synthetic.account-unavailable'});if(scenario==='schema')row.status='unsupported';return row;};
  const order=await f.service.create('synthetic-0',1000,'edge-creation-'+scenario,'btc');
  assert.equal(order.status,scenario==='minimum'?'waiting':'review');assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);f.service.stop();
 }
});
