import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// Explicit, browser-only synthetic preview. No application/DB/provider starts.
const moduleFile=process.argv[2];
if(!moduleFile||!path.isAbsolute(moduleFile))throw Error('Absolute development Playwright module required');
const {webkit}=await import(pathToFileURL(moduleFile).href);
const root=path.resolve(import.meta.dirname,'..');
const out=path.join(root,'reports','checkout-visual-'+randomUUID());
await fs.mkdir(out,{recursive:false});
const source=await fs.readFile(path.join(root,'index.html'),'utf8');
const styles=source.match(/<link[^>]+rel="stylesheet"[^>]*>/g).join('');
const browser=await webkit.launch({headless:true});const observations=[];
try{
 for(const width of [320,360,390,430,1280])for(const enabled of [false,true]){
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  let submissions=0,external=0;
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!=='http://checkout.invalid'){external++;return route.abort();}
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ru"><head><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'</head><body><script type="module">import {openPaymentCheckout} from "/assets/payment-checkout.js";openPaymentCheckout();</script></body></html>'});
   if(url.pathname.startsWith('/api/')){
    let body;
    if(url.pathname==='/api/auth/status')body={secured:true};
    else if(url.pathname==='/api/payments')body={enabled,provider:'coinremitter',coins:['btc','doge','ltc','bnb'].map(id=>({id,minimum:'0.001'})),orders:[]};
    else if(url.pathname==='/api/payments/quote')body={provider:'coinremitter',coin:url.searchParams.get('coin'),cents:1000,eligible:true,minimumCents:100,minCrypto:'0.001',estimatedCrypto:'0.01'};
    else{if(url.pathname==='/api/payments/checkout')submissions++;return route.abort();}
    return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
   }
   const file=path.resolve(root,'.'+decodeURIComponent(url.pathname)),relative=path.relative(root,file);
   if(relative.startsWith('..')||path.isAbsolute(relative)||!['.js','.css','.woff','.woff2','.ttf','.png','.webp','.svg'].includes(path.extname(file))||relative.startsWith('backend')||relative.startsWith('reports'))return route.abort();
   try{const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};return route.fulfill({contentType:types[path.extname(file)]??'application/octet-stream',body:await fs.readFile(file)});}catch{return route.abort();}
  });
  try{
   await page.goto('http://checkout.invalid/');
   await page.waitForSelector('#crypto-checkout');
   if(enabled)await page.waitForFunction(()=>!document.querySelector('.crypto-pay').disabled);
   else await page.waitForFunction(()=>document.querySelector('[data-payment-loading]').textContent.includes('не включён'));
   const dimensions=await page.evaluate(()=>{
    const dialog=document.querySelector('#crypto-checkout'),box=dialog.getBoundingClientRect();
    return {left:box.left,right:box.right,width:box.width,scrollWidth:dialog.scrollWidth,clientWidth:dialog.clientWidth,formHidden:document.querySelector('[data-payment-form]').hidden,payDisabled:document.querySelector('.crypto-pay').disabled};
   });
   assert.ok(dimensions.left>=-1&&dimensions.right<=width+1,'Dialog crosses viewport');
   assert.ok(dimensions.scrollWidth<=dimensions.clientWidth+1,'Dialog has horizontal overflow');
   assert.equal(dimensions.formHidden,!enabled);assert.equal(dimensions.payDisabled,!enabled);
   assert.deepEqual(errors,[]);assert.equal(submissions,0);assert.equal(external,0);
   const screenshot=width+'-'+(enabled?'synthetic-enabled':'disabled')+'.png';
   await page.screenshot({path:path.join(out,screenshot),fullPage:true});
   observations.push({width,enabled,dimensions,errors,submissions,external,screenshot});
  }finally{await context.close();}
 }
 await fs.writeFile(path.join(out,'summary.json'),JSON.stringify({scope:'synthetic-browser-only',production:false,providerRequests:0,observations},null,2));
 console.log(JSON.stringify({out,views:observations.length,production:false,providerRequests:0}));
}catch(error){await fs.writeFile(path.join(out,'failure.json'),JSON.stringify({error:error.message,observations},null,2));throw error;}
finally{await browser.close();}
