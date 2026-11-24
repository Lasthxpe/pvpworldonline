import {creditDiamonds} from '../../economy-core.js';
import {dollars, digest, requireValue} from './values.js';
import {evidence, parseInvoice} from './invoice.js';
import {WALLET_PROFILE, walletProfileEnabled, profileFence, parseWalletInvoice, acceptWalletObservation} from './wallet-profile.js';
import {reviewNeedsAttention} from './review-status.js';

export function orderIdentity(player, request) {
  requireValue(typeof player === 'string' && player.length <= 100, 'player');
  requireValue(typeof request === 'string' && /^[a-zA-Z0-9_-]{8,100}$/.test(request), 'request');
  return 'cr-order-' + digest([player, request]);
}

export function intent(game, player, cents, request, config, now) {
  profileFence(game, config);
  dollars(cents);
  const id = orderIdentity(player, request), orders = game.state.paymentOrders ??= {};
  const previous = orders[id];
  if (previous) {
    requireValue(previous.cents === cents && previous.player === player, 'request_reused');
    return {order: {...previous}, created: false};
  }
  requireValue(Object.keys(orders).length < 1000, 'order_budget', 429);
  const account = game.state.players[player];
  requireValue(account && !account.deleted && !game.state.accountLifecycle?.[player], 'account');
  const reference = digest(id).slice(0, 30), priceReference = digest([id, cents]).slice(0, 30);
  const order = {id, player, requestId: request, cents, provider: 'coinremitter', mode: 'tcn',
    recordType: 'coinremitterOrder', wallet: config.wallet, merchant: config.merchant,
    network: config.network, reference, priceReference, createdAt: now, status: 'creating',
    reconciliation: {failures: 0, nextAt: now}, reviews: {}, notifications: [], generation: 0};
  if (walletProfileEnabled(config)) order.verificationProfile = WALLET_PROFILE;
  orders[id] = order;
  return {order: {...order}, created: true};
}

function reserve(game, order, type, identity) {
  const id = 'cr-binding-' + digest([order.merchant, order.wallet, type, identity]);
  const existing = game.state.paymentOrders[id];
  requireValue(!existing || existing.orderId === order.id, 'invoice_already_bound');
  game.state.paymentOrders[id] = {id, recordType: 'coinremitterBinding', mode: order.mode, orderId: order.id};
}

export function bind(game, order, parsed) {
  requireValue(!order.invoice||order.invoice===parsed.invoice,'invoice_already_bound');
  requireValue(!order.providerId||order.providerId===parsed.providerId,'invoice_already_bound');
  reserve(game, order, 'provider', parsed.providerId);
  reserve(game, order, 'invoice', parsed.invoice);
  order.providerId = parsed.providerId; order.invoice = parsed.invoice;
  order.url = parsed.url;
}

export function review(order, code, facts, now) {
  const id = digest([code, facts]);
  if (order.reviews[id]) return;
  requireValue(Object.keys(order.reviews).length < 16, 'review_budget');
  order.reviews[id] = {code, facts, at: now};
}

function checkObservation(order, parsed, now) {
  const prior = order.observation;
  if (!prior) return true;
  if (parsed.providerAt < prior.providerAt) {
    review(order, 'stale_response', evidence(parsed), now); return false;
  }
  if (parsed.providerAt === prior.providerAt && digest(evidence(parsed)) !== digest(prior)) {
    review(order, 'conflicting_response', evidence(parsed), now); return false;
  }
  if (['Expired', 'Cancelled'].includes(prior.status) && parsed.status === 'Paid') {
    review(order, 'late_payment', evidence(parsed), now); return false;
  }
  return true;
}

function testGrant(game, order, parsed, config, context, now) {
  if (!config.testFulfillment || parsed.issues.length || order.testCreditedAt) return;
  requireValue(order.network === config.network, 'network_mismatch');
  const account = game.state.players[order.player];
  requireValue(account && !account.deleted && !game.state.accountLifecycle?.[order.player], 'account');
  const id = 'cr-tcn-' + digest([order.merchant, order.wallet, order.invoice]);
  // TCN grants only synthetic non-withdrawable test credits; never the real
  // first-purchase marker, bonus or live reporting mode.
  creditDiamonds(account, order.cents, id, {source: 'tcn-test', nonWithdrawable: true});
  order.testCreditedAt = now; order.status = 'test_credited';
  context.receipt = {player: order.player, id, signature: digest([order.id, order.cents]), result: {test: true}};
}

function verifiedObservation(order, data, config, context, now) {
  const compatible = walletProfileEnabled(config);
  const parsed = compatible ? parseWalletInvoice(data, order, config) : parseInvoice(data, order, config);
  if (compatible) {
    const code = acceptWalletObservation(order, parsed, context.walletVerification, now);
    if (code) {review(order, code, evidence(parsed), now); return null;}
  } else if (!checkObservation(order, parsed, now)) return null;
  return parsed;
}

export function observe(game, id, data, config, context, now) {
  profileFence(game, config);
  requireValue(config.environment === 'tcn', 'not_test_environment');
  requireValue(/^coinremitter-test-[a-f0-9]{32}$/.test(game.state.coinremitterExperiment), 'isolated_world');
  const order = game.state.paymentOrders[id];
  requireValue(order?.recordType === 'coinremitterOrder' && order.mode === 'tcn', 'order');
  const parsed = verifiedObservation(order, data, config, context, now);
  if (!parsed) return;
  bind(game, order, parsed);
  order.observation = evidence(parsed); order.checkedAt = now;
  if (!order.testCreditedAt) order.status = parsed.issues.length ? 'observation' : 'verified_test_payment';
  if (parsed.issues.length) review(order, 'observation', evidence(parsed), now);
  // An earlier review is deliberately not silently cleared by later data.
  if (Object.values(order.reviews).some(row => row.code !== 'observation' && row.state !== 'reviewed')) return;
  testGrant(game, order, parsed, config, context, now);
}

export function publicOrder(order) {
  return {id: order.id, cents: order.cents, provider: 'coinremitter', mode: 'tcn', status: order.status,
    url: order.testCreditedAt ? null : order.url ?? null,
    reviewRequired: Object.values(order.reviews).some(row => reviewNeedsAttention(row, order)), testCreditedAt: order.testCreditedAt ?? null};
}
