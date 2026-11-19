import {firstDepositStatus,firstDepositBonus} from '../assets/first-deposit-rules.js';
import {paymentCoins,maxPaymentCents} from '../assets/payment-rules.js';
import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {creditDiamonds} from '../economy-core.js';

const fail=(message,status=400)=>Object.assign(Error(message),{status});
export const paymentPacks=[10,20,50,100].map(usd=>({cents:usd*100,diamonds:usd}));
export function paymentConfig(env=process.env){
 const mode=env.NOWPAYMENTS_MODE||'live',origin=env.PUBLIC_ORIGIN||'';
 if(!['live','sandbox'].includes(mode))throw Error('NOWPAYMENTS_MODE must be live or sandbox');
 const enabled=env.NOWPAYMENTS_ENABLED==='1';
 if(enabled&&(!env.NOWPAYMENTS_API_KEY||!env.NOWPAYMENTS_IPN_SECRET||!/^https:\/\//.test(origin)))throw Error('Payments require API key, IPN secret and HTTPS PUBLIC_ORIGIN');
 return {enabled,mode,origin,apiKey:env.NOWPAYMENTS_API_KEY||'',secret:env.NOWPAYMENTS_IPN_SECRET||'',base:mode==='sandbox'?'https://api-sandbox.nowpayments.io/v1':'https://api.nowpayments.io/v1'};
}
export function canonical(value){return value&&typeof value==='object'?(Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]))):value;}
export function validSignature(data,sig,secret){
 if(!secret||typeof sig!=='string'||!/^[a-f0-9]{128}$/i.test(sig))return false;
 const expected=createHmac('sha512',secret).update(JSON.stringify(canonical(data))).digest();return timingSafeEqual(expected,Buffer.from(sig,'hex'));
}
export const unpaidArchiveMs=24*60*60*1000;
// Archiving is presentation only. Provider records and settlement eligibility
// stay intact, including when someone pays an old invoice link later.
export function unpaidArchiveAt(o,now=Date.now()){
 if(o.creditedAt||o.status!=='waiting')return null;
 let lastActivity=Number(o.createdAt);
 if(!Number.isFinite(lastActivity))return null;
 for(const id of o.checks||[]){
  const attempt=o.attempts?.[id];
  // Legacy/unverified attempts must be reconciled before calling them unpaid.
  if(!attempt||!['waiting','expired','failed'].includes(attempt.status)||attempt.actuallyPaid!==0)return null;
  lastActivity=Math.max(lastActivity,attempt.createdAt||0);
  const events=(o.events||[]).filter(e=>e.paymentId===id);
  if(events.some(e=>e.at>attempt.checkedAt))return null;
  if(events.length)lastActivity=Math.max(lastActivity,events[0].at);
 }
 const at=lastActivity+unpaidArchiveMs;return now>=at?at:null;
}
const publicOrder=(o,now=Date.now())=>{const archivedAt=unpaidArchiveAt(o,now);return {id:o.id,cents:o.cents,coin:o.coin||null,bonusCents:o.bonusCents||0,status:o.creditedAt?'credited':archivedAt?'archived':o.status,providerStatus:o.status,archivedAt,url:archivedAt?null:o.url||null,createdAt:o.createdAt,creditedAt:o.creditedAt||null};};
export class Payments{
 constructor(runtime,cfg=paymentConfig(),fetcher=fetch){this.runtime=runtime;this.cfg=cfg;this.fetch=fetcher;this.inflight=new Map();this.checking=new Set();this.lastAttempt=new Map();this.quoteCache=new Map();this.quotePending=new Map();}
 get orders(){return this.runtime.game.state.paymentOrders||{};}
 status(player){const now=Date.now(),orders=Object.values(this.orders).filter(o=>o.player===player).map(o=>publicOrder(o,now));const attention=o=>!['archived','credited','expired','failed','refunded','sandbox_finished'].includes(o.status);orders.sort((a,b)=>Number(attention(b))-Number(attention(a))||b.createdAt-a.createdAt);return {enabled:this.cfg.enabled,mode:this.cfg.mode,firstDeposit:firstDepositStatus(this.runtime.game.state.players[player]||{id:player},Object.values(this.orders)),packs:paymentPacks,coins:paymentCoins,maxCents:maxPaymentCents,orders:orders.slice(0,20)};}
 async api(route,body){
  let r;try{r=await this.fetch(this.cfg.base+route,{method:body?'POST':'GET',headers:{'x-api-key':this.cfg.apiKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000)});}catch{throw fail('Платёжный сервис временно недоступен. Проверь историю перед новой попыткой.',503);}
  if(!r.ok)throw fail('Платёжный сервис отклонил запрос. Попробуй позже или выбери другую сумму.',502);
  try{return await r.json();}catch{throw fail('Некорректный ответ платёжного сервиса',502);}
 }
 async cachedQuote(key,ms,fn){
  const prior=this.quoteCache.get(key);if(prior&&prior.until>Date.now())return prior.value;
  if(this.quotePending.has(key))return this.quotePending.get(key);
  const job=fn().then(value=>{this.quoteCache.set(key,{value,until:Date.now()+ms});return value;});this.quotePending.set(key,job);try{return await job;}finally{this.quotePending.delete(key);}
 }
 async quote(coin,cents){
  if(!this.cfg.enabled)throw fail('Пополнение пока не подключено',503);
  const definition=paymentCoins.find(c=>c.id===coin&&!c.disabled);
  if(!definition||!Number.isSafeInteger(cents)||cents<1||cents>maxPaymentCents)throw fail('Выбери валюту и сумму от $0.01 до $100 000');
  const available=await this.cachedQuote('available',60000,async()=>{const [merchant,publicCoins]=await Promise.all([this.api('/merchant/coins'),this.api('/currencies')]);
   const ids=x=>Array.isArray(x)?x.map(v=>String(typeof v==='string'?v:v.currency||v.code).toLowerCase()):[];
   const enabled=ids(merchant.selectedCurrencies),live=new Set(ids(publicCoins.currencies));return enabled.filter(c=>live.has(c));});
  if(!available.includes(coin))throw fail('Эта валюта временно недоступна. Выбери другую.',409);
  const minimum=await this.cachedQuote('minimum:'+coin,60000,()=>this.api('/min-amount?'+new URLSearchParams({currency_from:coin,currency_to:'usdttrc20',fiat_equivalent:'usd',is_fee_paid_by_user:'false'})));
  const rate=await this.cachedQuote('rate:'+coin,30000,()=>this.api('/estimate?'+new URLSearchParams({amount:'1',currency_from:'usd',currency_to:coin})));
  const liveMin=Number(minimum.min_amount),unitsPerUSD=Number(rate.estimated_amount);
  if(!Number.isFinite(liveMin)||liveMin<=0||!Number.isFinite(unitsPerUSD)||unitsPerUSD<=0)throw fail('Не удалось проверить минимальную сумму. Попробуй позже.',503);
  const minCrypto=Math.max(definition.minimum,liveMin),minimumCents=Math.max(1,Math.ceil(minCrypto/unitsPerUSD*100));
  return {coin,cents,minCrypto,minimumCents,estimatedCrypto:cents/100*unitsPerUSD,eligible:cents>=minimumCents,checkedAt:Date.now()};
 }
 async create(player,cents,requestId,coin='usdttrc20'){
  if(!this.cfg.enabled)throw fail('Пополнение пока не подключено',503);
  if(!Number.isSafeInteger(cents)||cents<1||cents>maxPaymentCents||!paymentCoins.some(c=>c.id===coin&&!c.disabled)||typeof requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(requestId))throw fail('Выбери допустимую сумму и валюту пополнения');
  const key=player+':'+requestId;if(this.inflight.has(key))return this.inflight.get(key);
  const job=this.createOnce(player,cents,requestId,coin);this.inflight.set(key,job);try{return await job;}finally{this.inflight.delete(key);}
 }
 async createOnce(player,cents,requestId,coin){
  const prior=Object.values(this.orders).find(o=>o.player===player&&o.requestId===requestId);
  if(prior){if(prior.cents!==cents||prior.coin!==coin)throw fail('Этот запрос уже использован');return publicOrder(prior);}
  const quote=await this.quote(coin,cents);if(!quote.eligible)throw fail('Минимум для этой валюты — $'+(quote.minimumCents/100).toFixed(2),409);
  let order,existing=false;
  await this.runtime.run(g=>{
   g.state.paymentOrders??={};const old=Object.values(g.state.paymentOrders).find(o=>o.player===player&&o.requestId===requestId);
   if(old){if(old.cents!==cents||old.coin!==coin)throw fail('Этот запрос уже использован');order={...old};existing=true;return;}
   if(Object.values(g.state.paymentOrders).filter(o=>o.player===player&&o.createdAt>Date.now()-3600000).length>=5)throw fail('Не более пяти счетов в час. Проверь историю.',429);
   order={id:randomUUID(),player,cents,coin,quote,requestId,mode:this.cfg.mode,status:'creating',createdAt:Date.now(),checks:[],events:[]};g.state.paymentOrders[order.id]=order;
  },{reason:'payment.order.created'});
  if(existing)return publicOrder(order);
  try{
   const invoice=await this.api('/invoice',{price_amount:cents/100,price_currency:'usd',pay_currency:coin,order_id:order.id,order_description:'PvP World Online — '+cents/100+' diamonds',ipn_callback_url:this.cfg.origin+'/api/payments/nowpayments/ipn',success_url:this.cfg.origin+'/?payment=return',cancel_url:this.cfg.origin+'/?payment=cancel',is_fee_paid_by_user:false});
   const u=new URL(invoice.invoice_url);if(u.protocol!=='https:'||!(u.hostname==='nowpayments.io'||u.hostname.endsWith('.nowpayments.io'))||!/^\d+$/.test(String(invoice.id)))throw fail('Некорректный счёт платёжного сервиса',502);
   await this.runtime.run(g=>{Object.assign(g.state.paymentOrders[order.id],{invoiceId:String(invoice.id),url:u.href,status:'waiting'});},{reason:'payment.invoice.created'});
  }catch(e){await this.runtime.run(g=>{const o=g.state.paymentOrders[order.id];o.status='creation_unknown';},{reason:'payment.invoice.uncertain'});throw e;}
  return publicOrder(this.orders[order.id]);
 }
 async webhook(data,signature){
  if(!this.cfg.enabled)throw fail('Payments disabled',503);
  if(!validSignature(data,signature,this.cfg.secret))throw fail('Invalid payment signature',403);
  if(typeof data.order_id!=='string'||!/^\d+$/.test(String(data.payment_id)))throw fail('Invalid payment notification');
  // Acknowledge only after durable capture. Verification runs outside the game queue.
  await this.runtime.run(g=>{const o=g.state.paymentOrders?.[data.order_id];if(!o||o.mode!==this.cfg.mode)throw fail('Unknown payment order',404);
   const id=String(data.payment_id);if(!o.checks.includes(id)){if(o.checks.length>=20)throw fail('Too many payment attempts');o.checks.push(id);}
   o.events.push({at:Date.now(),paymentId:id,status:String(data.payment_status).slice(0,40)});o.events=o.events.slice(-30);
  },{reason:'payment.notification'});
 }
 async check(orderId){
  if(!this.cfg.enabled||this.checking.has(orderId))return;
  this.checking.add(orderId);this.lastAttempt.set(orderId,Date.now());try{
   const order=this.orders[orderId];if(!order||order.creditedAt||order.mode!==this.cfg.mode)return;
   for(const id of order.checks||[]){const data=await this.api('/payment/'+id);await this.runtime.run(g=>settlePayment(g,orderId,id,data,this.cfg.mode),{reason:'payment.nowpayments.settlement'});}
  }finally{this.checking.delete(orderId);}
 }
 async reconcile(){if(!this.cfg.enabled)return;const pending=Object.values(this.orders).filter(o=>!o.creditedAt&&o.mode===this.cfg.mode&&o.checks?.length&&(!this.lastAttempt.has(o.id)||this.lastAttempt.get(o.id)<Date.now()-60000)).sort((a,b)=>(this.lastAttempt.get(a.id)||0)-(this.lastAttempt.get(b.id)||0)).slice(0,5);for(const o of pending){try{await this.check(o.id);}catch{/* Retry without logging credentials or provider responses. */}}}
}
export function settlePayment(g,orderId,paymentId,data,mode){
 const o=g.state.paymentOrders?.[orderId];if(!o||o.creditedAt)return;
 if(String(data.payment_id)!==paymentId||data.order_id!==o.id||String(data.invoice_id)!==o.invoiceId||String(data.price_currency).toLowerCase()!=='usd'||Number(data.price_amount)!==o.cents/100||o.mode!==mode)throw fail('Payment does not match saved order',409);
 o.checkedAt=Date.now();
 o.attempts??={};const prior=o.attempts[paymentId],createdAt=Date.parse(data.created_at);
 o.attempts[paymentId]={status:String(data.payment_status).slice(0,40),actuallyPaid:data.actually_paid==null?null:Number(data.actually_paid),createdAt:Number.isFinite(createdAt)?createdAt:prior?.createdAt||(o.events||[]).find(e=>e.paymentId===paymentId)?.at||o.createdAt,checkedAt:o.checkedAt};
 // One invoice can have several attempts. A later unpaid attempt must not hide
 // another attempt that is partially paid or gaining confirmations.
 const statuses=['review_underpaid','partially_paid','sending','confirmed','confirming','finished','waiting'];
 const refreshStatus=()=>{const values=Object.values(o.attempts).map(a=>a.status);o.status=statuses.find(s=>values.includes(s))||String(data.payment_status).slice(0,40);};refreshStatus();
 if(data.payment_status!=='finished')return;
 // The dashboard can mark underpayments finished: verify the actual paid amount too.
 const due=Number(data.pay_amount),paid=Number(data.actually_paid);
 if(!Number.isFinite(due)||due<=0||!Number.isFinite(paid)||paid<due){o.attempts[paymentId].status='review_underpaid';refreshStatus();return;}
 if(mode!=='live'){o.status='sandbox_finished';return;}
 const p=g.state.players[o.player];if(!p)throw fail('Payment owner missing',409);
 const eligible=firstDepositStatus(p,Object.values(g.state.paymentOrders)).eligible,bonusCents=firstDepositBonus(o.cents,eligible);
 creditDiamonds(p,o.cents,'nowpayments:'+paymentId,{source:'nowpayments'});
 if(bonusCents)creditDiamonds(p,bonusCents,'first-deposit:'+paymentId,{source:'firstDepositBonus',nonWithdrawable:true});
 if(eligible)p.commerce.firstRealDeposit={orderId:o.id,paymentId,at:Date.now(),bonusCents};o.bonusCents=bonusCents;
 o.paymentId=paymentId;o.creditedAt=Date.now();o.status='credited';
}
