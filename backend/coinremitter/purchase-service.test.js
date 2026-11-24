import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {PostgresStore} from '../store.js';
import {CoinremitterPurchases} from './purchase-service.js';
import {CoinremitterAdapter} from './adapter.js';
import {callbackFields} from './http.js';
import {Readable} from 'node:stream';
import {checkoutPresentation,coinOptions,coinMinimums} from '../../assets/payment-provider-ui.js';
import {paymentHistory} from '../../assets/payment-history.js';
import {recoverPurchase} from './purchase-recovery.js';
import {checkoutError} from './purchase-public.js';
import {PaymentStopLatch} from './stop-latch.js';

function fixture(store,stopLatch=null){
  let now=1800000000000,creates=0,gets=0;const saved=new Map();
  const world=store?.world??'coinremitter-test-'+crypto.randomUUID().replaceAll('-','');
  const game=new Engine([],{nearest:point=>({point})});game.join('synthetic','Synthetic');game.state.coinremitterExperiment=world;
  const runtime=new Runtime(game,store??{world,commit:async()=>{}});
  const policy={wallet:'synthetic_wallet',merchant:null,network:'Bitcoin Main Net',minimumDeposit:'0.001',minimumConfirmations:2};
  const config={enabled:true,settlement:true,environment:'qualification',wallets:{BTC:policy}};
  const adapter={wallet:async()=>({wallet_id:policy.wallet,coin_symbol:'BTC',blockchain_network_name:policy.network,minimum_deposit_amount:'0.001'}),
    rate:async()=>[{short_name:'BTC',price:'0.01'}],
    metadata:async()=>[{coin_symbol:'BTC',network_name:policy.network,fees:{low:{transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0.000001',processing_fee:'0.23'}}}],
    create:async fields=>{creates++;const data={id:'provider_'+creates,invoice_id:'invoice_'+creates,url:'https://invoice.coinremitter.com/view/provider_'+creates,
      wallet_id:policy.wallet,coin_symbol:'BTC',custom_data1:fields.custom_data1,custom_data2:fields.custom_data2,fiat_currency:'USD',usd_amount:fields.amount,
      total_amount:{USD:fields.amount,BTC:String(Number(fields.amount)*0.01)},paid_amount:{USD:'0',BTC:'0'},status:'Pending',status_code:0,payment_history:[],expire_on_timestamp:String(now+1800000)};
      saved.set(data.invoice_id,data);return structuredClone(data);},
    get:async id=>{gets++;const data=structuredClone(saved.get(id));data.status='Paid';data.status_code=1;
      data.paid_amount={USD:data.usd_amount,BTC:data.total_amount.BTC};
      data.payment_history=[{txid:'transaction_'+id,amount:data.total_amount.BTC,confirmation:'2',required_confirmations:'1'}];return data;}};
  const service=new CoinremitterPurchases(runtime,config,{BTC:adapter},()=>now,stopLatch);
  return {game,runtime,service,config,adapter,policy,advance:ms=>{now+=ms;},counts:()=>({creates,gets}),saved};
}

test('disabled server instance cannot call providers; active mode remains isolated and qualification-only',async()=>{
  const f=fixture(),disabled=new CoinremitterPurchases(f.runtime);
  assert.equal(disabled.status('synthetic').enabled,false);assert.deepEqual(await disabled.reconcile(),{checked:false});
  assert.throws(()=>disabled.create('synthetic',1000,'request-disabled','btc'));
  assert.throws(()=>new CoinremitterPurchases(f.runtime,{...f.config,environment:'live'},{BTC:f.adapter}));
  assert.throws(()=>new CoinremitterPurchases(new Runtime(f.game,{world:'production'}),f.config,{BTC:f.adapter}));
});

test('Create-only validation probes never grant or swallow a known invoice notification',async()=>{
 const f=fixture(),existing=await f.service.create('synthetic',1000,'existing-for-probe','btc');
 const first=f.saved.get(f.game.state.paymentOrders[existing.id].invoice),create=f.adapter.create;
 f.adapter.create=async fields=>{
  assert.equal(f.service.validationActive,true);
  assert.deepEqual(await f.service.receiveCallback({}),{validationProbe:true});
  assert.deepEqual(await f.service.receiveCallback({id:'unknown',invoice_id:'unknown'}),{validationProbe:true});
  assert.equal((await f.service.receiveCallback({id:first.id,invoice_id:first.invoice_id,status:'Paid'})).ok,true);
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  return create(fields);
 };
 await f.service.create('synthetic',1000,'new-for-validation','btc');assert.equal(f.service.validationActive,false);
 await assert.rejects(f.service.receiveCallback({}),/unknown_invoice/);
 f.service.stop();await assert.rejects(f.service.receiveCallback({}),/settlement_disabled/);
});
test('failed Create closes the validation window and runtime failure cannot acknowledge a probe',async()=>{
 const f=fixture();f.adapter.create=async()=>{f.runtime.failed=true;await assert.rejects(f.service.receiveCallback({}),/runtime_unavailable/);throw Error('synthetic failure');};
 await assert.rejects(f.service.create('synthetic',1000,'failed-validation','btc'));assert.equal(f.service.validationActive,false);
});

test('checkout, untrusted callbacks and two-read reconciliation grant one paid receipt with the existing bonus',async()=>{
  const f=fixture();const quote=await f.service.quote('btc',1000);assert.equal(quote.minimumCents,10);
  const order=await f.service.create('synthetic',1000,'purchase-request','btc');assert.equal(order.status,'waiting');
  await f.service.create('synthetic',1000,'purchase-request','btc');assert.equal(f.counts().creates,1);
  await assert.rejects(f.service.create('synthetic',2000,'purchase-request','btc'));
  const current=f.game.state.paymentOrders[order.id];
  await f.service.notification({id:current.providerId,invoice_id:current.invoice,status:'Paid'});
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  await f.service.reconcile();assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  f.advance(1000);await f.service.reconcile();assert.equal(f.game.state.players.synthetic.commerce.balanceCents,1500);
  const count=f.counts().gets;f.advance(60000);await f.service.reconcile();assert.equal(f.counts().gets,count);
  assert.equal(f.service.status('another').orders.length,0);assert.equal(JSON.stringify(f.service.status('synthetic')).includes('synthetic_wallet'),false);
});

test('outage, uncertain Create, duplicate retries, body deadline, backpressure and stop fail safely',async()=>{
  const f=fixture();f.adapter.create=async()=>{throw Object.assign(Error('private failure'),{code:'coinremitter_provider_timeout'});};
  await assert.rejects(f.service.create('synthetic',1000,'uncertain-request','btc'));
  const retried=await f.service.create('synthetic',1000,'uncertain-request','btc');assert.equal(retried.status,'creation_unknown');
  f.runtime.depth=4;await assert.rejects(f.service.quote('btc',1000));f.runtime.depth=0;
  f.service.stop();assert.deepEqual(await f.service.reconcile(),{checked:false});await assert.rejects(f.service.check(retried.id));
  const hanging=new Readable({read(){}});hanging.headers={'content-type':'multipart/form-data; boundary=x'};
  await assert.rejects(callbackFields(hanging,{timeoutMs:5}),/Callback body deadline/);
});

test('global emergency stop fences an authenticated response already in flight',async()=>{
  const f=fixture(),order=await f.service.create('synthetic',1000,'stop-in-flight','btc');
  await f.service.check(order.id);f.advance(1000);
  let release,started;const ready=new Promise(resolve=>{started=resolve;}),get=f.adapter.get;
  f.adapter.get=async id=>{started();await new Promise(resolve=>{release=resolve;});return get(id);};
  const pending=f.service.check(order.id);await ready;f.service.stop();release();
  await assert.rejects(pending);assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
});

test('optional durable stop fences in-flight qualification grants and acknowledges only persisted stop',async()=>{
  const generation='12345678-1234-1234-1234-123456789abc';
  let record={version:'1',stopped:false,generation},releaseWrite,startedWrite;
  const writeStarted=new Promise(resolve=>{startedWrite=resolve;});
  const files={read:async()=>record,persistStop:async value=>{startedWrite();await new Promise(resolve=>{releaseWrite=resolve;});record=value;}};
  const latch=await PaymentStopLatch.open(files,{permitGeneration:generation}),f=fixture(undefined,latch);
  const order=await f.service.create('synthetic',1000,'durable-stop-request','btc');await f.service.check(order.id);f.advance(1000);
  let releaseGet,startedGet;const ready=new Promise(resolve=>{startedGet=resolve;}),get=f.adapter.get;
  f.adapter.get=async id=>{startedGet();await new Promise(resolve=>{releaseGet=resolve;});return get(id);};
  const pending=f.service.check(order.id);await ready;
  let acknowledged=false;const stop=f.service.operation({provider:'coinremitter',type:'stop'}).then(value=>{acknowledged=true;return value;});
  await writeStarted;assert.equal(acknowledged,false);assert.equal(f.service.settlementEnabled,false);
  releaseGet();await assert.rejects(pending);assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  releaseWrite();assert.deepEqual(await stop,{stopped:true});assert.equal(record.stopped,true);
  const reopened=await PaymentStopLatch.open(files,{permitGeneration:generation});
  const restarted=new CoinremitterPurchases(f.runtime,f.config,{BTC:f.adapter},()=>1800000002000,reopened);
  assert.equal(restarted.settlementEnabled,false);await assert.rejects(restarted.check(order.id));
});

test('creation cannot expose an already-paid invoice; old obligations keep their original deposit floor',async()=>{
  const suspicious=fixture(),create=suspicious.adapter.create;
  suspicious.adapter.create=async fields=>({...await create(fields),status:'Paid',status_code:1});
  const held=await suspicious.service.create('synthetic',1000,'paid-on-creation','btc');
  assert.equal(held.status,'review');assert.equal(held.url,null);
  const f=fixture(),order=await f.service.create('synthetic',1000,'minimum-purchase','btc');
  const wallet=f.adapter.wallet;f.adapter.wallet=async()=>({...await wallet(),minimum_deposit_amount:'1'});
  f.advance(120001); // The quote cache is an explicit estimate; expire its wallet data.
  assert.equal((await f.service.quote('btc',1000)).eligible,false);
  await f.service.check(order.id);f.advance(1000);await f.service.check(order.id);
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents,1500);
  f.service.config.enabled=false;
  await f.service.check(order.id);assert.equal(f.game.state.players.synthetic.commerce.credits.length,2);
});

test('merchant fee floor is enforced before Create and again before exposing a repriced invoice',async()=>{
  const f=fixture(),metadata=f.adapter.metadata;
  f.adapter.metadata=async()=>{const rows=await metadata();rows[0].fees.low.transaction_fee='0.01';return rows;};
  const quote=await f.service.quote('btc',1000);assert.equal(quote.eligible,false);
  await assert.rejects(f.service.create('synthetic',1000,'below-fee-floor','btc'));assert.equal(f.counts().creates,0);
  const moved=fixture(),meta=moved.adapter.metadata,create=moved.adapter.create;
  moved.adapter.metadata=async()=>{const rows=await meta();rows[0].fees.low.transaction_fee='0.001';return rows;};
  moved.adapter.create=async fields=>{const data=await create(fields);data.total_amount.BTC='0.005';return data;};
  const held=await moved.service.create('synthetic',1000,'repriced-invoice','btc');assert.equal(held.status,'review');assert.equal(held.url,null);
  const direct=fixture();const unsafe=await direct.service.services.BTC.create('synthetic',1000,'missing-fee-quote');
  assert.equal(unsafe.status,'review');assert.equal(unsafe.url,null);
});

test('quiet terminal invoices back off; a late callback triggers verification and review without a credit',async()=>{
  const f=fixture(),order=await f.service.create('synthetic',1000,'terminal-invoice','btc'),get=f.adapter.get;
  f.adapter.get=async id=>{const data=await get(id);return {...data,status:'Expired',status_code:4,paid_amount:{USD:'0',BTC:'0'},payment_history:[]};};
  await f.service.check(order.id);const count=f.counts().gets;f.advance(60000);await f.service.reconcile();assert.equal(f.counts().gets,count);
  f.adapter.get=get;const saved=f.game.state.paymentOrders[order.id];
  await f.service.notification({id:saved.providerId,invoice_id:saved.invoice,status:'Paid'});await f.service.reconcile();
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);assert.equal(f.service.status('synthetic').orders[0].reviewRequired,true);
});

test('qualified coordinator refuses mixed TCN worlds and orphaned wallet rotation',async()=>{
  const f=fixture();f.game.state.coinremitterCompatibilityProfile='tcn-wallet-v1';
  assert.throws(()=>new CoinremitterPurchases(f.runtime,f.config,{BTC:f.adapter}));
  delete f.game.state.coinremitterCompatibilityProfile;
  await f.service.create('synthetic',1000,'wallet-rotation','btc');
  assert.throws(()=>new CoinremitterPurchases(f.runtime,{...f.config,wallets:{BTC:{...f.policy,wallet:'another_wallet'}}},{BTC:f.adapter}));
});

test('operator recovery binds the original uncertain invoice without granting; incidents never confiscate funds',async()=>{
  const f=fixture(),create=f.adapter.create;
  f.adapter.create=async fields=>{await create(fields);throw Object.assign(Error('lost response'),{code:'coinremitter_provider_timeout'});};
  await assert.rejects(f.service.create('synthetic',1000,'recover-purchase','btc'));
  const order=Object.values(f.game.state.paymentOrders).find(o=>o.provider==='coinremitter');
  const action={provider:'coinremitter',type:'recover',orderId:order.id,expectedCents:1000,invoice:'invoice_1',requestId:'recovery-request'};
  await f.service.operation(action);assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  const gets=f.counts().gets;
  await f.service.operation(Object.fromEntries(Object.entries(action).reverse()));assert.equal(f.counts().gets,gets);assert.equal(f.counts().creates,1);
  await f.service.check(order.id);f.advance(1000);await f.service.check(order.id);assert.equal(f.game.state.players.synthetic.commerce.balanceCents,1500);
  for(const type of ['open_dispute','record_refund'])await f.service.operation({provider:'coinremitter',type,orderId:order.id,expectedCents:1000,requestId:'incident-'+type,reference:'synthetic_reference'});
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents,1500);assert.equal(f.service.status('synthetic').orders[0].reviewRequired,true);
  const report=await f.service.operation({type:'report'});assert.equal(report.orders[0].cases.filter(row=>['open_dispute','record_refund'].includes(row.code)).length,2);
  await assert.rejects(f.service.operation({...action,requestId:'new-recovery',expectedCents:999}));
  await assert.rejects(f.service.operation({...action,untrusted:'extra'}));
  await f.service.operation({type:'stop'});assert.equal((await f.service.operation({type:'report'})).metrics.emergencyStop,true);
});

test('purchase intent validates account, price, nonce and bounds independently of the outer coordinator',async()=>{
  for(const kind of ['missing','deleted','deleting','price','nonce','quota','rate']){
    const f=fixture(),leaf=f.service.services.BTC;
    if(kind==='deleted')f.game.state.players.synthetic.deleted=true;
    if(kind==='deleting')f.game.state.accountLifecycle={synthetic:{pending:true}};
    if(kind==='quota')f.game.state.paymentOrders=Object.fromEntries(Array.from({length:1000},(_,i)=>['f'+i,{}]));
    if(kind==='rate')f.game.state.paymentOrders=Object.fromEntries(Array.from({length:5},(_,i)=>['f'+i,{player:'synthetic',createdAt:1800000000000}]));
    assert.throws(()=>leaf.newIntent(f.game,kind==='missing'?'missing':'synthetic',kind==='price'?0:1000,kind==='nonce'?'short':'valid-request'));
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  }
  const f=fixture(),leaf=f.service.services.BTC;await f.service.create('synthetic',1000,'same-request','btc');
  assert.equal(leaf.newIntent(f.game,'synthetic',1000,'same-request').created,false);
  assert.throws(()=>leaf.newIntent(f.game,'synthetic',1001,'same-request'));
});

test('recovery rejects conflicting operations, budget overflow, changed authoritative price and expired funding',async()=>{
  for(const kind of ['reused','budget','concurrent-price','late']){
    const f=fixture(),create=f.adapter.create;
    f.adapter.create=async fields=>{await create(fields);throw Error('lost reply');};
    await assert.rejects(f.service.create('synthetic',1000,'recover-invoice','btc'));
    const order=Object.values(f.game.state.paymentOrders).find(o=>o.provider==='coinremitter'),leaf=f.service.services.BTC;
    const action={type:'recover',orderId:order.id,expectedCents:1000,invoice:'invoice_1',requestId:'recover-action'};
    if(kind==='reused'){
      await recoverPurchase(leaf,action);await assert.rejects(recoverPurchase(leaf,{...action,invoice:'different_invoice'}));
    }
    if(kind==='budget'){
      order.operations=Object.fromEntries(Array.from({length:32},(_,i)=>['operation-'+i,{hash:'synthetic'}]));
      await assert.rejects(recoverPurchase(leaf,action));assert.equal(order.invoice,undefined);
    }
    if(kind==='concurrent-price'){
      const get=f.adapter.get;f.adapter.get=async id=>{const result=await get(id);order.cents=2000;return result;};
      await assert.rejects(recoverPurchase(leaf,action));
    }
    if(kind==='late'){
      f.advance(1800001);await recoverPurchase(leaf,action);
      assert.ok(Object.values(order.reviews).some(row=>row.code==='recovery_after_expiry'));
    }
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents,0);
  }
});

test('concurrent explicit recovery keeps one operation; invalid evidence cannot replace an original obligation',async()=>{
  const f=fixture(),create=f.adapter.create;f.adapter.create=async fields=>{await create(fields);throw Error('lost reply');};
  await assert.rejects(f.service.create('synthetic',1000,'parallel-recovery','btc'));
  const order=Object.values(f.game.state.paymentOrders).find(o=>o.provider==='coinremitter'),leaf=f.service.services.BTC;
  const action={type:'recover',orderId:order.id,expectedCents:1000,invoice:'invoice_1',requestId:'parallel-operation'};
  await Promise.all([recoverPurchase(leaf,action),recoverPurchase(leaf,action)]);
  assert.equal(Object.keys(order.operations).length,1);assert.equal(f.counts().creates,1);
  await assert.rejects(recoverPurchase(leaf,{...action,requestId:'bad-price-request',expectedCents:1001}));
  const get=f.adapter.get;f.adapter.get=async id=>({...await get(id),usd_amount:'9.99'});
  await assert.rejects(recoverPurchase(leaf,{...action,requestId:'bad-evidence-request'}));
  for(const code of ['coinremitter_provider_timeout','coinremitter_private_value'])assert.match(checkoutError(code),/Проверь историю/);
  assert.match(checkoutError('coinremitter_below_wallet_minimum'),/ниже минимума/);
});

test('public rate transport is fixed, credential-free and globally budgeted across wallet adapters',async()=>{
  const budget={timestamps:[]},cfg={enabled:true,key:'private-key',password:'private-password'};
  const fetcher=async(url,request)=>{assert.equal(url,'https://api.coinremitter.com/v1/rate/fiat-to-crypto');assert.deepEqual(request.headers,{});
    return new Response(JSON.stringify({success:true,data:[{short_name:'BTC',price:'0.01'}]}));};
  const a=new CoinremitterAdapter(cfg,{fetcher,budget}),b=new CoinremitterAdapter(cfg,{fetcher,budget});
  for(let i=0;i<55;i++)await(i%2?a:b).rate('BTC');await assert.rejects(a.rate('BTC'),/provider_throttled/);
});

test('provider presentation is allowlisted, escaped, supports BNB and hides incident/cancelled payment links',()=>{
  const view=checkoutPresentation({provider:'coinremitter',coins:[{id:'bnb',minimum:'0.0015'}]});
  assert.equal(view.name,'Coinremitter');assert.match(coinOptions(view.coins),/BNB/);assert.match(coinMinimums(view.coins),/0.0015/);
  assert.throws(()=>checkoutPresentation({provider:'untrusted'}));
  assert.throws(()=>checkoutPresentation({provider:'coinremitter',coins:[{id:'eth',minimum:'1'}]}));
  assert.throws(()=>checkoutPresentation({provider:'coinremitter',coins:[{id:'btc',minimum:'<script>'}]}));
  const html=paymentHistory([{id:'synthetic',cents:1000,createdAt:0,status:'review',url:'https://invoice.coinremitter.com/view/x'},
    {id:'cancelled',cents:1000,createdAt:0,status:'cancelled',url:'https://invoice.coinremitter.com/view/y'}]);
  assert.equal(html.includes('К оплате'),false);assert.match(html,/Счёт отменён/);
});

test('PG17 coordinated purchase survives reopen and receives no second paid/bonus credit', {skip:process.env.COINREMITTER_ISOLATED!=='1'},async()=>{
  const options={world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-',''),databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL};
  const store=await new PostgresStore(options).open();let reopened;
  try{
    const f=fixture(store);await f.runtime.run(()=>{},{reason:'test.initialize'});
    const order=await f.service.create('synthetic',1000,'postgres-purchase','btc');await f.service.check(order.id);
    f.advance(1000);await f.service.check(order.id);await store.close();
    reopened=await new PostgresStore(options).open();const state=await reopened.load();
    const service=new CoinremitterPurchases(new Runtime(new Engine([],{nearest:p=>({point:p})},state),reopened),f.config,{BTC:f.adapter},()=>1800000002000);
    await service.check(order.id);assert.equal(state.players.synthetic.commerce.balanceCents,1500);
    assert.equal((await reopened.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[options.world])).rows[0].n,1);
  }finally{await reopened?.close();if(store.writer)await store.close();}
});

test('PG17 lost COMMIT reply fences the coordinator and reopened receipts prevent a second grant', {skip:process.env.COINREMITTER_ISOLATED!=='1'},async()=>{
  const options={world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-',''),databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL};
  const store=await new PostgresStore(options).open();let reopened;
  try{
    const f=fixture(store);await f.runtime.run(()=>{},{reason:'test.initialize'});
    const order=await f.service.create('synthetic',1000,'lost-reply-purchase','btc');await f.service.check(order.id);f.advance(1000);
    const query=store.writer.query.bind(store.writer);let fail=true;
    store.writer.query=async(sql,...args)=>{const result=await query(sql,...args);if(sql==='COMMIT'&&fail){fail=false;throw Object.assign(Error('synthetic lost acknowledgement'),{code:'08006'});}return result;};
    await assert.rejects(f.service.check(order.id));assert.equal(f.runtime.failed,true);store.writer.query=query;
    await assert.rejects(f.service.check(order.id));await store.close();reopened=await new PostgresStore(options).open();
    const state=await reopened.load();const service=new CoinremitterPurchases(new Runtime(new Engine([],{nearest:p=>({point:p})},state),reopened),f.config,{BTC:f.adapter},()=>1800000002000);
    await service.check(order.id);assert.equal(state.players.synthetic.commerce.balanceCents,1500);
    assert.equal((await reopened.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[options.world])).rows[0].n,1);
  }finally{await reopened?.close();if(store.writer)await store.close();}
});
