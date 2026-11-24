import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {reconciliationHealth} from './health.js';
import {fixture} from './testing.fixture.mjs';
import {handler} from './http.js';

test('aggregate health is read-only, bounded by existing order storage and redacts identities', () => {
  const row = {recordType: 'coinremitterOrder', createdAt: 1000, status: 'creation_unknown',
    player: 'private-account', invoice: 'private-invoice', url: 'https://private.invalid',
    reconciliation: {halted: true, failures: 2}, reviews: {case: {state: 'open'}}};
  const state = {paymentOrders: {private: row, binding: {recordType: 'coinremitterBinding'}}};
  const before = JSON.stringify(state);
  const result = reconciliationHealth(state, {enabled: true, settlement: true}, 301000);
  for (const name of ['orders', 'awaitingVerification', 'creationUncertain', 'halted', 'failing', 'overdue', 'reviewRequired'])
    assert.equal(result[name], 1);
  assert.equal(result.oldestUnverifiedMs, 300000); assert.equal(result.attentionRequired, true);
  assert.equal(JSON.stringify(state), before);
  for (const secret of ['private-account', 'private-invoice', 'private.invalid']) assert.equal(JSON.stringify(result).includes(secret), false);
});

test('health covers disabled flags, active checks, delivered reviews, defaults and invalid data', () => {
  assert.equal(reconciliationHealth({}, {}, 0).attentionRequired, false);
  for (const config of [{}, {enabled: true}, {enabled: true, settlement: true, emergency: true}])
    assert.equal(reconciliationHealth({}, config, 0).checkoutEnabled, false);
  const state = {paymentOrders: {a: {recordType: 'coinremitterOrder', status: 'waiting', createdAt: 0,
    reconciliation: {lastSuccess: 299999}, reviews: {a: {state: 'reviewed'}}},
    b: {recordType: 'coinremitterOrder', testCreditedAt: 1, reviews: {b: {state: 'open'}}}}};
  const result = reconciliationHealth(state, {enabled: true, settlement: true}, 300000);
  assert.equal(result.overdue, 0); assert.equal(result.delivered, 1); assert.equal(result.reviewRequired, 1);
  assert.equal(result.oldestUnverifiedMs, 1);
  assert.throws(() => reconciliationHealth({}, {}, NaN));
  assert.throws(() => reconciliationHealth({}, {}, 0, {staleAfterMs: 1}));
  assert.throws(() => reconciliationHealth({paymentOrders: {a: {recordType: 'coinremitterOrder'}}}, {}, 0));
  state.paymentOrders.a.createdAt = 900000; delete state.paymentOrders.a.reconciliation;
  assert.equal(reconciliationHealth(state, {}, 0).oldestUnverifiedMs, 0);
});

test('health is operator-only; stop and emergency disable reported availability without provider calls', async () => {
  const f = fixture(), token = 'health-synthetic-token-'.repeat(3);
  f.adapter.wallet = async () => {throw Error('Health must not call provider');};
  const server = http.createServer(handler(f.service, {token, player: 'synthetic'}));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/health';
  try {
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(url, {headers: {authorization: 'Bearer ' + token, 'x-forwarded-for': 'untrusted'}})).status, 404);
    const result = await (await fetch(url, {headers: {authorization: 'Bearer ' + token}})).json();
    assert.equal(result.checkoutEnabled, true);
    f.service.stop(); assert.equal((await f.service.health()).checkoutEnabled, false);
    f.service.stopped = false; f.cfg.emergency = true;
    assert.equal((await f.service.health()).settlementEnabled, false);
    f.cfg.emergency = false; f.store.failed = true;
    // Real Runtime may refuse its read barrier when failed; neither outcome can advertise checkout.
    let failedHealth;
    try {failedHealth = await f.service.health();} catch {assert.equal(f.store.failed, true);}
    if (failedHealth) assert.equal(failedHealth.checkoutEnabled, false);
  } finally {await new Promise(resolve => server.close(resolve));}
});

test('local provider throttling uses bounded retries, while authentication requires review', async () => {
  const f = fixture(), order = await f.create();
  f.adapter.wallet = async () => {throw Object.assign(Error('throttled'), {code: 'coinremitter_provider_throttled'});};
  await assert.rejects(f.service.check(order.id));
  assert.equal(f.saved(order.id).reconciliation.halted, false);
  assert.equal((await f.service.health()).failing, 1);
  for (let i = 1; i < 8; i++) await assert.rejects(f.service.check(order.id));
  assert.equal(f.saved(order.id).reconciliation.halted, true);
  assert.equal((await f.service.health()).halted, 1);
  const g = fixture(), other = await g.create();
  g.adapter.wallet = async () => {throw Object.assign(Error('auth'), {code: 'coinremitter_provider_auth'});};
  await assert.rejects(g.service.check(other.id));
  assert.equal(g.saved(other.id).reconciliation.halted, true);
});
