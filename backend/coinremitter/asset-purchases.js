import {CoinremitterExperiment} from './service.js';
import {observeAssetPurchase} from './purchase-domain.js';
import {assertPaymentRuntime} from './runtime-authority.js';
import {bind,review} from './domain.js';
import {boundWalletInvoice} from './wallet-profile.js';
import {parseAssetInvoice,verifyWallet,LIVE_PROFILE} from './multi-asset.js';
import {purchaseView,quoteView} from './purchase-public.js';
import {digest,identifier,requireValue,compare} from './values.js';
import {lowFeePolicy,feeWithinCap} from './fee-policy.js';
import {admit,defaultAdmission,activeUntil} from './admission.js';
const preparedWallets=new WeakMap();

// Qualification keeps its synthetic-world fence. Production requires the
// private bootstrap capability, PostgreSQL identity and a claimed stop latch.
export class AssetPurchases extends CoinremitterExperiment {
  create(player,cents,request,preparation){
    requireValue(this.config.enabled&&this.config.settlement,'checkout_disabled',503);
    return this.exclusive(async()=>{
      if(!preparation)return this.createOnce(player,cents,request);
      const fee=lowFeePolicy(await this.adapter.metadata({priority:'creation'}),this.config,this.config.maxFeePercent);
      const wallet=await this.wallet({priority:'creation'}),minimumDeposit=compare(wallet.minimum_deposit_amount,preparation.minimumDeposit)>0?wallet.minimum_deposit_amount:preparation.minimumDeposit;
      requireValue(quoteView({...this.policy(),minimumDeposit},cents,preparation.rates,fee).eligible,'below_wallet_minimum');
      const ready=Object.freeze({...preparation,minimumDeposit,fee});preparedWallets.set(ready,{config:this.config,value:{minimum_deposit_amount:wallet.minimum_deposit_amount}});
      return this.createOnce(player,cents,request,ready);
    });
  }
  preparedWallet(preparation){const record=preparedWallets.get(preparation);return record?.config===this.config?record.value:undefined;}
  async admit(game,player,cents,request){
    identifier(request);requireValue(Number.isSafeInteger(cents)&&cents>=1&&cents<=10000000,'price');
    if(game.state.paymentOrders?.['cr-purchase-'+digest([player,request])])return;
    await admit(this.runtime,game,player,request,this.now(),this.config.admission);
  }
  exclusive(operation){this.guard();return operation();}
  notification(data,options){return this.notifyOnce(data,options);}
  isolation(){assertPaymentRuntime(this.runtime,this.config);}
  profile(){assertPaymentRuntime(this.runtime,this.config);}
  reason(operation){return 'payment.coinremitter.'+operation;}
  owns(order){return order?.provider==='coinremitter'&&order.mode==='live'&&order.asset===this.config.asset&&order.wallet===this.config.wallet;}
  orderView(order){return purchaseView(order);}
  async wallet(options={}){const data=await this.adapter.wallet(options);this.guard();verifyWallet(data,this.config);
    requireValue(compare(data.minimum_deposit_amount,'0')>0,'minimum_policy');
    return data;}
  policy(order){return {...this.config,minimumDeposit:order?.minimumDepositAtCreation??this.config.minimumDeposit};}
  bindInvoice(data,order){return boundWalletInvoice(data,order,this.config,this.config.asset);}
  async createInvoice(fields){
    this.config.validationWindow(true);
    try{return await this.adapter.create(fields);}finally{this.config.validationWindow(false);}
  }
  parsePayment(data,order){
    const baseline={...order,originalDue:order.originalDue??data.amount??data.total_amount?.[order.asset],
      compatibilityExpiresAt:order.compatibilityExpiresAt??Number(data.expire_on_timestamp)};
    return parseAssetInvoice(data,baseline,this.policy(order));
  }
  saveCreated(order,game,binding,parsed,data,walletEvidence){
    const minimum=walletEvidence?.minimum_deposit_amount;
    if(minimum&&compare(minimum,order.minimumDepositAtCreation??this.config.minimumDeposit)>0){order.minimumDepositAtCreation=minimum;try{parsed=this.parsePayment(data,order);}catch{parsed=null;}}
    bind(game,order,binding);
    const account=game.state.players[order.player];
    if(!account||account.deleted||game.state.accountLifecycle?.[order.player]){order.status='observation';review(order,'creation_account_unavailable',this.sanitize(data),this.now());return;}
    const expected=['non_exact_paid_status','non_exact_paid_amount','unconfirmed'];
    if(!qualifiedCreation(parsed,order.feePolicyAtCreation,expected)){
      order.status='observation';review(order,'creation_schema_unqualified',this.sanitize(data),this.now());return;
    }
    order.status='waiting';order.originalDue=parsed.money.due;order.compatibilityExpiresAt=parsed.expiresAt;
  }
  newIntent(game,player,cents,request,preparation){
    identifier(request);requireValue(request.length>=8,'request');
    requireValue(Number.isSafeInteger(cents)&&cents>=1&&cents<=10000000,'price');
    const account=game.state.players[player];requireValue(account&&!account.deleted&&!game.state.accountLifecycle?.[player],'account');
    const orders=game.state.paymentOrders??={};const id='cr-purchase-'+digest([player,request]);
    if(orders[id]){
      requireValue(this.owns(orders[id]),'request_reused');requireValue(orders[id].cents===cents,'request_reused');
      return {created:false,order:{...orders[id]}};
    }
    if(!this.runtime.store.paymentRecords)admitDevelopmentIntent(orders,player,this.now(),this.config.admission??defaultAdmission);
    const order={id,player,cents,requestId:request,provider:'coinremitter',mode:'live',recordType:'coinremitterOrder',
      verificationProfile:LIVE_PROFILE,asset:this.config.asset,wallet:this.config.wallet,merchant:this.config.merchant,
      network:this.config.network,reference:digest(id).slice(0,30),priceReference:digest([id,cents]).slice(0,30),
      createdAt:this.now(),status:'creating',generation:0,reviews:{},notifications:[],reconciliation:{failures:0,nextAt:this.now()},
      ...(preparation?{minimumDepositAtCreation:preparation.minimumDeposit,feePolicyAtCreation:{...preparation.fee,observedAt:this.now()}}:{})};
    orders[id]=order;return {created:true,order:{...order}};
  }
  applyObservation(game,id,data,context){return observeAssetPurchase(game,id,data,this.policy(game.state.paymentOrders[id]),context,this.now());}
  verification(order){return {baseSequence:order.walletCheckpoint?.sequence??0,generation:order.generation};}
  nextDelay(order){
    if(['Expired','Cancelled'].includes(order.observation?.status))return 86400000;
    return order.observation?.issues.includes('awaiting_independent_paid_recheck')?1000:60000;
  }
  onNotification(order){if(!order.reconciliation.halted)order.reconciliation.nextAt=Math.min(order.reconciliation.nextAt,this.now());}
  isDue(order){
    if(!super.isDue(order))return false;
    return !order.creditedAt||order.generation>(order.reconciliation.checkedGeneration??-1);
  }
  sanitize(data){return {asset:this.config.asset,status:['Pending','Paid','Under Paid','Over Paid','Expired','Cancelled'].includes(data.status)?data.status:'unknown'};}
  async quote(cents){
    this.guard();const cache=this.config.quoteCache,key=kind=>cache.key(this.config,kind);
    const wallet=await cache.get(key('wallet'),this.config.walletTtlMs,async()=>{const row=await this.adapter.wallet({priority:'quote'});verifyWallet(row,this.config);return {minimum_deposit_amount:row.minimum_deposit_amount};});
    const [rates,metadata]=await Promise.all([cache.get(key('rate'),this.config.rateTtlMs,()=>this.adapter.rate(this.config.asset)),
      cache.get(key('metadata'),this.config.metadataTtlMs,()=>this.adapter.metadata())]);
    this.guard();const minimumDeposit=compare(wallet.value.minimum_deposit_amount,this.config.minimumDeposit)>0?wallet.value.minimum_deposit_amount:this.config.minimumDeposit;
    const policy={...this.policy(),minimumDeposit},fee=lowFeePolicy(metadata.value,policy,this.config.maxFeePercent);
    const result={...quoteView(policy,cents,rates.value,fee),estimated:true,checkedAt:Math.min(wallet.at,rates.at,metadata.at),
      expiresAt:Math.min(wallet.expiresAt,rates.expiresAt,metadata.expiresAt)};
    Object.defineProperty(result,'preparation',{value:Object.freeze({minimumDeposit,fee:Object.freeze({...fee}),rates:structuredClone(rates.value)}),enumerable:false});return result;
  }
}

function qualifiedCreation(parsed,fee,expected){return parsed&&parsed.status==='Pending'&&!parsed.issues.some(code=>!expected.includes(code))&&fee&&feeWithinCap(parsed.money.due,fee);}
function admitDevelopmentIntent(orders,player,now,limits){
 let active=0,total=0,recent=0;
 for(const order of Object.values(orders)){if(order.recordType==='coinremitterBinding')continue;if(activeUntil(order)>now){total++;if(order.player===player)active++;}if(order.player===player&&order.createdAt>now-3600000)recent++;}
 requireValue(active<limits.perPlayer,'active_invoice_limit',429);requireValue(total<limits.global,'unresolved_capacity',503);requireValue(recent<limits.perHour,'checkout_rate',429);
}
