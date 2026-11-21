import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {Engine} from '../engine.js';
import {PostgresStore} from './store.js';
import {Runtime} from './runtime.js';
import {Payments,canonical} from './payments.js';
import {paymentOperation} from './payment-operations.js';

const url=process.env.PAYMENTS_TEST_DATABASE_URL,enabled=process.env.PAYMENT_LIFECYCLE_ISOLATED==='1';
if(enabled&&(!url||new URL(url).hostname!=='127.0.0.1'||!/^\/payment_lifecycle_[a-f0-9]+$/.test(new URL(url).pathname)))throw Error('Lifecycle tests require the dedicated disposable database launcher');
const cfg={enabled:true,settlementEnabled:true,mode:'live',origin:'https://test.invalid',apiKey:'synthetic',secret:'synthetic',base:'https://provider.invalid'};
const sign=d=>createHmac('sha512',cfg.secret).update(JSON.stringify(canonical(d))).digest('hex');
async function fixture(){const options={databaseURL:url,world:'payment-lifecycle-'+randomUUID()},store=await new PostgresStore(options).open(),game=new Engine([],{nearest:point=>({point})});game.join('p','Synthetic');const runtime=new Runtime(game,store);await runtime.run(()=>{});const p=new Payments(runtime,{...cfg},async()=>({ok:true,json:async()=>({id:123,invoice_url:'https://nowpayments.io/payment/?iid=123'})}));p.quote=async()=>({eligible:true});return {options,store,game,runtime,p};}
const payload=o=>({payment_id:456,invoice_id:123,order_id:o.id,price_amount:20,price_currency:'usd',pay_currency:'usdttrc20',pay_amount:'20.000000000000000001',actually_paid:'20.000000000000000001',payment_status:'finished'});
const invoice=f=>f.p.create('p',2000,'synthetic-request');
const response=d=>async()=>({ok:true,json:async()=>d});
const recover=o=>({type:'recover',requestId:'synthetic-recovery',reference:'ticket-123',orderId:o.id,paymentId:'456',expectedMode:'live',expectedCents:2000,expectedInvoiceId:'123'});
async function countCredits(f){return (await f.store.pool.query("SELECT count(*)::int AS n FROM currency_ledger WHERE world_id=$1 AND reason='payment.nowpayments.settlement' AND currency='diamonds'",[f.options.world])).rows[0].n;}

test('PG17 late-batch rollback, retry, paid/bonus accounting and Premium/boost survive restart',{skip:!enabled},async()=>{
 const f=await fixture();try{
  const o=await invoice(f),d=payload(o);await f.p.webhook(d,sign(d));f.p.fetch=response(d);const q=f.store.writer.query.bind(f.store.writer);let fail=true;
  f.store.writer.query=async(sql,...args)=>{if(sql==='COMMIT'&&fail){fail=false;throw Error('synthetic before COMMIT');}return q(sql,...args);};
  await assert.rejects(f.p.check(o.id),/synthetic before COMMIT/);assert.equal(f.game.state.players.p.commerce.balanceCents,0);assert.equal(f.p.orders[o.id].creditedAt,undefined);assert.equal(await countCredits(f),0);
  assert.equal((await f.store.pool.query('SELECT status FROM payment_order_report WHERE world_id=$1',[f.options.world])).rows[0].status,'waiting');
  f.store.writer.query=q;await f.p.check(o.id);assert.equal(f.game.state.players.p.commerce.balanceCents,3000);
  const premium={type:'economyBuy',product:'premium30',requestId:'synthetic-premium'},boost={type:'economyBuy',product:'boost24',requestId:'synthetic-boost'};
  await f.runtime.command('p',premium);await f.runtime.command('p',boost);const expected=structuredClone(f.game.state.players.p.commerce);await f.store.close();
  f.store=await new PostgresStore(f.options).open();const state=await f.store.load(),rt=new Runtime(new Engine([],{nearest:point=>({point})},state),f.store);assert.deepEqual(state.players.p.commerce,expected);await rt.command('p',premium);await rt.command('p',boost);assert.equal(state.players.p.commerce.premiumUntil,expected.premiumUntil);assert.equal(state.players.p.commerce.boostUntil,expected.boostUntil);assert.equal(state.players.p.commerce.balanceCents,1202);assert.equal(await countCredits(f),1);
 }finally{await f.store.close();}
});
test('PG17 lost COMMIT acknowledgement fences the writer; restart loads one durable credit and never re-awards',{skip:!enabled},async()=>{
 const f=await fixture();try{
  const o=await invoice(f),d=payload(o);await f.p.webhook(d,sign(d));f.p.fetch=response(d);const q=f.store.writer.query.bind(f.store.writer);let fail=true;
  f.store.writer.query=async(sql,...args)=>{const r=await q(sql,...args);if(sql==='COMMIT'&&fail){fail=false;throw Object.assign(Error('synthetic lost COMMIT ack'),{code:'08006'});}return r;};
  await assert.rejects(f.p.check(o.id),e=>e.code==='08006');assert.equal(f.runtime.failed,true);assert.equal(f.store.failed,true);assert.equal(f.game.state.players.p.commerce.balanceCents,0);assert.equal(await countCredits(f),1);await assert.rejects(f.p.webhook(d,sign(d)),e=>e.status===503);await f.store.close();
  f.store=await new PostgresStore(f.options).open();const state=await f.store.load(),rt=new Runtime({state},f.store),p=new Payments(rt,{...cfg,enabled:false},response(d));assert.equal(state.players.p.commerce.balanceCents,3000);await p.webhook(d,sign(d));await p.check(o.id);assert.equal(state.players.p.commerce.balanceCents,3000);assert.equal(await countCredits(f),1);
 }finally{await f.store.close();}
});
test('PG17 missing-IPN/uncertain-invoice recovery uses one writer and survives repeated operations and restart',{skip:!enabled},async()=>{
 const f=await fixture();try{
  let creates=0;f.p.fetch=async()=>{creates++;throw Error('synthetic invoice timeout')};await assert.rejects(invoice(f));const o=Object.values(f.p.orders)[0];assert.equal(o.status,'creation_unknown');await invoice(f);assert.equal(creates,1);await f.store.close();
  f.store=await new PostgresStore(f.options).open();const state=await f.store.load(),rt=new Runtime({state},f.store),p=new Payments(rt,{...cfg,enabled:false},response(payload(o)));const action=recover(o);await paymentOperation(p,action);await paymentOperation(p,action);assert.equal(state.players.p.commerce.balanceCents,3000);assert.equal(Object.keys(state.paymentOrders[o.id].operations).length,1);assert.equal(await countCredits(f),1);
  await f.store.close();f.store=await new PostgresStore(f.options).open();const restored=await f.store.load(),again=new Payments(new Runtime({state:restored},f.store),{...cfg,enabled:false},response(payload(o)));await paymentOperation(again,action);assert.equal(restored.players.p.commerce.balanceCents,3000);assert.equal(await countCredits(f),1);
 }finally{await f.store.close();}
});
test('PG17 refund and additional-payment reviews persist independently of wallets and finance after restart',{skip:!enabled},async()=>{
 const f=await fixture();try{
  const o=await invoice(f),d=payload(o);f.p.fetch=response(d);await paymentOperation(f.p,recover(o));const before=f.game.state.players.p.commerce.balanceCents;
  const refund={...d,payment_status:'refunded'};f.p.fetch=response(refund);await paymentOperation(f.p,{...recover(o),requestId:'synthetic-refund-check'});
  const extra={...d,payment_id:457,pay_currency:'btc',pay_amount:'0.001',actually_paid:'0.001'};f.p.fetch=response(extra);await paymentOperation(f.p,{...recover(o),requestId:'synthetic-extra-check',paymentId:'457'});
  assert.equal(f.game.state.players.p.commerce.balanceCents,before);assert.equal(Object.keys(f.p.orders[o.id].reviews).length,2);assert.equal(await countCredits(f),1);await f.store.close();
  f.store=await new PostgresStore(f.options).open();const state=await f.store.load();assert.equal(state.players.p.commerce.balanceCents,before);assert.equal(Object.values(state.paymentOrders[o.id].reviews).filter(c=>c.state==='open').length,2);assert.equal(state.paymentOrders[o.id].reconciliation['457'].failures,0);
 }finally{await f.store.close();}
});
test('PG17 callback retry storms remain bounded and never acknowledge before durable capture',{skip:!enabled},async()=>{
 const f=await fixture();try{
  const o=await invoice(f),d=payload(o);let release,entered;const hold=new Promise(r=>release=r),ready=new Promise(r=>entered=r),commit=f.store.commit.bind(f.store);let first=true;
  f.store.commit=async(...args)=>{if(first){first=false;entered();await hold;}return commit(...args);};let ack=false;
  const a=f.p.webhook(d,sign(d)).then(()=>ack=true);await ready;const duplicate=f.p.webhook(d,sign(d)),extra={...d,payment_id:457},b=f.p.webhook(extra,sign(extra));
  const rejected=await Promise.all(Array.from({length:30},(_,i)=>{const payload={...d,payment_id:1000+i};return f.p.webhook(payload,sign(payload)).then(()=>false,e=>e.status===503)}));assert.ok(rejected.every(Boolean));assert.equal(ack,false);assert.equal(f.p.ipns.size,2);release();await Promise.all([a,b,duplicate]);assert.equal(f.p.orders[o.id].events.length,2);assert.equal(await countCredits(f),0);
  await f.store.close();f.store=await new PostgresStore(f.options).open();const state=await f.store.load();assert.equal(state.paymentOrders[o.id].checks.length,2);assert.equal(state.players.p.commerce.balanceCents,0);
 }finally{await f.store.close();}
});
test('PG17 retry exhaustion and its review persist through a real store close/reopen',{skip:!enabled},async()=>{
 const f=await fixture();try{
  const o=await invoice(f),d=payload(o);await f.p.webhook(d,sign(d));let now=Date.now(),calls=0;f.p.now=()=>now;f.p.fetch=async()=>{calls++;throw Error('synthetic outage')};for(let i=0;i<8;i++){await f.p.reconcile();now+=3600001;}assert.equal(calls,8);await f.store.close();
  f.store=await new PostgresStore(f.options).open();const state=await f.store.load(),again=new Payments(new Runtime({state},f.store),{...cfg,enabled:false},f.p.fetch,{now:()=>now});await again.reconcile();assert.equal(calls,8);assert.equal(state.paymentOrders[o.id].reconciliation['456'].failures,8);assert.equal(again.diagnostics().haltedAttempts,1);assert.equal(again.diagnostics().reviewCases,1);assert.equal(await countCredits(f),0);
 }finally{await f.store.close();}
});
test('PG17 same provider payment cannot be rebound to another order or award a second first-deposit bonus',{skip:!enabled},async()=>{
 const f=await fixture();try{
  const o=await invoice(f);f.p.fetch=response(payload(o));await paymentOperation(f.p,recover(o));f.p.fetch=async()=>({ok:true,json:async()=>({id:123,invoice_url:'https://nowpayments.io/payment/?iid=123'})});const other=await f.p.create('p',2000,'different-request'),d=payload(other);await f.p.webhook(d,sign(d));f.p.fetch=response(d);await assert.rejects(f.p.check(other.id),e=>e.paymentCode==='payment_already_bound');assert.equal(f.game.state.players.p.commerce.balanceCents,3000);assert.equal(f.p.orders[other.id].creditedAt,undefined);assert.equal(f.p.orders[other.id].reconciliation['456'].halted,true);assert.equal(await countCredits(f),1);
 }finally{await f.store.close();}
});
