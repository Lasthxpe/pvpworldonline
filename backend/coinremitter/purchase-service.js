
import {CoinremitterAdapter} from './adapter.js';
import {assertPaymentRuntime} from './runtime-authority.js';
import {paymentMonitoring,PaymentAlerts} from './monitoring.js';


import {LIVE_PROFILE} from './multi-asset.js';
import {purchaseView, purchaseStatusView} from './purchase-public.js';
import {digest,identifier,requireValue} from './values.js';
import {recoverPurchase,recordPurchaseIncident} from './purchase-recovery.js';
import {approveLatePayment} from './late-payment-recovery.js';
import {lateCaseHash} from './late-permission.js';

import {ProviderScheduler} from './provider-scheduler.js';
import {QuoteCache} from './quote-cache.js';
import {WorkGate} from './work-gate.js';
import {scheduledProvider} from './scheduled-provider.js';
import {defaultAdmission} from './admission.js';
import {withPaymentOrder} from '../payment-records.js';
import {compareRawHistory} from '../payment-history-page.js';
import {AssetPurchases} from './asset-purchases.js';

export class CoinremitterPurchases {
  constructor(runtime,config={},adapters={},now=Date.now,stopLatch=null,observe=()=>{}){
    this.runtime=runtime;this.config={enabled:false,settlement:false,emergency:false,maxFeePercent:10,wallets:{},...config};
    runtime.game.paymentRecords=runtime.store.paymentRecords;
    this.stopLatch=stopLatch;
    if(stopLatch){let emergency=this.config.emergency;Object.defineProperty(this.config,'emergency',{
      enumerable:true,get:()=>emergency||stopLatch.stopped,set:value=>{emergency=!!value;}});}
    this.now=now;this.activeCount=0;this.callbackActive=0;this.services={};this.budget={timestamps:[]};this.replays={duplicateCreateRequests:0,deliveredOrderRechecks:0};
    this.scheduler=new ProviderScheduler({...config.infrastructure?.scheduler,now});this.work=new WorkGate({...config.infrastructure?.work,reserveFinancial:true});
    this.quoteCache=new QuoteCache({now,...config.infrastructure?.cache});this.validationCount=0;
    this.alerts=new PaymentAlerts(observe,now);this.bootstrapStatus={mode:'disabled',ready:false,error:null};
    if(this.config.enabled||this.config.settlement){
      assertPaymentRuntime(runtime,this.config);
      verifyExistingPolicies(runtime,this.config);
      for(const [asset,policy]of Object.entries(this.config.wallets)){
        const cfg={...this.config,...policy,asset,maxFeePercent:this.config.maxFeePercent,invoiceName:'PvP World Online',quoteCache:this.quoteCache,admission:{...defaultAdmission,...config.infrastructure?.admission},
          rateTtlMs:config.infrastructure?.rateTtlMs??20000,walletTtlMs:config.infrastructure?.walletTtlMs??120000,metadataTtlMs:config.infrastructure?.metadataTtlMs??60000};
        cfg.validationWindow=value=>{this.validationCount+=value?1:-1;};
        Object.defineProperties(cfg,{emergency:{get:()=>this.config.emergency},enabled:{get:()=>this.config.enabled},
          settlement:{get:()=>this.config.settlement}});
        const provider=scheduledProvider(adapters[asset]??new CoinremitterAdapter(cfg,{now}),this.scheduler,digest([asset,policy.wallet,policy.network]),()=>this.guard());
        this.services[asset]=new AssetPurchases(runtime,cfg,provider,now);
      }
    }
  }
  get active(){return this.activeCount>0;}
  get validationActive(){return this.validationCount>0;}
  get settlementEnabled(){return this.config.settlement&&!this.config.emergency;}
  get acceptingCheckout(){return this.config.enabled&&this.settlementEnabled&&!paymentMonitoring(this.runtime.game.state,this.now(),this.runtime.store.paymentRecords).blockNewCheckout;}
  stop(){this.config.emergency=true;this.scheduler.stop();this.work.stop();this.quoteCache.clear();return this.stopLatch?.stop();}
  diagnostics(){
    const monitoring=paymentMonitoring(this.runtime.game.state,this.now(),this.runtime.store.paymentRecords);
    return {settlementEnabled:this.settlementEnabled,emergencyStop:this.config.emergency,
      active:this.active,callbackActive:this.callbackActive>0,...monitoring,replays:{...this.replays},provider:this.scheduler.diagnostics(),cache:this.quoteCache.diagnostics(),work:this.work.diagnostics(),
      checkoutEnabled:this.acceptingCheckout,bootstrap:this.bootstrapStatus,stop:this.stopLatch?.snapshot()??null,history:this.runtime.store.paymentRecords?.diagnostics(this.runtime.game.state)??null,
      attentionRequired:monitoring.attentionRequired||!!this.bootstrapStatus.error};
  }
  publishAlerts(){this.alerts.publish(this.diagnostics());}
  async maintenance(){try{return await this.reconcile();}finally{this.publishAlerts();}}
  guard(){
    assertPaymentRuntime(this.runtime,this.config);
    requireValue(!this.config.emergency,'emergency_stop',503);
    requireValue(!this.runtime.failed&&!this.runtime.store.failed,'runtime_unavailable',503);
    requireValue(this.runtime.depth<4&&(this.runtime.pendingCommands?.length??0)<8,'backpressure',503);
  }
  exclusive(operation,key='operation',kind='financial'){this.guard();return this.work.run(key,async()=>{this.guard();this.activeCount++;try{return await operation();}finally{this.activeCount--;}} ,{kind});}
  service(coin){const service=this.services[String(coin).toUpperCase()];requireValue(service,'asset_unavailable',503);return service;}
  quote(coin,cents){
    requireValue(this.acceptingCheckout,'checkout_disabled',503);
    requireValue(Number.isSafeInteger(cents)&&cents>=1&&cents<=10000000,'price');
    return Promise.resolve().then(()=>{this.guard();return this.service(coin).quote(cents);});
  }
  create(player,cents,request,coin){
    requireValue(this.config.enabled&&this.settlementEnabled,'checkout_disabled',503);
    const id='cr-purchase-'+digest([player,request]);
    return this.exclusive(()=>withPaymentOrder(this.runtime,id,async()=>{
      identifier(request);requireValue(request.length>=8,'request');requireValue(Number.isSafeInteger(cents)&&cents>=1&&cents<=10000000,'price');
      const service=this.service(coin);
      const prior=await this.runtime.enqueue(async()=>this.runtime.game.state.paymentOrders?.['cr-purchase-'+digest([player,request])]??await this.runtime.store.paymentRecords?.request(player,request,'coinremitter'));
      if(prior){requireValue(service.owns(prior)&&prior.cents===cents,'request_reused');this.replays.duplicateCreateRequests++;return purchaseView(prior);}
      requireValue(this.acceptingCheckout,'checkout_backlog',503);
      const quote=await service.quote(cents);requireValue(quote.eligible,'below_wallet_minimum');
      return service.create(player,cents,request,quote.preparation);
    }),'order:'+id,'creation');
  }
  async check(id,recoveryInvoice){
    requireValue(this.settlementEnabled,'settlement_disabled',503);
    return this.exclusive(()=>withPaymentOrder(this.runtime,id,async()=>{const order=await this.runtime.enqueue(()=>structuredClone(this.runtime.game.state.paymentOrders?.[id]));
      requireValue(order?.provider==='coinremitter','order');const service=this.service(order.asset);
      requireValue(service.owns(order),'wallet_mismatch');if(order.creditedAt)this.replays.deliveredOrderRechecks++;return service.check(id,recoveryInvoice);}),'order:'+id);
  }
  status(player){return purchaseStatusView(this.runtime.game,player,this.config.wallets,this.acceptingCheckout);}
  async statusAsync(player){
    const archive=this.runtime.store.paymentRecords;if(!archive)return this.status(player);
    const history=await archive.history(player,{provider:'coinremitter'});
    return this.runtime.enqueue(()=>{
      const merged=new Map(history.map(order=>[order.id,order]));
      for(const order of Object.values(this.runtime.game.state.paymentOrders??{}))if(order.provider==='coinremitter'&&order.player===player)merged.set(order.id,order);
      return purchaseStatusView({paymentRecords:archive,state:{players:this.runtime.game.state.players,paymentOrders:Object.fromEntries(merged)}},player,this.config.wallets,this.acceptingCheckout);
    });
  }
  async operation(action){
    const allowed=['provider','type','orderId','requestId','expectedCents','invoice','caseId','reference','expectedEvidenceHash','after','page'];
    requireValue(Object.keys(action).every(key=>allowed.includes(key)),'invalid_operation');
    if(action.type==='report'){
      if(action.page===true){const page=await this.runtime.store.paymentRecords?.historyPage(null,{provider:'coinremitter',mode:'live',after:action.after,limit:50});requireValue(page,'history_unavailable');return {...page,orders:page.orders.map(operationView)};}
      const history=this.runtime.store.paymentRecords?(action.orderId?[await this.runtime.store.paymentRecords.read(action.orderId)].filter(Boolean):await this.runtime.store.paymentRecords.recent('coinremitter',50)):[];
      return this.runtime.enqueue(()=>({metrics:this.diagnostics(),orders:[...new Map([...history,...Object.values(this.runtime.game.state.paymentOrders??{})].map(order=>[order.id,order])).values()]
      .filter(o=>o.provider==='coinremitter'&&o.mode==='live'&&(!action.orderId||o.id===action.orderId)).sort(compareRawHistory).slice(0,50).map(operationView)}));
    }
    if(action.type==='stop'){
      await this.stop();await this.runtime.enqueue(()=>{requireValue(!this.runtime.store.failed,'runtime_unavailable',503);});
      return {stopped:true};
    }
    requireValue(this.settlementEnabled,'settlement_disabled',503);
    return this.exclusive(()=>withPaymentOrder(this.runtime,action.orderId,async()=>{
      const order=await this.runtime.enqueue(()=>structuredClone(this.runtime.game.state.paymentOrders?.[action.orderId]));
      requireValue(order?.provider==='coinremitter'&&order.cents===action.expectedCents,'operation_precondition');
      const service=this.service(order.asset);requireValue(service.owns(order),'wallet_mismatch');
      if(action.type==='recover')return recoverPurchase(service,action);
      if(action.type==='approve_late_payment')return approveLatePayment(service,action);
      if(action.type==='review')return service.acknowledgeReview(order.id,action.caseId,action.requestId);
      requireValue(['open_dispute','record_refund'].includes(action.type),'invalid_operation');
      return recordPurchaseIncident(service,action);
    }),'order:'+action.orderId);
  }
  async notification(data){
    this.guard();requireValue(this.settlementEnabled,'settlement_disabled',503);
    requireValue(this.callbackActive<16,'callback_busy',503);
    this.callbackActive++;
    try{
      const matches=await this.runtime.enqueue(async()=>{
        const history=await this.runtime.store.paymentRecords?.invoice(data.id,data.invoice_id)??[];
        return [...new Map([...history,...Object.values(this.runtime.game.state.paymentOrders??{})].filter(o=>o.provider==='coinremitter'&&o.providerId===data.id&&o.invoice===data.invoice_id).map(o=>[o.id,{asset:o.asset,id:o.id}])).values()];
      });
      requireValue(matches.length>0,'unknown_invoice',409);requireValue(matches.length===1,'ambiguous_invoice',409);
      // Hints must advance the durable generation while a financial operation
      // is awaiting HTTP; putting them behind that operation's lock would hide
      // the very generation change its final verification must revalidate.
      return await withPaymentOrder(this.runtime,matches[0].id,()=>this.service(matches[0].asset).notification(data,{orderId:matches[0].id}));
    }finally{this.callbackActive--;}
  }
  async receiveCallback(data){
    requireValue(this.settlementEnabled,'settlement_disabled',503);
    requireValue(!this.runtime.failed&&!this.runtime.store.failed,'runtime_unavailable',503);
    if(this.validationActive&&(!data.id||!data.invoice_id))return {validationProbe:true};
    try{return await this.notification(data);}catch(error){
      if(this.validationActive&&error.code==='coinremitter_unknown_invoice')return {validationProbe:true};
      throw error;
    }
  }
  async reconcile(){
    if(!this.settlementEnabled||this.maintenanceActive)return {checked:false};
    this.maintenanceActive=true;
    try{
    if(this.runtime.store.paymentRecords){
      await this.runtime.store.paymentRecords.refreshHealth(this.now());
      const selected=await this.runtime.store.paymentRecords.due(this.now(),this.config.infrastructure?.reconcileBatch??4);
      const jobs=selected.filter(order=>this.services[order.asset]).map(order=>this.check(order.id));
      const results=await Promise.allSettled(jobs);return {checked:jobs.length>0,completed:results.filter(row=>row.status==='fulfilled').length,deferred:results.filter(row=>row.status==='rejected').length};
    }
    let result={checked:false};
    for(let step=0;step<2;step++){
      const id=await this.runtime.enqueue(()=>Object.values(this.runtime.game.state.paymentOrders??{})
        .filter(o=>o.provider==='coinremitter'&&this.services[o.asset]?.isDue(o))
        .sort((a,b)=>a.reconciliation.nextAt-b.reconciliation.nextAt)[0]?.id);
      if(!id)break;result=await this.check(id);
    }
    return result;
    }finally{this.maintenanceActive=false;}
  }
}

function verifyExistingPolicies(runtime,config){
  requireValue(!runtime.game.state.coinremitterCompatibilityProfile,'verification_profile');
  for(const policy of runtime.store.paymentRecords?.policies??[])requireValue(knownPolicy(policy,config),'existing_wallet_policy');
  for(const order of Object.values(runtime.game.state.paymentOrders??{})){
    if(order?.provider==='coinremitter')requireValue(knownPolicy({...order,profile:order.verificationProfile},config),'existing_wallet_policy');
  }
}
function knownPolicy(policy,config){return policy.mode==='live'&&policy.profile===LIVE_PROFILE&&config.wallets[policy.asset]?.wallet===policy.wallet;}
function operationView(o){return {...purchaseView(o),cases:Object.entries(o.reviews).map(([id,r])=>({id,code:r.code,at:r.at,reviewed:r.state==='reviewed',evidenceHash:lateCaseHash(o,r)}))};}
