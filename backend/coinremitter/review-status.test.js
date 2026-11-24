import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewNeedsAttention} from './review-status.js';
import {walletFixture, walletPayload} from './wallet-profile.fixture.mjs';

test('delivered expected progress becomes historical without altering evidence or granting', async () => {
  const f = walletFixture(), order = await f.create();
  f.adapter.get = async () => walletPayload(f.saved(order.id), 'Pending');
  await f.service.check(order.id);
  f.adapter.get = async () => walletPayload(f.saved(order.id));
  await f.service.check(order.id); f.advance(1000); await f.service.check(order.id);
  const saved = f.saved(order.id), before = JSON.stringify(saved.reviews);
  assert.equal((await f.service.health()).reviewRequired, 0);
  assert.equal(f.service.status('synthetic')[0].reviewRequired, false);
  assert.equal(JSON.stringify(saved.reviews), before); assert.equal(f.game.state.players.synthetic.commerce.credits.length, 1);
});

test('financial, ambiguous and uncompleted review cases stay actionable', () => {
  const order = {testCreditedAt: 1, observation: {status: 'Paid', issues: []}};
  const progress = {code: 'observation', facts: {status: 'Pending', issues: ['non_exact_paid_status']}};
  assert.equal(reviewNeedsAttention(progress, order), false);
  assert.equal(reviewNeedsAttention({code: 'observation', facts: {status: 'Paid', issues: ['awaiting_independent_paid_recheck']}}, order), false);
  for (const facts of [undefined, {status: 'Pending', issues: []}, {status: 'Pending', issues: ['history_incomplete']},
    {status: 'Paid', issues: ['unconfirmed']}, {status: 'Under Paid', issues: ['non_exact_paid_status']},
    {status: 'Over Paid', issues: ['non_exact_paid_status']}, {status: 'Expired', issues: ['non_exact_paid_status']}])
    assert.equal(reviewNeedsAttention({code: 'observation', facts}, order), true);
  for (const code of ['refund', 'dispute', 'history_regressed', 'notification_during_verification', 'verification_failure'])
    assert.equal(reviewNeedsAttention({...progress, code}, order), true);
  assert.equal(reviewNeedsAttention(progress, {...order, testCreditedAt: undefined}), true);
  assert.equal(reviewNeedsAttention(progress, {...order, observation: undefined}), true);
  assert.equal(reviewNeedsAttention(progress, {...order, observation: {status: 'Paid'}}), true);
  assert.equal(reviewNeedsAttention(progress, {...order, observation: {status: 'Paid', issues: ['unconfirmed']}}), true);
  assert.equal(reviewNeedsAttention({...progress, state: 'reviewed'}, {}), false);
});
