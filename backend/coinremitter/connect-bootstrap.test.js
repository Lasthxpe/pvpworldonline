import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './testing.fixture.mjs';
import {mockAdapter} from '../../scripts/coinremitter-mock.mjs';
import {connectOneDollar, connectObservation} from '../../scripts/coinremitter-connect-bootstrap.mjs';

function setup() {
  const f = fixture({config: {merchant: null, testFulfillment: false}});
  f.game.join('tcn-synthetic', 'TCN Synthetic');
  return {...f, adapter: mockAdapter(() => {})};
}

test('two-dollar observation pins requested price, retains single-create guard and refuses returned one-dollar price', async () => {
  const f = setup(); f.adapter = mockAdapter(() => {}, {observedShape: true});
  const result = await connectObservation(f.runtime, f.cfg, f.adapter, 200);
  assert.equal(result.readOnlyProof.cents, 200);
  assert.equal(f.saved(result.order.id).cents, 200);
  assert.equal(f.saved(result.order.id).observation.money.usd, '2.00');
  assert.equal(f.game.state.players['tcn-synthetic'].commerce.balanceCents, 0);
  await assert.rejects(connectObservation(f.runtime, f.cfg, f.adapter, 200), /recovery_required/);
  const wrong = setup(); const get = wrong.adapter.get;
  wrong.adapter.get = async id => ({...await get(id), merchant_id: null, usd_amount: '1.00'});
  await assert.rejects(connectObservation(wrong.runtime, wrong.cfg, wrong.adapter, 200), /price_mismatch/);
  await assert.rejects(connectObservation(setup().runtime, f.cfg, f.adapter, 300), /observation_amount/);
});

test('connect discovers merchant using authenticated GET of exactly one $1 invoice and never grants', async () => {
  const f = setup(), create = f.adapter.create; let creates = 0;
  f.adapter.create = async fields => {creates++; assert.equal(fields.amount, '1.00'); assert.equal(fields.expiry_time_in_minutes, '1440'); return create(fields);};
  const result = await connectOneDollar(f.runtime, f.cfg, f.adapter);
  assert.equal(result.config.merchant, 'merchant_synthetic'); assert.equal(result.config.testFulfillment, false);
  assert.equal(f.saved(result.order.id).discovery.state, 'merchant_verified_by_get');
  assert.equal(f.game.state.players['tcn-synthetic'].commerce.balanceCents, 0);
  await assert.rejects(connectOneDollar(f.runtime, f.cfg, f.adapter), /recovery_required/);
  assert.equal(creates, 1);
});

test('authorized observation callback URL is passed on the single create without changing price or credit mode', async () => {
  const f = setup(), create = f.adapter.create;
  const notifyURL = 'https://synthetic-only.trycloudflare.com/ipn'; let calls = 0;
  f.adapter.create = async fields => {
    calls++; assert.equal(fields.notify_url, notifyURL); assert.equal(fields.amount, '1.00');
    return create(fields);
  };
  await connectOneDollar(f.runtime, {...f.cfg, notifyURL}, f.adapter);
  assert.equal(calls, 1); assert.equal(f.game.state.players['tcn-synthetic'].commerce.balanceCents, 0);
});

test('real TCN shape without merchant or top-level amount remains a bound non-crediting observation', async () => {
  for (const merchant of [null, undefined]) {
    const f = setup(), get = f.adapter.get;
    f.adapter.get = async id => {const data = await get(id); delete data.amount; data.merchant_id = merchant; return data;};
    const result = await connectOneDollar(f.runtime, f.cfg, f.adapter);
    assert.equal(result.merchantVerified, false); assert.ok(result.readOnlyProof);
    assert.equal(f.saved(result.order.id).observation.money.due, '10.000000000000000001');
    assert.equal(f.saved(result.order.id).status, 'observation');
    assert.equal(f.game.state.players['tcn-synthetic'].commerce.balanceCents, 0);
    await assert.rejects(connectOneDollar(f.runtime, f.cfg, f.adapter), /recovery_required/);
  }
});

test('connect refuses wrong merchant/price/wallet and retains uncertainty without retrying create', async () => {
  for (const patch of [{merchant_id: 'wrong'}, {wallet_id: 'wrong'}, {usd_amount: '2.00'}, {invoice_id: 'wrong'}]) {
    const f = setup(), get = f.adapter.get;
    f.adapter.get = async invoice => ({...await get(invoice), ...patch});
    await assert.rejects(connectOneDollar(f.runtime, f.cfg, f.adapter));
    const order = Object.values(f.game.state.paymentOrders).find(row => row.recordType === 'coinremitterOrder');
    assert.equal(order.status, 'creation_unknown');
    assert.equal(f.game.state.players['tcn-synthetic'].commerce.balanceCents, 0);
  }
  const f = setup();
  await assert.rejects(connectOneDollar(f.runtime, {...f.cfg, testFulfillment: true}, f.adapter), /observation_only/);
});
