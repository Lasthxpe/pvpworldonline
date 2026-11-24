import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

test('dialog coalesces unchanged pending quotes, reuses fresh input and refreshes expired pricing before submit',
 {skip:!process.env.COINREMITTER_DOM_MODULE,timeout:15000},async()=>{
 const {JSDOM}=await import(pathToFileURL(process.env.COINREMITTER_DOM_MODULE).href),dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1/'});
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const names=['window','document','location','history','CustomEvent','localStorage'],original=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:dom.window[name]});
 const oldFetch=globalThis.fetch,oldNow=Date.now;let now=oldNow(),quotes=0,checkouts=0,release;Date.now=()=>now;
 const response=()=>Response.json({provider:'coinremitter',coin:'btc',cents:1000,eligible:true,minimumCents:100,minCrypto:'0.001',estimatedCrypto:'0.1',checkedAt:now,expiresAt:now+20000});
 globalThis.fetch=async target=>{
  const url=new URL(target,'http://127.0.0.1');assert.equal(url.origin,'http://127.0.0.1');
  if(url.pathname==='/api/auth/status')return Response.json({secured:true});
  if(url.pathname==='/api/payments')return Response.json({enabled:true,provider:'coinremitter',coins:[{id:'btc',minimum:'0.001'}],orders:[]});
  if(url.pathname==='/api/payments/quote'){quotes++;return quotes===1?new Promise(resolve=>{release=()=>resolve(response());}):response();}
  if(url.pathname==='/api/payments/checkout'){checkouts++;return Response.json({status:'waiting',url:null});}
  throw Error('Unexpected test request');
 };
 const wait=async fn=>{const start=oldNow();while(!fn()){if(oldNow()-start>2000)throw Error('DOM quote deadline');await new Promise(resolve=>setTimeout(resolve,5));}};
 try{
  const {openPaymentCheckout}=await import('../../assets/payment-checkout.js');openPaymentCheckout();await wait(()=>release);
  const select=document.querySelector('#crypto-coin');for(let i=0;i<3;i++)select.dispatchEvent(new dom.window.Event('change'));
  assert.equal(quotes,1);release();await wait(()=>!document.querySelector('.crypto-pay').disabled);
  document.querySelector('#crypto-amount').dispatchEvent(new dom.window.Event('input'));select.dispatchEvent(new dom.window.Event('change'));assert.equal(quotes,1);
  now+=20001;document.querySelector('[data-payment-form]').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  await wait(()=>quotes===2&&!document.querySelector('.crypto-pay').disabled);assert.equal(checkouts,0);
  document.querySelector('[data-payment-form]').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await wait(()=>checkouts===1);
 }finally{document.querySelector('[data-close]')?.click();globalThis.fetch=oldFetch;Date.now=oldNow;dom.window.close();for(const [name,descriptor]of original){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
 });

test('legacy checkout defaults preserve provider dispatch and redirect only to returned invoice after submit',
  {skip:!process.env.COINREMITTER_DOM_MODULE,timeout:15000},async()=>{
    const {JSDOM}=await import(pathToFileURL(process.env.COINREMITTER_DOM_MODULE).href);
    const dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1/'});
    dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
    const names=['window','document','location','history','CustomEvent','localStorage'];
    const originals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
    for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:dom.window[name]});
    let redirected=null,submitRelease,quoteError=false;
    globalThis.location={href:'http://127.0.0.1/',assign:url=>{redirected=url;}};
    const oldFetch=globalThis.fetch,requests=[];
    globalThis.fetch=async(path,options)=>{
      const url=new URL(path,'http://127.0.0.1');requests.push({url,body:options?.body?JSON.parse(options.body):null});
      if(url.pathname==='/api/auth/status')return Response.json({secured:true});
      if(url.pathname==='/api/payments')return Response.json({enabled:true,orders:[]});
      if(url.pathname==='/api/payments/quote')return quoteError?Response.json({},{status:503}):Response.json({coin:url.searchParams.get('coin'),cents:Number(url.searchParams.get('cents')),eligible:true,minimumCents:100,checkedAt:Date.now()});
      if(url.pathname==='/api/payments/checkout')return new Promise(resolve=>{submitRelease=resolve;});
      throw Error('Unexpected request');
    };
    const wait=async fn=>{const deadline=Date.now()+2000;while(!fn()){if(Date.now()>deadline)throw Error('Legacy checkout deadline');await new Promise(r=>setTimeout(r,5));}};
    try{
      const {openPaymentCheckout}=await import('../../assets/payment-checkout.js');
      openPaymentCheckout({cents:-1});await wait(()=>!document.querySelector('.crypto-pay').disabled);
      assert.equal(document.querySelector('#crypto-amount').value,'10.00');
      const select=document.querySelector('#crypto-coin');select.value='not-available';select.dispatchEvent(new dom.window.Event('change'));
      assert.equal(document.querySelector('.crypto-pay').disabled,true);
      select.selectedIndex=0;quoteError=true;select.dispatchEvent(new dom.window.Event('change'));
      await wait(()=>document.querySelector('[data-payment-error]').textContent==='Не удалось получить платёж');
      quoteError=false;select.dispatchEvent(new dom.window.Event('change'));await wait(()=>!document.querySelector('.crypto-pay').disabled);
      document.querySelector('[data-payment-form]').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await wait(()=>submitRelease);
      assert.equal(requests.find(r=>r.url.pathname==='/api/payments/checkout').body.provider,'nowpayments');
      assert.equal(redirected,null);submitRelease(Response.json({url:'https://invoice.invalid/synthetic'}));
      await wait(()=>redirected!==null);assert.equal(redirected,'https://invoice.invalid/synthetic');
      document.querySelector('[data-close]').click();
      submitRelease=null;openPaymentCheckout();await wait(()=>!document.querySelector('.crypto-pay').disabled);
      document.querySelector('[data-payment-form]').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await wait(()=>submitRelease);
      document.querySelector('[data-close]').click();redirected=null;submitRelease(Response.json({url:'https://invoice.invalid/late'}));
      await new Promise(r=>setTimeout(r,10));assert.equal(redirected,null);
    }finally{
      document.querySelector('[data-close]')?.click();globalThis.fetch=oldFetch;dom.window.close();
      for(const [name,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
    }
  });

test('actual checkout dialog renders qualified choices, blocks unpaid verification success and handles shutdown',
  {skip:!process.env.COINREMITTER_DOM_MODULE,timeout:15000},async()=>{
    const {JSDOM}=await import(pathToFileURL(process.env.COINREMITTER_DOM_MODULE).href);
    for(const width of [320,360,390,430,1280]){
      const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'http://127.0.0.1/'});
      Object.defineProperty(dom.window,'innerWidth',{value:width});
      dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
      dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
      const names=['window','document','location','history','CustomEvent','localStorage'];
      const originals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
      for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:dom.window[name]});
      const originalFetch=globalThis.fetch;let enabled=true;const requests=[];
      const coins=['btc','doge','ltc','bnb'].map(id=>({id,minimum:'0.001'}));
      globalThis.fetch=async(path,options)=>{
        const url=new URL(path,'http://127.0.0.1/');assert.equal(url.origin,'http://127.0.0.1');
        requests.push({url,body:options?.body?JSON.parse(options.body):null});
        if(url.pathname==='/api/auth/status')return Response.json({secured:true});
        if(url.pathname==='/api/payments')return Response.json({enabled,provider:'coinremitter',coins,firstDeposit:{eligible:true},orders:[]});
        if(url.pathname==='/api/payments/quote')return Response.json({provider:'coinremitter',coin:url.searchParams.get('coin'),cents:1000,eligible:true,minimumCents:100,checkedAt:Date.now(),minCrypto:'0.001',estimatedCrypto:'0.1'});
        if(url.pathname==='/api/payments/checkout')return Response.json({id:'synthetic_order',status:'waiting',url:null});
        throw Error('Unexpected checkout request');
      };
      const wait=async predicate=>{const deadline=Date.now()+2000;while(!predicate()){if(Date.now()>deadline)throw Error('DOM state deadline');await new Promise(resolve=>setTimeout(resolve,5));}};
      try{
        const {openPaymentCheckout}=await import('../../assets/payment-checkout.js');openPaymentCheckout();
        await wait(()=>!document.querySelector('.crypto-pay').disabled);
        const select=document.querySelector('#crypto-coin');assert.equal(select.options.length,4);
        assert.match(document.querySelector('.crypto-trust').textContent,/Coinremitter/);
        assert.equal(document.querySelector('[data-payment-form]').hidden,false);
        select.value='bnb';select.dispatchEvent(new dom.window.Event('change'));
        await wait(()=>requests.some(r=>r.url.pathname==='/api/payments/quote'&&r.url.searchParams.get('coin')==='bnb'));
        await wait(()=>!document.querySelector('.crypto-pay').disabled);
        document.querySelector('[data-payment-form]').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
        await wait(()=>document.querySelector('[data-payment-error]').textContent.includes('Счёт ещё проверяется'));
        const submitted=requests.find(r=>r.url.pathname==='/api/payments/checkout');assert.equal(submitted.body.provider,'coinremitter');assert.equal(submitted.body.coin,'bnb');
        assert.equal(document.querySelector('[data-payment-error]').textContent.includes('зачислены'),false);
        enabled=false;document.querySelector('[data-refresh]').click();
        await wait(()=>document.querySelector('[data-payment-form]').hidden);
        assert.equal(document.querySelector('.crypto-pay').disabled,true);
        select.dispatchEvent(new dom.window.Event('change'));
        assert.equal(document.querySelector('.crypto-pay').disabled,true);
        document.querySelector('[data-close]').click();assert.equal(document.querySelector('#crypto-checkout'),null);
      }finally{
        document.querySelector('[data-close]')?.click();globalThis.fetch=originalFetch;dom.window.close();
        for(const [name,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
      }
    }
  });

test('actual dialog handles quote/checkout/status failures, invalid amounts, account advice and return intent',
  {skip:!process.env.COINREMITTER_DOM_MODULE,timeout:15000},async()=>{
    const {JSDOM}=await import(pathToFileURL(process.env.COINREMITTER_DOM_MODULE).href);
    const {shopProducts}=await import('../../economy-rules.js');
    const dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1/'});
    dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
    const names=['window','document','location','history','CustomEvent','localStorage'];
    const original=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
    for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:dom.window[name]});
    const oldFetch=globalThis.fetch;let quoteFailure=true,statusFailure=false,credited=false,checkoutCalls=0;
    const wait=async predicate=>{const deadline=Date.now()+2000;while(!predicate()){if(Date.now()>deadline)throw Error('DOM failure state deadline');await new Promise(r=>setTimeout(r,5));}};
    globalThis.fetch=async(path,options)=>{
      const url=new URL(path,'http://127.0.0.1');assert.equal(url.origin,'http://127.0.0.1');
      if(url.pathname==='/api/auth/status')return Response.json({secured:false});
      if(url.pathname==='/api/payments')return statusFailure?Response.json({error:'Проверка временно недоступна'},{status:503}):Response.json({enabled:true,provider:'coinremitter',coins:[{id:'btc',minimum:'0.001'}],firstDeposit:{eligible:false},orders:credited?[{id:'paid',cents:1000,status:'credited',creditedAt:Date.now(),createdAt:Date.now()}]:[]});
      if(url.pathname==='/api/payments/quote')return quoteFailure?Response.json({error:'Курс недоступен'},{status:503}):Response.json({provider:'coinremitter',coin:'btc',cents:Number(url.searchParams.get('cents')),eligible:Number(url.searchParams.get('cents'))>=1000,minimumCents:1000,checkedAt:Date.now(),minCrypto:'0.001',estimatedCrypto:'0.01'});
      if(url.pathname==='/api/payments/checkout'){checkoutCalls++;return Response.json({error:'Проверь историю перед новой оплатой'},{status:503});}
      throw Error('Unexpected request');
    };
    try{
      const {openPaymentCheckout}=await import('../../assets/payment-checkout.js');
      openPaymentCheckout({cents:100,intent:{kind:'product',product:shopProducts[0].id,placement:'shop_catalog',at:Date.now()}});
      openPaymentCheckout();assert.equal(document.querySelectorAll('#crypto-checkout').length,1);
      await wait(()=>document.querySelector('[data-payment-error]').textContent==='Курс недоступен');
      await wait(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Защитить доступ к персонажу'));
      const input=document.querySelector('#crypto-amount');input.value='invalid';input.dispatchEvent(new dom.window.Event('input'));
      assert.equal(document.querySelector('.crypto-pay').disabled,true);
      await new Promise(resolve=>setTimeout(resolve,500));
      document.querySelector('[data-minimum]').click();
      quoteFailure=false;input.value='1.00';document.querySelector('#crypto-coin').dispatchEvent(new dom.window.Event('change'));
      await wait(()=>!document.querySelector('[data-minimum]').hidden);document.querySelector('[data-minimum]').click();
      await wait(()=>!document.querySelector('.crypto-pay').disabled);
      const form=document.querySelector('[data-payment-form]');form.dispatchEvent(new dom.window.Event('submit',{cancelable:true}));form.dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
      await wait(()=>document.querySelector('[data-payment-error]').textContent.includes('Проверь историю'));
      assert.equal(checkoutCalls,1);
      statusFailure=true;document.querySelector('[data-refresh]').click();await wait(()=>document.querySelector('[data-payment-form]').hidden);
      assert.equal(document.querySelector('.crypto-pay').disabled,true);
      statusFailure=false;credited=true;document.querySelector('[data-refresh]').click();
      await wait(()=>document.querySelector('.commerce-payment-return').textContent.includes('Алмазы зачислены'));
      let returned=false;document.addEventListener('pvp-commerce-return',()=>{returned=true;},{once:true});
      document.querySelector('.commerce-payment-return').click();assert.equal(returned,true);assert.equal(document.querySelector('#crypto-checkout'),null);
    }finally{
      document.querySelector('[data-close]')?.click();globalThis.fetch=oldFetch;dom.window.close();
      for(const [name,descriptor]of original){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
    }
  });

test('late quotes and closed-dialog responses cannot reactivate checkout or navigate',
  {skip:!process.env.COINREMITTER_DOM_MODULE,timeout:15000},async()=>{
    const {JSDOM}=await import(pathToFileURL(process.env.COINREMITTER_DOM_MODULE).href);
    const dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1/'});
    dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
    const names=['window','document','location','history','CustomEvent','localStorage'],old=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));
    for(const n of names)Object.defineProperty(globalThis,n,{configurable:true,writable:true,value:dom.window[n]});
    const oldFetch=globalThis.fetch;let phase='stale',release,reject,statusRelease,calls=0;
    const data={enabled:true,provider:'coinremitter',coins:[{id:'btc',minimum:'0.001'},{id:'bnb',minimum:'0.001'}],orders:[]};
    const quote=coin=>Response.json({provider:'coinremitter',coin,cents:1000,eligible:true,minimumCents:100,checkedAt:Date.now(),minCrypto:'0.001',estimatedCrypto:'0.1'});
    globalThis.fetch=async(path)=>{
      const url=new URL(path,'http://127.0.0.1');assert.equal(url.origin,'http://127.0.0.1');
      if(url.pathname==='/api/auth/status')return Response.json({secured:true});
      if(url.pathname==='/api/payments')return phase==='status'?new Promise(r=>{statusRelease=r;}):Response.json(data);
      if(url.pathname==='/api/payments/quote'){
        calls++;if(phase==='stale'&&calls>1)return quote(url.searchParams.get('coin'));
        return new Promise((r,j)=>{release=r;reject=j;});
      }
      throw Error('Unexpected request');
    };
    const wait=async fn=>{const deadline=Date.now()+2000;while(!fn()){if(Date.now()>deadline)throw Error('Late response fixture deadline');await new Promise(r=>setTimeout(r,5));}};
    try{
      const {openPaymentCheckout}=await import('../../assets/payment-checkout.js');openPaymentCheckout();await wait(()=>release);
      const select=document.querySelector('#crypto-coin');select.value='bnb';select.dispatchEvent(new dom.window.Event('change'));
      await wait(()=>!document.querySelector('.crypto-pay').disabled);release(quote('btc'));await new Promise(r=>setTimeout(r,10));
      assert.equal(select.value,'bnb');document.querySelector('[data-close]').click();
      phase='closed-error';release=reject=null;openPaymentCheckout();await wait(()=>reject);
      document.querySelector('[data-close]').click();reject(Error('synthetic offline'));await new Promise(r=>setTimeout(r,10));assert.equal(document.querySelector('#crypto-checkout'),null);
      phase='closed-success';release=null;openPaymentCheckout();await wait(()=>release);
      document.querySelector('#crypto-checkout').dispatchEvent(new dom.window.Event('cancel',{cancelable:true}));release(quote('btc'));await new Promise(r=>setTimeout(r,10));
      phase='status';openPaymentCheckout();await wait(()=>statusRelease);document.querySelector('[data-close]').click();statusRelease(Response.json(data));
      await new Promise(r=>setTimeout(r,10));assert.equal(document.querySelector('#crypto-checkout'),null);
    }finally{
      document.querySelector('[data-close]')?.click();globalThis.fetch=oldFetch;dom.window.close();
      for(const [n,d]of old){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}
    }
  });
