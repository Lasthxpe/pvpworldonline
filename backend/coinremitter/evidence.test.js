import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitized, emit} from './evidence.js';

test('shareable evidence keeps exact decimals but never copies credentials, identities or arbitrary strings', () => {
  const output = sanitized({id: 'private-id', invoice_id: 'private-invoice', wallet_id: 'private-wallet',
    url: 'https://private.invalid', api_key: 'private-key', custom_data1: 'private-reference',
    coin_symbol: 'TCN', fiat_currency: 'USD', status: 'Paid', status_code: 1,
    amount: '1.000000000000000001', usd_amount: 'private-password',
    total_amount: {USD: '1', TCN: '0.1'}, paid_amount: {TCN: 0.1}, conversion_rate: {TCN_USD: '1.000000000000000001'},
    invoice_timestamp: '1'.repeat(101),
    payment_history: [{txid: 'private-transaction', amount: '0.1', confirmation: '3', required_confirmations: '3'}]});
  const encoded = JSON.stringify(output); assert.equal(encoded.includes('private'), false);
  assert.equal(output.amount, '1.000000000000000001'); assert.equal(output.status, 'Paid');
  assert.equal(output.payment_history[0].confirmation, '3');
  assert.equal(output.conversion_rate.TCN_USD, '1.000000000000000001');
  const invalid = sanitized({coin_symbol: 'BTC', fiat_currency: 'EUR', status: 'secret',
    payment_history: [null, {}, {amount: true}]});
  assert.equal(invalid.status, '[unknown]'); assert.equal(invalid.coin_symbol, '[other_asset]');
  assert.equal(sanitized({payment_history: 'invalid'}).payment_history.length, 0);
  assert.equal(sanitized({}).paid_amount.USD, null);
  assert.doesNotThrow(() => emit(() => { throw Error('collector unavailable'); }, {}));
  let called = false; emit(() => { called = true; }, {}); assert.equal(called, true);
});
