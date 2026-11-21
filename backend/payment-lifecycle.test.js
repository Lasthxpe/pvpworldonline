import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Payments,paymentConfig,canonical,settlePayment} from './payments.js';
import {Runtime} from './runtime.js';
import {FileStore} from './store.js';
import {paymentOperation,paymentOperatorAllowed} from './payment-operations.js';
import {compareDecimal,decimal,providerId,parseProviderJSON,providerJSON} from './payment-verification.js';
import {paymentHistory} from '../assets/payment-history.js';

test('payment history source is valid UTF-8 and review labels remain readable Russian',async()=>{
 const bytes=await fs.readFile(new URL('../assets/payment-history.js',import.meta.url));new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 assert.match(paymentHistory([{id:'synthetic',cents:1000,createdAt:1,status:'review'}]),/Нужна проверка платежа/);
 assert.match(paymentHistory([{id:'synthetic',cents:1000,createdAt:1,status:'partially_refunded'}]),/Частичный возврат/);
});

const config={enabled:true,settlementEnabled:true,mode:'live',origin:'https://test.invalid',apiKey:'synthetic-key',secret:'synthetic-secret',base:'https://provider.invalid'};
const signed=data=>createHmac('sha512',config.secret).update(JSON.stringify(canonical(data))).digest('hex');
function fixture(){let now=Date.now();const g={state:{players:{p:{id:'p'}}}},runtime=new Runtime(g,{commit:async()=>{}}),p=new Payments(runtime,{...config},async()=>({ok:true,json:async()=>({id:123,invoice_url:'https://nowpayments.io/payment/?iid=123'})}),{now:()=>now});p.quote=async()=>({eligible:true});return {g,runtime,p,advance:ms=>now+=ms};}
const invoice=f=>f.p.create('p',1000,'synthetic-request');
const payload=o=>({payment_id:456,invoice_id:123,order_id:o.id,price_currency:'usd',price_amount:'10.00',pay_currency:'usdttrc20',pay_amount:'10.123456789012345678',actually_paid:'10.123456789012345678',payment_status:'finished'});
const response=data=>async()=>({ok:true,json:async()=>data});
function operation(o,extra={}){return {type:'recover',requestId:'synthetic-recovery',reference:'ticket-123',orderId:o.id,paymentId:'456',expectedMode:'live',expectedCents:1000,expectedInvoiceId:'123',...extra};}

test('independent controls fail closed, settlement-only works, emergency stop blocks every provider path',async()=>{
 const env={NOWPAYMENTS_ENABLED:'0',NOWPAYMENTS_SETTLEMENT_ENABLED:'1',NOWPAYMENTS_MODE:'live',NOWPAYMENTS_API_KEY:'synthetic',NOWPAYMENTS_IPN_SECRET:'synthetic',PUBLIC_ORIGIN:'https://test.invalid'};
 assert.equal(paymentConfig({}).settlementEnabled,false);assert.equal(paymentConfig(env).enabled,false);assert.equal(paymentConfig(env).settlementEnabled,true);
 assert.throws(()=>paymentConfig({...env,NOWPAYMENTS_ENABLED:'1',NOWPAYMENTS_SETTLEMENT_ENABLED:'0'}));assert.throws(()=>paymentConfig({...env,NOWPAYMENTS_SETTLEMENT_ENABLED:'yes'}));
 const f=fixture(),o=await invoice(f),d=payload(o);f.p.cfg.enabled=false;f.p.fetch=response(d);await assert.rejects(f.p.create('p',1000,'another-request'),e=>e.status===503);await f.p.webhook(d,signed(d));await f.p.check(o.id);assert.equal(f.g.state.players.p.commerce.balanceCents,1500);
 f.p.cfg.emergencyStop=true;delete f.p.quote;await assert.rejects(f.p.webhook(d,signed(d)));await assert.rejects(f.p.api('/payment/456'));await assert.rejects(f.p.quote('btc',1000));assert.equal(f.p.settlementEnabled,false);
});
test('decimal and identity validation reject loss, unsafe values, booleans, malformed data and network confusion',()=>{
 assert.equal(compareDecimal('0.100000000000000001','0.1'),1);assert.equal(compareDecimal('1e-8','0.00000001'),0);assert.equal(decimal('010.00').text,'10');
 for(const bad of [null,true,-1,NaN,Infinity,'-1','1e9999','0x10',' 1','1.','1'.repeat(101)])assert.throws(()=>decimal(bad));
 for(const bad of [Number.MAX_SAFE_INTEGER+1,'0','001','1/../../other',null])assert.throws(()=>providerId(bad));
});
test('wire JSON preserves numeric decimal lexemes and large identities, with bounded response parsing',async()=>{
 const parsed=parseProviderJSON('{"payment_id":9007199254740993,"pay_amount":10.123456789012345678,"actually_paid":10.123456789012345677,"description":"number 123 and \\"4\\"","flag":true}');
 assert.equal(parsed.payment_id,'9007199254740993');assert.equal(compareDecimal(parsed.actually_paid,parsed.pay_amount),-1);assert.equal(parsed.flag,true);assert.equal(parsed.description,'number 123 and "4"');
 await assert.rejects(providerJSON(new Response('x'.repeat(262145))));for(const text of ['{"a":01}','{"a":1.}','{"a":NaN}'])assert.throws(()=>parseProviderJSON(text));
 const f=fixture(),o=await invoice(f),d=payload(o);await f.p.webhook(d,signed(d));const raw=JSON.stringify(d).replace('"10.123456789012345678"','10.123456789012345678').replace('"actually_paid":"10.123456789012345678"','"actually_paid":10.123456789012345677');f.p.fetch=async()=>new Response(raw);await f.p.check(o.id);assert.equal(f.g.state.players.p.commerce,undefined);assert.equal(f.p.orders[o.id].status,'review_underpaid');
});
test('valid alternate invoice asset is accepted; same-attempt currency or due mutations require review',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);settlePayment(f.g,o.id,'456',{...d,pay_currency:'btc',pay_amount:'0.0001',actually_paid:'0.0001'},'live');assert.equal(f.g.state.players.p.commerce.balanceCents,1500);
 settlePayment(f.g,o.id,'456',d,'live');assert.ok(Object.values(f.p.orders[o.id].reviews).some(r=>r.kind==='asset_changed'));assert.equal(f.g.state.players.p.commerce.balanceCents,1500);
 const fresh=fixture(),n=await invoice(fresh);for(const patch of [{pay_currency:'usdterc20'},{pay_network:'erc20'},{price_amount:'10.000000000000001'},{actually_paid:true},{pay_amount:0},{invoice_id:999},{order_id:'other'}])assert.throws(()=>settlePayment(fresh.g,n.id,'456',{...payload(n),...patch},'live'));
 settlePayment(fresh.g,n.id,'456',{...payload(n),payment_status:'waiting',actually_paid:'0'},'live');settlePayment(fresh.g,n.id,'456',{...payload(n),pay_amount:'1',actually_paid:'1'},'live');assert.equal(fresh.g.state.players.p.commerce,undefined);assert.ok(Object.values(fresh.p.orders[n.id].reviews).some(r=>r.kind==='amount_changed'));
});
test('exact underpayment below float precision cannot credit; sandbox and deleting accounts cannot credit',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);settlePayment(f.g,o.id,'456',{...d,actually_paid:'10.123456789012345677'},'live');assert.equal(f.g.state.players.p.commerce,undefined);
 f.g.state.accountLifecycle={p:{requestedAt:1}};settlePayment(f.g,o.id,'456',d,'live');assert.equal(f.g.state.players.p.commerce,undefined);assert.ok(Object.values(f.p.orders[o.id].reviews).some(r=>r.kind==='account_unavailable'));
});
test('refund, partial refund and additional payments create stable review identities without clawbacks, including restart',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-lifecycle-'));try{
  const f=fixture();f.runtime.store=new FileStore(path.join(dir,'world.json'));const o=await invoice(f),d=payload(o);f.p.fetch=response(d);await f.p.webhook(d,signed(d));await f.p.check(o.id);
  f.advance(61000);const refund={...d,payment_status:'refunded'};f.p.fetch=response(refund);await f.p.webhook(refund,signed(refund));await f.p.check(o.id);assert.equal(f.g.state.players.p.commerce.balanceCents,1500);const cases=Object.keys(f.p.orders[o.id].reviews);assert.equal(cases.length,1);assert.equal(f.p.status('p').orders[0].status,'review');
  const state=await f.runtime.store.load(),again=new Payments(new Runtime({state},f.runtime.store),{...config,enabled:false},response(refund));await again.webhook(refund,signed(refund));await again.check(o.id);assert.deepEqual(Object.keys(state.paymentOrders[o.id].reviews),cases);assert.equal(state.players.p.commerce.balanceCents,1500);
  const extra={...d,payment_id:457};again.fetch=response(extra);await again.webhook(extra,signed(extra));await again.check(o.id);assert.equal(state.players.p.commerce.balanceCents,1500);assert.ok(Object.values(state.paymentOrders[o.id].reviews).some(r=>r.kind==='additional_payment'));
  settlePayment({state},o.id,'457',{...extra,payment_status:'partially_refunded'},'live');assert.ok(Object.values(state.paymentOrders[o.id].reviews).filter(r=>r.kind==='refund').length===2);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('provider outages use durable bounded exponential retries; restart cannot reset exhaustion',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);await f.p.webhook(d,signed(d));let calls=0;f.p.fetch=async()=>{calls++;throw Error('DO NOT LOG synthetic private response')};
 for(let i=0;i<8;i++){await f.p.reconcile();assert.equal(calls,i+1);await f.p.reconcile();assert.equal(calls,i+1);f.advance(3600001);}
 const r=f.p.orders[o.id].reconciliation['456'];assert.equal(r.failures,8);assert.equal(r.halted,true);assert.equal(r.lastError,'provider_unavailable');assert.equal(JSON.stringify(f.p.orders).includes('DO NOT LOG'),false);
 const again=new Payments(f.runtime,{...config},f.p.fetch,{now:f.p.now});await again.reconcile();assert.equal(calls,8);assert.equal(again.diagnostics().haltedAttempts,1);
});
test('bad signatures, durable callback admission, duplicate coalescing and FIFO pressure are bounded',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);await assert.rejects(f.p.webhook(d,'bad'),e=>e.status===403);
 let release,entered;const inCommit=new Promise(r=>entered=r),hold=new Promise(r=>release=r);f.runtime.store.commit=async()=>{entered();await hold;};
 let acknowledged=false;const first=f.p.webhook(d,signed(d)).then(()=>acknowledged=true),duplicate=f.p.webhook(d,signed(d));await inCommit;assert.equal(acknowledged,false);assert.equal(f.p.ipns.size,1);
 const secondData={...d,payment_id:457},second=f.p.webhook(secondData,signed(secondData));const third={...d,payment_id:458};await assert.rejects(f.p.webhook(third,signed(third)),e=>e.status===503);assert.ok(f.runtime.depth<=2);release();await Promise.all([first,duplicate,second]);assert.equal(f.p.orders[o.id].events.length,2);
 f.runtime.depth=4;await assert.rejects(f.p.webhook(d,signed(d)),e=>e.status===503);f.runtime.depth=0;
});
test('secure operator recovery validates provider evidence, never trusts entered price, and is idempotent',async()=>{
 const f=fixture(),o=await invoice(f);delete f.p.orders[o.id].invoiceId;f.p.orders[o.id].status='creating';f.p.fetch=response(payload(o));
 await assert.rejects(paymentOperation(f.p,operation(o,{expectedCents:999})));await assert.rejects(paymentOperation(f.p,operation(o,{expectedInvoiceId:'999'})));await assert.rejects(paymentOperation(f.p,operation(o,{grant:100000})));
 f.advance(1000);const action=operation(o),result=await paymentOperation(f.p,action);assert.equal(result.credited,true);assert.equal(f.g.state.players.p.commerce.balanceCents,1500);assert.deepEqual(await paymentOperation(f.p,action),result);assert.equal(Object.keys(f.p.orders[o.id].operations).length,1);
 await assert.rejects(paymentOperation(f.p,{...action,reference:'different-ticket'}));
});
test('operator endpoint authentication refuses remote, forwarded, browser and missing credentials',()=>{
 const token='a'.repeat(64),req={socket:{remoteAddress:'127.0.0.1'},headers:{authorization:'Bearer '+token}};assert.equal(paymentOperatorAllowed(req,token),true);
 for(const headers of [{},{...req.headers,origin:'https://test.invalid'},{...req.headers,'x-forwarded-for':'127.0.0.1'},{...req.headers,cookie:'test'},{authorization:'Bearer wrong'}])assert.equal(paymentOperatorAllowed({...req,headers},token),false);
 assert.equal(paymentOperatorAllowed({...req,socket:{remoteAddress:'192.0.2.1'}},token),false);assert.equal(paymentOperatorAllowed(req,''),false);
});
test('dispute and reviewed-case actions are idempotent, evidence-versioned and cannot debit wallets',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);f.p.fetch=response(d);await paymentOperation(f.p,operation(o));const action=operation(o,{type:'open_dispute',requestId:'dispute-request'}),opened=await paymentOperation(f.p,action);await paymentOperation(f.p,action);const c=f.p.orders[o.id].reviews[opened.caseId];
 await paymentOperation(f.p,operation(o,{type:'resolve_review',requestId:'resolve-request',caseId:c.id,expectedEvidenceHash:c.evidenceHash,resolution:'external_refund_reported'}));assert.equal(f.g.state.players.p.commerce.balanceCents,1500);assert.equal(c.state,'reviewed');assert.equal(f.p.orders[o.id].refundCents,undefined);
 await assert.rejects(paymentOperation(f.p,operation(o,{type:'resolve_review',requestId:'second-resolve-request',caseId:c.id,expectedEvidenceHash:'wrong',resolution:'reviewed_no_change'})));
});
test('pending alerts are counts without personal information; first funding age survives fresh checks',async()=>{
 const f=fixture(),o=await invoice(f);f.advance(310000);assert.equal(f.p.diagnostics().missingNotifications,1);const d={...payload(o),payment_status:'partially_paid',actually_paid:'1'};f.p.fetch=response(d);await f.p.webhook(d,signed(d));await f.p.check(o.id);f.p.orders[o.id].attempts['456'].fundedAt=f.p.now()-300001;
 assert.equal(f.p.diagnostics().fundedPending,1);assert.equal(JSON.stringify(f.p.diagnostics()).includes(o.id),false);
});
test('rate-limit responses persist retry guidance; invalid verified identity halts with a durable review',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);await f.p.webhook(d,signed(d));f.p.fetch=async()=>({ok:false,status:429,headers:{get:()=> '120'}});await assert.rejects(f.p.check(o.id));const r=f.p.orders[o.id].reconciliation['456'];assert.equal(r.lastError,'provider_rate_limit');assert.ok(r.nextAt>=f.p.now()+120000);
 f.advance(121000);f.p.fetch=response({...d,invoice_id:999});await assert.rejects(f.p.check(o.id));assert.equal(f.p.orders[o.id].reconciliation['456'].halted,true);assert.equal(f.g.state.players.p.commerce,undefined);assert.ok(Object.values(f.p.orders[o.id].reviews).some(c=>c.kind==='verification_failure'));
});
test('verified stale status cannot reopen a refunded purchase, and disputed unpaid orders cannot auto-credit',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);await f.p.webhook(d,signed(d));await paymentOperation(f.p,operation(o,{type:'open_dispute',requestId:'dispute-request'}));settlePayment(f.g,o.id,'456',d,'live');assert.equal(f.g.state.players.p.commerce,undefined);
 settlePayment(f.g,o.id,'456',{...d,payment_status:'refunded',updated_at:'2026-11-21T12:00:00Z'},'live');settlePayment(f.g,o.id,'456',{...d,updated_at:'2026-11-21T11:00:00Z'},'live');assert.equal(f.g.state.players.p.commerce,undefined);assert.equal(f.p.orders[o.id].attempts['456'].status,'refunded');
});
test('pending alert emission is sanitized and bounded; slow provider calls never occupy the authoritative FIFO',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o),events=[];f.p.observe=e=>events.push(e);f.advance(310000);f.p.publishAlerts();f.p.publishAlerts();assert.equal(events.length,1);assert.equal(JSON.stringify(events).includes(o.id),false);
 await f.p.webhook(d,signed(d));let release,entered;const hold=new Promise(r=>release=r),ready=new Promise(r=>entered=r);f.p.fetch=async()=>{entered();await hold;return {ok:true,json:async()=>d}};const check=f.p.check(o.id);await ready;let ran=false;await f.runtime.run(()=>ran=true);assert.equal(ran,true);release();await check;assert.equal(f.g.state.players.p.commerce.balanceCents,1500);
});
test('reconciliation fairness uses durable progress rather than an evicting in-memory order queue',async()=>{
 const f=fixture(),o=await invoice(f);for(let i=0;i<12;i++){const id='order-'+i;f.g.state.paymentOrders[id]={...f.p.orders[o.id],id,checks:[String(1000+i)],events:[]};}delete f.g.state.paymentOrders[o.id];const visited=[];
 f.p.fetch=async url=>{const id=url.split('/').at(-1),order='order-'+(Number(id)-1000);visited.push(order);return {ok:true,json:async()=>({...payload({id:order}),payment_id:id,payment_status:'waiting',actually_paid:'0'})}};
 for(let i=0;i<12;i++){await f.p.reconcile();f.advance(61000);}assert.equal(new Set(visited).size,12);
});
test('early signed callback is durable while invoice POST is in flight; verification waits for the saved binding',async()=>{
 const f=fixture();let release,entered,gets=0,d;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);f.p.fetch=async url=>{if(url.endsWith('/invoice')){entered();await hold;return {ok:true,json:async()=>({id:123,invoice_url:'https://nowpayments.io/payment/?iid=123'})};}gets++;return {ok:true,json:async()=>d};};
 const creating=invoice(f);await ready;const o=Object.values(f.p.orders)[0];d=payload(o);await f.p.webhook(d,signed(d));await f.p.check(o.id);assert.equal(gets,0);assert.equal(o.checks.length,1);release();await creating;await f.p.check(o.id);assert.equal(gets,1);assert.equal(f.g.state.players.p.commerce.balanceCents,1500);
});
test('refunding an additional attempt does not relabel the original credited purchase as refunded',async()=>{
 const f=fixture(),o=await invoice(f),d=payload(o);settlePayment(f.g,o.id,'456',d,'live');settlePayment(f.g,o.id,'457',{...d,payment_id:457,payment_status:'refunded'},'live');
 for(const c of Object.values(f.p.orders[o.id].reviews))await paymentOperation(f.p,operation(o,{type:'resolve_review',requestId:'resolve-'+c.id.slice(0,20),caseId:c.id,expectedEvidenceHash:c.evidenceHash,resolution:'reviewed_no_change'}));
 assert.equal(f.p.status('p').orders[0].status,'credited');settlePayment(f.g,o.id,'456',{...d,payment_status:'refunded'},'live');const c=Object.values(f.p.orders[o.id].reviews).find(c=>c.paymentId==='456');await paymentOperation(f.p,operation(o,{type:'resolve_review',requestId:'main-refund-resolution',caseId:c.id,expectedEvidenceHash:c.evidenceHash,resolution:'external_refund_reported'}));assert.equal(f.p.status('p').orders[0].status,'refunded');assert.equal(f.g.state.players.p.commerce.balanceCents,1500);
});
