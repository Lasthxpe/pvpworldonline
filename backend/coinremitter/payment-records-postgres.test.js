import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import fs from 'node:fs/promises';
import {PostgresStore} from '../store.js';
import {paymentFixture} from '../fixtures/payment-infrastructure.js';
import {withPaymentOrder} from '../payment-records.js';
const options=()=>({databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-','')});

test('100,000 durable histories stay cold, preserve idempotency/bonus evidence and admit new purchases',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const configuration=options();let store=await new PostgresStore(configuration).open();
 try{
  const original=paymentFixture({store});await store.commit(original.game.state,{reason:'synthetic.initial'});
  const seedAt=performance.now();
  await store.pool.query(`INSERT INTO world_records(world_id,kind,id,data)
   SELECT $1,'paymentOrders','history-'||n,jsonb_build_object('id','history-'||n,'player','synthetic-0','requestId','history-request-'||n,
    'provider','coinremitter','mode','live','recordType','coinremitterOrder','asset','BTC','wallet','synthetic-btc','network','Bitcoin Main Net',
    'verificationProfile','coinremitter-wallet-live-v1','cents',100,'createdAt',1700000000000+n,'creditedAt',1700000001000+n,
    'status','credited','reviews','{}'::jsonb,'notifications','[]'::jsonb,'reconciliation',jsonb_build_object('failures',0,'nextAt',1800000000000,'checkedGeneration',0),'generation',0)
   FROM generate_series(1,100000) n`,[store.world]);
  const seedMs=performance.now()-seedAt;await store.pool.query('ANALYZE world_records');
  await store.close();store=await new PostgresStore(configuration).open();const loadAt=performance.now(),state=await store.load(),loadMs=performance.now()-loadAt;
  assert.equal(Object.keys(state.paymentOrders).length,0);assert.equal(store.paymentRecords.summary.orders,100000);
  const f=paymentFixture({store,state});assert.equal(f.service.acceptingCheckout,true);
  const repeat=await f.service.create('synthetic-0',100,'history-request-1','btc');assert.equal(repeat.id,'history-1');assert.equal(f.calls.create,0);
  const first=await f.service.create('synthetic-0',1000,'fresh-purchase-after-history','btc');
  await f.service.check(first.id);f.advance(1000);await f.service.check(first.id);
  assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,1000);assert.equal(f.game.state.paymentOrders[first.id].bonusCents,0);
  const history=await f.service.statusAsync('synthetic-0');assert.equal(history.orders.length,20);assert.equal(history.firstDeposit.eligible,false);
  const raw=await store.pool.query("SELECT count(*)::int AS count FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND id LIKE 'history-%'",[store.world]);assert.equal(raw.rows[0].count,100000);
  const plan=await store.pool.query("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'player'=$2 AND coalesce(data->>'provider','nowpayments')='coinremitter' ORDER BY pvp_payment_integer(data->>'createdAt') DESC,id LIMIT 20",[store.world,'synthetic-0']);
  assert.match(JSON.stringify(plan.rows),/Index Scan|Bitmap Index Scan/);
  for(const statement of ["SELECT 1 FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'player'='synthetic-0' AND pvp_payment_integer(data->>'createdAt')>1800000000000 LIMIT 6",
   "SELECT 1 FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND pvp_payment_active_until(data)>1800000000000 LIMIT 257",
   "SELECT 1 FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND pvp_payment_priority(data)=0 AND pvp_payment_due_at(data)<=1800000000000 ORDER BY pvp_payment_due_at(data),id LIMIT 4"]){
   const query=await store.pool.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+statement,[store.world]);assert.match(JSON.stringify(query.rows),/Index Scan|Index Only Scan|Bitmap Index Scan/);assert.equal(JSON.stringify(query.rows).includes('Seq Scan'),false);
  }
  const sample={synthetic:true,postgresHistory:100000,seedMs,loadMs,resident:Object.keys(f.game.state.paymentOrders).length,queryStats:store.paymentRecords.diagnostics(f.game.state),historyQueryExecutionMs:plan.rows[0]['QUERY PLAN'][0]['Execution Time'],rss:process.memoryUsage().rss};
  await fs.mkdir('reports',{recursive:true});await fs.writeFile('reports/payment-history-100000-'+crypto.randomUUID()+'.json',JSON.stringify(sample,null,2));
 }finally{await store.close();}
});

test('active-slot admission is serialized, retry does not consume a slot, and a quiet expired invoice frees its slot',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store});const results=await Promise.allSettled(Array.from({length:6},(_,i)=>f.service.create('synthetic-0',1000,'simultaneous-request-'+i,'btc')));
  assert.equal(results.filter(row=>row.status==='fulfilled').length,2);assert.equal(f.calls.create,2);
  const orders=results.filter(row=>row.status==='fulfilled').map(row=>row.value);
  const saved=f.game.state.paymentOrders[orders[0].id];const retry=await f.service.create('synthetic-0',1000,saved.requestId,'btc');assert.equal(retry.id,saved.id);assert.equal(f.calls.create,2);
  f.advance(1800001);const after=await f.service.create('synthetic-0',1000,'request-after-expiry','btc');assert.equal(after.status,'waiting');
  assert.equal((await store.pool.query("SELECT count(*)::int AS count FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'recordType'='coinremitterOrder'",[store.world])).rows[0].count,3);
 }finally{await store.close();}
});

test('cold invoice bindings and late SQL failure cannot grant twice or erase original evidence',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store}),order=await f.service.create('synthetic-0',1000,'original-binding-request','btc');
  const original=structuredClone(f.game.state.paymentOrders[order.id]);store.paymentRecords.maxResident=0;
  await f.runtime.enqueue(()=>store.paymentRecords.trim(f.game.state));assert.equal(Object.keys(f.game.state.paymentOrders).length,0);
  await assert.rejects(withPaymentOrder(f.runtime,order.id,()=>f.runtime.run(g=>{g.state.paymentOrders[order.id].player='synthetic-1';},{reason:'synthetic.forbidden-owner-change'})));
  assert.equal((await store.paymentRecords.read(order.id)).player,original.player);
  const state=await store.load();assert.equal(state.players['synthetic-0'].commerce.balanceCents,0);
  assert.equal((await store.pool.query('SELECT count(*)::int AS count FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].count,0);
 }finally{await store.close();}
});

test('concurrent first deposits retain exactly one bonus and one receipt per payment',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store}),orders=await Promise.all(['one','two'].map(suffix=>f.service.create('synthetic-0',1000,'concurrent-deposit-'+suffix,'btc')));
  await Promise.all(orders.map(order=>f.service.check(order.id)));f.advance(1000);await Promise.all(orders.map(order=>f.service.check(order.id)));
  assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,2500);
  assert.equal(orders.reduce((sum,row)=>sum+f.game.state.paymentOrders[row.id].bonusCents,0),500);
  assert.equal((await store.pool.query('SELECT count(*)::int AS count FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].count,2);
 }finally{await store.close();}
});

test('a provider returning an already cold bound invoice cannot reattribute it to another player',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store}),first=await f.service.create('synthetic-0',1000,'original-cold-invoice','btc');
  const old=structuredClone(f.game.state.paymentOrders[first.id]),invoice=structuredClone(f.saved.get(old.invoice));
  store.paymentRecords.maxResident=0;await f.runtime.enqueue(()=>store.paymentRecords.trim(f.game.state));
  f.adapters.BTC.create=async fields=>({...invoice,custom_data1:fields.custom_data1,custom_data2:fields.custom_data2});
  await assert.rejects(f.service.create('synthetic-1',1000,'second-cold-invoice','btc'));
  assert.equal((await store.paymentRecords.read(first.id)).player,'synthetic-0');
  assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);assert.equal(f.game.state.players['synthetic-1'].commerce.balanceCents,0);
  assert.equal((await store.pool.query("SELECT count(*)::int AS count FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'invoice'=$2",[store.world,old.invoice])).rows[0].count,1);
 }finally{await store.close();}
});

test('a cold expired invoice resumes through callback and explicit late recovery without bypassing two fresh reads',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store}),created=await f.service.create('synthetic-0',1000,'cold-late-invoice','btc'),saved=structuredClone(f.game.state.paymentOrders[created.id]);
  f.advance(1800001);store.paymentRecords.maxResident=0;await f.runtime.enqueue(()=>store.paymentRecords.trim(f.game.state));
  await f.service.notification({id:saved.providerId,invoice_id:saved.invoice,status:'Paid'});
  await f.service.reconcile();assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);
  const report=await f.service.operation({type:'report',orderId:created.id}),entry=report.orders.find(order=>order.id===created.id);
  const review=entry.cases.find(row=>row.evidenceHash);assert.ok(review);
  const approval=await f.service.operation({type:'approve_late_payment',orderId:created.id,requestId:'approve-cold-late-request',expectedCents:1000,caseId:review.id,expectedEvidenceHash:review.evidenceHash});
  assert.equal(approval.deliveryPending,true);assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);
  await f.service.check(created.id);assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,0);
  f.advance(1000);await f.service.check(created.id);assert.equal(f.game.state.players['synthetic-0'].commerce.balanceCents,1500);
 }finally{await store.close();}
});

test('lost settlement COMMIT acknowledgement stays fenced; cold replay returns one durable delivery',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const configuration=options();let store=await new PostgresStore(configuration).open();
 try{
  const f=paymentFixture({store}),order=await f.service.create('synthetic-0',1000,'lost-ack-cold-order','btc');
  await f.service.check(order.id);f.advance(1000);
  const query=store.writer.query.bind(store.writer);let lost=false;
  store.writer.query=async(...args)=>{const result=await query(...args);if(args[0]==='COMMIT'&&!lost){lost=true;throw Object.assign(Error('Synthetic lost COMMIT reply'),{code:'08006'});}return result;};
  await assert.rejects(f.service.check(order.id));assert.equal(f.runtime.failed,true);assert.equal(store.failed,true);
  await store.close();store=await new PostgresStore(configuration).open();store.paymentRecords.maxResident=0;
  const state=await store.load(),reopened=paymentFixture({store,state});
  const replay=await reopened.service.create('synthetic-0',1000,'lost-ack-cold-order','btc');assert.equal(replay.status,'credited');
  assert.equal(reopened.game.state.players['synthetic-0'].commerce.balanceCents,1500);
  assert.equal((await store.pool.query('SELECT count(*)::int AS count FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].count,1);
 }finally{await store.close();}
});

test('indexed reconciliation completes four payments per bounded pass with fresh independent observations',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store,users:4}),orders=await Promise.all([0,1,2,3].map(i=>f.service.create('synthetic-'+i,1000,'bounded-reconciliation-'+i,'btc')));
  const first=await f.service.reconcile();assert.equal(first.completed,4);assert.equal(first.deferred,0);assert.equal(f.calls.get,4);
  assert.equal(orders.some(order=>f.game.state.paymentOrders[order.id].creditedAt),false);
  f.advance(1001);const second=await f.service.reconcile();assert.equal(second.completed,4);assert.equal(second.deferred,0);assert.equal(f.calls.get,8);
  assert.equal(orders.every(order=>f.game.state.paymentOrders[order.id].creditedAt),true);
  assert.equal((await store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].n,4);
 }finally{await store.close();}
});

test('cold legacy review counts and bounded operator history survive restart without loading all orders',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const configuration=options();let store=await new PostgresStore(configuration).open();
 try{
  const f=paymentFixture({store});await store.commit(f.game.state,{reason:'synthetic.initial'});
  await store.pool.query(`INSERT INTO world_records(world_id,kind,id,data) SELECT $1,'paymentOrders','legacy-history-'||n,jsonb_build_object('id','legacy-history-'||n,'player','synthetic-0','requestId','old-request-'||n,'mode','live','createdAt',1700000000000+n,'creditedAt',1700000001000+n,'status','credited','reviews',jsonb_build_object('review',jsonb_build_object('state','open')),'reconciliation','{}'::jsonb) FROM generate_series(1,300) n`,[store.world]);
  await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders','legacy-malformed-proof',$2)",[store.world,{id:'legacy-malformed-proof',player:'synthetic-1',requestId:'legacy-malformed-proof',mode:'live',creditedAt:'legacy-not-a-timestamp',status:'credited',createdAt:1700000000000}]);
  await store.close();store=await new PostgresStore(configuration).open();const state=await store.load();assert.equal(Object.keys(state.paymentOrders).length,0);
  assert.equal(store.paymentRecords.legacyDiagnostics('live').reviewCases,300);assert.equal(store.paymentRecords.legacyDiagnostics('live').diagnosticsIncomplete,false);
  assert.equal((await store.paymentRecords.recent('nowpayments',50)).length,50);
  assert.equal((await store.paymentRecords.history('synthetic-0',{provider:'nowpayments'})).length,20);
  const reopened=paymentFixture({store,state});assert.equal((await reopened.service.statusAsync('synthetic-1')).firstDeposit.eligible,false);
  delete reopened.game.paymentRecords;const {Payments}=await import('../payments.js');const legacy=new Payments(reopened.runtime,{enabled:false,mode:'live'});
  assert.equal(reopened.game.paymentRecords,store.paymentRecords);assert.equal((await legacy.statusAsync('synthetic-1')).firstDeposit.eligible,false);
  const order=await reopened.service.create('synthetic-1',1000,'after-malformed-old-proof','btc');await reopened.service.check(order.id);reopened.advance(1001);await reopened.service.check(order.id);
  assert.equal(state.players['synthetic-1'].commerce.balanceCents,1000);assert.equal(state.paymentOrders[order.id].bonusCents,0);
 }finally{await store.close();}
});

test('oversized cold payment working-set entry is refused without losing evidence or changing financial state',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const configuration=options();let store=await new PostgresStore(configuration).open();
 try{
  const f=paymentFixture({store}),order=await f.service.create('synthetic-0',1000,'bounded-history-record','btc');
  await store.close();store=await new PostgresStore(configuration).open();store.paymentRecords.maxBytes=100;
  const state=await store.load();assert.equal(Object.keys(state.paymentOrders).length,0);const reopened=paymentFixture({store,state});
  await assert.rejects(reopened.service.check(order.id),/resident budget/);assert.equal((await store.paymentRecords.read(order.id)).id,order.id);
  assert.equal(state.players['synthetic-0'].commerce.balanceCents,0);assert.equal(store.paymentRecords.pins.size,0);
 }finally{await store.close();}
});

test('cold legacy payment-ID conflict rolls back wallets, receipt, new order and revision atomically',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore(options()).open();
 try{
  const f=paymentFixture({store});await f.runtime.run(game=>{game.state.paymentOrders={legacy:{id:'legacy',player:'synthetic-0',mode:'live',paymentId:'12345',attempts:{'12345':{actuallyPaid:'0'}}}};},{reason:'synthetic.legacy-binding'});
  store.paymentRecords.maxResident=0;await f.runtime.enqueue(()=>store.paymentRecords.trim(f.game.state));assert.equal(Object.keys(f.game.state.paymentOrders).length,0);
  const revision=store.revision;
  await assert.rejects(f.runtime.run(game=>{
   game.state.paymentOrders.duplicate={id:'duplicate',player:'synthetic-1',mode:'live',attempts:{'12345':{actuallyPaid:'1'}}};
   game.state.players['synthetic-1'].commerce.balanceCents=1000;
  },{reason:'synthetic.duplicate-legacy-payment',receipt:{player:'synthetic-1',id:'synthetic-duplicate-receipt',signature:'synthetic',result:{credited:true}}}),{code:'23505'});
  assert.equal(store.revision,revision);assert.equal(f.game.state.players['synthetic-1'].commerce.balanceCents,0);
  assert.equal((await store.pool.query("SELECT count(*)::int AS n FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND id='duplicate'",[store.world])).rows[0].n,0);
  assert.equal((await store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].n,0);
  assert.equal(await store.paymentRecords.legacyBinding('live','12345'),'legacy');
  assert.equal(Number((await store.pool.query('SELECT revision FROM worlds WHERE id=$1',[store.world])).rows[0].revision),revision);
 }finally{await store.close();}
});
