import {decimal,zeroPaid} from './payment-verification.js';

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function entries(value,invalid){
 if(value===undefined)return [];
 if(!record(value)){invalid();return [];}
 return Object.values(value).filter(row=>{if(record(row))return true;invalid();return false;});
}
function timestamp(value){
 if(!['number','string'].includes(typeof value)||!/^\d{1,16}$/.test(String(value)))return null;
 const number=Number(value);return Number.isSafeInteger(number)?number:null;
}
export function legacySummary(order){
 if(!order||order.recordType==='coinremitterBinding'||order.provider&&order.provider!=='nowpayments')return null;
 let diagnosticsIncomplete=false;const invalid=()=>{diagnosticsIncomplete=true;};
 const reviews=entries(order.reviews,invalid),reconciliation=entries(order.reconciliation,invalid);
 return {reviewCases:reviews.filter(row=>row.state==='open').length,
  haltedAttempts:reconciliation.filter(row=>row.halted).length,diagnosticsIncomplete};
}

// Diagnostic projection only. Never repair, normalize or replace stored evidence,
// and never treat an unclassified amount/attempt as proof of zero payment.
export function legacyAges(rows,now){
 const out={uncertainOrders:0,missingNotifications:0,fundedPending:0,diagnosticsIncomplete:!Array.isArray(rows)||rows.length>1024,unclassifiedRecords:0,observedAt:now};
 for(const order of Array.isArray(rows)?rows:[]){
  const age=legacyAge(order,now);for(const key of ['uncertainOrders','missingNotifications','fundedPending','unclassifiedRecords'])out[key]+=Number(age[key]);
  if(age.unclassifiedRecords)out.diagnosticsIncomplete=true;
 }
 return out;
}
function noNotifications(order){return !order.checks||Array.isArray(order.checks)&&!order.checks.length;}
function ageFlags(order,created,now){
 const overdue=created!==null&&now-created>300000;
 return {uncertainOrders:overdue&&['creating','creation_unknown'].includes(order.status),missingNotifications:overdue&&!order.creditedAt&&noNotifications(order)};
}
function fundedAttempt(attempt,now,invalid){
 if(attempt.actuallyPaid==null){invalid();return false;}
 try{decimal(attempt.actuallyPaid);}catch{invalid();return false;}
 const funded=attempt.fundedAt==null?0:timestamp(attempt.fundedAt);
 if(funded===null){invalid();return false;}
 const positive=!zeroPaid(attempt.actuallyPaid);if(positive&&!funded)invalid();
 return positive&&funded!==0&&now-funded>300000;
}
function legacyAge(order,now){
 if(!record(order))return {uncertainOrders:false,missingNotifications:false,fundedPending:false,unclassifiedRecords:true};
 let unclassifiedRecords=false;const invalid=()=>{unclassifiedRecords=true;};
 if(legacySummary(order)?.diagnosticsIncomplete)invalid();
 const created=timestamp(order.createdAt),attempts=entries(order.attempts,invalid);
 if(created===null)invalid();if(order.checks!==undefined&&!Array.isArray(order.checks))invalid();
 // Inspect all attempts even after a funded one: later malformed evidence must
 // still mark the record incomplete.
 const funded=attempts.map(attempt=>fundedAttempt(attempt,now,invalid)).some(Boolean);
 return {...ageFlags(order,created,now),fundedPending:!order.creditedAt&&funded,unclassifiedRecords};
}
