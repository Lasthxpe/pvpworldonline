import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInvoice, evidence, walletIdentity} from './invoice.js';
import {config, fixture, payload} from './testing.fixture.mjs';

test('all six invoice states are explicit; only exact confirmed Paid is a test grant candidate', async () => {
  const f = fixture(), created = await f.create(), order = f.saved(created.id);
  for (const status of ['Pending', 'Paid', 'Under Paid', 'Over Paid', 'Expired', 'Cancelled']) {
    const parsed = parseInvoice(payload(order, status), order, config);
    assert.equal(parsed.status, status);
    assert.equal(parsed.issues.length === 0, status === 'Paid');
    assert.equal(JSON.stringify(evidence(parsed)).includes(order.invoice), false);
  }
  const wallet = {wallet_id: config.wallet, coin_symbol: 'TCN', blockchain_network_name: config.network};
  assert.match(walletIdentity(wallet, config), /^[a-f0-9]{64}$/);
  for (const patch of [{wallet_id: 'other'}, {coin_symbol: 'BTC'}, {blockchain_network_name: 'other'},
    {contract_address: 'unexpected-contract'}]) assert.throws(() => walletIdentity({...wallet, ...patch}, config));
});

test('strict invoice identity, schema, timestamp, confirmation and history failures never verify', async () => {
  const f = fixture(), order = f.saved((await f.create()).id), data = payload(order);
  const mutations = [{merchant_id: 'other'}, {wallet_id: 'other'}, {coin_symbol: 'BTC'},
    {blockchain_network_name: 'other network'}, {contract_address: 'unexpected-contract'},
    {custom_data1: 'other'}, {custom_data2: 'other'}, {invoice_id: 'other'}, {id: 'other'},
    {status_code: 9}, {status: 'Over Paid'}, {last_updated_date_timestamp: '1800000000'},
    {amount: '0'}, {usd_amount: 10}, {total_amount: undefined}, {paid_amount: undefined},
    {payment_history: undefined}, {payment_history: Array(513).fill(data.payment_history[0])},
    {payment_history: [data.payment_history[0], data.payment_history[0]]},
    {payment_history: [{...data.payment_history[0], required_confirmations: '0'}]},
    {payment_history: [{...data.payment_history[0], confirmation: '-1'}]}];
  for (const patch of mutations) assert.throws(() => parseInvoice({...data, ...patch}, order, config));
  assert.equal(parseInvoice({...data, blockchain_network_name: config.network}, order, config).status, 'Paid');
});

test('USD rounding, confirmation, due changes and partial history stay in observation mode', async () => {
  const f = fixture(), order = f.saved((await f.create()).id), data = payload(order);
  const cases = [
    [{fiat_currency: ''}, 'fiat_currency'], [{usd_amount: '9.99'}, 'requested_usd'],
    [{total_amount: {USD: '9.9999', TCN: data.amount}}, 'usd_rounding_unqualified'],
    [{total_amount: {USD: '10.00', TCN: '9'}}, 'crypto_due_inconsistent'],
    [{amount: '9'}, 'due_changed'], [{payment_history: []}, 'history_incomplete'],
    [{paid_amount: {USD: '10', TCN: '9'}}, 'non_exact_paid_amount'],
    [{payment_history: [{...data.payment_history[0], confirmation: '2'}]}, 'unconfirmed']
  ];
  for (const [patch, issue] of cases) assert.ok(parseInvoice({...data, ...patch}, order, config).issues.includes(issue));
});
