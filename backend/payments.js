import {firstDepositStatus} from '../assets/first-deposit-rules.js';
import {paymentCoins,maxPaymentCents} from '../assets/payment-rules.js';
import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {fulfillPurchasedDiamonds} from './payment-fulfillment.js';
import {withPaymentOrder} from './payment-records.js';
import {legacySummary,legacyAges} from './payment-legacy-monitoring.js';
import {providerId,verifiedPayment,compareDecimal,zeroPaid,reviewCase,fingerprint,paymentError,providerJSON} from './payment-verification.js';

const fail=(message,status=400)=>Object.assign(Error(message),{status});
export const paymentPacks=[10,20,50,100].map(usd=>({cents:usd*100,diamonds:usd}));
export function paymentConfig(env=process.env){
 const mode=env.NOWPAYMENTS_MODE||'live',origin=env.PUBLIC_ORIGIN||'';
 if(!['live','sandbox'].includes(mode))throw Error('NOWPAYMENTS_MODE must be live or sandbox');
 for(const name of ['NOWPAYMENTS_ENABLED','NOWPAYMENTS_SETTLEMENT_ENABLED','NOWPAYMENTS_EMERGENCY_STOP'])if(env[name]!==undefined&&!['0','1'].includes(env[name]))throw Error('Invalid payment control: '+name);
 const emergencyStop=env.NOWPAYMENTS_EMERGENCY_STOP==='1',enabled=env.NOWPAYMENTS_ENABLED==='1'&&!emergencyStop;
 const settlementEnabled=(env.NOWPAYMENTS_SETTLEMENT_ENABLED===undefined?env.NOWPAYMENTS_ENABLED==='1':env.NOWPAYMENTS_SETTLEMENT_ENABLED==='1')&&!emergencyStop;
 if(enabled&&!settlementEnabled)throw Error('Checkout requires settlement');
 if((enabled||settlementEnabled)&&(!env.NOWPAYMENTS_API_KEY||!env.NOWPAYMENTS_IPN_SECRET||!/^https:\/\//.test(origin)))throw Error('Payments require API key, IPN secret and HTTPS PUBLIC_ORIGIN');
 return {enabled,settlementEnabled,emergencyStop,mode,origin,apiKey:env.NOWPAYMENTS_API_KEY||'',secret:env.NOWPAYMENTS_IPN_SECRET||'',base:mode==='sandbox'?'https://api-sandbox.nowpayments.io/v1':'https://api.nowpayments.io/v1'};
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
  if(!attempt||!['waiting','expired','failed'].includes(attempt.status)||!zeroPaid(attempt.actuallyPaid))return null;
  lastActivity=Math.max(lastActivity,attempt.createdAt||0);
  const events=(o.events||[]).filter(e=>e.paymentId===id);
  if(events.some(e=>e.at>attempt.checkedAt))return null;
  if(events.length)lastActivity=Math.max(lastActivity,events[0].at);
 }
 const at=lastActivity+unpaidArchiveMs;return now>=at?at:null;
}
export const publicOrder=(o,now=Date.now())=>{
 const archivedAt=unpaidArchiveAt(o,now),review=Object.values(o.reviews||{}).some(c=>c.state==='open')||Object.values(o.reconciliation||{}).some(r=>r.halted);
 const verifiedStatus=o.creditedAt?o.attempts?.[o.paymentId]?.status:o.status;
 const refunded=['refunded','partially_refunded'].includes(verifiedStatus)?verifiedStatus:null;
 return {id:o.id,cents:o.cents,coin:o.coin||null,bonusCents:o.bonusCents||0,status:review?'review':refunded||(o.creditedAt?'credited':archivedAt?'archived':o.status),reviewRequired:review,providerStatus:refunded||o.status,archivedAt,url:archivedAt||review||o.creditedAt||refunded?null:o.url||null,createdAt:o.createdAt,creditedAt:o.creditedAt||null};
};
export class Payments{
 constructor(runtime,cfg=paymentConfig(),fetcher=fetch,{now=Date.now,observe=()=>{}}={}){this.runtime=runtime;runtime.game.paymentRecords=runtime.store.paymentRecords;this.cfg=cfg;this.fetch=fetcher;this.now=now;this.observe=observe;this.inflight=new Map();this.checking=new Set();this.lastAttempt=new Map();this.quoteCache=new Map();this.quotePending=new Map();this.ipns=new Map();this.acknowledged=new Map();this.activeIngress=0;this.reconciling=false;this.apiActive=0;this.apiNext=0;this.apiBudget={tokens:4,at:this.now()};this.metrics={rejected:0,callbacks:0,errors:0,verified:0,maxCallbackMs:0};}
 get settlementEnabled(){return !this.cfg.emergencyStop&&(this.cfg.settlementEnabled??this.cfg.enabled);}
 available(){if(this.runtime.failed||this.runtime.store.failed)throw paymentError('runtime_unavailable',503);if(this.runtime.depth>=4||(this.runtime.pendingCommands?.length||0)>=8)throw paymentError('backpressure',503);}
 signal(code){this.metrics.errors++;this.metrics.lastError=code;try{this.observe({component:'payments',code});}catch{/* Telemetry cannot change transaction results. */}}
 publishAlerts(){if(this.lastAlertAt&&this.now()-this.lastAlertAt<60000)return;const d=this.diagnostics();if(d.diagnosticsIncomplete||d.reviewCases||d.haltedAttempts||d.uncertainOrders||d.missingNotifications||d.fundedPending){this.lastAlertAt=this.now();try{this.observe({component:'payments',code:'attention_required',diagnosticsIncomplete:!!d.diagnosticsIncomplete,unclassifiedRecords:d.unclassifiedRecords||0,reviewCases:d.reviewCases,haltedAttempts:d.haltedAttempts,uncertainOrders:d.uncertainOrders,missingNotifications:d.missingNotifications,fundedPending:d.fundedPending});}catch{/* Monitoring must not affect settlement. */}}}
 get orders(){return Object.fromEntries(Object.entries(this.runtime.game.state.paymentOrders||{}).filter(([,o])=>!o.provider||o.provider==='nowpayments'));}
 status(player,provided){const now=Date.now(),source=provided??Object.values(this.orders),orders=source.filter(o=>o.player===player).map(o=>publicOrder(o,now));const attention=o=>!['archived','credited','expired','failed','refunded','sandbox_finished'].includes(o.status);orders.sort((a,b)=>Number(attention(b))-Number(attention(a))||b.createdAt-a.createdAt);return {enabled:this.cfg.enabled,mode:this.cfg.mode,firstDeposit:firstDepositStatus(this.runtime.game.state.players[player]||{id:player},source,this.runtime.store.paymentRecords?.paidPlayers.has(player)),packs:paymentPacks,coins:paymentCoins,maxCents:maxPaymentCents,orders:orders.slice(0,20)};}
 async statusAsync(player){
  const archive=this.runtime.store.paymentRecords;if(!archive)return this.status(player);
  const history=await archive.history(player,{provider:'nowpayments'});
  return this.runtime.enqueue(()=>this.status(player,[...new Map([...history,...Object.values(this.orders).filter(order=>order.player===player)].map(order=>[order.id,order])).values()]));
 }
 async api(route,body){
  if(this.cfg.emergencyStop)throw paymentError('emergency_stop',503);
  if(this.apiActive>=2||this.now()<this.apiNext)throw paymentError('provider_throttled',503);
  const refill=Math.floor((this.now()-this.apiBudget.at)/500);if(refill>0){this.apiBudget.tokens=Math.min(4,this.apiBudget.tokens+refill);this.apiBudget.at=this.now();}if(this.apiBudget.tokens<1)throw paymentError('provider_throttled',503);this.apiBudget.tokens--;this.apiActive++;
  try{let r;try{r=await this.fetch(this.cfg.base+route,{method:body?'POST':'GET',headers:{'x-api-key':this.cfg.apiKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000),redirect:'error'});}catch{throw paymentError('provider_unavailable',503);}
   if(!r.ok){const e=paymentError([401,403].includes(r.status)?'provider_auth':r.status===429?'provider_rate_limit':'provider_http',502);e.retryAfter=Math.min(3600000,Math.max(60000,Number(r.headers?.get('retry-after'))*1000||60000));if(r.status===429||[401,403].includes(r.status))this.apiNext=this.now()+e.retryAfter;throw e;}
   try{return await providerJSON(r);}catch{throw paymentError('provider_json',502);}
  }finally{this.apiActive--;}
 }
 async cachedQuote(key,ms,fn){
  const prior=this.quoteCache.get(key);if(prior&&prior.until>Date.now())return prior.value;
  if(this.quotePending.has(key))return this.quotePending.get(key);
  const job=fn().then(value=>{this.quoteCache.set(key,{value,until:Date.now()+ms});return value;});this.quotePending.set(key,job);try{return await job;}finally{this.quotePending.delete(key);}
 }
 async quote(coin,cents){
  if(!this.cfg.enabled||this.cfg.emergencyStop)throw fail('Пополнение пока не подключено',503);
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
  if(!this.cfg.enabled||!this.settlementEnabled)throw fail('Пополнение пока не подключено',503);
  this.available();if(this.inflight.size>=2)throw paymentError('checkout_busy',503);
  if(!Number.isSafeInteger(cents)||cents<1||cents>maxPaymentCents||!paymentCoins.some(c=>c.id===coin&&!c.disabled)||typeof requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(requestId))throw fail('Выбери допустимую сумму и валюту пополнения');
  const key=player+':'+requestId;if(this.inflight.has(key))return this.inflight.get(key);
  const job=this.createOnce(player,cents,requestId,coin);this.inflight.set(key,job);try{return await job;}finally{this.inflight.delete(key);}
 }
 createOnce(player,cents,requestId,coin){const id=randomUUID();return withPaymentOrder(this.runtime,id,()=>this.createPrepared(player,cents,requestId,coin,id));}
 async createPrepared(player,cents,requestId,coin,id){
  const prior=await this.runtime.enqueue(async()=>{const o=Object.values(this.orders).find(o=>o.player===player&&o.requestId===requestId)??await this.runtime.store.paymentRecords?.request(player,requestId);if(o&&(o.cents!==cents||o.coin!==coin))throw fail('Этот запрос уже использован');return o?publicOrder(o):null;});
  if(prior)return prior;
  const quote=await this.quote(coin,cents);if(!quote.eligible)throw fail('Минимум для этой валюты — $'+(quote.minimumCents/100).toFixed(2),409);
  let order,existing=false;
  await this.runtime.run(async g=>{
   g.state.paymentOrders??={};const old=Object.values(g.state.paymentOrders).find(o=>o.player===player&&o.requestId===requestId)??await this.runtime.store.paymentRecords?.request(player,requestId);
   if(old){if(old.cents!==cents||old.coin!==coin)throw fail('Этот запрос уже использован');order={...old};existing=true;return;}
   const recent=this.runtime.store.paymentRecords?await this.runtime.store.paymentRecords.recentCount(player,Date.now()):Object.values(g.state.paymentOrders).filter(o=>o.player===player&&o.createdAt>Date.now()-3600000).length;
   if(recent>=5)throw fail('Не более пяти счетов в час. Проверь историю.',429);
   order={id,player,cents,coin,quote,requestId,mode:this.cfg.mode,status:'creating',createdAt:Date.now(),checks:[],events:[]};g.state.paymentOrders[order.id]=order;
  },{reason:'payment.order.created'});
  if(existing)return publicOrder(order);
  try{
   const invoice=await this.api('/invoice',{price_amount:cents/100,price_currency:'usd',pay_currency:coin,order_id:order.id,order_description:'PvP World Online — '+cents/100+' diamonds',ipn_callback_url:this.cfg.origin+'/api/payments/nowpayments/ipn',success_url:this.cfg.origin+'/?payment=return',cancel_url:this.cfg.origin+'/?payment=cancel',is_fee_paid_by_user:false});
   const u=new URL(invoice.invoice_url),invoiceId=providerId(invoice.id);if(u.protocol!=='https:'||u.username||u.password||!(u.hostname==='nowpayments.io'||u.hostname.endsWith('.nowpayments.io')))throw fail('Некорректный счёт платёжного сервиса',502);
   await this.runtime.run(g=>{const o=g.state.paymentOrders[order.id];if(o.invoiceId&&o.invoiceId!==invoiceId)throw paymentError('invoice_mismatch');Object.assign(o,{invoiceId,url:u.href});if(!o.creditedAt&&['creating','creation_unknown'].includes(o.status))o.status='waiting';},{reason:'payment.invoice.created'});
  }catch(e){if(!this.runtime.failed&&!this.runtime.store.failed)await this.runtime.run(g=>{const o=g.state.paymentOrders[order.id];if(!o.creditedAt&&!o.invoiceId)o.status='creation_unknown';},{reason:'payment.invoice.uncertain'});throw e;}
  return publicOrder(this.orders[order.id]);
 }
 async webhook(data,signature){
  if(!this.settlementEnabled)throw fail('Payment settlement disabled',503);
  this.available();
  if(!validSignature(data,signature,this.cfg.secret))throw fail('Invalid payment signature',403);
  if(typeof data.order_id!=='string'||data.order_id.length>100)throw fail('Invalid payment notification');const id=providerId(data.payment_id),digest=fingerprint(canonical(data)),key=data.order_id+':'+digest;
  if(this.acknowledged.has(key))return;if(this.ipns.has(key))return this.ipns.get(key);
  if(this.activeIngress>=2){this.metrics.rejected++;throw paymentError('callback_busy',503);}
  const started=performance.now();this.activeIngress++;
  const job=withPaymentOrder(this.runtime,data.order_id,()=>this.runtime.run(g=>{const o=g.state.paymentOrders?.[data.order_id];if(!o||o.mode!==this.cfg.mode)throw fail('Unknown payment order',404);
   o.checks??=[];if(!o.checks.includes(id)){if(o.checks.length>=20)throw fail('Too many payment attempts');o.checks.push(id);}
   o.events??=[];if(!o.events.some(e=>e.digest===digest)){o.events.push({at:this.now(),paymentId:id,status:String(data.payment_status).slice(0,40),digest});o.events=o.events.slice(-30);o.notificationVersions??={};o.notificationVersions[id]=(o.notificationVersions[id]||0)+1;}
  },{reason:'payment.notification'})).then(()=>{this.acknowledged.set(key,true);if(this.acknowledged.size>256)this.acknowledged.delete(this.acknowledged.keys().next().value);this.metrics.callbacks++;this.metrics.maxCallbackMs=Math.max(this.metrics.maxCallbackMs,performance.now()-started);}).finally(()=>{this.activeIngress--;this.ipns.delete(key);});
  this.ipns.set(key,job);return job;
 }
 check(orderId){return withPaymentOrder(this.runtime,orderId,()=>this.checkLoaded(orderId));}
 async checkLoaded(orderId){
  if(!this.settlementEnabled||this.checking.size)return;this.available();
  this.checking.add(orderId);this.lastAttempt.set(orderId,this.now());if(this.lastAttempt.size>256)this.lastAttempt.delete(this.lastAttempt.keys().next().value);
  try{
   const snapshot=await this.runtime.enqueue(()=>{const o=this.orders[orderId];if(!o||o.mode!==this.cfg.mode)return null;const id=(o.checks||[]).find(id=>this.due(o,id));return id?{id,generation:o.notificationVersions?.[id]||0}:null;});if(!snapshot)return;
   const {id,generation}=snapshot;
   try{const data=await this.api('/payment/'+id);this.available();await this.runtime.run(g=>{settlePayment(g,orderId,id,data,this.cfg.mode);const o=g.state.paymentOrders[orderId];o.lastReconciledAt=this.now();o.reconciliation??={};o.reconciliation[id]={failures:0,lastSuccessAt:this.now(),checkedGeneration:generation,nextAt:this.now()+60000};},{reason:'payment.nowpayments.settlement'});this.metrics.verified++;
   }catch(e){this.signal(e.paymentCode||'persistence_failure');if(!this.runtime.failed&&!this.runtime.store.failed&&e.paymentCode&&e.paymentCode!=='backpressure'){this.available();await this.runtime.run(g=>{const o=g.state.paymentOrders[orderId];o.lastReconciledAt=this.now();o.reconciliation??={};const r=o.reconciliation[id]||{},failures=(r.failures||0)+1,halted=failures>=8||['provider_auth','identity_mismatch','invoice_mismatch','price_mismatch','unsupported_asset','network_mismatch','invalid_decimal','invalid_due','unsafe_identity','invalid_identity','unknown_status','provider_json','invalid_timestamp','payment_already_bound','review_evidence_limit','missing_order'].includes(e.paymentCode);if(halted)reviewCase(o,'verification_failure',id,{code:e.paymentCode,source:'provider_get'});o.reconciliation[id]={...r,failures,halted,lastError:e.paymentCode,lastFailureAt:this.now(),nextAt:this.now()+Math.max(e.retryAfter||0,Math.min(3600000,60000*2**Math.min(failures-1,6)))};},{reason:'payment.reconciliation.failed'});}throw e;}
  }finally{this.checking.delete(orderId);}
 }
 due(o,id){if(!o.invoiceId)return false;const r=o.reconciliation?.[id]||{},dirty=(o.notificationVersions?.[id]||0)>(r.checkedGeneration??-1);if(r.halted||r.nextAt>this.now())return false;if(o.creditedAt)return dirty;if(dirty)return true;const a=o.attempts?.[id];return !a||!['failed','expired','refunded','partially_refunded'].includes(a.status)&&!unpaidArchiveAt(o,this.now());}
 async reconcile(){if(!this.settlementEnabled||this.reconciling)return;this.reconciling=true;try{this.available();await this.runtime.store.paymentRecords?.refreshLegacyHealth(this.now());let order;if(this.runtime.store.paymentRecords){const rows=await this.runtime.store.paymentRecords.legacyDue(this.cfg.mode,this.now());order=rows.find(o=>(o.checks||[]).some(id=>this.due(o,id)))?.id;}else order=await this.runtime.enqueue(()=>{let selected;for(const o of Object.values(this.orders))if(o.mode===this.cfg.mode&&(o.checks||[]).some(id=>this.due(o,id))&&(!selected||(o.lastReconciledAt||0)<(selected.lastReconciledAt||0)))selected=o;return selected?.id;});if(order)await this.check(order);}catch(e){if(!e.paymentCode)this.signal('reconcile_unavailable');}finally{this.reconciling=false;}}
 diagnostics(){
  const out={...this.metrics,settlementEnabled:this.settlementEnabled,checkoutEnabled:!!this.cfg.enabled&&!this.cfg.emergencyStop,emergencyStop:!!this.cfg.emergencyStop,activeCallbacks:this.activeIngress,reviewCases:0,haltedAttempts:0};
  if(this.runtime.store.paymentRecords)return {...out,...this.runtime.store.paymentRecords.legacyDiagnostics(this.cfg.mode)};
  const orders=Object.values(this.orders).filter(order=>order.mode===this.cfg.mode),health=legacyAges(orders,this.now());
  for(const order of orders){const summary=legacySummary(order);out.reviewCases+=summary.reviewCases;out.haltedAttempts+=summary.haltedAttempts;health.diagnosticsIncomplete||=summary.diagnosticsIncomplete;}
  return {...out,...health};
 }
}
export function settlePayment(g,orderId,paymentId,data,mode,{approveCurrency=null}={}){
 const o=g.state.paymentOrders?.[orderId];if(!o)throw paymentError('missing_order');
 const v=verifiedPayment(o,paymentId,data,mode),prior=o.attempts?.[paymentId],now=Date.now();
 // One provider payment identity may belong to only one saved order in this writer.
 for(const other of Object.values(g.state.paymentOrders||{}))if(other.id!==o.id&&other.mode===mode&&(other.paymentId===paymentId||other.attempts?.[paymentId]))throw paymentError('payment_already_bound');
 if(prior?.providerAt&&(!v.providerAt||v.providerAt<prior.providerAt)){reviewCase(o,'stale_response',paymentId,{status:v.status,providerAt:v.providerAt},now);return;}
 if(prior?.payCurrency&&prior.payCurrency!==v.coin&&approveCurrency!==v.coin){reviewCase(o,'asset_changed',paymentId,{previous:prior.payCurrency,actual:v.coin,status:v.status},now);return;}
 if(prior?.due&&compareDecimal(prior.due,v.due)!==0&&prior.payCurrency===v.coin){reviewCase(o,'amount_changed',paymentId,{previous:prior.due,actual:v.due,status:v.status},now);return;}
 if(['refunded','partially_refunded'].includes(prior?.status)&&!['refunded','partially_refunded'].includes(v.status)){reviewCase(o,'status_regression',paymentId,{previous:prior.status,actual:v.status},now);return;}
 o.checkedAt=now;o.attempts??={};o.attempts[paymentId]={status:v.status,actuallyPaid:v.paid,due:v.due,payCurrency:v.coin,providerAt:v.providerAt,fundedAt:prior?.fundedAt||(v.paid!=null&&compareDecimal(v.paid,0)>0?now:null),createdAt:v.createdAt||prior?.createdAt||(o.events||[]).find(e=>e.paymentId===paymentId)?.at||o.createdAt,checkedAt:now};
 if(['refunded','partially_refunded'].includes(v.status)){
  reviewCase(o,'refund',paymentId,{status:v.status,coin:v.coin,due:v.due,paid:v.paid,source:'provider_get'},now);
  if(!o.creditedAt)o.status=v.status;return;
 }
 if(o.creditedAt){
  if(paymentId!==o.paymentId&&v.paid!=null&&compareDecimal(v.paid,0)>0)reviewCase(o,'additional_payment',paymentId,{status:v.status,coin:v.coin,due:v.due,paid:v.paid,source:'provider_get'},now);
  if(v.status==='finished'&&v.paid!=null&&compareDecimal(v.paid,v.due)>0)reviewCase(o,'excess_payment',paymentId,{coin:v.coin,due:v.due,paid:v.paid,source:'provider_get'},now);
  return;
 }
 const statuses=['review_underpaid','partially_paid','sending','confirmed','confirming','finished','waiting'];
 const refreshStatus=()=>{const values=Object.values(o.attempts).map(a=>a.status);o.status=statuses.find(s=>values.includes(s))||v.status;};refreshStatus();
 if(v.status!=='finished')return;
 if(v.paid==null||compareDecimal(v.paid,v.due)<0){o.attempts[paymentId].status='review_underpaid';refreshStatus();return;}
 if(mode!=='live'){o.status='sandbox_finished';return;}
 if(Object.values(o.reviews||{}).some(c=>c.state==='open'&&['dispute','refund'].includes(c.kind)))return;
 const p=g.state.players[o.player];if(!p||p.deleted||g.state.accountLifecycle?.[o.player]){reviewCase(o,'account_unavailable',paymentId,{status:v.status,source:'provider_get'},now);return;}
 fulfillPurchasedDiamonds(g,o,{provider:'nowpayments',paymentId,now});
 if(compareDecimal(v.paid,v.due)>0)reviewCase(o,'excess_payment',paymentId,{coin:v.coin,due:v.due,paid:v.paid,source:'provider_get'},now);
}
