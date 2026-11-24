import test from 'node:test';
import assert from 'node:assert/strict';
import {identifier, decimal, compare, sum, dollars, wireJSON, checkoutURL} from './values.js';
import {configuration, assertExperiment} from './config.js';
import {config} from './testing.fixture.mjs';

test('decimal arithmetic preserves wire precision without tolerances or floats', () => {
  assert.deepEqual(decimal('001.020'), {n: 1020n, scale: 3});
  assert.equal(compare('1.000000000000000001', '1'), 1);
  assert.equal(compare('0.999999999999999999', '1'), -1);
  assert.equal(compare('1.00', '01.0'), 0);
  assert.equal(sum([]), '0'); assert.equal(sum(['1', '2']), '3');
  assert.equal(sum(['0.000000000000000001', '1.0']), '1.000000000000000001');
  for (const value of [null, true, 1, '-1', '1e3', '.1', '1.', 'NaN', '1'.repeat(41)]) {
    assert.throws(() => decimal(value));
  }
  assert.equal(dollars(1), '0.01'); assert.equal(dollars(1999), '19.99');
  for (const amount of [0, -1, 1.1, '100', NaN, 10000001]) assert.throws(() => dollars(amount));
  assert.deepEqual(wireJSON('{"amount":0.1234567890123456789,"success":true,"s":"1e2"}'),
    {amount: '0.1234567890123456789', success: true, s: '1e2'});
  assert.throws(() => wireJSON('bad JSON'));
  assert.throws(() => wireJSON(' '.repeat(262145)));
  assert.throws(() => wireJSON('{"amount":1,"amount":2}'), /duplicate_json_key/);
  assert.throws(() => wireJSON('{"a":1,"\\u0061":2}'), /duplicate_json_key/);
  assert.deepEqual(wireJSON('{"x":{"a":1},"y":[{"a":2},"key:value"]}'), {x: {a: '1'}, y: [{a: '2'}, 'key:value']});
});

test('provider identities and hosted URLs reject lookalikes and redirects', () => {
  assert.equal(identifier('Abc_123-x'), 'Abc_123-x');
  for (const value of [1, null, '', '../x', 'a'.repeat(101)]) assert.throws(() => identifier(value));
  for (const url of ['https://invoice.coinremitter.com/view/abc', 'https://invoice.coinremitter.com/view/view/abc']) {
    assert.equal(checkoutURL(url), url);
  }
  for (const url of ['http://invoice.coinremitter.com/view/abc', 'https://invoice.coinremitter.com.evil/view/abc',
    'https://password@invoice.coinremitter.com/view/abc', 'https://invoice.coinremitter.com:444/view/abc',
    'https://invoice.coinremitter.com/view/abc?redirect=evil', 'https://invoice.coinremitter.com/view/abc#x',
    'https://invoice.coinremitter.com/elsewhere', 'invalid']) assert.throws(() => checkoutURL(url));
});

test('configuration defaults off and accepts only explicit TCN credentials and isolated worlds', () => {
  const disabled = configuration({});
  assert.equal(disabled.enabled, false); assert.equal(disabled.settlement, false);
  assert.equal(Object.isFrozen(disabled), true);
  const env = {COINREMITTER_TCN_ENABLED: '1', COINREMITTER_TCN_SETTLEMENT: '1',
    COINREMITTER_TCN_API_KEY: config.key, COINREMITTER_TCN_API_PASSWORD: config.password,
    COINREMITTER_TCN_WALLET_ID: config.wallet, COINREMITTER_TCN_MERCHANT_ID: config.merchant,
    COINREMITTER_TCN_NETWORK: config.network, COINREMITTER_TCN_NOTIFY_URL: 'https://test.invalid/ipn'};
  const good = configuration(env); assert.equal(good.environment, 'tcn'); assert.equal(good.notifyURL, env.COINREMITTER_TCN_NOTIFY_URL);
  const discovering = configuration({...env, COINREMITTER_TCN_MERCHANT_ID: undefined}, {discoverMerchant: true});
  assert.equal(discovering.merchant, null); assert.equal(discovering.testFulfillment, false);
  assert.throws(() => configuration({...env, COINREMITTER_TCN_TEST_FULFILLMENT: '1'}, {discoverMerchant: true}));
  assert.equal(configuration({...env, COINREMITTER_TCN_NOTIFY_URL: ''}).notifyURL, '');
  assert.equal(configuration({...env, COINREMITTER_TCN_ENABLED: '0'}).settlement, true);
  assert.equal(configuration({...env, COINREMITTER_TCN_FIAT_PARAMETER: 'currency'}).fiatParameter, 'currency');
  assert.equal(configuration({...env, COINREMITTER_TCN_EMERGENCY_STOP: '1'}).emergency, true);
  for (const patch of [{COINREMITTER_TCN_ENABLED: 'true'}, {COINREMITTER_TCN_API_KEY: ''},
    {COINREMITTER_TCN_API_PASSWORD: ''}, {COINREMITTER_TCN_API_PASSWORD: 'synthetic\npassword'},
    {COINREMITTER_TCN_WALLET_ID: ''}, {COINREMITTER_TCN_MERCHANT_ID: undefined},
    {COINREMITTER_TCN_NETWORK: ''}, {COINREMITTER_TCN_NETWORK: 'n'.repeat(101)},
    {COINREMITTER_TCN_FIAT_PARAMETER: 'unknown'},
    {COINREMITTER_TCN_NOTIFY_URL: 'http://test.invalid/ipn'},
    {COINREMITTER_TCN_NOTIFY_URL: 'https://password@test.invalid/ipn'},
    {COINREMITTER_TCN_NOTIFY_URL: 'https://pvpworld.online/ipn'}]) assert.throws(() => configuration({...env, ...patch}));
  assert.throws(() => assertExperiment({store: {world: 'production'}, game: {state: {}}}));
  assert.throws(() => assertExperiment({store: {world: 'coinremitter-test-' + 'a'.repeat(32)}, game: {state: {}}}));
});
