import {requireValue, digest} from './values.js';
import {parseAssetInvoice, LIVE_PROFILE} from './multi-asset.js';
import {acceptWalletObservation} from './wallet-profile.js';
import {bind, review} from './domain.js';
import {evidence} from './invoice.js';
import {fulfillPurchasedDiamonds} from '../payment-fulfillment.js';
import {approvedLate,enforceFreshLateReads} from './late-permission.js';

// Trusted settlement boundary. Caller must run it in the authoritative
// transaction after authenticated provider retrieval and generation validation.
export function observeAssetPurchase(game, id, data, policy, context, now) {
  const order = game.state.paymentOrders?.[id];
  requireValue(order?.provider === 'coinremitter' && order.mode === 'live', 'order');
  requireValue(order.invoice && order.providerId, 'unbound_order');
  const parsed = parseAssetInvoice(data, order, policy);
  const allowLate=approvedLate(order,parsed,now);
  const problem = acceptWalletObservation(order, parsed, context.walletVerification, now,
    {profileVersion: LIVE_PROFILE, deliveredAt: order.creditedAt,allowLate});
  if (problem) {review(order, problem, evidence(parsed), now); return;}
  if(allowLate)enforceFreshLateReads(order,parsed);
  bind(game, order, parsed); order.observation = evidence(parsed); order.checkedAt = now;
  if (parsed.issues.length) {review(order, 'observation', evidence(parsed), now); return;}
  if (Object.values(order.reviews).some(row => row.code !== 'observation' && row.state !== 'reviewed')) return;
  if (order.creditedAt) return;
  const paymentId = digest([order.wallet, parsed.providerId, parsed.invoice]);
  fulfillPurchasedDiamonds(game, order, {provider: 'coinremitter', paymentId, now});
  if(allowLate)order.latePermission.usedAt=now;
  context.receipt = {player: order.player, id: 'cr-live-' + digest([order.wallet, parsed.invoice]),
    signature: digest([order.id, order.cents, order.asset]), result: {provider: 'coinremitter', credited: true}};
}
