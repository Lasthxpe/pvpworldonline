import {requireValue} from './values.js';

export const defaultAdmission={perPlayer:2,global:256,perHour:5};
function integer(value,fallback=0){const text=String(value);return /^\d{1,16}$/.test(text)&&Number.isSafeInteger(Number(text))?Number(text):fallback;}
function funded(value){return value==null||String(value).length>100||!/^\d+(?:\.\d+)?$/.test(String(value))||Number(value)>0;}
function fundedEvidence(order){
 if(order.observation?.money?.paid!==undefined&&funded(order.observation.money.paid))return true;
 if(order.attempts!=null&&(typeof order.attempts!=='object'||Array.isArray(order.attempts)))return true;
 return Object.values(order.attempts??{}).some(attempt=>funded(attempt?.actuallyPaid));
}
function invoiceExpiry(order){
 if(integer(order.compatibilityExpiresAt)>0)return integer(order.compatibilityExpiresAt);
 return integer(order.createdAt)>0?Math.min(Number.MAX_SAFE_INTEGER,integer(order.createdAt)+(order.provider==='coinremitter'?1800000:86400000)):Number.MAX_SAFE_INTEGER;
}
export function activeUntil(order){
 const maximum=Number.MAX_SAFE_INTEGER;
 if(order.recordType==='coinremitterBinding'||integer(order.creditedAt)>0||integer(order.testCreditedAt)>0)return 0;
 if(['credited','test_credited','creating','creation_unknown'].includes(order.status))return maximum;
 if(fundedEvidence(order))return maximum;
 if(['Expired','Cancelled'].includes(order.observation?.status)||['expired','failed','cancelled','sandbox_finished','creation_rejected'].includes(order.status))return 0;
 if(['Paid','Under Paid','Over Paid'].includes(order.observation?.status))return maximum;
 return invoiceExpiry(order);
}
export async function admit(runtime,game,player,request,now,limits=defaultAdmission){
 const records=runtime.store.paymentRecords;
 let active,recent,total;
 if(records){
  await records.refreshHealth(now);
  requireValue(!records.monitoring().blockNewCheckout,'checkout_backlog',503);
  [active,recent,total]=await Promise.all([records.activeCount(player,now,limits.perPlayer),records.recentCount(player,now,limits.perHour),records.activeCount(null,now,limits.global)]);
 }else{
  const orders=Object.values(game.state.paymentOrders??{}).filter(order=>order.recordType!=='coinremitterBinding');
  active=orders.filter(order=>order.player===player&&activeUntil(order)>now).length;
  recent=orders.filter(order=>order.player===player&&order.createdAt>now-3600000).length;
  total=orders.filter(order=>activeUntil(order)>now).length;
 }
 requireValue(active<limits.perPlayer,'active_invoice_limit',429);requireValue(recent<limits.perHour,'checkout_rate',429);requireValue(total<limits.global,'unresolved_capacity',503);
}
