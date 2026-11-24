import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {PostgresStore} from '../store.js';
import {CoinremitterPurchases} from './purchase-service.js';
import {observeAssetPurchase} from './purchase-domain.js';
import {LIVE_PROFILE,parseAssetInvoice} from './multi-asset.js';
import {lateCaseHash,approvedLate,enforceFreshLateReads} from './late-permission.js';
import {approveLatePayment} from './late-payment-recovery.js';

// Source-derived amounts/timing, SYNTHETIC identities/provider payload. This is
// not an authenticated replay of the owner's invoice and cannot qualify it.
function fixture(store){
 const world=store?.world??'coinremitter-test-'+crypto.randomUUID().replaceAll('-','');
 const game=new Engine([],{nearest:p=>({point:p})});game.join('synthetic-ltc','Synthetic');game.state.coinremitterExperiment=world;
 const runtime=new Runtime(game,store??{world,commit:async()=>{}});
 const createdAt=Date.parse('2026-11-23T20:48:54.675Z'),expiry=Date.parse('2026-11-23T21:18:56.000Z');
 const policy={wallet:'synthetic-wallet',network:'Mainnet',asset:'LTC',merchant:null,minimumDeposit:'0.001',minimumConfirmations:2};
 const order={id:'synthetic-ltc-paid',provider:'coinremitter',mode:'live',recordType:'coinremitterOrder',verificationProfile:LIVE_PROFILE,
  player:'synthetic-ltc',asset:'LTC',wallet:policy.wallet,network:policy.network,merchant:null,cents:424,createdAt,status:'waiting',
  invoice:'synthetic-invoice',providerId:'synthetic-provider',reference:'synthetic-reference',priceReference:'synthetic-price',
  url:'https://invoice.coinremitter.com/view/synthetic-provider',originalDue:'0.10258892',compatibilityExpiresAt:expiry,
  generation:0,reviews:{},reconciliation:{failures:0,nextAt:expiry},notifications:[]};
 game.state.paymentOrders??={};game.state.paymentOrders[order.id]=order;
 const data={id:order.providerId,invoice_id:order.invoice,url:order.url,wallet_id:policy.wallet,coin_symbol:'LTC',
  custom_data1:order.reference,custom_data2:order.priceReference,fiat_currency:'USD',usd_amount:'4.24',
  total_amount:{USD:'4.2400',LTC:order.originalDue},paid_amount:{USD:'4.24',LTC:order.originalDue},status:'Paid',status_code:1,
  expire_on_timestamp:String(expiry),payment_history:[{txid:'synthetic-transaction',amount:order.originalDue,confirmation:'3',required_confirmations:'2'}]};
 async function observe(now){
  const context={reason:'test.source-derived-late-payment',walletVerification:{baseSequence:order.walletCheckpoint?.sequence??0,generation:order.generation}};
  await runtime.run(g=>observeAssetPurchase(g,order.id,data,policy,context,now),context);return context;
 }
 let now=expiry+1000,gets=0;
 const adapter={wallet:async()=>({wallet_id:policy.wallet,coin_symbol:'LTC',blockchain_network_name:'Mainnet',minimum_deposit_amount:policy.minimumDeposit}),
  get:async()=>{gets++;return structuredClone(data);},create:async()=>{throw Error('Create forbidden');}};
 const service=()=>new CoinremitterPurchases(runtime,{environment:'qualification',settlement:true,wallets:{LTC:policy}},{LTC:adapter},()=>now);
 return {game,runtime,order,policy,expiry,observe,adapter,data,service,advance:ms=>{now+=ms;},gets:()=>gets};
}
async function heldAfterReview(f){
 await f.runtime.run(()=>{},{reason:'test.initialize'});
 await f.observe(f.expiry+1000);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 const entry=Object.entries(f.order.reviews).find(([,row])=>row.code==='late_or_unqualified_expiry');assert.ok(entry);
 const service=new CoinremitterPurchases(f.runtime,{environment:'qualification',settlement:true,wallets:{LTC:f.policy}},{LTC:{}},()=>f.expiry+2000);
 await service.operation({type:'review',provider:'coinremitter',orderId:f.order.id,requestId:'ack-late-review',caseId:entry[0],expectedCents:424});
 assert.equal(f.order.reviews[entry[0]].state,'reviewed');
  assert.equal(service.status('synthetic-ltc').orders[0].url,null);
 const context=await f.observe(f.expiry+3000);
 assert.equal(context.receipt,undefined);assert.equal(f.order.creditedAt,undefined);
 assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
}
test('first verification after expiry stays uncredited even after protected review acknowledgement',async()=>{await heldAfterReview(fixture());});
test('same synthetic Paid payload before expiry grants once through the unchanged receipt path',async()=>{
 const f=fixture();await f.observe(f.expiry-5000);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 const context=await f.observe(f.expiry-3000);assert.ok(context.receipt);
 assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,636);
 await f.observe(f.expiry+3000);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,636);
});

async function approve(f,service){
 await service.check(f.order.id);
 const entry=Object.entries(f.order.reviews).find(([,r])=>r.code==='late_or_unqualified_expiry');
 const action={type:'approve_late_payment',provider:'coinremitter',orderId:f.order.id,expectedCents:424,
  requestId:'approve-late-once',caseId:entry[0],expectedEvidenceHash:lateCaseHash(f.order,entry[1])};
 await service.operation(action);return action;
}
test('explicit late approval grants nothing, needs two fresh reads, and never grants twice',async()=>{
 const f=fixture(),service=f.service(),action=await approve(f,service);
 assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 const gets=f.gets();await service.operation(action);assert.equal(f.gets(),gets);
 await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 f.advance(1001);await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,636);
 assert.equal(f.order.compatibilityExpiresAt,f.expiry);assert.ok(f.order.latePermission.usedAt);
 await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,636);
 await assert.rejects(service.operation({...action,expectedCents:425}));
});
test('late approval fails for altered evidence, other hard cases, stale requests and insufficient confirmations',async()=>{
 for(const mutation of [f=>{f.data.total_amount.USD='4.239';},f=>{f.data.payment_history[0].confirmation='0';},
 f=>{f.order.reviews.refund={code:'record_refund',state:'open'};},f=>{f.order.reconciliation.halted=true;},f=>{f.order.creditedAt=f.expiry-1;}]){
  const f=fixture(),service=f.service();await service.check(f.order.id);
  const [caseId,entry]=Object.entries(f.order.reviews)[0],action={type:'approve_late_payment',orderId:f.order.id,expectedCents:424,
   requestId:'late-negative-case',caseId,expectedEvidenceHash:lateCaseHash(f.order,entry)};
  mutation(f);await assert.rejects(service.operation(action));assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 }
 const f=fixture(),service=f.service(),action=await approve(f,service);
 await assert.rejects(service.operation({...action,requestId:'bad-hash-request',expectedEvidenceHash:'invalid'}));
 await assert.rejects(service.operation({...action,caseId:'wrong'}));
 f.advance(120001);await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
});
test('late permission is not a general expiry bypass and changed histories/generations need renewed review',async()=>{
 const f=fixture(),service=f.service();await approve(f,service);
 for(const field of ['version','approvedAt','expiresAt','baseSequence']){
  const original=structuredClone(f.order.latePermission);f.order.latePermission[field]=null;
  assert.equal(approvedLate(f.order,{status:'Paid',issues:[]},f.expiry+1000),false);f.order.latePermission=original;
 }
 f.order.generation++;await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
});

test('late permissions require complete operation metadata, valid time and exact clean evidence',async()=>{
 const f=fixture(),service=f.service(),action=await approve(f,service),parsed=parseAssetInvoice(f.data,f.order,f.policy);
 const permission=f.order.latePermission,operation=f.order.operations[action.requestId],entry=f.order.reviews[action.caseId];
 assert.equal(approvedLate(f.order,parsed,permission.approvedAt),true);
 delete f.order.operations[action.requestId];assert.equal(approvedLate(f.order,parsed,permission.approvedAt),false);f.order.operations[action.requestId]=operation;
 entry.state='open';assert.equal(approvedLate(f.order,parsed,permission.approvedAt),false);entry.state='reviewed';
 assert.equal(approvedLate(f.order,parsed,permission.approvedAt-1),false);
 assert.equal(approvedLate(f.order,parsed,permission.expiresAt),false);
 assert.equal(approvedLate(f.order,{...parsed,status:'Pending'},permission.approvedAt),false);
 assert.equal(approvedLate(f.order,{...parsed,issues:['unconfirmed']},permission.approvedAt),false);
 permission.baseSequence=-1;assert.equal(approvedLate(f.order,parsed,permission.approvedAt),false);permission.baseSequence=0;
 const fingerprint=permission.fingerprint;permission.fingerprint='0'.repeat(64);assert.equal(approvedLate(f.order,parsed,permission.approvedAt),false);permission.fingerprint=fingerprint;
 assert.equal(lateCaseHash(f.order,{code:'late_or_unqualified_expiry',facts:{}}),null);
 const defensive={walletCheckpoint:{sequence:1},latePermission:{baseSequence:0}},pending={issues:[]};
 enforceFreshLateReads(defensive,pending);enforceFreshLateReads(defensive,pending);assert.deepEqual(pending.issues,['awaiting_independent_paid_recheck']);
});

test('approval transaction rollback leaves no release permission, review change or balance',async()=>{
 const f=fixture(),service=f.service();await service.check(f.order.id);
 const [caseId,entry]=Object.entries(f.order.reviews)[0];
 const action={type:'approve_late_payment',orderId:f.order.id,requestId:'rollback-approval',expectedCents:424,caseId,expectedEvidenceHash:lateCaseHash(f.order,entry)};
 const before=structuredClone(f.order.reviews[caseId]);
 f.runtime.store.commit=async(_state,context)=>{if(context.reason==='payment.coinremitter.late_approval')throw Object.assign(Error('synthetic SQL failure'),{code:'XX000'});};
 await assert.rejects(service.operation(action));assert.equal(f.order.latePermission,undefined);assert.deepEqual(f.order.reviews[caseId],before);
 assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
});

test('late approval revalidates final owner/generation and operation capacity after provider waiting',async()=>{
 for(const mutate of [f=>{f.order.player='another-synthetic';},f=>{f.order.generation++;},
  f=>{f.order.operations=Object.fromEntries(Array.from({length:32},(_,i)=>['existing-'+i,{hash:'synthetic'}]));}]){
  const f=fixture(),service=f.service();await service.check(f.order.id);const [caseId,entry]=Object.entries(f.order.reviews)[0];
  const action={type:'approve_late_payment',orderId:f.order.id,requestId:'final-state-check',expectedCents:424,caseId,expectedEvidenceHash:lateCaseHash(f.order,entry)};
  const get=f.adapter.get;f.adapter.get=async(...args)=>{const data=await get(...args);mutate(f);return data;};
  await assert.rejects(service.operation(action));assert.equal(f.order.latePermission,undefined);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 }
});
test('concurrent library approvals return one durable operation and old verification candidates are reset',async()=>{
 const f=fixture();await f.observe(f.expiry-5000);const service=f.service();await service.check(f.order.id);
 const [caseId,entry]=Object.entries(f.order.reviews).find(([,row])=>row.code==='late_or_unqualified_expiry');
 const action={type:'approve_late_payment',orderId:f.order.id,requestId:'concurrent-approval',expectedCents:424,caseId,expectedEvidenceHash:lateCaseHash(f.order,entry)};
 let release,count=0;const gate=new Promise(resolve=>{release=resolve;}),get=f.adapter.get;
 f.adapter.get=async(...args)=>{const data=await get(...args);if(++count===2)release();await gate;return data;};
 await Promise.all([approveLatePayment(service.service('LTC'),action),approveLatePayment(service.service('LTC'),action)]);
 assert.equal(Object.keys(f.order.operations).length,1);assert.equal(f.order.walletCheckpoint.candidate,null);
 await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,0);
 f.advance(1001);await service.check(f.order.id);assert.equal(f.game.state.players['synthetic-ltc'].commerce.balanceCents,636);
});

for(const phase of ['approval','delivery'])test('PG17 lost '+phase+' COMMIT reply fences and recovers without duplicate late delivery',
 {skip:process.env.COINREMITTER_ISOLATED!=='1'},async()=>{
 const options={world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-',''),databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL};
 const store=await new PostgresStore(options).open();let reopened;
 try{
  const f=fixture(store);await f.runtime.run(()=>{},{reason:'test.initialize'});const service=f.service();
  if(phase==='delivery'){await approve(f,service);await service.check(f.order.id);f.advance(1001);}
  const query=store.writer.query.bind(store.writer),commit=store.commit.bind(store);let reason,armed=true;
  store.commit=async(state,context)=>{reason=context.reason;return commit(state,context);};
  const target=phase==='approval'?'payment.coinremitter.late_approval':'payment.coinremitter.settlement';
  store.writer.query=async(sql,...args)=>{const result=await query(sql,...args);if(sql==='COMMIT'&&reason===target&&armed){armed=false;throw Object.assign(Error('synthetic lost reply'),{code:'08006'});}return result;};
  await assert.rejects(phase==='approval'?approve(f,service):service.check(f.order.id));assert.equal(f.runtime.failed,true);
  store.writer.query=query;await store.close();reopened=await new PostgresStore(options).open();const state=await reopened.load();
  const runtime=new Runtime(new Engine([],{nearest:p=>({point:p})},state),reopened);let now=f.expiry+5000;
  const restored=new CoinremitterPurchases(runtime,{environment:'qualification',settlement:true,wallets:{LTC:f.policy}},{LTC:f.adapter},()=>now);
  await restored.check(f.order.id);
  if(phase==='approval'){assert.equal(state.players['synthetic-ltc'].commerce.balanceCents,0);now+=1001;await restored.check(f.order.id);}
  await restored.check(f.order.id);assert.equal(state.players['synthetic-ltc'].commerce.balanceCents,636);
  assert.equal((await reopened.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[options.world])).rows[0].n,1);
 }finally{await reopened?.close();if(store.writer)await store.close();}
});
test('PG17 approved late delivery survives reopen with one paid/bonus balance and one receipt',
 {skip:process.env.COINREMITTER_ISOLATED!=='1'},async()=>{
 const options={world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-',''),databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL};
 const store=await new PostgresStore(options).open();let reopened;
 try{
  const f=fixture(store);await f.runtime.run(()=>{},{reason:'test.initialize'});const service=f.service();await approve(f,service);
  await service.check(f.order.id);f.advance(1001);await service.check(f.order.id);await service.check(f.order.id);
  await store.close();reopened=await new PostgresStore(options).open();const state=await reopened.load();
  const runtime=new Runtime(new Engine([],{nearest:p=>({point:p})},state),reopened);
  const restarted=new CoinremitterPurchases(runtime,{environment:'qualification',settlement:true,wallets:{LTC:f.policy}},{LTC:f.adapter},()=>f.expiry+5000);
  await restarted.check(f.order.id);assert.equal(state.players['synthetic-ltc'].commerce.balanceCents,636);
  assert.equal((await reopened.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[options.world])).rows[0].n,1);
 }finally{await reopened?.close();if(store.writer)await store.close();}
});
test('PG17 late delivery/review does not manufacture a wallet credit or durable receipt',
 {skip:process.env.COINREMITTER_ISOLATED!=='1'},async()=>{
 const store=await new PostgresStore({world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-',''),databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL}).open();
 try{await heldAfterReview(fixture(store));
  const {rows}=await store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1',[store.world]);assert.equal(rows[0].n,0);
 }finally{await store.close();}
});
