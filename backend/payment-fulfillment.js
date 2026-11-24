import {creditDiamonds} from '../economy-core.js';
import {firstDepositStatus, firstDepositBonus} from '../assets/first-deposit-rules.js';

// Trusted settlement boundary, called only inside the authoritative transaction
// AFTER provider-specific verification. No HTTP handler may call this directly.
export function fulfillPurchasedDiamonds(game, order, {provider, paymentId, now}) {
  validatePurchase(game, order, provider, paymentId, now);
  if (order.creditedAt) {
    if (order.paymentId !== paymentId) throw Error('Purchase already fulfilled by another payment');
    return {alreadyCredited: true, bonusCents: order.bonusCents};
  }
  const account = game.state.players[order.player];
  if (!account || account.deleted || game.state.accountLifecycle?.[order.player]) throw Error('Purchase account unavailable');
  const eligible = firstDepositStatus(account, Object.values(game.state.paymentOrders),game.paymentRecords?.paidPlayers.has(account.id)).eligible;
  const bonusCents = firstDepositBonus(order.cents, eligible);
  const receipt = provider + ':' + paymentId;
  // PG orders, invoice/payment bindings and currency ledger are the durable
  // receipt, committed atomically with this balance. Do not append a second,
  // unbounded copy to character JSON. Legacy inline receipts remain readable
  // and FileStore keeps its original, self-contained development export.
  const retainReceipt=!game.paymentRecords;
  creditDiamonds(account, order.cents, receipt, {source: provider === 'nowpayments' ? 'nowpayments' : 'payment',retainReceipt});
  if (bonusCents) creditDiamonds(account, bonusCents, bonusReceipt(provider, paymentId),
    {source: 'firstDepositBonus', nonWithdrawable: true,retainReceipt});
  if (eligible) account.commerce.firstRealDeposit = {orderId: order.id, paymentId, at: now, bonusCents};
  order.bonusCents = bonusCents; order.paymentId = paymentId; order.creditedAt = now; order.status = 'credited';
  return {alreadyCredited: false, bonusCents};
}

function validatePurchase(game, order, provider, paymentId, now) {
  validateOwnership(game, order, provider);
  if (typeof paymentId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(paymentId)) throw Error('Invalid purchase identity');
  if (!Number.isSafeInteger(now) || now <= 0) throw Error('Invalid purchase time');
}

function validateOwnership(game, order, provider) {
  if (!['nowpayments', 'coinremitter'].includes(provider)) throw Error('Unsupported purchase provider');
  const owner = order.provider ?? 'nowpayments';
  if (owner !== provider || order.mode !== 'live') throw Error('Purchase provider/environment mismatch');
  if (game.state.paymentOrders?.[order.id] !== order) throw Error('Stale purchase reference');
}

function bonusReceipt(provider, paymentId) {
  // Preserve historical NOWPayments receipt bytes; namespace the new provider.
  return 'first-deposit:' + (provider === 'nowpayments' ? '' : provider + ':') + paymentId;
}
