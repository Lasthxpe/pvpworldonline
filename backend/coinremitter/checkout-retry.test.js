import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

test('checkout changes nonce only after confirmed non-issuance; older history is reachable',
 {skip:!process.env.COINREMITTER_DOM_MODULE},async()=>{
 const {JSDOM}=await import(pathToFileURL(process.env.COINREMITTER_DOM_MODULE).href),dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1/'});
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const names=['window','document','location','history','CustomEvent','localStorage'],original=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:dom.window[name]});
 const oldFetch=globalThis.fetch,requests=[];let pages=0,releasePage;
 globalThis.fetch=async(target,options)=>{
  const url=new URL(target,'http://127.0.0.1');
  if(url.pathname==='/api/auth/status')return Response.json({secured:true});
  if(url.pathname==='/api/payments')return Response.json({provider:'coinremitter',enabled:true,coins:[{id:'btc',minimum:'0.001'}],orders:[],historyNext:'synthetic-cursor'});
  if(url.pathname==='/api/payments/quote')return Response.json({provider:'coinremitter',coin:'btc',cents:1000,eligible:true,minimumCents:100,minCrypto:'0.001',estimatedCrypto:'0.1',checkedAt:Date.now(),expiresAt:Date.now()+20000});
  if(url.pathname==='/api/payments/checkout'){
   requests.push(JSON.parse(options.body));
   if(requests.length===1)return Response.json({error:'synthetic undispatched timeout'},{status:503});
   return Response.json(requests.length===2?{status:'failed',canRetryCreation:true}:{status:'creation_unknown',canRetryCreation:false});
  }
  if(url.pathname==='/api/payments/history'){pages++;assert.equal(url.searchParams.get('after'),'synthetic-cursor');if(pages===1)return Response.json({error:'synthetic history outage'},{status:503});return new Promise(resolve=>{releasePage=()=>resolve(Response.json({orders:[{id:'old-pending',createdAt:1,cents:100,status:'partially_paid'}],next:null}));});}
  throw Error('Unexpected synthetic URL');
 };
 const wait=async fn=>{const end=Date.now()+2000;while(!fn()){if(Date.now()>end)throw Error('DOM deadline');await new Promise(resolve=>setTimeout(resolve,5));}};
 try{
  const {openPaymentCheckout}=await import('../../assets/payment-checkout.js');openPaymentCheckout();await wait(()=>!document.querySelector('.crypto-pay').disabled);
  for(let i=1;i<=4;i++){
   document.querySelector('[data-payment-form]').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await wait(()=>requests.length===i&&!document.querySelector('.crypto-pay').disabled);
  }
  assert.equal(requests[0].requestId,requests[1].requestId);assert.notEqual(requests[1].requestId,requests[2].requestId);assert.equal(requests[2].requestId,requests[3].requestId);
  const older=[...document.querySelectorAll('button')].find(button=>button.textContent==='Показать предыдущие');assert.equal(older.hidden,false);older.click();await wait(()=>pages===1&&!older.disabled);assert.match(document.querySelector('[data-payment-error]').textContent,/history outage/);
  older.click();await wait(()=>releasePage);await older.onclick();assert.equal(pages,2);releasePage();await wait(()=>older.hidden);await older.onclick();assert.equal(pages,2);
  assert.match(document.querySelector('[data-orders]').textContent,/old-pending/);assert.equal(requests.length,4);
  document.querySelector('[data-close]').click();openPaymentCheckout();await wait(()=>!document.querySelector('.crypto-pay').disabled);
  releasePage=null;[...document.querySelectorAll('button')].find(button=>button.textContent==='Показать предыдущие').click();await wait(()=>releasePage);document.querySelector('[data-close]').click();releasePage();await wait(()=>document.querySelector('#crypto-checkout')===null);
 }finally{document.querySelector('[data-close]')?.click();globalThis.fetch=oldFetch;dom.window.close();for(const [name,descriptor]of original){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
});
