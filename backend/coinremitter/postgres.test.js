import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../../engine.js';
import {PostgresStore} from '../store.js';
import {Runtime} from '../runtime.js';
import {CoinremitterExperiment} from './service.js';
import {fixture, payload, config} from './testing.fixture.mjs';
import {walletFixture, walletPayload} from './wallet-profile.fixture.mjs';
import {compare} from './values.js';

const enabled = process.env.COINREMITTER_ISOLATED === '1';
const databaseURL = process.env.COINREMITTER_TEST_DATABASE_URL;
if (enabled) {
  const url = new URL(databaseURL);
  assert.equal(url.hostname, '127.0.0.1'); assert.match(url.pathname, /^\/coinremitter_synthetic_[a-f0-9]{16}$/);
}
async function pgFixture() {
  const world = 'coinremitter-test-' + crypto.randomUUID().replaceAll('-', '');
  const options = {databaseURL, world}, store = await new PostgresStore(options).open();
  const f = fixture({store}); await f.runtime.run(() => {}, {reason: 'test.initialize'});
  return {...f, options};
}
async function credits(f) {
  return (await f.store.pool.query("SELECT count(*)::int AS n FROM currency_ledger WHERE world_id=$1 AND currency='bonus_diamonds' AND reason='payment.coinremitter.test.settlement'", [f.store.world])).rows[0].n;
}

async function pgWalletFixture() {
  const options = {databaseURL, world: 'coinremitter-test-' + crypto.randomUUID().replaceAll('-', '')};
  const store = await new PostgresStore(options).open();
  const f = walletFixture({store}); await f.runtime.run(() => {}, {reason: 'test.initialize'});
  return {...f, options};
}

test('PG17 wallet profile retains first-read checkpoint through reopen and credits once after second authenticated read', {skip: !enabled}, async () => {
  const f = await pgWalletFixture(); let reopened;
  try {
    const order = await f.create(); await f.service.check(order.id);
    assert.equal(await credits(f), 0); await f.store.close();
    reopened = await new PostgresStore(f.options).open(); const state = await reopened.load();
    assert.equal(state.paymentOrders[order.id].walletCheckpoint.providerAt, null);
    const runtime = new Runtime(new Engine([], {nearest: point => ({point})}, state), reopened);
    const service = new CoinremitterExperiment(runtime, f.cfg,
      {...f.adapter, get: async () => walletPayload(state.paymentOrders[order.id])}, () => 1800000002000);
    await service.check(order.id); await service.check(order.id);
    assert.equal(state.players.synthetic.commerce.credits.length, 1);
    assert.equal(state.players.synthetic.commerce.firstRealDeposit, undefined);
    assert.equal((await reopened.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1', [f.options.world])).rows[0].n, 1);
    assert.equal(compare((await reopened.pool.query("SELECT balance::text FROM wallets WHERE world_id=$1 AND character_id='synthetic' AND currency='bonus_diamonds'", [f.options.world])).rows[0].balance, '1000'), 0);
  } finally {await reopened?.close(); if (f.store.writer) await f.store.close();}
});

test('PG17 wallet profile rolls back failed delivery/checkpoint and fences lost COMMIT replies without double credit', {skip: !enabled}, async () => {
  for (const mode of ['rollback', 'lost_reply']) {
    const f = await pgWalletFixture(); let reopened;
    try {
      const order = await f.create(); await f.service.check(order.id); f.advance(1000);
      const query = f.store.writer.query.bind(f.store.writer); let fail = true;
      f.store.writer.query = async (sql, ...args) => {
        if (sql === 'COMMIT' && fail && mode === 'rollback') {fail = false; throw Error('synthetic pre-COMMIT failure');}
        const result = await query(sql, ...args);
        if (sql === 'COMMIT' && fail && mode === 'lost_reply') {fail = false; throw Object.assign(Error('synthetic lost reply'), {code: '08006'});}
        return result;
      };
      await assert.rejects(f.service.check(order.id)); f.store.writer.query = query;
      if (mode === 'rollback') {
        assert.equal(await credits(f), 0); assert.equal(f.saved(order.id).walletCheckpoint.sequence, 1);
        const caseId = Object.keys(f.saved(order.id).reviews).find(id => f.saved(order.id).reviews[id].code === 'verification_failure');
        await f.service.acknowledgeReview(order.id, caseId, 'wallet-reviewed-recovery');
        await f.service.check(order.id); assert.equal(await credits(f), 1);
      } else {
        assert.equal(f.runtime.failed, true); assert.equal(await credits(f), 1);
        await assert.rejects(f.service.check(order.id));
      }
      await f.store.close(); reopened = await new PostgresStore(f.options).open(); const state = await reopened.load();
      const service = new CoinremitterExperiment(new Runtime(new Engine([], {nearest: point => ({point})}, state), reopened),
        f.cfg, {...f.adapter, get: async () => walletPayload(state.paymentOrders[order.id])}, () => 1800000002000);
      await service.check(order.id);
      assert.equal(state.players.synthetic.commerce.credits.length, 1);
      assert.equal((await reopened.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1', [f.options.world])).rows[0].n, 1);
    } finally {await reopened?.close(); if (f.store.writer) await f.store.close();}
  }
});

test('PG17 test credit, receipt and invoice reservations commit atomically, survive restart and reject second writer', {skip: !enabled}, async () => {
  const f = await pgFixture(); let reopened;
  try {
    const order = await f.create();
    await assert.rejects(new PostgresStore(f.options).open(), /authoritative writer/);
    const results = await Promise.allSettled([f.service.check(order.id), f.service.check(order.id)]);
    assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
    assert.equal(await credits(f), 1);
    const receipt = await f.store.pool.query('SELECT revision FROM command_receipts WHERE world_id=$1', [f.store.world]);
    assert.equal(receipt.rows.length, 1); assert.equal(Number(receipt.rows[0].revision), f.store.revision);
    const bindings = await f.store.pool.query("SELECT count(*)::int AS n FROM world_records WHERE world_id=$1 AND data->>'recordType'='coinremitterBinding'", [f.store.world]);
    assert.equal(bindings.rows[0].n, 2);
    await f.store.close(); reopened = await new PostgresStore(f.options).open();
    const state = await reopened.load(), game = new Engine([], {nearest: point => ({point})}, state);
    const service = new CoinremitterExperiment(new Runtime(game, reopened), config,
      {...f.adapter, get: async () => payload(state.paymentOrders[order.id])});
    await service.check(order.id);
    assert.equal(state.players.synthetic.commerce.credits.length, 1);
    assert.equal(state.players.synthetic.commerce.firstRealDeposit, undefined);
    assert.equal(state.paymentOrders[order.id].mode, 'tcn');
  } finally { await reopened?.close(); if (f.store.writer) await f.store.close(); }
});

test('PG17 late SQL failure rolls back grant/receipt, then explicit recheck grants once', {skip: !enabled}, async () => {
  const f = await pgFixture();
  try {
    const order = await f.create(), query = f.store.writer.query.bind(f.store.writer); let fail = true;
    f.store.writer.query = async (sql, ...args) => {
      if (sql === 'COMMIT' && fail) { fail = false; throw Error('synthetic pre-COMMIT failure'); }
      return query(sql, ...args);
    };
    await assert.rejects(f.service.check(order.id));
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0); assert.equal(await credits(f), 0);
    assert.equal((await f.store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1', [f.store.world])).rows[0].n, 0);
    f.store.writer.query = query;
    // Known SQL failure is deliberately a review, not a silently cleared halt.
    await f.service.check(order.id); assert.equal(await credits(f), 0);
    const caseId = Object.keys(f.saved(order.id).reviews)[0];
    await f.service.acknowledgeReview(order.id, caseId, 'synthetic-review-1');
    await f.service.check(order.id); assert.equal(await credits(f), 1);
  } finally { await f.store.close(); }
});

test('PG17 lost COMMIT acknowledgement fences runtime; restart recovers one grant without second credit', {skip: !enabled}, async () => {
  const f = await pgFixture(); let reopened;
  try {
    const order = await f.create(), query = f.store.writer.query.bind(f.store.writer); let lose = true;
    f.store.writer.query = async (sql, ...args) => {
      const result = await query(sql, ...args);
      if (sql === 'COMMIT' && lose) { lose = false; throw Object.assign(Error('synthetic lost reply'), {code: '08006'}); }
      return result;
    };
    await assert.rejects(f.service.check(order.id)); assert.equal(f.runtime.failed, true);
    await assert.rejects(f.service.check(order.id)); assert.equal(await credits(f), 1);
    f.store.writer.query = query; await f.store.close(); reopened = await new PostgresStore(f.options).open();
    const state = await reopened.load(), game = new Engine([], {nearest: point => ({point})}, state);
    const service = new CoinremitterExperiment(new Runtime(game, reopened), config,
      {...f.adapter, get: async () => payload(state.paymentOrders[order.id])});
    await service.check(order.id); assert.equal(state.players.synthetic.commerce.credits.length, 1);
  } finally { await reopened?.close(); if (f.store.writer) await f.store.close(); }
});

test('PG17 missing notification, under/overpaid observations, exhaustion and billing remain durable', {skip: !enabled}, async () => {
  const f = await pgFixture();
  try {
    const order = await f.create();
    for (const [index, status] of ['Under Paid', 'Over Paid'].entries()) {
      f.adapter.get = async () => payload(f.saved(order.id), status, {last_updated_date_timestamp: String(1800000000000 + index)});
      await f.service.check(order.id);
    }
    assert.equal(await credits(f), 0);
    f.adapter.get = async () => { throw Object.assign(Error('outage'), {code: 'coinremitter_provider_timeout'}); };
    for (let i = 0; i < 8; i++) await assert.rejects(f.service.check(order.id));
    const state = await f.store.load(); assert.equal(state.paymentOrders[order.id].reconciliation.halted, true);
    assert.equal(Object.keys(state.paymentOrders[order.id].reviews).length, 3);
    assert.equal(state.players.synthetic.commerce.balanceCents, 0);
    assert.equal((await f.store.pool.query('SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n, 20);
  } finally { await f.store.close(); }
});

test('PG17 synthetic delivery preserves SQL wallet/ledger/receipt identity across duplicate hints and stale Pending', {skip: !enabled}, async () => {
  const f = await pgFixture();
  try {
    const order = await f.create(), saved = f.saved(order.id);
    const paid = {id: saved.providerId, invoice_id: saved.invoice, status: 'Paid'};
    await f.service.notification(paid); await f.service.notification(paid);
    assert.equal(saved.notifications.length, 1);
    await f.service.check(order.id);
    const before = await f.store.pool.query('SELECT request_id, revision FROM command_receipts WHERE world_id=$1', [f.store.world]);
    assert.equal(before.rows.length, 1);
    for (const status of ['Pending', 'Paid', 'Paid']) {
      await f.service.notification({...paid, status}); await f.service.check(order.id);
    }
    f.adapter.get = async () => payload(f.saved(order.id), 'Pending', {last_updated_date_timestamp: '1799999999999'});
    await f.service.check(order.id);
    const after = await f.store.pool.query('SELECT request_id, revision FROM command_receipts WHERE world_id=$1', [f.store.world]);
    assert.deepEqual(after.rows, before.rows);
    const wallets = await f.store.pool.query("SELECT currency,balance::text FROM wallets WHERE world_id=$1 AND character_id='synthetic' AND currency IN ('diamonds','bonus_diamonds') ORDER BY currency", [f.store.world]);
    assert.deepEqual(wallets.rows.map(row => [row.currency, Number(row.balance)]), [['bonus_diamonds', 1000], ['diamonds', 0]]);
    assert.equal(await credits(f), 1);
    const state = await f.store.load();
    assert.equal(state.players.synthetic.commerce.credits.length, 1);
    assert.equal(state.players.synthetic.commerce.firstRealDeposit, undefined);
    assert.equal(state.paymentOrders[order.id].observation.status, 'Paid');
  } finally {await f.store.close();}
});

test('PG17 actual observed missing-merchant shape is held without receipt, grant or wallet delta', {skip: !enabled}, async () => {
  const f = await pgFixture();
  try {
    const order = await f.create();
    f.adapter.get = async () => {
      const data = payload(f.saved(order.id)); delete data.merchant_id; delete data.amount; return data;
    };
    await assert.rejects(f.service.check(order.id));
    const state = await f.store.load();
    assert.equal(state.players.synthetic.commerce.balanceCents, 0);
    assert.equal(state.paymentOrders[order.id].testCreditedAt, undefined);
    assert.equal(await credits(f), 0);
    assert.equal((await f.store.pool.query('SELECT count(*)::int AS n FROM command_receipts WHERE world_id=$1', [f.store.world])).rows[0].n, 0);
    assert.ok(Object.values(state.paymentOrders[order.id].reviews).some(row => row.code === 'verification_failure'));
  } finally {await f.store.close();}
});
