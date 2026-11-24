import {purchaseView} from './purchase-public.js';

function classifyStatus(order,result){
 result.orders++;if(order.creditedAt)result.delivered++;
 if(order.reconciliation?.halted)result.halted++;
 if(order.reconciliation?.failures>0)result.failing++;
 if(purchaseView(order).reviewRequired)result.review++;
 if(['creating','creation_unknown'].includes(order.status))result.uncertain++;
}
function pendingAge(order,now,result){
 if(order.creditedAt||['Expired','Cancelled'].includes(order.observation?.status))return;
 result.pending++;
 const since=order.reconciliation?.lastSuccess??order.createdAt,next=order.reconciliation?.nextAt??order.createdAt;
 if(![since,next].every(Number.isSafeInteger)){result.incomplete=true;return;}
 result.oldestUnverifiedMs=Math.max(result.oldestUnverifiedMs,Math.max(0,now-since));
 if(now>=next+120000)result.overdue++;
}
function availability(result){
 result.blockNewCheckout=result.incomplete||result.halted>0||(result.overdue>0&&result.oldestUnverifiedMs>=300000);
 result.attentionRequired=result.blockNewCheckout||[result.uncertain,result.failing,result.review,result.overdue].some(n=>n>0);
 return result;
}
export function paymentMonitoring(state,now,archive){
 if(archive)return archive.monitoring();
 const result={orders:0,delivered:0,pending:0,uncertain:0,halted:0,failing:0,review:0,overdue:0,oldestUnverifiedMs:0,incomplete:false};
 let scanned=0;
 for(const id in state.paymentOrders??{}){
  if(++scanned>10000){result.incomplete=true;break;}
  const order=state.paymentOrders[id];if(order?.provider!=='coinremitter'||order.mode!=='live')continue;
  try{classifyStatus(order,result);pendingAge(order,now,result);}catch{result.incomplete=true;}
 }
 return availability(result);
}
export class PaymentAlerts {
 constructor(observe=()=>{},now=Date.now){this.observe=observe;this.now=now;this.lastAt=-Infinity;this.previous=null;}
 publish(metrics){
  const signature=JSON.stringify(metrics);
  if(!metrics.attentionRequired){this.previous=null;return;}
  if(this.previous&&this.now()-this.lastAt<60000)return;
  this.lastAt=this.now();this.previous=signature;
  try{this.observe({event:'coinremitter_attention',...metrics});}catch{/* Metrics remain available if the log sink fails. */}
 }
}
