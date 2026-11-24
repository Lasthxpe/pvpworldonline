// Cursors are positions, never authorities: all queries still bind the
// authenticated owner and provider. No balances or private records in cursors.
export function historyPosition(value){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||value.length>512)throw Object.assign(Error('Invalid payment cursor'),{status:400});
 let row;try{row=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));}catch{throw Object.assign(Error('Invalid payment cursor'),{status:400});}
 if(!validPosition(row))throw Object.assign(Error('Invalid payment cursor'),{status:400});
 return row;
}
function validPosition(row){return Array.isArray(row)&&row.length===2&&Number.isSafeInteger(row[0])&&row[0]>=0&&typeof row[1]==='string'&&/^[-\w:.]{1,200}$/.test(row[1]);}
export const historyCursor=order=>Buffer.from(JSON.stringify([Number(order.createdAt)||0,order.id])).toString('base64url');
export const historyAttention=order=>order.reviewRequired||!['archived','credited','expired','failed','refunded','sandbox_finished','cancelled'].includes(order.status);
export const compareHistory=(a,b)=>Number(!!historyAttention(b))-Number(!!historyAttention(a))||b.createdAt-a.createdAt||String(a.id).localeCompare(String(b.id));
export const rawPaymentAttention=o=>Object.values(o.reviews??{}).some(r=>r?.state!=='reviewed')||o.reconciliation?.halted||Object.values(o.reconciliation??{}).some(r=>r?.halted)||!o.creditedAt&&!['expired','failed','cancelled','creation_rejected','refunded','sandbox_finished'].includes(o.status);
export const compareRawHistory=(a,b)=>Number(!!rawPaymentAttention(b))-Number(!!rawPaymentAttention(a))||b.createdAt-a.createdAt||String(a.id).localeCompare(String(b.id));
