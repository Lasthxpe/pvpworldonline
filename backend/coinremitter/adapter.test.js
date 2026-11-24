import test from 'node:test';
import assert from 'node:assert/strict';
import {CoinremitterAdapter} from './adapter.js';
import {config} from './testing.fixture.mjs';

const response = data => new Response(JSON.stringify(data), {status: 200});

test('documented HTTP-200 error_code authentication failure stays non-crediting and sanitized', async () => {
  for (const error_code of ['1003', 1003]) {
    const events = [];
    const adapter = new CoinremitterAdapter(config, {fetcher: async () => response({success: false,
      error_code, msg: 'private credential details'}), observer: event => events.push(event)});
    await assert.rejects(adapter.wallet(), error => error.code === 'coinremitter_provider_auth' && !error.message.includes('private'));
    assert.equal(JSON.stringify(events).includes('private'), false);
  }
});

test('fixed endpoints use server-only credentials, POST FormData and redirect refusal; numeric wire values remain exact', async () => {
  const requests = [], adapter = new CoinremitterAdapter(config, {fetcher: async (url, options) => {
    requests.push({url, options});
    return new Response('{"success":true,"data":{"amount":0.1234567890123456789}}');
  }});
  assert.equal((await adapter.wallet()).amount, '0.1234567890123456789');
  await adapter.create({amount: '10.00', fiat_currency: 'USD'}); await adapter.get('invoice_1');
  assert.deepEqual(requests.map(row => row.url), ['https://api.coinremitter.com/v1/wallet/balance',
    'https://api.coinremitter.com/v1/invoice/create', 'https://api.coinremitter.com/v1/invoice/get']);
  for (const {options} of requests) {
    assert.equal(options.method, 'POST'); assert.equal(options.headers['x-api-key'], config.key);
    assert.equal(options.headers['x-api-password'], config.password); assert.equal(options.redirect, 'error');
    assert.equal(options.body instanceof FormData, true);
  }
  assert.equal(requests[1].options.body.get('amount'), '10.00');
  assert.equal(requests[2].options.body.get('invoice_id'), 'invoice_1');
  await assert.rejects(adapter.request('/wallet/withdraw', {}), /operation_forbidden/);
  assert.equal(requests.length, 3);
});

test('HTTP, provider-envelope, credential and parser failures are classified without response-body secrets', async () => {
  for (const status of [401, 403, 429, 500]) {
    const events = [];
    const adapter = new CoinremitterAdapter(config, {fetcher: async () => new Response('secret-do-not-log', {status}),
      observer: event => events.push(event)});
    await assert.rejects(adapter.wallet(), error => !error.message.includes('secret-do-not-log'));
    assert.equal(events[0].httpStatus, status); assert.equal(events[0].endpoint, '/wallet/balance');
    assert.equal(JSON.stringify(events).includes('secret-do-not-log'), false);
    if (status === 429) await assert.rejects(adapter.wallet(), /provider_throttled/);
  }
  for (const data of [{success: false, code: '1003', message: 'private'}, {success: 'true', data: {}},
    {success: false, data: {}}, {success: true, data: null}, {success: true, data: []}]) {
    const adapter = new CoinremitterAdapter(config, {fetcher: async () => response(data)});
    await assert.rejects(adapter.wallet()); assert.equal(adapter.active, false);
  }
  for (const value of ['not JSON secret', '{', '"unacceptable"']) {
    const adapter = new CoinremitterAdapter(config, {fetcher: async () => new Response(value)});
    await assert.rejects(adapter.wallet(), error => !error.message.includes(value));
  }
  const noBody = new CoinremitterAdapter(config, {fetcher: async () => new Response(null)});
  await assert.rejects(noBody.wallet(), /response_body/);
  const invalidUTF8 = new CoinremitterAdapter(config, {fetcher: async () => new Response(new Uint8Array([255]))});
  await assert.rejects(invalidUTF8.wallet(), /provider_unavailable/);
  const huge = new CoinremitterAdapter(config, {fetcher: async () => new Response('x'.repeat(262145))});
  await assert.rejects(huge.wallet(), /response_size/);
});

test('connection and body deadlines, concurrency, rolling request cap and emergency stop are bounded', async () => {
  const slow = new CoinremitterAdapter(config, {fetcher: async () => new Promise(() => {}), timeoutMs: 5});
  const running = slow.wallet(); await assert.rejects(slow.wallet(), /provider_throttled/);
  await assert.rejects(running, /provider_timeout/); assert.equal(slow.active, false);
  const hangingBody = new CoinremitterAdapter(config, {timeoutMs: 5,
    fetcher: async () => new Response(new ReadableStream({start() {}}))});
  await assert.rejects(hangingBody.wallet(), /provider_timeout/);
  const failed = new CoinremitterAdapter(config, {fetcher: async () => { throw Error('password-private'); }});
  await assert.rejects(failed.wallet(), error => !error.message.includes('password-private'));
  let now = 1800000000000;
  const limited = new CoinremitterAdapter(config, {now: () => now, fetcher: async () => response({success: true, data: {}})});
  for (let i = 0; i < 55; i++) await limited.wallet();
  await assert.rejects(limited.wallet(), /provider_throttled/); now += 60001; await limited.wallet();
  const disabled = new CoinremitterAdapter({...config, enabled: false, settlement: false});
  await assert.rejects(disabled.wallet(), /disabled/);
  const emergency = new CoinremitterAdapter({...config, emergency: true});
  await assert.rejects(emergency.wallet(), /emergency_stop/);
  const previous = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  try {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    await assert.rejects(limited.wallet(), /tls_verification_required/);
  } finally {
    if (previous === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previous;
  }
});
