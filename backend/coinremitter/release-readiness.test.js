import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paymentFixture} from '../fixtures/payment-infrastructure.js';
import {PostgresStore,decompose} from '../store.js';
import {Payments} from '../payments.js';
import {PaymentCheckoutRouter} from '../payment-checkout-router.js';
import {fulfillPurchasedDiamonds} from '../payment-fulfillment.js';
import {purchaseView} from './purchase-public.js';
import {WorkGate} from './work-gate.js';
import {historyPosition,historyCursor} from '../payment-history-page.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const isolated=!!process.env.COINREMITTER_TEST_DATABASE_URL;
const options=()=>({databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-','')});

test('financial admission survives both occupied checkout demand and a full creation queue',async()=>{
 const gate=new WorkGate({reserveFinancial:true,maxQueue:2,waitMs:500});let release;
 const first=gate.run('first',()=>new Promise(resolve=>{release=resolve;}),{kind:'creation'});await turn();
 const second=gate.run('second',async()=>2,{kind:'creation'});
 await assert.rejects(gate.run('third',async()=>3,{kind:'creation'}),/queue_full/);
 assert.equal(await gate.run('paid',async()=>4),4);release(1);assert.deepEqual(await Promise.all([first,second]),[1,2]);gate.stop();
});

test('slow BTC checkout cannot prevent independent LTC verification before its queue deadline',async()=>{
 const f=paymentFixture({infrastructure:{work:{waitMs:200}}});
 const paid=await f.service.create('synthetic-1',1000,'ltc-existing-order','ltc');
 await f.service.quote('btc',1000);let release;
 f.adapters.BTC.metadata=()=>new Promise(resolve=>{release=()=>resolve([{coin_symbol:'BTC',network_name:'Bitcoin Main Net',fees:{low:{transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0.000001',processing_fee:'0.23'}}}]);});
 const slow=f.service.create('synthetic-0',1000,'btc-slow-creation','btc');while(!release)await turn();
 const started=performance.now();await f.service.check(paid.id);assert.ok(performance.now()-started<200);
 release();await slow;f.service.stop();
});

test('only proven undispatched invoices advertise a new creation attempt',()=>{
 const row={id:'synthetic',asset:'LTC',reviews:{},status:'creation_rejected'};
 assert.equal(purchaseView(row).canRetryCreation,true);
 for(const other of [{status:'creation_unknown'},{invoice:'issued'},{providerId:'issued'}])assert.equal(purchaseView({...row,...other}).canRetryCreation,false);
});

test('history cursors are bounded and malformed input is rejected',()=>{
 assert.deepEqual(historyPosition(historyCursor({createdAt:1,id:'synthetic-order'})),[1,'synthetic-order']);
 for(const value of ['?','x'.repeat(513),Buffer.from('[1,{}]').toString('base64url')])assert.throws(()=>historyPosition(value));
});

test('PG17 legacy due selection matches attempt/event activity, terminal states and dirty hints', {skip:!isolated},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store}),p=new Payments(f.runtime,{enabled:false,settlementEnabled:true,mode:'live'},()=>{throw Error('No HTTP');},{now:f.now});
  await store.commit(f.game.state);
  const now=f.now(),base={id:'legacy',player:'synthetic-0',mode:'live',createdAt:now-25*3600000,status:'waiting',invoiceId:'1',checks:['2'],attempts:{'2':{status:'waiting',actuallyPaid:'0',createdAt:now-2*3600000,checkedAt:now}},events:[],notificationVersions:{'2':0},reconciliation:{'2':{checkedGeneration:0,lastSuccessAt:now,nextAt:now}}};
  const variants=[base,{...base,attempts:{'2':{...base.attempts['2'],createdAt:base.createdAt}}},
   {...base,events:[{paymentId:'2',at:now-1000}]},{...base,events:[{paymentId:'2',at:now+1}]},
   {...base,creditedAt:now},{...base,creditedAt:now,notificationVersions:{'2':1}},
   {...base,attempts:{'2':{...base.attempts['2'],status:'failed'}}},
   {...base,reconciliation:{'2':{...base.reconciliation['2'],nextAt:now+1}}}];
  for(const [i,row]of variants.entries()){
   row.id='due-'+i;const expected=p.due(row,'2');
   const sql=await store.pool.query('SELECT pvp_legacy_should_check($1,$2) AS due,pvp_legacy_due_at($1) AS next',[row,now]);
   assert.equal(sql.rows[0].due,expected,'variant '+i);
   if(expected)assert.ok(Number(sql.rows[0].next)<=now,'eligible record indexed as due');
   await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders',$2,$3)",[store.world,row.id,row]);
  }
  const selected=await store.paymentRecords.legacyDue('live',now,50);
  assert.deepEqual(selected.map(row=>row.id).sort(),variants.filter(row=>p.due(row,'2')).map(row=>row.id).sort());f.service.stop();
 }finally{await store.close();}
});

test('PG17 cold old pending invoices remain visible and owner-bound keyset history reaches every record', {skip:!isolated},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store});await store.commit(f.game.state);f.service.stop();
  const pending={id:'old-pending',player:'synthetic-0',mode:'live',status:'waiting',createdAt:Date.now()-1000,checks:[],attempts:{},reconciliation:{},reviews:{}};
  await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders',$2,$3)",[store.world,pending.id,pending]);
  for(let i=0;i<70;i++){
   const row={...pending,id:'terminal-'+String(i).padStart(3,'0'),createdAt:pending.createdAt+1+i,status:'credited',creditedAt:pending.createdAt+1+i};
   await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders',$2,$3)",[store.world,row.id,row]);
  }
  store.paymentRecords.maxResident=0;const state=await store.load(),reopened=paymentFixture({store,state});
  const legacy=new Payments(reopened.runtime,{enabled:false,settlementEnabled:false,mode:'live'}),router=new PaymentCheckoutRouter(legacy,reopened.service,'coinremitter');
  assert.equal((await store.paymentRecords.history('synthetic-0')).length,20);
  assert.ok((await router.statusAsync('synthetic-0')).orders.some(row=>row.id===pending.id));
  const initial=await router.statusPage(reopened.runtime,'synthetic-0');assert.equal(initial.orders.length,21);
  const initialIds=new Set(initial.orders.map(row=>row.id));let cursor=initial.historyNext;
  while(cursor){const next=await router.history(reopened.runtime,'synthetic-0',cursor);for(const row of next.orders)initialIds.add(row.id);cursor=next.next;}
  assert.equal(initialIds.size,71,'no recent terminal row may be skipped by an attention-first initial page');
  const {paymentOperation}=await import('../payment-operations.js');assert.ok((await paymentOperation(legacy,{type:'report'})).orders.some(row=>row.id===pending.id));
  const firstPage=await paymentOperation(legacy,{type:'report',page:true});assert.equal(firstPage.orders.length,50);assert.ok(firstPage.next);
  const lastPage=await paymentOperation(legacy,{type:'report',page:true,after:firstPage.next});assert.equal(lastPage.orders.length,21);assert.equal(lastPage.next,null);
  const seen=[];let after;
  do{const page=await router.history(reopened.runtime,'synthetic-0',after);seen.push(...page.orders.map(row=>row.id));after=page.next;}while(after);
  assert.equal(seen.length,71);assert.equal(new Set(seen).size,71);assert.ok(seen.includes(pending.id));
  assert.equal((await router.history(reopened.runtime,'synthetic-1',historyCursor(pending))).orders.length,0);reopened.service.stop();
 }finally{await store.close();}
});

test('25,000 PG purchase receipts use durable orders rather than growing character JSON; FileStore semantics retained',()=>{
 const f=paymentFixture();f.game.state.paymentOrders={};f.game.paymentRecords={paidPlayers:new Set()};
 const account=f.game.state.players['synthetic-0'];let originalSize;
 for(let i=0;i<25000;i++){
  const order={id:'receipt-'+i,provider:'coinremitter',mode:'live',player:account.id,cents:100};f.game.state.paymentOrders[order.id]=order;
  fulfillPurchasedDiamonds(f.game,order,{provider:'coinremitter',paymentId:'receipt-'+i,now:f.now()});
  if(i===0)originalSize=JSON.stringify(decompose(f.game.state).characters[0]).length;
  delete f.game.state.paymentOrders[order.id];f.game.paymentRecords.paidPlayers.add(account.id);
 }
 assert.equal(account.commerce.credits.length,0);assert.equal(account.commerce.balanceCents,2500050);
 assert.ok(JSON.stringify(decompose(f.game.state).characters[0]).length<=originalSize+16);
 f.service.stop();
});

test('PG17 compact purchase receipt is atomic, durable and idempotent across restart', {skip:!isolated},async()=>{
 const configuration=options();let store=await new PostgresStore(configuration).open();
 try{
  const f=paymentFixture({store}),order=await f.service.create('synthetic-0',1000,'compact-receipt-restart','ltc');
  await f.service.check(order.id);f.advance(1000);
  const query=store.writer.query.bind(store.writer);let fail=true;
  store.writer.query=(sql,...args)=>{if(fail&&sql.includes('INSERT INTO currency_ledger')){fail=false;throw Error('synthetic late SQL failure');}return query(sql,...args);};
  await assert.rejects(f.service.check(order.id));store.writer.query=query;
  assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);assert.equal(f.game.state.paymentOrders[order.id].creditedAt,undefined);
  assert.equal((await store.paymentRecords.read(order.id)).creditedAt,undefined);
  const caseId=Object.keys(f.game.state.paymentOrders[order.id].reviews).find(id=>f.game.state.paymentOrders[order.id].reviews[id].code==='verification_failure');assert.ok(caseId);
  await f.service.operation({type:'review',orderId:order.id,expectedCents:1000,caseId,requestId:'synthetic-sql-failure-reviewed'});
  assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);
  await f.service.check(order.id);
  assert.equal(f.game.state.players['synthetic-0'].commerce.credits.length,0);
  assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,1500);f.service.stop();
  await store.close();store=await new PostgresStore(configuration).open();const state=await store.load(),reopened=paymentFixture({store,state});reopened.adapters.LTC.get=f.adapters.LTC.get;
  await reopened.service.check(order.id);assert.equal(state.players['synthetic-0'].commerce.balanceCents,1500);
  assert.equal((await store.paymentRecords.read(order.id)).bonusCents,500);assert.equal(reopened.service.status('synthetic-0').firstDeposit.eligible,false);
  assert.equal(Number((await store.pool.query('SELECT count(*) AS n FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].n),1);reopened.service.stop();
 }finally{await store.close();}
});
