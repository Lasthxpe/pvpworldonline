import {digest} from './values.js';

export const lateCodes=['late_or_unqualified_expiry','recovery_after_expiry'];
export function lateEvidenceHash(order,parsed){
 // Reconstruct the parser's original field order. JSONB reorders nested keys;
 // preserve existing fingerprints rather than treating that as new evidence.
 const money={usd:parsed.money.usd,totalUSD:parsed.money.totalUSD,due:parsed.money.due,
  ...('totalCrypto' in parsed.money?{totalCrypto:parsed.money.totalCrypto}:{totalTCN:parsed.money.totalTCN}),
  paid:parsed.money.paid,paidUSD:parsed.money.paidUSD};
 const history=parsed.history.map(row=>({transaction:row.transaction,amount:row.amount,confirmed:row.confirmed}));
 return digest({wallet:order.wallet,invoice:order.invoice,providerId:order.providerId,asset:order.asset,cents:order.cents,
  status:parsed.status,money,history:history.sort((a,b)=>a.transaction.localeCompare(b.transaction)),
  expiresAt:order.compatibilityExpiresAt});
}
export function lateCaseHash(order,entry){
 if(!lateCodes.includes(entry.code))return null;
 try{return lateEvidenceHash(order,entry.facts);}catch{return null;}
}
function validPermission(permission){
 if(!permission)return false;
 return permission.version==='1'&&Number.isSafeInteger(permission.approvedAt)&&Number.isSafeInteger(permission.expiresAt)&&
  permission.expiresAt===permission.approvedAt+120000&&Number.isSafeInteger(permission.baseSequence)&&permission.baseSequence>=0;
}
export function approvedLate(order,parsed,now){
 const permission=order.latePermission;
 if(!validPermission(permission))return false;
 if(order.operations?.[permission.requestId]?.kind!=='late_approved_no_grant'||order.reviews[permission.caseId]?.state!=='reviewed')return false;
 if(now<permission.approvedAt||now>=permission.expiresAt||order.generation!==permission.generation)return false;
 if(parsed.status!=='Paid'||parsed.issues.length)return false;
 return permission.fingerprint===lateEvidenceHash(order,parsed);
}
export function enforceFreshLateReads(order,parsed){
 if(order.walletCheckpoint.sequence>=order.latePermission.baseSequence+2)return;
 if(!parsed.issues.includes('awaiting_independent_paid_recheck'))parsed.issues.push('awaiting_independent_paid_recheck');
}
