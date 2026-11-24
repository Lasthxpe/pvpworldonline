import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {FileStore} from '../store.js';
import {CoinremitterExperiment} from './service.js';
import {fixture, config, payload} from './testing.fixture.mjs';
import {orderIdentity, review, observe} from './domain.js';

test('missing/null merchant identities cannot become qualified even when direct callers align absent values', async () => {
  for (const merchant of [null, undefined, '']) {
    const f = fixture({config: {merchant}});
    f.adapter.create = async fields => payload({reference: fields.custom_data1,
      priceReference: fields.custom_data2}, 'Pending', {merchant_id: merchant});
    await assert.rejects(f.create());
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  }
});

test('creation durably binds a hosted invoice; callbacks and redirects cannot grant; confirmed GET grants test credits once', async () => {
  const f = fixture(), order = await f.create(), saved = f.saved(order.id);
  assert.equal(order.url, 'https://invoice.coinremitter.com/view/internal_1');
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  await f.service.notification({id: saved.providerId, invoice_id: saved.invoice, status: 'Paid'});
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  await f.service.check(order.id); await f.service.check(order.id);
  const commerce = f.game.state.players.synthetic.commerce;
  assert.equal(commerce.balanceCents, 1000); assert.equal(commerce.bonusCents, 1000);
  assert.equal(commerce.credits.length, 1); assert.equal(commerce.firstRealDeposit, undefined);
  assert.equal(f.saved(order.id).creditedAt, undefined);
  assert.equal(f.service.status('someone-else').length, 0);
  assert.equal(f.service.status('synthetic')[0].url, null);
  assert.equal((await f.create()).id, order.id);
  await assert.rejects(f.service.create('synthetic', 2000, 'synthetic-request'));
});

test('uncertain create is retained; replay never creates another invoice; authenticated recovery binds it', async () => {
  const f = fixture(); let requests = 0;
  f.adapter.create = async () => { requests++; throw Error('synthetic timeout'); };
  await assert.rejects(f.create());
  const old = await f.create(); assert.equal(old.status, 'creation_unknown'); assert.equal(requests, 1);
  assert.deepEqual(await f.service.check(old.id), {checked: false});
  f.adapter.get = async () => payload(f.saved(old.id));
  await f.service.check(old.id, 'invoice_1'); assert.equal(f.saved(old.id).status, 'test_credited');
  const another = fixture(); another.adapter.create = async () => ({not: 'an invoice'});
  await assert.rejects(another.create()); assert.equal((await another.create()).status, 'creation_unknown');
  const unfamiliar = fixture(), normalCreate = unfamiliar.adapter.create;
  unfamiliar.adapter.create = async fields => ({...await normalCreate(fields), status: 'Unqualified', status_code: 99});
  const held = await unfamiliar.create(); assert.equal(held.status, 'observation'); assert.ok(held.url);
  await unfamiliar.service.check(held.id);
  assert.equal(unfamiliar.game.state.players.synthetic.commerce.balanceCents, 0);
  const heldOrder = unfamiliar.saved(held.id), caseId = Object.keys(heldOrder.reviews)[0];
  await unfamiliar.service.acknowledgeReview(held.id, caseId, 'creation-reviewed-1');
  await unfamiliar.service.check(held.id);
  assert.equal(unfamiliar.game.state.players.synthetic.commerce.balanceCents, 1000);
});

test('underpay, overpay, pending, expired, cancelled and ambiguous exact response cannot create test currency', async () => {
  for (const status of ['Pending', 'Under Paid', 'Over Paid', 'Expired', 'Cancelled']) {
    const f = fixture(), order = await f.create();
    f.adapter.get = async () => payload(f.saved(order.id), status);
    await f.service.check(order.id); assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
    assert.equal(f.saved(order.id).status, 'observation');
  }
  const f = fixture({config: {testFulfillment: false}}), order = await f.create();
  await f.service.check(order.id); assert.equal(f.saved(order.id).status, 'verified_test_payment');
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
});

test('stale, equal-timestamp conflicting and post-expiry payments are non-crediting review evidence', async () => {
  const f = fixture({config: {testFulfillment: false}}), order = await f.create();
  await f.service.check(order.id);
  f.adapter.get = async () => payload(f.saved(order.id), 'Under Paid', {last_updated_date_timestamp: '1799999999999'});
  await f.service.check(order.id);
  f.adapter.get = async () => payload(f.saved(order.id), 'Over Paid'); await f.service.check(order.id);
  assert.equal(Object.values(f.saved(order.id).reviews).filter(row => row.code !== 'observation').length, 2);
  const late = fixture(), second = await late.create();
  late.adapter.get = async () => payload(late.saved(second.id), 'Expired'); await late.service.check(second.id);
  late.adapter.get = async () => payload(late.saved(second.id), 'Paid', {last_updated_date_timestamp: '1800000000001'});
  await late.service.check(second.id); assert.equal(late.game.state.players.synthetic.commerce.balanceCents, 0);
  assert.ok(Object.values(late.saved(second.id).reviews).some(row => row.code === 'late_payment'));
});

test('duplicate notification, reordering and callback bursts are bounded and never acknowledge a failed COMMIT', async () => {
  const f = fixture(), order = await f.create(), saved = f.saved(order.id);
  const data = {id: saved.providerId, invoice_id: saved.invoice, status: 'Paid'};
  await f.service.notification(data); await f.service.notification(data); assert.equal(saved.generation, 1);
  for (let i = 0; i < 20; i++) await f.service.notification({...data, status: String(i)});
  assert.equal(saved.notifications.length, 16);
  await assert.rejects(f.service.notification({id: 'unknown', invoice_id: 'unknown'}));
  f.store.commit = async () => { throw Error('failed COMMIT'); };
  const generation = saved.generation;
  await assert.rejects(f.service.notification({...data, status: 'unique'})); assert.equal(saved.generation, generation);
  f.store.commit = async () => { await new Promise(resolve => setTimeout(resolve, 20)); };
  const first = f.service.notification({...data, status: 'after-failure'});
  await assert.rejects(f.service.notification(data)); await first;
});

test('provider waits stay outside FIFO; concurrent operations fail fast and stop blocks an in-flight grant', async () => {
  const f = fixture(), order = await f.create();
  let release;
  f.adapter.get = async () => { await new Promise(resolve => { release = resolve; }); return payload(f.saved(order.id)); };
  const check = f.service.check(order.id);
  while (!release) await new Promise(resolve => setTimeout(resolve, 1));
  assert.equal(await f.runtime.enqueue(() => 42), 42);
  await assert.rejects(f.service.check(order.id));
  f.service.stop(); release(); await assert.rejects(check);
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  await assert.rejects(f.service.reconcile());
});

test('bounded durable retries, manual review and fairness do not reset on notification replay', async () => {
  const f = fixture(), order = await f.create();
  f.adapter.get = async () => { throw Object.assign(Error('outage'), {code: 'coinremitter_provider_timeout'}); };
  for (let i = 0; i < 8; i++) {
    await assert.rejects(f.service.reconcile()); f.advance(3600001);
  }
  assert.equal(f.saved(order.id).reconciliation.failures, 8);
  assert.equal(f.saved(order.id).reconciliation.halted, true);
  const saved = f.saved(order.id);
  await f.service.notification({id: saved.providerId, invoice_id: saved.invoice});
  assert.equal(saved.reconciliation.halted, true); assert.deepEqual(await f.service.reconcile(), {checked: false});
  const other = fixture(), pending = await other.create();
  other.adapter.get = async () => payload(other.saved(pending.id), 'Pending');
  await other.service.reconcile(); assert.deepEqual(await other.service.reconcile(), {checked: false});
  assert.equal(other.saved(pending.id).reconciliation.failures, 0);
});

test('deleted accounts, production worlds, stopped runtimes and unsupported settings fail closed', async () => {
  const f = fixture(), order = await f.create();
  f.game.state.players.synthetic.deleted = true; await assert.rejects(f.service.check(order.id));
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  assert.throws(() => new CoinremitterExperiment(f.runtime, {...config, environment: 'live'}));
  f.store.world = 'production'; assert.throws(() => new CoinremitterExperiment(f.runtime, config));
  const stopped = fixture(); stopped.runtime.failed = true; await assert.rejects(stopped.create());
  const emergency = fixture({config: {emergency: true}}); await assert.rejects(emergency.create());
  const disabled = fixture({config: {enabled: false}}); assert.throws(() => disabled.create());
  const noSettlement = fixture({config: {settlement: false}}); assert.throws(() => noSettlement.service.check('x'));
  await assert.rejects(noSettlement.service.notification({})); await assert.rejects(noSettlement.service.reconcile());
  const depth = fixture(); depth.runtime.depth = 4; await assert.rejects(depth.create());
  depth.runtime.depth = 0; depth.runtime.pendingCommands = Array(8).fill({}); await assert.rejects(depth.create());
  assert.throws(() => orderIdentity('p', 'short')); assert.throws(() => orderIdentity(null, 'synthetic-request'));
});

test('binding collision cannot reassign an invoice; bounded reviews and missing/invalid account data are rejected', async () => {
  const f = fixture(), order = await f.create(), saved = f.saved(order.id);
  const duplicate = {...structuredClone(saved), id: 'different-order', observation: undefined};
  f.game.state.paymentOrders[duplicate.id] = duplicate;
  f.adapter.get = async () => payload(duplicate);
  await assert.rejects(f.service.check(duplicate.id));
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  await assert.rejects(f.service.check('missing'));
  for (let i = 0; i < 16; i++) review(saved, 'bounded', {i}, i);
  review(saved, 'bounded', {i: 0}, 0); assert.throws(() => review(saved, 'overflow', {}, 0));
  const missing = fixture(); delete missing.game.state.players.synthetic; await assert.rejects(missing.create());
  const full = fixture(); full.game.state.paymentOrders = Object.fromEntries(Array.from({length: 1000}, (_, i) => [i, {}]));
  await assert.rejects(full.create());
  assert.throws(() => observe(f.game, order.id, payload(saved), {...config, environment: 'live'}, {}, 1));
  delete f.game.state.coinremitterExperiment;
  assert.throws(() => observe(f.game, order.id, payload(saved), config, {}, 1));
});

test('FileStore preserves orders, grants and review evidence across reload without a second grant', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pvp-coinremitter-file-'));
  const store = new FileStore(path.join(dir, 'synthetic-world.json'));
  store.world = 'coinremitter-test-' + crypto.randomUUID().replaceAll('-', '');
  const f = fixture({store}), order = await f.create(); await f.service.check(order.id);
  const state = await store.load(); f.game.state = state;
  const service = new CoinremitterExperiment(f.runtime, config, f.adapter);
  await service.check(order.id);
  assert.equal(f.game.state.players.synthetic.commerce.credits.length, 1);
  assert.equal(Object.keys(state.commandReceipts).length, 1);
});

test('operator review acknowledgement is durable, idempotent, bounded and never grants on its own', async () => {
  const f = fixture(), order = await f.create(), saved = f.saved(order.id);
  review(saved, 'verification_failure', {code: 'synthetic'}, 1);
  const caseId = Object.keys(saved.reviews)[0];
  await f.service.check(order.id); assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  await f.service.acknowledgeReview(order.id, caseId, 'review-request-1');
  await f.service.acknowledgeReview(order.id, caseId, 'review-request-1');
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  review(saved, 'another', {}, 2);
  await assert.rejects(f.service.acknowledgeReview(order.id, Object.keys(saved.reviews)[1], 'review-request-1'));
  await assert.rejects(f.service.acknowledgeReview('missing', caseId, 'review-request-2'));
  await assert.rejects(f.service.acknowledgeReview(order.id, 'missing', 'review-request-2'));
  assert.throws(() => f.service.acknowledgeReview(order.id, caseId, 'short'));
  for (const id of Object.keys(saved.reviews)) await f.service.acknowledgeReview(order.id, id, 'close-' + id);
  await f.service.check(order.id); assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 1000);
  saved.operations = Object.fromEntries(Array.from({length: 32}, (_, i) => [i, {}]));
  await assert.rejects(f.service.acknowledgeReview(order.id, caseId, 'review-request-overflow'));
});

test('pending account deletion/root absence and runtime failure cannot create or deliver funds', async () => {
  const pending = fixture(); pending.game.state.accountLifecycle = {synthetic: {pending: true}};
  await assert.rejects(pending.create());
  const f = fixture(), order = await f.create(); f.game.state.accountLifecycle = {synthetic: {pending: true}};
  await assert.rejects(f.service.check(order.id)); assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  const absent = fixture(), absentOrder = await absent.create(); delete absent.game.state.players.synthetic;
  await assert.rejects(absent.service.check(absentOrder.id));
  const empty = fixture(); delete empty.game.state.paymentOrders;
  assert.deepEqual(empty.service.status('synthetic'), []);
  await assert.rejects(empty.service.notification({id: 'unknown', invoice_id: 'unknown'}));
  assert.deepEqual(await empty.service.reconcile(), {checked: false});
  const noURL = fixture(); delete noURL.cfg.notifyURL; await noURL.create();
  const alternate = fixture({config: {fiatParameter: 'currency'}}), create = alternate.adapter.create;
  alternate.adapter.create = async fields => { assert.equal(fields.currency, 'USD'); return create(fields); };
  await alternate.create();
  const failed = fixture(); failed.adapter.wallet = async () => { failed.store.failed = true; throw Error('synthetic failure'); };
  await assert.rejects(failed.create()); assert.equal(failed.service.status('synthetic')[0].status, 'creating');
});
