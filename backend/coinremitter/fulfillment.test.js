import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {fulfillPurchasedDiamonds} from '../payment-fulfillment.js';
import {firstDepositStatus} from '../../assets/first-deposit-rules.js';
import {PostgresStore} from '../store.js';

function fixture(provider = 'coinremitter', store) {
  const game = new Engine([], {nearest: point => ({point})}); game.join('synthetic', 'Synthetic');
  const order = {id: 'synthetic-purchase', player: 'synthetic', cents: 1000, mode: 'live', provider};
  game.state.paymentOrders = {[order.id]: order};
  const runtime = store ? new Runtime(game, store) : undefined;
  return {game, order, runtime, grant: () => fulfillPurchasedDiamonds(game, order,
    {provider, paymentId: 'synthetic_invoice', now: 1800000000000})};
}

test('shared paid fulfillment preserves paid/bonus split, first purchase and exact-once accounting', () => {
  for (const provider of ['coinremitter', 'nowpayments']) {
    const f = fixture(provider); f.grant(); f.grant();
    const account = f.game.state.players.synthetic;
    assert.equal(account.commerce.balanceCents, 1500); assert.equal(account.commerce.bonusCents, 500);
    assert.equal(account.commerce.credits.length, 2);
    assert.equal(account.commerce.credits[0].id, provider + ':synthetic_invoice');
    assert.equal(account.commerce.credits[1].id, 'first-deposit:' + (provider === 'nowpayments' ? '' : 'coinremitter:') + 'synthetic_invoice');
    assert.equal(firstDepositStatus(account).eligible, false);
    const next = {...f.order, id: 'next', creditedAt: undefined, cents: 2000};
    f.game.state.paymentOrders[next.id] = next;
    fulfillPurchasedDiamonds(f.game, next, {provider, paymentId: 'second_invoice', now: 1800000001000});
    assert.equal(next.bonusCents, 0); assert.equal(account.commerce.balanceCents, 3500);
  }
});

test('TCN, provider substitution, stale aliases, deleted accounts and conflicting replay cannot grant', () => {
  for (const kind of ['tcn', 'provider', 'stale', 'deleted', 'missing', 'deleting', 'identity', 'clock', 'conflict', 'unsupported']) {
    const f = fixture(); const input = {provider: 'coinremitter', paymentId: 'synthetic_invoice', now: 1800000000000};
    if (kind === 'tcn') f.order.mode = 'tcn';
    if (kind === 'provider') f.order.provider = 'nowpayments';
    if (kind === 'stale') f.game.state.paymentOrders[f.order.id] = {...f.order};
    if (kind === 'deleted') f.game.state.players.synthetic.deleted = true;
    if (kind === 'missing') delete f.game.state.players.synthetic;
    if (kind === 'deleting') f.game.state.accountLifecycle = {synthetic: {pending: true}};
    if (kind === 'identity') input.paymentId = null;
    if (kind === 'clock') input.now = NaN;
    if (kind === 'conflict') {f.grant(); input.paymentId = 'other';}
    if (kind === 'unsupported') input.provider = 'untrusted';
    const before = JSON.stringify(f.game.state);
    assert.throws(() => fulfillPurchasedDiamonds(f.game, f.order, input));
    assert.equal(JSON.stringify(f.game.state), before);
  }
  const legacy = fixture('nowpayments'); delete legacy.order.provider; legacy.grant();
  assert.equal(legacy.order.status, 'credited');
});

test('PG17 shared paid grant rolls back wallet/bonus/marker/order together and survives reopen',
  {skip: process.env.COINREMITTER_ISOLATED !== '1'}, async () => {
    const options = {databaseURL: process.env.COINREMITTER_TEST_DATABASE_URL,
      world: 'coinremitter-test-' + crypto.randomUUID().replaceAll('-', '')};
    const store = await new PostgresStore(options).open(); let reopened;
    try {
      const f = fixture('coinremitter', store); await f.runtime.run(() => {}, {reason: 'test.initialize'});
      const query = store.writer.query.bind(store.writer); let fail = true;
      store.writer.query = async (sql, ...args) => {if (sql === 'COMMIT' && fail) {fail = false; throw Error('synthetic failure');} return query(sql, ...args);};
      await assert.rejects(f.runtime.run(f.grant, {reason: 'payment.coinremitter.purchase'}));
      store.writer.query = query;
      assert.equal(f.game.state.paymentOrders[f.order.id].creditedAt, undefined);
      await f.runtime.run(game => fulfillPurchasedDiamonds(game, game.state.paymentOrders[f.order.id],
        {provider: 'coinremitter', paymentId: 'synthetic_invoice', now: 1800000000000}), {reason: 'payment.coinremitter.purchase'});
      await store.close(); reopened = await new PostgresStore(options).open();
      const state = await reopened.load();
      assert.equal(state.players.synthetic.commerce.balanceCents, 1500);
      const before = JSON.stringify(state.players.synthetic.commerce);
      fulfillPurchasedDiamonds({state}, state.paymentOrders[f.order.id],
        {provider: 'coinremitter', paymentId: 'synthetic_invoice', now: 1800000002000});
      assert.equal(JSON.stringify(state.players.synthetic.commerce), before);
      const balances = await reopened.pool.query("SELECT currency,balance::text FROM wallets WHERE world_id=$1 AND character_id='synthetic'", [options.world]);
      assert.ok(balances.rows.some(row => row.currency === 'bonus_diamonds' && Number(row.balance) === 500));
      assert.ok(balances.rows.some(row => row.currency === 'diamonds' && Number(row.balance) === 1000));
    } finally {await reopened?.close(); if (store.writer) await store.close();}
  });
