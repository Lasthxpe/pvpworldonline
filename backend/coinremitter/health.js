import {requireValue} from './values.js';
import {reviewNeedsAttention} from './review-status.js';

// Aggregate operator diagnostics only: no account/invoice IDs, URLs or secrets.
// Called inside the existing FIFO read barrier; never calls the provider.
export function reconciliationHealth(state, config, now, {staleAfterMs = 300000} = {}) {
  requireValue(Number.isSafeInteger(now) && now >= 0, 'health_clock');
  requireValue(Number.isSafeInteger(staleAfterMs) && staleAfterMs >= 1000, 'health_threshold');
  const counts = {orders: 0, delivered: 0, awaitingVerification: 0, creationUncertain: 0,
    halted: 0, failing: 0, overdue: 0, reviewRequired: 0};
  let oldestUnverifiedMs = 0;
  for (const order of Object.values(state.paymentOrders ?? {})) {
    if (order.recordType !== 'coinremitterOrder') continue;
    counts.orders++;
    classify(order, counts);
    if (order.testCreditedAt) {counts.delivered++; continue;}
    counts.awaitingVerification++;
    const age = Math.max(0, now - (order.reconciliation?.lastSuccess ?? order.createdAt));
    requireValue(Number.isSafeInteger(age), 'health_record');
    oldestUnverifiedMs = Math.max(oldestUnverifiedMs, age);
    if (age >= staleAfterMs) classifyOverdue(order, counts);
  }
  return {scope: 'isolated_tcn', ...availability(config),
    ...counts, oldestUnverifiedMs, attentionRequired: needsAttention(counts)};
}

function availability(config) {
  return {checkoutEnabled: !!config.enabled && !!config.settlement && !config.emergency,
    settlementEnabled: !!config.settlement && !config.emergency, emergencyStop: !!config.emergency};
}

function classify(order, counts) {
  if (order.reconciliation?.halted) counts.halted++;
  if (order.reconciliation?.failures > 0) counts.failing++;
  if (Object.values(order.reviews ?? {}).some(row => reviewNeedsAttention(row, order))) counts.reviewRequired++;
}

function classifyOverdue(order, counts) {
  counts.overdue++;
  if (['creating', 'creation_unknown'].includes(order.status)) counts.creationUncertain++;
}

function needsAttention(counts) {
  return ['creationUncertain', 'halted', 'failing', 'overdue', 'reviewRequired'].some(name => counts[name] > 0);
}
