import {assertExperiment} from '../backend/coinremitter/config.js';
import {walletIdentity, invoiceBinding, parseInvoice} from '../backend/coinremitter/invoice.js';
import {intent, bind, review, publicOrder} from '../backend/coinremitter/domain.js';
import {identifier, requireValue, compare, digest, dollars} from '../backend/coinremitter/values.js';
import {sanitized} from '../backend/coinremitter/evidence.js';
import {existingInvoiceObservation, observationView} from './coinremitter-existing-observation.mjs';

async function holdMerchantObservation(runtime, config, saved, verified, invoice, providerId, now) {
  const proof = {invoiceHash: digest([providerId, invoice]), walletHash: digest(config.wallet), cents: saved.order.cents};
  const result = existingInvoiceObservation(verified, {walletId: config.wallet}, proof);
  await runtime.run(game => {
    const order = game.state.paymentOrders[saved.order.id];
    order.discovery.state = 'authenticated_get_observation_only';
    order.discovery.merchantVerified = false;
    bind(game, order, {invoice, providerId, url: result.url});
    order.originalDue = result.due; order.status = 'observation'; order.observation = observationView(result);
    review(order, 'merchant_identity_unqualified', {schema: result.schema}, now());
  }, {reason: 'payment.coinremitter.test.connect_observation'});
  return {config, order: publicOrder(runtime.game.state.paymentOrders[saved.order.id]),
    readOnlyProof: proof, merchantVerified: false};
}

// New wallets may have no prior invoice from which to read merchant_id.
// Use precisely the ONE authorized $1 invoice, then obtain and pin merchant_id
// from authenticated read-only Get Invoice. No extra discovery invoice/grant.
export async function connectOneDollar(runtime, config, adapter, now = Date.now) {
  return connectObservation(runtime, config, adapter, 100, now);
}

export async function connectObservation(runtime, config, adapter, cents = 100, now = Date.now) {
  assertExperiment(runtime);
  requireValue(cents === 100 || cents === 200, 'observation_amount');
  requireValue(!config.testFulfillment && config.environment === 'tcn', 'observation_only');
  walletIdentity(await adapter.wallet(), config);
  const saved = await runtime.run(game => intent(game, 'tcn-synthetic', cents,
    'connect-one-dollar', config, now()), {reason: 'payment.coinremitter.test.connect_intent'});
  requireValue(saved.created, 'recovery_required');
  try {
    const created = await adapter.create({amount: dollars(cents), fiat_currency: 'USD', name: 'PvP World Online TCN test',
      custom_data1: saved.order.reference, custom_data2: saved.order.priceReference,
      expiry_time_in_minutes: '1440', notify_url: config.notifyURL ?? ''});
    requireValue(created.wallet_id === config.wallet && created.coin_symbol === 'TCN', 'wallet_mismatch');
    const invoice = identifier(created.invoice_id), providerId = identifier(created.id);
    await runtime.run(game => {
      const order = game.state.paymentOrders[saved.order.id];
      order.discovery = {invoice, providerId, state: 'awaiting_authenticated_get'};
    }, {reason: 'payment.coinremitter.test.connect_mapping'});
    const verified = await adapter.get(invoice);
    requireValue(verified.invoice_id === invoice && verified.id === providerId, 'invoice_mismatch');
    if (verified.merchant_id === undefined || verified.merchant_id === null) {
      return await holdMerchantObservation(runtime, config, saved, verified, invoice, providerId, now);
    }
    const merchant = identifier(verified.merchant_id);
    if (created.merchant_id) requireValue(created.merchant_id === merchant, 'merchant_mismatch');
    const verifiedConfig = Object.freeze({...config, merchant, testFulfillment: false});
    const expected = {...saved.order, merchant, invoice, providerId};
    const binding = invoiceBinding(verified, expected, verifiedConfig);
    requireValue(verified.fiat_currency === 'USD' && compare(verified.usd_amount, dollars(cents)) === 0, 'price_mismatch');
    let parsed;
    try { parsed = parseInvoice(verified, expected, verifiedConfig); } catch { parsed = null; }
    await runtime.run(game => {
      const order = game.state.paymentOrders[saved.order.id];
      order.merchant = merchant; order.discovery.state = 'merchant_verified_by_get';
      bind(game, order, binding); order.status = 'waiting';
      if (parsed) order.originalDue = parsed.money.due;
      else {order.status = 'observation'; review(order, 'creation_schema_unqualified', sanitized(verified), now());}
    }, {reason: 'payment.coinremitter.test.connect_verified'});
    return {config: verifiedConfig, order: publicOrder(runtime.game.state.paymentOrders[saved.order.id])};
  } catch (error) {
    if (!runtime.failed && !runtime.store.failed) await runtime.run(game => {
      game.state.paymentOrders[saved.order.id].status = 'creation_unknown';
    }, {reason: 'payment.coinremitter.test.connect_uncertain'});
    throw error;
  }
}
