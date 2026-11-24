import {identifier,digest,requireValue} from './values.js';
import {lateCodes,lateCaseHash,lateEvidenceHash} from './late-permission.js';

function request(action,order){
 identifier(action.requestId);requireValue(action.requestId.length>=8,'request');
 requireValue(order.cents===action.expectedCents,'operation_precondition');
 requireValue(/^[a-f0-9]{64}$/.test(action.expectedEvidenceHash),'late_evidence_hash');
 const hash=digest(Object.fromEntries(Object.entries(action).sort(([a],[b])=>a.localeCompare(b))));
 const previous=order.operations?.[action.requestId];
 if(previous)requireValue(previous.hash===hash,'request_reused');
 return {hash,previous};
}
function precondition(order,action){
 const entry=order.reviews[action.caseId];
 requireValue(entry&&lateCodes.includes(entry.code),'late_case');
 requireValue(!order.creditedAt&&!order.reconciliation.halted,'late_ineligible');
 requireValue(lateCaseHash(order,entry)===action.expectedEvidenceHash,'late_evidence_changed');
 const other=Object.values(order.reviews).some(row=>!lateCodes.includes(row.code)&&row.code!=='observation'&&row.state!=='reviewed');
 requireValue(!other,'late_other_review');return entry;
}
function verified(service,data,order,action){
 const parsed=service.parsePayment(data,order);
 requireValue(parsed.status==='Paid'&&parsed.issues.length===0,'late_unverified');
 requireValue(parsed.expiresAt<=service.now(),'not_late');
 requireValue(lateEvidenceHash(order,parsed)===action.expectedEvidenceHash,'late_evidence_changed');
 return parsed;
}
// Approval is evidence-bound and grants nothing. Settlement still needs two
// fresh authenticated reads and the existing durable fulfillment transaction.
export async function approveLatePayment(service,action){
 const saved=await service.runtime.enqueue(()=>structuredClone(service.runtime.game.state.paymentOrders?.[action.orderId]));
 requireValue(service.owns(saved),'order');const operation=request(action,saved);
 if(operation.previous)return operation.previous.result;
 precondition(saved,action);await service.wallet({priority:'recovery'});const data=await service.adapter.get(saved.invoice,{priority:'recovery'});
 verified(service,data,saved,action);
 return service.runtime.run(game=>{
  service.guard();const order=game.state.paymentOrders[action.orderId];requireValue(service.owns(order)&&order.player===saved.player,'operation_precondition');
  const current=request(action,order);if(current.previous)return current.previous.result;
  requireValue(order.generation===saved.generation,'late_generation_changed');
  requireValue(Object.keys(order.operations??{}).length<32,'operation_budget');
  const entry=precondition(order,action);verified(service,data,order,action);
  const approvedAt=service.now();order.latePermission={version:'1',caseId:action.caseId,fingerprint:action.expectedEvidenceHash,
   approvedAt,expiresAt:approvedAt+120000,generation:order.generation,baseSequence:order.walletCheckpoint?.sequence??0,requestId:action.requestId};
  if(order.walletCheckpoint)order.walletCheckpoint.candidate=null;
  entry.state='reviewed';entry.reviewedAt=approvedAt;
  order.reconciliation.nextAt=approvedAt;
  const result={approved:true,deliveryPending:true,expiresAt:order.latePermission.expiresAt};
  order.operations??={};order.operations[action.requestId]={hash:current.hash,at:approvedAt,kind:'late_approved_no_grant',result};
  return result;
 },{reason:service.reason('late_approval')});
}
