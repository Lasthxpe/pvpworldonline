import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paymentFixture} from '../fixtures/payment-infrastructure.js';
import {lateEvidenceHash} from './late-permission.js';
import {digest} from './values.js';
import {infrastructureConfig} from './infrastructure-config.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {FileStore} from '../store.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));

for(const count of [999,1000,1001,100000])test(`${count} credited histories do not consume new-intent capacity`,()=>{
 const f=paymentFixture(),orders=f.game.state.paymentOrders={};
 for(let i=0;i<count;i++)orders['old-'+i]={id:'old-'+i,player:'synthetic-0',provider:'coinremitter',status:'credited',creditedAt:1700000000000,createdAt:1600000000000,recordType:'coinremitterOrder'};
 const result=f.service.services.BTC.newIntent(f.game,'synthetic-0',1000,'after-historical-orders');
 assert.equal(result.created,true);assert.equal(Object.keys(orders).length,count+1);
});

test('independent quotes share refreshes; a slow check cannot block warm quotes',async()=>{
 const f=paymentFixture(),quotes=await Promise.all(Array.from({length:50},(_,i)=>f.service.quote('btc',1000+i)));
 assert.equal(quotes.length,50);assert.deepEqual(f.calls,{wallet:1,rate:1,metadata:1,create:0,get:0});
 const order=await f.service.create('synthetic-0',1000,'slow-check-quote-test','btc');
 let release;const get=f.adapters.BTC.get;f.adapters.BTC.get=id=>new Promise(resolve=>{release=()=>get(id).then(resolve);});
 const pending=f.service.check(order.id);while(!release)await turn();
 const quote=await f.service.quote('btc',1100);assert.equal(quote.eligible,true);release();await pending;f.service.stop();
});

test('callback during independent Paid read prevents stale settlement, including simultaneous same-order checks',async()=>{
 const f=paymentFixture(),order=await f.service.create('synthetic-0',1000,'generation-race-order','btc');
 await f.service.check(order.id);f.advance(1001);
 let release;const get=f.adapters.BTC.get;f.adapters.BTC.get=id=>new Promise(resolve=>{release=()=>get(id).then(resolve);});
 const pending=f.service.check(order.id);while(!release)await turn();
 const saved=f.game.state.paymentOrders[order.id];
 await f.service.notification({id:saved.providerId,invoice_id:saved.invoice,status:'Pending'});
 release();await pending;assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);
 assert.ok(Object.values(saved.reviews).some(row=>row.code==='notification_during_verification'));
 f.adapters.BTC.get=get;await Promise.all([f.service.check(order.id),f.service.check(order.id)]);
 assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);f.service.stop();
});

test('stop aborts active provider work and queued financial work without granting',async()=>{
 const f=paymentFixture(),order=await f.service.create('synthetic-0',1000,'stop-race-order','btc');
 let entered=false;f.adapters.BTC.get=()=>{entered=true;return new Promise(()=>{});};
 const active=f.service.check(order.id);while(!entered)await turn();
 const queued=f.service.check(order.id);await f.service.stop();
 const results=await Promise.allSettled([active,queued]);assert.equal(results.every(row=>row.status==='rejected'),true);
 assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);assert.equal(f.service.scheduler.count(),0);
});

test('known undispatched create is retained as failed; ambiguous create remains unresolved and is never retried',async()=>{
 for(const notSent of [true,false]){
  const f=paymentFixture();let creates=0;
  f.adapters.BTC.create=async()=>{creates++;throw Object.assign(Error('synthetic failure'),{code:'coinremitter_provider_queue_timeout',...(notSent?{providerDispatched:false}:{})});};
  await assert.rejects(f.service.create('synthetic-0',1000,'known-v-ambiguous','btc'));
  const order=Object.values(f.game.state.paymentOrders).find(row=>row.recordType==='coinremitterOrder');
  assert.equal(order.status,notSent?'creation_rejected':'creation_unknown');
  const retry=await f.service.create('synthetic-0',1000,'known-v-ambiguous','btc');assert.equal(retry.status,notSent?'failed':'creation_unknown');assert.equal(creates,1);f.service.stop();
 }
});

test('durable provider failure backoff is bounded, honors Retry-After, and queue pressure is deferred without halting',async()=>{
 const f=paymentFixture(),order=await f.service.create('synthetic-0',1000,'outage-recovery-order','btc'),asset=f.service.services.BTC;
 asset.config.retryRandom=()=>0;
 await asset.recordFailure(order.id,{code:'coinremitter_provider_rate_limit',retryAfterMs:120000});
 let r=f.game.state.paymentOrders[order.id].reconciliation;assert.equal(r.failures,1);assert.equal(r.nextAt,f.now()+120000);
 await asset.recordFailure(order.id,{code:'coinremitter_provider_queue_timeout'});r=f.game.state.paymentOrders[order.id].reconciliation;assert.equal(r.failures,1);assert.equal(!!r.halted,false);
 f.advance(120001);await f.service.check(order.id);assert.equal(f.game.state.paymentOrders[order.id].reconciliation.failures,0);f.service.stop();
});

test('late evidence retains old parser fingerprints despite PostgreSQL JSONB key ordering',()=>{
 const order={wallet:'w',invoice:'i',providerId:'p',asset:'LTC',cents:100,compatibilityExpiresAt:1800000000000};
 const parsed={status:'Paid',money:{usd:'1',totalUSD:'1',due:'1',totalCrypto:'1',paid:'1',paidUSD:'1'},history:[{transaction:'t',amount:'1',confirmed:true}]};
 const original=digest({wallet:order.wallet,invoice:order.invoice,providerId:order.providerId,asset:order.asset,cents:order.cents,status:parsed.status,money:parsed.money,history:parsed.history,expiresAt:order.compatibilityExpiresAt});
 const reorder=value=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reorder(item)])):value;
 assert.equal(lateEvidenceHash(order,parsed),original);assert.equal(lateEvidenceHash(order,reorder(parsed)),original);
});

test('invalid configuration fails closed; settlement reservation cannot be removed',()=>{
 assert.equal(infrastructureConfig().scheduler.reserve,20);
 for(const env of [{COINREMITTER_PROVIDER_LIMIT:'56'},{COINREMITTER_SETTLEMENT_RESERVE:'0'},{COINREMITTER_PAYMENT_CONCURRENCY:'4'},{COINREMITTER_UNRESOLVED_LIMIT:'1025'}])assert.throws(()=>infrastructureConfig(env));
});

test('FileStore development restart preserves full evidence and duplicate delivery does not change balances',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-payment-development-')),file=path.join(directory,'synthetic.json');
 const store=new FileStore(file);store.world='coinremitter-test-'+crypto.randomUUID().replaceAll('-','');
 try{
  const f=paymentFixture({store}),order=await f.service.create('synthetic-0',1000,'development-restart','btc');
  await f.service.check(order.id);f.advance(1001);await f.service.check(order.id);await f.service.check(order.id);
  assert.equal(f.service.diagnostics().replays.deliveredOrderRechecks,1);f.service.stop();
  const state=await store.load(),reopened=paymentFixture({store,state});
  const previous=await reopened.service.create('synthetic-0',1000,'development-restart','btc');assert.equal(previous.id,order.id);
  assert.equal(reopened.calls.create,0);assert.equal(reopened.game.state.players['synthetic-0'].commerce.balanceCents,1500);
  assert.equal(Object.keys(state.paymentOrders).length,3);assert.equal(reopened.service.diagnostics().replays.duplicateCreateRequests,1);reopened.service.stop();
 }finally{await fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});await fs.rmdir(directory);}
});
