import test from 'node:test';
import assert from 'node:assert/strict';
import {existingInvoiceObservation, ExistingInvoiceReader, dashboardInvoiceId, observationView, qualificationShape} from '../../scripts/coinremitter-existing-observation.mjs';
import {digest} from './values.js';
import {payload, config} from './testing.fixture.mjs';

const data = payload({reference: 'r', priceReference: 'p'}, 'Paid', {usd_amount: '1.00'});
const wallet = {walletId: config.wallet};
const proof = {invoiceHash: digest([data.id, data.invoice_id]), walletHash: digest(data.wallet_id)};

test('qualification reports missing schema without inventing merchant identity, amounts or custom references', () => {
  const shape = {...data}; delete shape.merchant_id; delete shape.amount;
  shape.custom_data1 = 'private-reference-never-log';
  const result = qualificationShape(shape);
  assert.deepEqual(result.missingFields, ['merchant_id', 'amount']);
  assert.equal(result.creditsEnabled, false); assert.equal(result.fullStrictValidationPerformed, false);
  assert.equal(JSON.stringify(result).includes('private-reference-never-log'), false);
  assert.equal(qualificationShape(data).merchantIdentity, 'present_not_independently_pinned');
});

test('two-dollar observation and readonly reader pin the authorized price without changing historical defaults', async () => {
  const two = {...data, usd_amount: '2.00'};
  const twoProof = {...proof, cents: 200};
  assert.equal(existingInvoiceObservation(two, wallet, twoProof).creditsEnabled, false);
  assert.throws(() => existingInvoiceObservation(two, wallet, proof), /price_mismatch/);
  assert.throws(() => existingInvoiceObservation(data, wallet, twoProof), /price_mismatch/);
  assert.throws(() => existingInvoiceObservation(two, wallet, {...proof, cents: 300}), /observation_amount/);
  const reader = new ExistingInvoiceReader({}, wallet, twoProof, {adapter: {get: async () => two}});
  assert.equal((await reader.read(data.invoice_id)).observation.usd_amount, '2.00');
});

test('missing or null merchant fields are explicit unverified observations, never settlement success', () => {
  for (const merchant of [undefined, null, {}, true]) {
    const result = existingInvoiceObservation({...data, merchant_id: merchant}, wallet, proof);
    assert.equal(result.merchantVerified, false); assert.equal(result.merchantAvailable, false);
    assert.equal(result.creditsEnabled, false); assert.equal(result.realMoneyFulfillment, false);
  }
  const result = existingInvoiceObservation(data, wallet, proof);
  assert.equal(result.merchantAvailable, true); assert.equal(result.merchantVerified, false);
});

test('missing top-level amount displays the returned TCN total without inventing confirmation or merchant facts', () => {
  const actualShape = {...data, merchant_id: null}; delete actualShape.amount;
  const result = existingInvoiceObservation(actualShape, wallet, proof), view = observationView(result);
  assert.equal(result.due, actualShape.total_amount.TCN);
  assert.equal(view.money.due, actualShape.total_amount.TCN); assert.equal(view.confirmed, null);
  assert.equal(result.observation.amount, null); assert.equal(result.merchantVerified, false);
  assert.throws(() => existingInvoiceObservation({...actualShape, total_amount: {}}, wallet, proof));
});

test('existing observation requires exact saved invoice/wallet and USD price, refusing substitutions', () => {
  for (const patch of [{wallet_id: 'other'}, {coin_symbol: 'BTC'}, {invoice_id: 'other'},
    {id: 'other'}, {usd_amount: '9'}, {fiat_currency: 'EUR'}, {url: 'https://evil.invalid/view/x'}]) {
    assert.throws(() => existingInvoiceObservation({...data, ...patch}, wallet, proof));
  }
  assert.throws(() => existingInvoiceObservation(data, wallet, {...proof, walletHash: digest('other')}));
});

test('existing reader can only GET; it never creates an invoice or invokes game persistence', async () => {
  const requests = [];
  const reader = new ExistingInvoiceReader(config, wallet, proof, {fetcher: async (url, options) => {
    requests.push(url); assert.equal(options.body.get('invoice_id'), data.invoice_id);
    return new Response(JSON.stringify({success: true, data: {...data, merchant_id: null}}));
  }});
  const result = await reader.read('  #' + data.invoice_id + '  ');
  assert.equal(result.merchantVerified, false);
  assert.deepEqual(requests, ['https://api.coinremitter.com/v1/invoice/get']);
});

test('dashboard decoration is normalized only at operator input; malformed or URL inputs remain invalid', () => {
  assert.equal(dashboardInvoiceId(' #TestInvoice_1 '), 'TestInvoice_1');
  assert.equal(dashboardInvoiceId('TestInvoice_1'), 'TestInvoice_1');
  for (const input of [null, 1, '', '#', '##TestInvoice_1', '# TestInvoice_1', 'one#two',
    'https://invoice.coinremitter.com/view/TestInvoice_1', 'a'.repeat(101)]) {
    assert.throws(() => dashboardInvoiceId(input));
  }
});
