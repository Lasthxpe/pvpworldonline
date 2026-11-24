import test from 'node:test';
import assert from 'node:assert/strict';
import {walletProbe} from '../../scripts/coinremitter-wallet-probe.mjs';

const env = {COINREMITTER_TCN_API_KEY: 'synthetic-private-key', COINREMITTER_TCN_API_PASSWORD: 'synthetic-private-password'};
const wallet = {wallet_id: 'wallet_test', coin_symbol: 'TCN', blockchain_network_name: 'TestNet', contract_address: ''};
const response = data => new Response(JSON.stringify({success: true, data}));

test('private wallet probe retrieves TCN ID/network without writes, balances or credential output', async () => {
  const requests = [];
  const result = await walletProbe(env, {fetcher: async (url, options) => {requests.push(url); return response(wallet);}});
  assert.deepEqual(result, {walletId: 'wallet_test', network: 'TestNet', merchant: null, coin: 'TCN', readOnly: true});
  assert.equal(JSON.stringify(result).includes('synthetic-private'), false);
  assert.deepEqual(requests, ['https://api.coinremitter.com/v1/wallet/balance']);
});

test('existing TCN invoice retrieves merchant read-only and rejects cross-wallet/merchant evidence', async () => {
  const input = {...env, COINREMITTER_TCN_DISCOVERY_INVOICE: 'existing_tcn'};
  const options = (w, i) => ({fetcher: async url => response(url.endsWith('/wallet/balance') ? w : i)});
  const invoice = {wallet_id: 'wallet_test', coin_symbol: 'TCN', merchant_id: 'merchant_test'};
  const result = await walletProbe(input, options(wallet, invoice)); assert.equal(result.merchant, 'merchant_test');
  await assert.rejects(walletProbe(input, options(wallet, {...invoice, wallet_id: 'other'})));
  await assert.rejects(walletProbe(input, options({...wallet, merchant_id: 'other'}, invoice)));
  assert.equal((await walletProbe(env, options({...wallet, merchant_id: 'merchant_test'}, invoice))).merchant, 'merchant_test');
});

test('probe refuses non-TCN wallets, unsafe metadata, missing credentials and insecure transport', async () => {
  for (const patch of [{coin_symbol: 'BTC'}, {wallet_id: ''}, {blockchain_network_name: ''}, {contract_address: 'real_contract'}]) {
    await assert.rejects(walletProbe(env, {fetcher: async () => response({...wallet, ...patch})}));
  }
  for (const input of [{}, {...env, COINREMITTER_TCN_API_PASSWORD: 'bad\npassword'}]) await assert.rejects(walletProbe(input));
});
