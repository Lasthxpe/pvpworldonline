import test from 'node:test';
import assert from 'node:assert/strict';
import {observationStatus, pollObservation} from '../../scripts/coinremitter-operator-state.mjs';

test('observation presentation is compact and rejects any credited observational account', () => {
  const account = {commerce: {balanceCents: 0}}, options = {requestedUSD: '1.00', webhook: false, callbackHints: 2};
  assert.equal(observationStatus({}, account, options).providerStatus, 'Awaiting verification');
  const order = {observation: {status: 'Paid', money: {usd: '1.00', due: '1', paid: '1'}, confirmed: '1'}};
  assert.equal(observationStatus(order, account, options).TCNConfirmed, '1');
  assert.equal(observationStatus(order, account, {...options, webhook: true}).untrustedWebhookHints, 2);
  assert.throws(() => observationStatus({...order, testCreditedAt: 1}, account, options));
  assert.throws(() => observationStatus(order, {commerce: {balanceCents: 1}}, options));
});

test('polling skips active work, records only safe error classes and stops on invariant failure', async () => {
  let calls = 0, shown = 0; const events = [];
  const options = {busy: () => true, check: async () => {calls++;}, show: () => {shown++;}, artifact: e => events.push(e)};
  await pollObservation(options); assert.equal(calls, 0);
  options.busy = () => false; await pollObservation(options); assert.equal(calls, 1); assert.equal(shown, 1);
  for (const code of ['coinremitter_provider_timeout', 'private-API-value', undefined, null]) {
    options.check = async () => {throw Object.assign(Error('private-body'), {code});};
    await pollObservation(options);
  }
  assert.equal(events[0].code, 'coinremitter_provider_timeout');
  assert.ok(events.slice(1).every(e => e.code === 'failed'));
  options.check = async () => {}; options.show = () => {throw Error('invariant');};
  await pollObservation(options); assert.equal(events.at(-1).code, 'failed');
});
