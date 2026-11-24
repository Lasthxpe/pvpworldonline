import test from 'node:test';
import assert from 'node:assert/strict';
import {PaymentCheckoutRouter} from '../payment-checkout-router.js';
import {paymentHistory} from '../../assets/payment-history.js';

test('checkout dispatch has no provider fallback and checks only the durable saved identity', async () => {
  const calls=[];
  const service=name=>({
    create(...args){calls.push([name,'create',...args]);return name;},
    quote(...args){calls.push([name,'quote',...args]);return name;},
    check(id){calls.push([name,'check',id]);return name;},
    status(player){assert.equal(player,'owner');return {provider:name,orders:[]};}
  });
  const legacy=service('nowpayments'),coin=service('coinremitter');
  const old=new PaymentCheckoutRouter(legacy),router=new PaymentCheckoutRouter(legacy,coin,'coinremitter');
  assert.equal(old.create('owner',100,'request','btc'),'nowpayments');
  assert.equal(old.quote('btc',100),'nowpayments');
  assert.equal(router.create('owner',100,'request','btc'),'coinremitter');
  assert.equal(router.quote('btc',100),'coinremitter');
  assert.equal(router.quote('btc',100,'nowpayments'),'nowpayments');
  assert.equal(old.status('owner').provider,'nowpayments');
  const orders={old:{},new:{provider:'coinremitter'},unknown:{provider:'untrusted'}};
  let queued=0;const runtime={game:{state:{paymentOrders:orders}},async enqueue(work){queued++;return work();}};
  assert.equal(await router.check(runtime,'old'),'nowpayments');
  assert.equal(await router.check(runtime,'new'),'coinremitter');
  await assert.rejects(router.check(runtime,'unknown'),{status:503});
  await assert.rejects(router.check(runtime,'missing'),{status:404});
  delete runtime.game.state.paymentOrders;
  await assert.rejects(router.check(runtime,'missing'),{status:404});
  assert.equal(queued,5);
  const before=calls.length;
  for(const provider of ['coinremitter','untrusted',null])assert.throws(()=>old.create('owner',100,'request','btc',provider),{status:503});
  assert.equal(calls.length,before);
});

test('merged history is newest-first and bounded without mutating either provider history', () => {
  const legacy=Array.from({length:15},(_,i)=>({id:'legacy'+i,createdAt:i*2}));
  const current=Array.from({length:15},(_,i)=>({id:'coin'+i,createdAt:i*2+1}));
  const original=structuredClone({legacy,current});
  const router=new PaymentCheckoutRouter({status:()=>({orders:legacy})},{status:()=>({enabled:false,orders:current})},'coinremitter');
  const result=router.status('owner');
  assert.equal(result.enabled,false);assert.equal(result.orders.length,20);
  assert.deepEqual(result.orders.map(o=>o.createdAt),Array.from({length:20},(_,i)=>29-i));
  assert.deepEqual({legacy,current},original);
});

test('production new-checkout provider lock cannot be bypassed; legacy saved invoices still reconcile',async()=>{
 let created=0;const legacy={create(){created++;},quote(){created++;},check:async()=>({legacy:true})};
 const router=new PaymentCheckoutRouter(legacy,{create:()=>({coin:true}),quote:()=>({coin:true})},'coinremitter',true);
 assert.throws(()=>router.create('owner',100,'request','btc','nowpayments'),{status:503});assert.throws(()=>router.quote('btc',100,'nowpayments'),{status:503});
 assert.equal(created,0);assert.equal(router.create('owner',100,'request','btc').coin,true);
 const runtime={game:{state:{paymentOrders:{old:{provider:'nowpayments'}}}},enqueue:async work=>work()};
 assert.equal((await router.check(runtime,'old')).legacy,true);
});

test('history escapes identifiers, preserves bonuses and archives, and suppresses terminal payment links', () => {
  const order={id:'<unsafe>',cents:100,createdAt:0,url:'https://invoice.coinremitter.com/view/synthetic'};
  assert.match(paymentHistory([]),/пока нет/);
  const unknown=paymentHistory([{...order,status:'provider_new_status',bonusCents:50}]);
  assert.match(unknown,/&lt;unsafe&gt;/);assert.equal(unknown.includes('<unsafe>'),false);
  assert.match(unknown,/Включая/);assert.match(unknown,/К оплате/);assert.match(unknown,/Проверяем платёж/);
  const archive=paymentHistory([{...order,status:'archived'}],{archiveOpen:true});
  assert.match(archive,/data-payment-archive open/);assert.equal(archive.includes('К оплате'),false);
  for(const status of ['credited','expired','failed','refunded','sandbox_finished','cancelled','review']){
    assert.equal(paymentHistory([{...order,status}]).includes('К оплате'),false);
  }
});
