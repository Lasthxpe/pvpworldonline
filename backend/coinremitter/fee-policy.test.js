import test from 'node:test';
import assert from 'node:assert/strict';
import {lowFeePolicy,feeMinimumCents,feeWithinCap} from './fee-policy.js';
import {quoteView} from './purchase-public.js';
const policy={asset:'BTC',network:'Bitcoin Main Net',minimumDeposit:'0.00001'};
const low={transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0.0001',processing_fee:'0.23',transaction_fee_with_gasstation:'0',processing_fee_with_gasstation:'0'};
const rows=[{coin_symbol:'BTC',network_name:policy.network,fees:{low}}];
test('ten-percent merchant fee minimum is exact, rounded upward and independent of customer entitlement',()=>{
  const fee=lowFeePolicy(rows,policy,10),rate='0.00001624';
  assert.equal(fee.flat,'0.0001');assert.equal(feeMinimumCents(fee,rate),6303n);
  assert.equal(feeWithinCap('0.0010236072',fee),true);assert.equal(feeWithinCap('0.0010234448',fee),false);
  const quote=quoteView(policy,1000,[{short_name:'BTC',price:rate}],fee);
  assert.equal(quote.minimumCents,6303);assert.equal(quote.eligible,false);assert.equal(quote.cents,1000);
  assert.ok(quote.minCrypto>Number(policy.minimumDeposit));assert.equal(quote.feeCapPercent,10);
  assert.equal(quoteView(policy,6303,[{short_name:'BTC',price:rate}],fee).eligible,true);
});
test('unknown fee/network/schema and impossible targets are refused; discounts cannot weaken the ceiling',()=>{
  for(const fee of [{...low,transaction_fees_type:'percentage'},{...low,processing_fee:'10'},
    {...low,transaction_fee:null},{...low,processing_fee_with_gasstation:'bad'}])
    assert.throws(()=>lowFeePolicy([{...rows[0],fees:{low:fee}}],policy,10));
  assert.throws(()=>lowFeePolicy([{...rows[0],network_name:'TestNet'}],policy));
  assert.throws(()=>lowFeePolicy([...rows,...rows],policy));assert.throws(()=>lowFeePolicy({},policy));
  assert.throws(()=>lowFeePolicy(rows,policy,0));assert.throws(()=>feeWithinCap('0',lowFeePolicy(rows,policy)));
  const higher=lowFeePolicy([{...rows[0],fees:{low:{...low,transaction_fee_with_gasstation:'0.0002'}}}],policy);
  assert.equal(higher.flat,'0.0002');
  const noAlternate=lowFeePolicy([{...rows[0],fees:{low:{transaction_fees_type:'flat',processing_fees_type:'percentage',transaction_fee:'0',processing_fee:'0'}}}],policy);
  assert.equal(feeMinimumCents(noAlternate,'0.01'),0n);
  assert.throws(()=>feeMinimumCents(noAlternate,'0'));
  assert.throws(()=>feeMinimumCents({...noAlternate,percent:'10'},'0.01'));
});
