import {identifier,requireValue,digest} from './values.js';
import {bind,review} from './domain.js';
import {evidence} from './invoice.js';

function validateAction(action,order){
  identifier(action.requestId);requireValue(action.requestId.length>=8,'request');
  requireValue(order.cents===action.expectedCents,'operation_precondition');
  const old=order.operations?.[action.requestId];
  const hash=digest(Object.fromEntries(Object.entries(action).sort(([a],[b])=>a.localeCompare(b))));
  if(old)requireValue(old.hash===hash,'request_reused');
  return {hash,old};
}

// Explicit operator recovery: authenticated Get, reference/price/binding checks,
// same authoritative transaction, no Create and NO grant from recovery itself.
export async function recoverPurchase(service,action){
  const saved=await service.runtime.enqueue(()=>structuredClone(service.runtime.game.state.paymentOrders?.[action.orderId]));
  requireValue(service.owns(saved),'order');const operation=validateAction(action,saved);
  if(operation.old)return service.orderView(saved);
  identifier(action.invoice);await service.wallet({priority:'recovery'});
  const data=await service.adapter.get(action.invoice,{priority:'recovery'});requireValue(data.invoice_id===action.invoice,'invoice_mismatch');
  const binding=service.bindInvoice(data,saved),parsed=service.parsePayment(data,saved);
  const expected=['non_exact_paid_status','non_exact_paid_amount','unconfirmed'];
  requireValue(!parsed.issues.some(code=>!expected.includes(code)),'recovery_evidence');
  return service.runtime.run(game=>{
    service.guard();const order=game.state.paymentOrders[action.orderId];requireValue(service.owns(order)&&order.player===saved.player,'operation_precondition');
    const current=validateAction(action,order);if(current.old)return service.orderView(order);
    requireValue(Object.keys(order.operations??{}).length<32,'operation_budget');
    // Revalidate against final authoritative state, including a concurrent bind.
    service.bindInvoice(data,order);
    requireValue(!service.parsePayment(data,order).issues.some(code=>!expected.includes(code)),'recovery_evidence');
    bind(game,order,binding);
    order.originalDue=parsed.money.due;order.compatibilityExpiresAt=parsed.expiresAt;
    order.minimumDepositAtCreation=service.policy(order).minimumDeposit;
    order.observation=evidence(parsed);if(!order.creditedAt)order.status='waiting';
    if(parsed.expiresAt<=service.now())review(order,'recovery_after_expiry',evidence(parsed),service.now());
    order.operations??={};order.operations[action.requestId]={hash:operation.hash,at:service.now(),kind:'recovered_no_grant'};
    if(!order.reconciliation.halted)order.reconciliation.nextAt=service.now();
    return service.orderView(order);
  },{reason:service.reason('recovery')});
}

export function recordPurchaseIncident(service,action){
  identifier(action.reference);
  return service.runtime.run(game=>{
    service.guard();const order=game.state.paymentOrders[action.orderId];requireValue(service.owns(order),'order');
    const operation=validateAction(action,order);if(operation.old)return {ok:true};
    requireValue(Object.keys(order.operations??{}).length<32,'operation_budget');
    review(order,action.type,{referenceHash:digest(action.reference)},service.now());
    order.operations??={};order.operations[action.requestId]={hash:operation.hash,at:service.now(),kind:'incident_no_balance_change'};
    return {ok:true};
  },{reason:service.reason('incident')});
}
