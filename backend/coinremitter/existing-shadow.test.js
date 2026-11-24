import test from 'node:test';
import assert from 'node:assert/strict';
import {ExistingInvoiceShadow} from '../../scripts/coinremitter-existing-shadow.mjs';
import {ExistingInvoiceReader} from '../../scripts/coinremitter-existing-observation.mjs';
import {sanitized} from './evidence.js';
import {digest} from './values.js';
import {walletPayload} from './wallet-profile.fixture.mjs';

function fixture() {
  const id = 'cr-order-' + digest(['tcn-synthetic', 'connect-one-dollar']);
  const createdAt = 1800000000000;
  const data = walletPayload({reference: digest(id).slice(0, 30), priceReference: digest([id, 100]).slice(0, 30)},
    'Paid', {usd_amount: '1.00', total_amount: {USD: '1.00', TCN: '1.00000000'},
      paid_amount: {USD: '1.00', TCN: '1.00000000'},
      payment_history: [{txid: 'synthetic_transaction', amount: '1.00000000', confirmation: '2', required_confirmations: '1'}],
      invoice_timestamp: String(createdAt), expire_on_timestamp: String(createdAt + 86400000)});
  const original = sanitized(data), wallet = {walletId: data.wallet_id, network: 'TestNet'};
  return {data, original, wallet, createdAt, shadow: new ExistingInvoiceShadow(original)};
}

test('read-only shadow retains source and exact 24-hour contract; two consistent observations', () => {
  const f = fixture(), before = JSON.stringify(f.original);
  const first = f.shadow.evaluate(f.data, f.wallet, f.createdAt + 1000);
  assert.deepEqual(first.issues, ['awaiting_independent_paid_recheck']);
  const second = f.shadow.evaluate(f.data, f.wallet, f.createdAt + 2000);
  assert.deepEqual(second.issues, []);
  assert.equal(second.confirmedTCN, '1.00000000');
  assert.equal(second.creditsEnabled, false);
  assert.equal(second.productionProfileParserExecuted, false);
  assert.equal(JSON.stringify(f.original), before);
  const output = JSON.stringify(second);
  for (const secret of [f.data.id, f.data.invoice_id, f.data.custom_data1, f.data.wallet_id, f.data.payment_history[0].txid])
    assert.equal(output.includes(secret), false);
});

for (const [name, change] of Object.entries({
  reference: d => {d.custom_data1 = 'wrong';}, invoice: d => {d.invoice_id = 'wrong';},
  wallet: d => {d.wallet_id = 'wrong';}, expiry: d => {d.expire_on_timestamp = String(Number(d.expire_on_timestamp) + 1);},
  creation: d => {d.invoice_timestamp = '1800000000001';}, merchant: d => {d.merchant_id = null;}
})) test('shadow refuses changed ' + name, () => {
  const f = fixture(); change(f.data);
  assert.throws(() => f.shadow.evaluate(f.data, f.wallet, f.createdAt + 1000), /Coinremitter:/);
});

test('shadow retains late-first-observation and financial restrictions', () => {
  const f = fixture();
  assert.ok(f.shadow.evaluate(f.data, f.wallet, f.createdAt + 86400001).issues.includes('late_or_unqualified_expiry'));
  f.data.total_amount.USD = '2.00';
  assert.equal(f.shadow.evaluate(f.data, f.wallet, f.createdAt + 2000).monetaryAndConfirmationChecksPassed, false);
  assert.throws(() => new ExistingInvoiceShadow({...f.original, expire_on_timestamp: '1800001800000'}));
});

test('reader shadow capability invokes Get only and never exposes raw provider fields', async () => {
  const f = fixture(); let calls = 0;
  const reader = new ExistingInvoiceReader({}, f.wallet, {...f.original, cents: 100},
    {adapter: {get: async () => {calls++; return f.data;}},
      shadow: {evaluate: (data, wallet) => f.shadow.evaluate(data, wallet, f.createdAt + 1000)}});
  const result = await reader.read('#invoice_1');
  assert.equal(calls, 1); assert.equal(result.shadow.appliedToOriginalOrder, false);
  assert.equal(result.shadow.creationEnabled, false);
});
