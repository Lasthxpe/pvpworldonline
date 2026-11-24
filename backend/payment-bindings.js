import {jsonbBulk} from './jsonb-batches.js';

export async function savePaymentBindings(client,world,records){
 const bindings=new Map();
 for(const row of records)for(const binding of legacyBindings(row)){
  const key=binding.mode+':'+binding.payment_id,previous=bindings.get(key);if(previous&&previous.order_id!==row.id)throw Object.assign(Error('Payment already bound'),{code:'23505'});bindings.set(key,binding);
 }
 const rows=[...bindings.values()];
 const result=await jsonbBulk(client,`INSERT INTO payment_bindings(world_id,provider,mode,payment_id,order_id) SELECT $1,'nowpayments',mode,payment_id,order_id FROM jsonb_to_recordset($2) AS x(mode text,payment_id text,order_id text) ON CONFLICT(world_id,provider,mode,payment_id) DO UPDATE SET order_id=EXCLUDED.order_id WHERE payment_bindings.order_id=EXCLUDED.order_id`,world,rows);
 if(result.rowCount!==rows.length)throw Object.assign(Error('Payment already bound'),{code:'23505'});
}
function legacyBindings(row){
 const order=row.data;if(row.kind!=='paymentOrders'||order.provider&&order.provider!=='nowpayments'||order.recordType==='coinremitterBinding')return [];
 const mode=typeof order.mode==='string'?order.mode:'';
 const ids=new Set([...Object.keys(order.attempts??{}),...(order.paymentId?[String(order.paymentId)]:[])]);
 return [...ids].map(payment_id=>({mode,payment_id,order_id:row.id}));
}
