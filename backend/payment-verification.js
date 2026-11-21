import {createHash} from 'node:crypto';
import {paymentCoins} from '../assets/payment-rules.js';

export const paymentError=(code,status=409)=>Object.assign(Error('Платёж требует проверки: '+code),{status,paymentCode:code});
export function parseProviderJSON(text){
 if(typeof text!=='string'||Buffer.byteLength(text)>262144)throw paymentError('provider_json',502);
 // Validate syntax first. Then retain numeric lexemes as strings so JSON.parse
 // cannot round a crypto amount or a large provider identity before validation.
 JSON.parse(text);
 return JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g,token=>token[0]==='"'?token:JSON.stringify(token)));
}
export async function providerJSON(response){
 if(response.body?.getReader){const reader=response.body.getReader(),parts=[];let size=0;try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)throw paymentError('provider_json',502);parts.push(Buffer.from(value));}return parseProviderJSON(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}}
 // Native fetch always supplies a body/text reader. json-only test doubles are
 // normalized through the same parser; tests of wire precision use raw Responses.
 return parseProviderJSON(response.text?await response.text():JSON.stringify(await response.json()));
}
export function providerId(value){
 if(typeof value==='number'&&!Number.isSafeInteger(value))throw paymentError('unsafe_identity');
 if(!['string','number'].includes(typeof value)||!/^[1-9]\d{0,39}$/.test(String(value)))throw paymentError('invalid_identity');
 return String(value);
}
// Decimal comparison uses the encoded provider value, never a float epsilon.
export function decimal(value){
 if(!['string','number'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw paymentError('invalid_decimal');
 const text=String(value);if(text.length>100)throw paymentError('invalid_decimal');
 const m=/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,2}))?$/.exec(text);if(!m)throw paymentError('invalid_decimal');
 let digits=m[1]+(m[2]||''),scale=(m[2]||'').length-Number(m[3]||0);
 if(Math.abs(scale)>40||digits.length>80)throw paymentError('invalid_decimal');
 if(scale<0){digits+='0'.repeat(-scale);scale=0;}
 let n=BigInt(digits);while(scale&&n%10n===0n){n/=10n;scale--;}
 const digitsText=n.toString().padStart(scale+1,'0');
 return {n,scale,text:scale?digitsText.slice(0,-scale)+'.'+digitsText.slice(-scale):digitsText};
}
export function compareDecimal(a,b){a=decimal(a);b=decimal(b);const scale=Math.max(a.scale,b.scale),x=a.n*10n**BigInt(scale-a.scale),y=b.n*10n**BigInt(scale-b.scale);return x<y?-1:x>y?1:0;}
export const zeroPaid=value=>{try{return compareDecimal(value,0)===0;}catch{return false;}};
export const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const networks={usdttrc20:['trx','tron','trc20'],btc:['btc','bitcoin'],eth:['eth','ethereum','erc20'],ltc:['ltc','litecoin'],bch:['bch','bitcoincash','bitcoin cash'],trx:['trx','tron'],dgb:['dgb','digibyte'],doge:['doge','dogecoin'],egld:['egld','multiversx']};
export function verifiedPayment(order,id,data,mode,{allowUnknownInvoice=false}={}){
 if(!data||typeof data!=='object'||Array.isArray(data)||providerId(data.payment_id)!==providerId(id)||data.order_id!==order.id||order.mode!==mode)throw paymentError('identity_mismatch');
 const invoiceId=providerId(data.invoice_id);if((!order.invoiceId&&!allowUnknownInvoice)||(order.invoiceId&&invoiceId!==order.invoiceId))throw paymentError('invoice_mismatch');
 const cents=order.cents;if(!Number.isSafeInteger(cents)||cents<1||String(data.price_currency).toLowerCase()!=='usd'||compareDecimal(data.price_amount,`${Math.floor(cents/100)}.${String(cents%100).padStart(2,'0')}`)!==0)throw paymentError('price_mismatch');
 const coin=typeof data.pay_currency==='string'?data.pay_currency.toLowerCase():'';
 if(!paymentCoins.some(c=>c.id===coin&&!c.disabled))throw paymentError('unsupported_asset');
 // A canonical asset code identifies its network. Never guess ERC20 for TRC20.
 if(data.pay_network!=null&&(!networks[coin]?.includes(String(data.pay_network).toLowerCase())))throw paymentError('network_mismatch');
 const due=decimal(data.pay_amount).text,paid=data.actually_paid==null?null:decimal(data.actually_paid).text;
 if(compareDecimal(due,0)<=0)throw paymentError('invalid_due');
 const status=data.payment_status;if(!['waiting','confirming','confirmed','sending','partially_paid','finished','failed','expired','refunded','partially_refunded'].includes(status))throw paymentError('unknown_status');
 const at=data.updated_at==null?null:Date.parse(data.updated_at);if(data.updated_at!=null&&!Number.isFinite(at))throw paymentError('invalid_timestamp');
 return {paymentId:providerId(id),invoiceId,coin,due,paid,status,providerAt:at,createdAt:Number.isFinite(Date.parse(data.created_at))?Date.parse(data.created_at):null};
}
export function reviewCase(order,kind,paymentId,evidence,now=Date.now()){
 order.reviews??={};const id=fingerprint([order.mode,order.id,kind,paymentId]),hash=fingerprint(evidence),old=order.reviews[id];
 if(old?.evidenceHash===hash)return old;
 if(old){old.history??=[];if(old.history.length>=20)throw paymentError('review_evidence_limit');old.history.push({at:old.updatedAt,evidence:old.evidence,evidenceHash:old.evidenceHash,state:old.state,resolution:old.resolution||null});}
 const entry=old||{id,kind,paymentId,openedAt:now};Object.assign(entry,{state:'open',evidence,evidenceHash:hash,updatedAt:now});delete entry.resolution;order.reviews[id]=entry;return entry;
}
