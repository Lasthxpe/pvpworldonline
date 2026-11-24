import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {PostgresStore} from '../store.js';
import {startCoinremitter} from './production-bootstrap.js';
import {CoinremitterPurchases} from './purchase-service.js';
import {assertPaymentRuntime} from './runtime-authority.js';
import {paymentMonitoring,PaymentAlerts} from './monitoring.js';

function fixture(store){
 let now=1800000000000,creates=0;const invoices=new Map(),events=[];
 const game=new Engine([],{nearest:p=>({point:p})});game.join('synthetic-production','Synthetic');
 const runtime=new Runtime(game,store??{kind:'postgres',world:'synthetic-production',commit:async()=>{}});
 let record={version:'1',stopped:false,generation:crypto.randomUUID()};
 const policy={version:'1',environment:'production',checkout:true,settlement:true,maxFeePercent:10,wallets:{BTC:{wallet:'synthetic-wallet',network:'Bitcoin Main Net',minimumDeposit:'0.001',minimumConfirmations:'2'}}};
 const secrets={version:'1',wallets:{BTC:{key:'synthetic-key',password:'synthetic-password'}}};
 const control={read:async()=>record,persistStop:async value=>{record=value;}};
 const credentials={read:async name=>name==='wallet-policy.json'?policy:secrets};
 const env={COINREMITTER_MODE:'production',COINREMITTER_PRIVATE_DIR:'/synthetic/credentials',COINREMITTER_CONTROL_DIR:'/synthetic/control',COINREMITTER_START_GENERATION:record.generation};
 const app={production:true,origin:'https://synthetic.invalid',world:runtime.store.world};
 const adapter={wallet:async()=>({wallet_id:'synthetic-wallet',coin_symbol:'BTC',blockchain_network_name:'Bitcoin Main Net',minimum_deposit_amount:'0.001'}),
 rate:async()=>[{short_name:'BTC',price:'0.01'}],metadata:async()=>[{coin_symbol:'BTC',network_name:'Bitcoin Main Net',fees:{low:{transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0.000001',processing_fee:'0.23'}}}],
 create:async fields=>{creates++;const row={id:'provider_'+creates,invoice_id:'invoice_'+creates,url:'https://invoice.coinremitter.com/view/provider_'+creates,
 wallet_id:'synthetic-wallet',coin_symbol:'BTC',custom_data1:fields.custom_data1,custom_data2:fields.custom_data2,fiat_currency:'USD',usd_amount:fields.amount,
 total_amount:{USD:fields.amount,BTC:String(Number(fields.amount)*0.01)},paid_amount:{USD:'0',BTC:'0'},status:'Pending',status_code:0,payment_history:[],expire_on_timestamp:String(now+1800000)};
 assert.equal(fields.notify_url,app.origin+'/api/payments/coinremitter/ipn');invoices.set(row.invoice_id,row);return structuredClone(row);},
 get:async id=>{const row=structuredClone(invoices.get(id));return {...row,status:'Paid',status_code:1,paid_amount:row.total_amount,payment_history:[{txid:'synthetic-tx',amount:row.total_amount.BTC,confirmation:'2',required_confirmations:'2'}]};}};
 const options={env,files:dir=>dir===env.COINREMITTER_PRIVATE_DIR?credentials:control,adapters:{BTC:adapter},now:()=>now,observe:event=>events.push(event)};
 return {runtime,game,env,app,options,policy,control,events,creates:()=>creates,record:()=>record,advance:ms=>{now+=ms;}};
}

test('production bootstrap consumes permission before synthetic checkout and remains stopped on restart',async()=>{
 const f=fixture(),service=await startCoinremitter(f.runtime,f.app,f.options);
 assert.equal(service.bootstrapStatus.ready,true);assert.equal(f.record().stopped,true);
 const order=await service.create('synthetic-production',1000,'production-fixture','btc');
 await service.check(order.id);f.advance(1000);await service.check(order.id);
 assert.equal(f.game.state.players['synthetic-production'].commerce.balanceCents,1500);
 await service.create('synthetic-production',1000,'production-fixture','btc');assert.equal(f.creates(),1);
 const restart=await startCoinremitter(f.runtime,f.app,f.options);assert.equal(restart.status('synthetic-production').enabled,false);
 restart.publishAlerts();assert.equal(f.events.at(-1).bootstrap.error,'payment_bootstrap_refused');
 await service.operation({type:'stop'});assert.equal(service.settlementEnabled,false);
});

test('disabled bootstrap does not read files; invalid context/config/permission fails closed and sanitized',async()=>{
 const f=fixture();let reads=0;
 const disabled=await startCoinremitter(f.runtime,f.app,{env:{},files:()=>{reads++;throw Error('private');}});
 assert.equal(disabled.settlementEnabled,false);assert.equal(reads,0);
 assert.throws(()=>new CoinremitterPurchases(f.runtime,{environment:'production',enabled:true,settlement:true,wallets:{}}));
 for(const mutate of [x=>{x.env.COINREMITTER_MODE='invalid';},x=>{x.app.production=false;},x=>{x.app.origin='http://synthetic.invalid';},
 x=>{x.env.COINREMITTER_CONTROL_DIR=x.env.COINREMITTER_PRIVATE_DIR;},x=>{delete x.env.COINREMITTER_START_GENERATION;},
 x=>{x.control.persistStop=async()=>{throw Error('private');};},x=>{x.policy.wallets.BTC.network='TestNet';},
 x=>{x.runtime.store.kind='file';},x=>{x.app.world='wrong';},x=>{x.game.state.coinremitterExperiment='wrong';},x=>{x.runtime.failed=true;}]){
  const x=fixture();mutate(x);const service=await startCoinremitter(x.runtime,x.app,x.options);
  assert.equal(service.settlementEnabled,false);assert.equal(service.bootstrapStatus.error,'payment_bootstrap_refused');assert.equal(JSON.stringify(service.diagnostics()).includes('synthetic-password'),false);
 }
});

test('production authority fences store replacement and isolated profiles still require their marker',async()=>{
 const f=fixture(),service=await startCoinremitter(f.runtime,f.app,f.options);
 assert.throws(()=>assertPaymentRuntime(f.runtime,{environment:'production',wallets:{}}));
 assert.throws(()=>assertPaymentRuntime(f.runtime,{environment:'qualification'}));
 f.runtime.store={...f.runtime.store};await assert.rejects(service.quote('btc',1000));
});

test('durable stop waits for an already-admitted settlement COMMIT without revoking that purchase',async()=>{
 const f=fixture(),service=await startCoinremitter(f.runtime,f.app,f.options);
 const order=await service.create('synthetic-production',1000,'admitted-before-stop','btc');await service.check(order.id);f.advance(1000);
 let release,entered;const started=new Promise(resolve=>{entered=resolve;});
 f.runtime.store.commit=async(_state,context)=>{if(context.reason==='payment.coinremitter.settlement'){entered();await new Promise(resolve=>{release=resolve;});}};
 const purchase=service.check(order.id);await started;
 let acknowledged=false;const stopped=service.operation({type:'stop'}).then(value=>{acknowledged=true;return value;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(acknowledged,false);assert.equal(service.settlementEnabled,false);
 release();await purchase;await stopped;assert.equal(f.game.state.players['synthetic-production'].commerce.balanceCents,1500);
 await assert.rejects(service.check(order.id));
});

test('bounded monitoring reports uncertainty/backlog without private fields and blocks only new checkout',async()=>{
 const f=fixture(),service=await startCoinremitter(f.runtime,f.app,f.options);
 const order=await service.create('synthetic-production',1000,'monitoring-fixture','btc');
 f.advance(301000);const metrics=service.diagnostics();assert.equal(metrics.blockNewCheckout,true);assert.equal(metrics.overdue,1);
 assert.equal(JSON.stringify(metrics).includes(order.id),false);assert.throws(()=>service.quote('btc',1000));
 assert.equal((await service.create('synthetic-production',1000,'monitoring-fixture','btc')).id,order.id);
 await assert.rejects(service.create('synthetic-production',1000,'monitoring-another','btc'));
 service.publishAlerts();service.publishAlerts();assert.equal(f.events.length,1);f.advance(60000);service.publishAlerts();assert.equal(f.events.length,2);
 await service.maintenance();assert.equal(f.game.state.players['synthetic-production'].commerce.balanceCents,0);
 assert.equal(service.diagnostics().overdue,0);
});

test('monitoring excludes other providers, detects malformed/oversized sets and throttles alert sink failures',()=>{
 const state={paymentOrders:{other:{provider:'nowpayments'},bad:{provider:'coinremitter',mode:'live'}}};
 assert.equal(paymentMonitoring(state,1800000000000).incomplete,true);
 state.paymentOrders=Object.fromEntries(Array.from({length:10001},(_,i)=>[i,{provider:'nowpayments'}]));assert.equal(paymentMonitoring(state,0).blockNewCheckout,true);
 const alerts=new PaymentAlerts(()=>{throw Error('sink');},()=>0);alerts.publish({attentionRequired:true});alerts.publish({attentionRequired:false});alerts.publish({attentionRequired:true});
});

test('monitoring distinguishes terminal/delivered, hard reviews, failed checks and invalid timestamps',()=>{
 const base={provider:'coinremitter',mode:'live',asset:'BTC',cents:1000,createdAt:1000,status:'waiting',reviews:{},reconciliation:{nextAt:2000}};
 const orders={delivered:{...base,creditedAt:3000},expired:{...base,observation:{status:'Expired'}},cancelled:{...base,observation:{status:'Cancelled'}},
  failed:{...base,status:'creation_unknown',reviews:{incident:{code:'refund',state:'open'}},reconciliation:{halted:true,failures:1,nextAt:2000}},
  badTime:{...base,createdAt:'invalid'},badNext:{...base,reconciliation:{nextAt:'invalid'}}};
 const result=paymentMonitoring({paymentOrders:orders},400000);assert.equal(result.delivered,1);assert.equal(result.pending,3);
 assert.equal(result.halted,1);assert.equal(result.failing,1);assert.equal(result.uncertain,1);assert.equal(result.review,1);assert.equal(result.incomplete,true);
});

test('PG17 production bootstrap persists synthetic delivery and receipts with the existing transaction',
 {skip:process.env.COINREMITTER_ISOLATED!=='1'},async()=>{
 const store=await new PostgresStore({world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-',''),databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL}).open();
 try{
  const f=fixture(store);await f.runtime.run(()=>{},{reason:'test.production-bootstrap'});
  const service=await startCoinremitter(f.runtime,f.app,f.options),order=await service.create('synthetic-production',1000,'postgres-bootstrap','btc');
  await service.check(order.id);f.advance(1000);await service.check(order.id);
  assert.equal(f.game.state.players['synthetic-production'].commerce.balanceCents,1500);
  assert.equal((await store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].n,1);
 }finally{await store.close();}
});
