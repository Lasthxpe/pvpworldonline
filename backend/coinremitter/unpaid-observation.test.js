import test from 'node:test';
import assert from 'node:assert/strict';
import {observeUnpaidInvoice, roundedCents} from '../../scripts/coinremitter-unpaid-observation.mjs';
import {digest} from './values.js';

function fixture(coin='BTC') {
  let record=null, creates=0, gets=0;
  const network={BTC:'Bitcoin Main Net',DOGE:'Mainnet',LTC:'Mainnet',BNB:'Binance Smart Chain (BSC)'}[coin];
  const adapter={wallet:async()=>({wallet_id:'synthetic_wallet',coin_symbol:coin,blockchain_network_name:network,
    chain_id:'56',minimum_deposit_amount:'0.001'}),
    create:async fields=>{creates++;return {id:'synthetic_provider',invoice_id:'synthetic_invoice',wallet_id:'synthetic_wallet',coin_symbol:coin,
      custom_data1:fields.custom_data1,custom_data2:fields.custom_data2};},
    get:async()=>{gets++;return {id:'synthetic_provider',invoice_id:'synthetic_invoice',wallet_id:'synthetic_wallet',coin_symbol:coin,
      custom_data1:record.reference,custom_data2:record.priceReference,usd_amount:'10.00',total_amount:{USD:'9.9999',[coin]:'1.23456789'},
      paid_amount:{[coin]:'0.00000000'},status:'Pending',expire_on_timestamp:'1800001800000',url:'private-url',address:'private-address'};}};
  const storage={read:async()=>structuredClone(record),reserve:async value=>{if(record)throw Error('exclusive reservation');record=structuredClone(value);},
    replace:async value=>{record=structuredClone(value);}};
  const run=()=>observeUnpaidInvoice({coin,walletId:'synthetic_wallet',walletHash:digest('synthetic_wallet'),adapter,storage,now:()=>1800000000000});
  return {adapter,storage,run,record:()=>record,counts:()=>({creates,gets})};
}

test('four-asset observations preserve exact decimals and never reveal payable URLs or private fields',async()=>{
  for(const coin of ['BTC','DOGE','LTC','BNB']){
    const f=fixture(coin),result=await f.run();
    assert.equal(result.usdTotalsExactlyEqual,false);assert.equal(result.usdTotalsRoundToRequested,true);
    assert.equal(result.creditsEnabled,false);assert.equal(result.fulfillmentQualified,false);
    assert.equal(JSON.stringify(result).includes('private-'),false);
    await f.run();assert.deepEqual(f.counts(),{creates:1,gets:2});
  }
  assert.equal(roundedCents('10.6293'),'1063');assert.equal(roundedCents('1.005'),'101');assert.equal(roundedCents('10'),'1000');
});
test('uncertain creation is durable and cannot trigger a second invoice',async()=>{
  const f=fixture();f.adapter.create=async()=>{throw Error('synthetic timeout');};
  await assert.rejects(f.run());assert.equal(f.record().state,'creation_unknown');
  await assert.rejects(f.run(),/creation_uncertain/);
});
test('Get failure preserves binding; later recovery retrieves instead of recreating',async()=>{
  const f=fixture(),get=f.adapter.get;f.adapter.get=async()=>{throw Error('outage');};
  await assert.rejects(f.run());assert.equal(f.record().state,'bound');
  f.adapter.get=get;await f.run();assert.equal(f.counts().creates,1);
});
test('wrong wallet/asset/ref/IDs and corrupt ownership cannot qualify; concurrent creation stays bounded',async()=>{
  const f=fixture(),get=f.adapter.get;await f.run();
  for(const patch of [{wallet_id:'wrong'},{coin_symbol:'TCN'},{custom_data1:'wrong'},{invoice_id:'wrong'}]){
    f.adapter.get=async()=>({...await get(),...patch});await assert.rejects(f.run());
  }
  f.adapter.get=get;f.record().cents=1;await assert.rejects(f.run(),/observation_scope/);
  const race=fixture();const results=await Promise.allSettled([race.run(),race.run()]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(race.counts().creates,1);
});
