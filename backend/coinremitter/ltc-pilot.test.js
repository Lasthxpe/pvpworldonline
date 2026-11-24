import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotQuote,createPilot,readPilot} from '../../scripts/coinremitter-ltc-pilot.mjs';
import {digest} from './values.js';
function fixture(){
 let now=1800000000000,saved=null,created=0;
 const wallet='synthetic-ltc',storage={read:async()=>structuredClone(saved),reserve:async r=>{assert.equal(saved,null);saved=structuredClone(r);},replace:async r=>{saved=structuredClone(r);}};
 let invoice;
 const adapter={wallet:async()=>({wallet_id:wallet,coin_symbol:'LTC',blockchain_network_name:'Mainnet',minimum_deposit_amount:'0.001'}),
 metadata:async()=>[{coin_symbol:'LTC',network_name:'Mainnet',fees:{low:{transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0.01',processing_fee:'0.23'}}}],
 rate:async()=>[{short_name:'LTC',price:'0.02419550'}],
 create:async fields=>{created++;invoice={id:'provider-id',invoice_id:'invoice-id',url:'https://invoice.coinremitter.com/view/provider-id',wallet_id:wallet,coin_symbol:'LTC',
 custom_data1:fields.custom_data1,custom_data2:fields.custom_data2,fiat_currency:'USD',usd_amount:fields.amount,total_amount:{USD:fields.amount,LTC:'0.10258892'},paid_amount:{USD:'0',LTC:'0'},status:'Pending',status_code:0,payment_history:[],expire_on_timestamp:String(now+1800000)};return structuredClone(invoice);},
 get:async()=>structuredClone(invoice)};
 return {wallet,storage,adapter,now:()=>now,advance:ms=>{now+=ms;},count:()=>created,saved:()=>saved,invoice:()=>invoice};
}
test('LTC pilot selects the current fee-aware minimum and reserves only one invoice',async()=>{
 const f=fixture(),quote=await pilotQuote(f.adapter,f.wallet,digest(f.wallet));assert.equal(quote.cents,424);
 const record=await createPilot(f.adapter,f.storage,quote,f.now);const result=await readPilot(f.adapter,record,f.now);
 assert.equal(result.safe.payable,true);assert.equal(result.safe.requestedUSD,'4.24');assert.equal(result.safe.diamondsCredited,0);
 assert.equal(result.safe.playerCreditsEnabled,false);assert.match(result.url,/^https:\/\/invoice.coinremitter.com/);
 await assert.rejects(createPilot(f.adapter,f.storage,quote,f.now),/pilot_already_reserved/);assert.equal(f.count(),1);
 await readPilot(f.adapter,await f.storage.read(),f.now);assert.equal(f.count(),1);
});
test('uncertain Create is durable and cannot be automatically repeated',async()=>{
 const f=fixture(),quote=await pilotQuote(f.adapter,f.wallet,digest(f.wallet));f.adapter.create=async()=>{throw Error('synthetic outage');};
 await assert.rejects(createPilot(f.adapter,f.storage,quote,f.now));assert.equal(f.saved().state,'creation_unknown');
 await assert.rejects(createPilot(f.adapter,f.storage,quote,f.now));await assert.rejects(readPilot(f.adapter,f.saved(),f.now));
});

test('any funds received suppress repeated-payment instructions while status is Pending',async()=>{
 const f=fixture(),quote=await pilotQuote(f.adapter,f.wallet,digest(f.wallet)),record=await createPilot(f.adapter,f.storage,quote,f.now);
 for(const paid of ['0.00000001','0.10258892']){
  f.invoice().paid_amount.LTC=paid;
  f.invoice().payment_history=[{txid:'pending-confirmation',amount:paid,confirmation:'0',required_confirmations:'2'}];
  const result=await readPilot(f.adapter,record,f.now);
  assert.equal(result.safe.fundsReceived,true);assert.equal(result.safe.payable,false);assert.equal(result.url,null);
  assert.equal(result.safe.diamondsCredited,0);
 }
});
test('Paid is observed with exact amounts but never grants; expired or inconsistent invoices have no link',async()=>{
 const f=fixture(),quote=await pilotQuote(f.adapter,f.wallet,digest(f.wallet)),record=await createPilot(f.adapter,f.storage,quote,f.now);
 const invoice=f.invoice();invoice.total_amount.USD='4.2399';assert.equal((await readPilot(f.adapter,record,f.now)).url,null);
 invoice.total_amount.USD='4.24';f.advance(1800001);assert.equal((await readPilot(f.adapter,record,f.now)).url,null);
 invoice.status='Paid';invoice.status_code=1;invoice.paid_amount={USD:'4.24',LTC:invoice.total_amount.LTC};
 invoice.payment_history=[{txid:'private-chain-transaction',amount:invoice.total_amount.LTC,confirmation:'3',required_confirmations:'2'}];
 const result=await readPilot(f.adapter,record,f.now);assert.equal(result.safe.status,'Paid');assert.equal(result.safe.diamondsCredited,0);
 assert.equal(result.safe.confirmedLTC,invoice.total_amount.LTC);assert.equal(JSON.stringify(result.safe).includes('private-chain-transaction'),false);
 assert.equal(result.safe.payoutVerified,false);assert.equal(result.url,null);
});
test('wrong wallets/networks, bad scope and repricing below fee cap are withheld',async()=>{
 const f=fixture();await assert.rejects(pilotQuote(f.adapter,f.wallet,'wrong'));
 const quote=await pilotQuote(f.adapter,f.wallet,digest(f.wallet)),record=await createPilot(f.adapter,f.storage,quote,f.now);
 await assert.rejects(readPilot(f.adapter,{...record,scope:'wrong'},f.now));
 f.invoice().wallet_id='other';await assert.rejects(readPilot(f.adapter,record,f.now));f.invoice().wallet_id=f.wallet;
 const below={...record,originalDue:'0.02'};f.invoice().total_amount.LTC='0.02';
 const result=await readPilot(f.adapter,below,f.now);assert.equal(result.safe.feeWithinTenPercent,false);assert.equal(result.url,null);
});
