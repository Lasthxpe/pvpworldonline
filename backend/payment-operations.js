import {timingSafeEqual,createHash} from 'node:crypto';
import {providerId,verifiedPayment,reviewCase,fingerprint,paymentError} from './payment-verification.js';
import {settlePayment,canonical} from './payments.js';
import {withPaymentOrder} from './payment-records.js';
import {compareRawHistory} from './payment-history-page.js';

const tokenDigest=s=>createHash('sha256').update(s).digest();
export function paymentOperatorAllowed(req,token){
 return typeof token==='string'&&token.length>=32&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)&&!['forwarded','x-forwarded-for','x-forwarded-host','cf-connecting-ip','origin','cookie'].some(k=>req.headers[k]!==undefined)&&timingSafeEqual(tokenDigest(req.headers.authorization||''),tokenDigest('Bearer '+token));
}
export async function paymentOperation(payments,action){
 if(payments.operatorBusy)throw paymentError('operator_busy',503);payments.operatorBusy=true;
 try{return action.orderId?await withPaymentOrder(payments.runtime,action.orderId,()=>operate(payments,action)):await operate(payments,action);}finally{payments.operatorBusy=false;}
}
async function operate(payments,action){
 payments.available();
 if(action?.type==='report'){
  if(action.page===true){const page=await payments.runtime.store.paymentRecords?.historyPage(null,{provider:'nowpayments',mode:payments.cfg.mode,after:action.after,limit:50});if(!page)throw paymentError('history_unavailable');return {...page,orders:page.orders.map(legacyOperationView)};}
  const history=await payments.runtime.store.paymentRecords?.recent('nowpayments',50)??[];
  return payments.runtime.enqueue(()=>({metrics:payments.diagnostics(),orders:[...new Map([...history,...Object.values(payments.orders)].map(o=>[o.id,o])).values()].filter(o=>(!o.provider||o.provider==='nowpayments')&&o.mode===payments.cfg.mode&&(!action.orderId||o.id===action.orderId)).sort(compareRawHistory).slice(0,50).map(legacyOperationView)}));
 }
 if(!payments.settlementEnabled)throw paymentError('settlement_disabled',503);
 if(!['recover','open_dispute','resolve_review'].includes(action?.type)||!/^[-a-zA-Z0-9]{8,100}$/.test(action.requestId||'')||!/^[-a-zA-Z0-9._:]{3,100}$/.test(action.reference||'')||typeof action.orderId!=='string'||action.orderId.length>100)throw paymentError('invalid_operation',400);
 const allowed=['type','requestId','reference','orderId','expectedMode','expectedCents','expectedInvoiceId','paymentId','approveCurrency','caseId','expectedEvidenceHash','resolution'];if(Object.keys(action).some(k=>!allowed.includes(k)))throw paymentError('invalid_operation',400);
 const hash=fingerprint(canonical(action));
 const prior=await payments.runtime.enqueue(()=>{const o=payments.orders[action.orderId];if(!o||o.mode!==payments.cfg.mode||action.expectedMode!==o.mode||action.expectedCents!==o.cents)throw paymentError('operation_precondition');const old=o.operations?.[action.requestId];if(old&&old.hash!==hash)throw paymentError('operation_reused');return old?.result;});if(prior)return prior;
 let data;
 if(action.type==='recover'){
  const id=providerId(action.paymentId);data=await payments.api('/payment/'+id);
  // Validation happens again inside the authoritative transaction after the GET.
 }
 payments.available();
 return payments.runtime.run(g=>{
  const o=g.state.paymentOrders?.[action.orderId];if(!o||o.mode!==action.expectedMode||o.cents!==action.expectedCents)throw paymentError('operation_precondition');
  o.operations??={};const old=o.operations[action.requestId];if(old){if(old.hash!==hash)throw paymentError('operation_reused');return old.result;}if(Object.keys(o.operations).length>=100)throw paymentError('operation_limit');
  let result={ok:true,orderId:o.id};
  if(action.type==='recover'){
   const id=providerId(action.paymentId),v=verifiedPayment(o,id,data,payments.cfg.mode,{allowUnknownInvoice:true});if(v.invoiceId!==providerId(action.expectedInvoiceId))throw paymentError('invoice_mismatch');if(action.approveCurrency&&action.approveCurrency!==v.coin)throw paymentError('unsupported_asset');
   o.checks??=[];if(!o.checks.includes(id)){if(o.checks.length>=20)throw paymentError('attempt_limit');o.checks.push(id);}o.invoiceId=v.invoiceId;
   settlePayment(g,o.id,id,data,payments.cfg.mode,{approveCurrency:action.approveCurrency});o.reconciliation??={};o.reconciliation[id]={failures:0,checkedGeneration:o.notificationVersions?.[id]||0,lastSuccessAt:payments.now(),nextAt:payments.now()+60000};result={...result,status:o.status,credited:!!o.creditedAt};
  }else if(action.type==='open_dispute'){
   const id=providerId(action.paymentId);if(!(o.checks||[]).includes(id))throw paymentError('unknown_attempt');const entry=reviewCase(o,'dispute',id,{source:'operator',reference:action.reference});result.caseId=entry.id;
  }else{
   const entry=o.reviews?.[action.caseId];if(!entry||entry.evidenceHash!==action.expectedEvidenceHash||!['reviewed_no_change','external_refund_reported'].includes(action.resolution))throw paymentError('review_precondition');
   entry.state='reviewed';entry.resolution={at:payments.now(),reference:action.reference,decision:action.resolution};result.caseId=entry.id;
  }
  o.operations[action.requestId]={hash,at:payments.now(),actor:'local-operator-token',type:action.type,reference:action.reference,caseId:action.caseId||result.caseId||null,evidenceHash:action.expectedEvidenceHash||null,resolution:action.resolution||null,result};return result;
 },{reason:action.type==='recover'?'payment.nowpayments.settlement':'payment.operator.'+action.type,operation:action.type});
}
function legacyOperationView(o){return {id:o.id,cents:o.cents,mode:o.mode,status:o.status,invoiceId:o.invoiceId||null,paymentId:o.paymentId||null,checks:o.checks,reconciliation:o.reconciliation||{},reviews:Object.values(o.reviews||{}),operations:Object.values(o.operations||{}).slice(-5)};}
