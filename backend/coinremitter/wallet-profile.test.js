import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {FileStore} from '../store.js';
import {CoinremitterExperiment} from './service.js';
import {walletFixture, walletPayload} from './wallet-profile.fixture.mjs';
import {fixture, payload} from './testing.fixture.mjs';
import {parseInvoice} from './invoice.js';
import {parseWalletInvoice, acceptWalletObservation, WALLET_PROFILE} from './wallet-profile.js';

test('wallet profile is explicit, versioned, isolated, and never fabricates merchant or provider time', async () => {
  const f = walletFixture(), order = await f.create(), saved = f.saved(order.id);
  assert.equal(saved.verificationProfile, WALLET_PROFILE);
  const parsed = parseWalletInvoice(walletPayload(saved), saved, f.cfg);
  assert.equal(parsed.providerAt, null); assert.equal(parsed.merchantVerified, false);
  assert.equal(parsed.identityScope, 'authenticated_wallet'); assert.equal(parsed.money.due, parsed.money.totalTCN);
  assert.throws(() => parseInvoice(walletPayload(saved), saved, f.cfg));
  assert.throws(() => new CoinremitterExperiment(f.runtime, {...f.cfg, compatibilityProfile: undefined}, f.adapter));
  const ordinary = fixture();
  assert.throws(() => new CoinremitterExperiment(ordinary.runtime, f.cfg, ordinary.adapter), /verification_profile/);
  assert.throws(() => new CoinremitterExperiment(f.runtime, {...f.cfg, environment: 'live'}, f.adapter));
});

test('two independent authenticated reads grant one synthetic receipt; callbacks and rapid repeats do not qualify', async () => {
  const f = walletFixture(), order = await f.create(), saved = f.saved(order.id);
  await f.service.notification({id: saved.providerId, invoice_id: saved.invoice, status: 'Paid'});
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  await f.service.check(order.id); await f.service.check(order.id);
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  f.advance(1000); await f.service.check(order.id); await f.service.check(order.id);
  assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 1000);
  assert.equal(f.game.state.players.synthetic.commerce.credits.length, 1);
  assert.equal(f.game.state.players.synthetic.commerce.firstRealDeposit, undefined);
});

test('wallet, invoice, network, custom references, merchant contradictions, nulls and price remain guarded', async () => {
  const f = walletFixture(), saved = f.saved((await f.create()).id), good = walletPayload(saved);
  for (const patch of [{wallet_id: 'wrong'}, {id: 'wrong'}, {invoice_id: 'wrong'}, {coin_symbol: 'BTC'},
    {blockchain_network_name: 'wrong'}, {contract_address: 'unexpected'}, {custom_data1: undefined},
    {custom_data2: 'wrong'}, {merchant_id: 'unqualified'}, {merchant_id: null}, {amount: null},
    {last_updated_date_timestamp: null}, {payment_history: undefined}]) {
    assert.throws(() => parseWalletInvoice({...good, ...patch}, saved, f.cfg));
  }
  for (const patch of [{amount: '9'}, {usd_amount: '9'}, {total_amount: {USD: '9', TCN: good.total_amount.TCN}}]) {
    assert.ok(parseWalletInvoice({...good, ...patch}, saved, f.cfg).issues.length);
  }
  const merchantCfg = {...f.cfg, merchant: 'known_merchant'}, merchantOrder = {...saved, merchant: 'known_merchant'};
  assert.equal(parseWalletInvoice({...good, merchant_id: 'known_merchant'}, merchantOrder, merchantCfg).merchantVerified, false);
});

test('missing, changed or late expiry never enables automatic delivery', async () => {
  for (const kind of ['missing', 'changed', 'late']) {
    const f = walletFixture(), order = await f.create();
    if (kind === 'late') f.advance(31 * 60000);
    f.adapter.get = async () => walletPayload(f.saved(order.id), 'Paid', {
      expire_on_timestamp: kind === 'missing' ? undefined : kind === 'changed' ? '1800001700000' : '1800001800000'});
    await f.service.check(order.id); f.advance(2000); await f.service.check(order.id);
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  }
});

test('history disappearance, amount changes, confirmation regressions and post-Paid statuses are durable review', async () => {
  for (const kind of ['removed', 'amount', 'confirmations', 'pending', 'overpaid', 'received']) {
    const f = walletFixture(), order = await f.create(); await f.service.check(order.id);
    f.adapter.get = async () => {
      const data = walletPayload(f.saved(order.id));
      if (kind === 'removed') data.payment_history = [];
      if (kind === 'amount') data.payment_history[0].amount = '9';
      if (kind === 'confirmations') data.payment_history[0].confirmation = '0';
      if (kind === 'pending') {data.status = 'Pending'; data.status_code = 0;}
      if (kind === 'overpaid') {data.status = 'Over Paid'; data.status_code = 3;}
      if (kind === 'received') data.paid_amount.TCN = '9';
      return data;
    };
    f.advance(2000); await f.service.check(order.id);
    assert.equal(f.saved(order.id).walletCheckpoint.status, 'Paid');
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
    assert.ok(Object.values(f.saved(order.id).reviews).some(row => row.code !== 'observation'));
  }
});

test('Expired/Cancelled then Paid, callback races, sequence mismatch and clock regression do not grant', async () => {
  for (const terminal of ['Expired', 'Cancelled']) {
    const f = walletFixture(), order = await f.create();
    f.adapter.get = async () => walletPayload(f.saved(order.id), terminal); await f.service.check(order.id);
    f.adapter.get = async () => walletPayload(f.saved(order.id)); f.advance(2000); await f.service.check(order.id);
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  }
  const f = walletFixture(), order = await f.create(), saved = f.saved(order.id);
  f.adapter.get = async () => {saved.generation++; return walletPayload(saved);};
  await f.service.check(order.id); assert.equal(saved.walletCheckpoint, undefined);
  const parsed = parseWalletInvoice(walletPayload(saved), saved, f.cfg);
  assert.throws(() => acceptWalletObservation(saved, parsed, {baseSequence: 7}, 1800000000000));
  saved.walletCheckpoint = {version: WALLET_PROFILE, sequence: 1, observedAt: 1800000001000};
  assert.equal(acceptWalletObservation(saved, parsed, {baseSequence: 1}, 1800000000000), 'verification_clock_regressed');
});

test('profile under/over/unconfirmed responses and deleted recipients remain non-crediting', async () => {
  for (const status of ['Pending', 'Under Paid', 'Over Paid', 'Expired', 'Cancelled']) {
    const f = walletFixture(), order = await f.create();
    f.adapter.get = async () => walletPayload(f.saved(order.id), status);
    await f.service.check(order.id); f.advance(2000); await f.service.check(order.id);
    assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  }
  const f = walletFixture(), order = await f.create();
  await f.service.check(order.id); f.advance(2000); f.game.state.players.synthetic.deleted = true;
  await assert.rejects(f.service.check(order.id)); assert.equal(f.game.state.players.synthetic.commerce.balanceCents, 0);
  const g = walletFixture(), other = await g.create();
  g.adapter.get = async () => {
    const data = walletPayload(g.saved(other.id)); data.payment_history[0].confirmation = '0'; return data;
  };
  await g.service.check(other.id); g.advance(2000); await g.service.check(other.id);
  assert.equal(g.game.state.players.synthetic.commerce.balanceCents, 0);
});

test('FileStore reload retains first verification and grants exactly once on second fresh check', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pvp-wallet-profile-'));
  const store = new FileStore(path.join(dir, 'synthetic.json'));
  store.world = 'coinremitter-test-' + 'a'.repeat(32);
  const f = walletFixture({store}), order = await f.create(); await f.service.check(order.id);
  const state = await store.load();
  const runtime = new Runtime(new Engine([], {nearest: point => ({point})}, state), store);
  const service = new CoinremitterExperiment(runtime, f.cfg,
    {...f.adapter, get: async () => walletPayload(state.paymentOrders[order.id])}, () => 1800000002000);
  await service.check(order.id); await service.check(order.id);
  assert.equal(state.players.synthetic.commerce.credits.length, 1);
});

test('profile fences legacy orders, corrupt checkpoints, verification bounds and disappearing provider timestamps', async () => {
  const ordinary = fixture(); await ordinary.create();
  ordinary.game.state.coinremitterCompatibilityProfile = WALLET_PROFILE;
  assert.throws(() => new CoinremitterExperiment(ordinary.runtime, {...ordinary.cfg, compatibilityProfile: WALLET_PROFILE}, ordinary.adapter));
  const f = walletFixture(), saved = f.saved((await f.create()).id);
  assert.throws(() => parseWalletInvoice(walletPayload(saved), {...saved, verificationProfile: undefined}, f.cfg));
  let parsed = parseWalletInvoice(walletPayload(saved), saved, f.cfg);
  assert.throws(() => acceptWalletObservation(saved, parsed, null, 1800000000000));
  assert.throws(() => acceptWalletObservation(saved, parsed, {baseSequence: 0}, NaN));
  saved.walletCheckpoint = {version: 'unknown', sequence: 0};
  assert.throws(() => acceptWalletObservation(saved, parsed, {baseSequence: 0}, 1800000000000));
  saved.walletCheckpoint = {version: WALLET_PROFILE, sequence: 1000000, observedAt: 1800000000000,
    providerAt: null, paid: parsed.money.paid, status: 'Paid', history: parsed.history};
  assert.throws(() => acceptWalletObservation(saved, parsed, {baseSequence: 1000000, generation: saved.generation}, 1800000000000), /verification_budget/);
  for (const kind of ['missing', 'older']) {
    const g = walletFixture(), order = await g.create();
    g.adapter.get = async () => ({...walletPayload(g.saved(order.id)), last_updated_date_timestamp: '1800000000000'});
    await g.service.check(order.id); g.advance(2000);
    g.adapter.get = async () => {
      const data = walletPayload(g.saved(order.id));
      if (kind === 'older') data.last_updated_date_timestamp = '1799999999999';
      return data;
    };
    await g.service.check(order.id);
    assert.equal(g.game.state.players.synthetic.commerce.balanceCents, 0);
    assert.equal(g.saved(order.id).walletCheckpoint.providerAt, 1800000000000);
  }
});
