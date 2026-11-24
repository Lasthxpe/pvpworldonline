import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutState,checkoutEvent,continuationLabel} from '../../assets/payment-checkout-state.js';
import {checkoutPresentation} from '../../assets/payment-provider-ui.js';
test('payment presentation covers busy, invalid, missing/stale quotes, minimums, bonus and disabled states',()=>{
  const base={cents:1000,coin:{id:'btc',symbol:'BTC'},provider:'coinremitter',enabled:true,busy:false,bonusEligible:true,
    quote:{coin:'btc',cents:1000,provider:'coinremitter',eligible:true,minimumCents:100,minCrypto:'0.001',estimatedCrypto:'0.01'}};
  assert.equal(checkoutState(base).payDisabled,false);assert.match(checkoutState(base).breakdown,/бонусных/);
  assert.equal(checkoutState({...base,bonusEligible:false}).breakdown,'Алмазы поступят на твой баланс');
  for(const patch of [{busy:true},{enabled:false},{cents:null},{quote:null},{quote:{...base.quote,coin:'ltc'}},
    {quote:{...base.quote,provider:'nowpayments'}},{quote:{...base.quote,eligible:false}}])assert.equal(checkoutState({...base,...patch}).payDisabled,true);
  assert.match(checkoutState({...base,quote:{...base.quote,eligible:false}}).quoteHTML,/Выбери другую/);
  assert.match(checkoutState({...base,quote:null}).payText,/Проверяем/);
  assert.match(checkoutState({...base,cents:null}).payText,/Введи/);
  assert.match(checkoutState({...base,busy:true}).payText,/Создаём/);
  assert.deepEqual(checkoutEvent(null),{product:null,placement:'shop_catalog'});
  assert.equal(checkoutEvent({product:'premium',placement:'shop'}).product,'premium');
  assert.equal(continuationLabel(null,[]),null);assert.equal(continuationLabel({at:10},[]),null);
  assert.match(continuationLabel({at:10,kind:'gift'},[{status:'credited',creditedAt:11}]),/подарку/);
  assert.match(continuationLabel({at:10,kind:'product'},[{status:'credited',creditedAt:11}]),/товару/);
  assert.equal(continuationLabel({at:10},[{status:'waiting',creditedAt:11}]),null);
  assert.ok(checkoutPresentation({}).coins.length>4);assert.equal(checkoutPresentation({provider:'coinremitter'}).coins.length,0);
  assert.throws(()=>checkoutPresentation({coins:{}}));assert.throws(()=>checkoutPresentation({coins:Array(17).fill({id:'btc',minimum:1})}));
});
