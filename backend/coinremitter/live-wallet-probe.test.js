import test from 'node:test';
import assert from 'node:assert/strict';
import {liveWalletProbe} from '../../scripts/coinremitter-live-wallet-probe.mjs';
const env = {COINREMITTER_LIVE_PROBE_KEY: 'synthetic-key', COINREMITTER_LIVE_PROBE_PASSWORD: 'synthetic-password'};
function data(coin) {return {coin_symbol: coin, wallet_id: 'synthetic-wallet',
  blockchain_network_name: {BTC: 'Bitcoin Main Net', DOGE: 'Mainnet', LTC: 'Mainnet', BNB: 'Binance Smart Chain (BSC)'}[coin],
  chain_id: '56', contract_address: '', minimum_deposit_amount: '0.00100000',
  balance: 'private-balance', address: 'private-address', unknown: 'private-data'};}
const options = value => ({fetcher: async (url, request) => {
  assert.equal(url, 'https://api.coinremitter.com/v1/wallet/balance');
  assert.equal(request.method, 'POST');assert.equal(request.redirect, 'error');
  return new Response(JSON.stringify({success: true, data: value}));
}});
test('live qualification performs only Wallet Balance and never exposes financial/private response fields', async () => {
  for (const coin of ['BTC','DOGE','LTC','BNB']) {
    const result = await liveWalletProbe(coin, env, options(data(coin)));
    assert.equal(result.coin, coin);assert.equal(result.checkoutEnabled, false);
    assert.equal(result.payoutVerified, false);assert.equal(result.feesVerified, false);
    assert.equal(JSON.stringify(result).includes('private-'), false);
  }
});
test('wrong asset/network/chain/contracts and unsafe minimums are refused; no discovery fallback', async () => {
  for (const patch of [{coin_symbol:'TCN'}, {blockchain_network_name:'TestNet'}, {chain_id:'97'},
    {contract_address:'unexpected'}, {minimum_deposit_amount:'0'}, {minimum_deposit_amount:null}, {wallet_id:null}])
    await assert.rejects(liveWalletProbe('BNB', env, options({...data('BNB'),...patch})));
  await assert.rejects(liveWalletProbe('TCN', env));
  await assert.rejects(liveWalletProbe('BTC', {...env,COINREMITTER_LIVE_PROBE_KEY:'bad\nvalue'}));
  await assert.rejects(liveWalletProbe('BTC', {}, options(data('BTC'))));
});
