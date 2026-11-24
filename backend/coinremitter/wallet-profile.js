import {identifier, compare, digest, checkoutURL, requireValue} from './values.js';
import {invoiceFacts} from './invoice.js';

export const WALLET_PROFILE = 'tcn-wallet-v1';
export const walletProfileEnabled = config => config.compatibilityProfile === WALLET_PROFILE;

export function profileFence(game, config) {
  const selected = config.compatibilityProfile;
  requireValue(selected === undefined || selected === WALLET_PROFILE, 'verification_profile');
  requireValue((game.state.coinremitterCompatibilityProfile ?? null) === (selected ?? null), 'verification_profile');
  if (selected) {
    requireValue(config.environment === 'tcn', 'not_test_environment');
    for (const order of Object.values(game.state.paymentOrders ?? {})) {
      if (order.recordType === 'coinremitterOrder') requireValue(order.verificationProfile === selected, 'verification_profile');
    }
  }
}

function merchantAttestation(data, order, config) {
  if (data.merchant_id === undefined) return;
  identifier(data.merchant_id); identifier(config.merchant); identifier(order.merchant);
  requireValue(data.merchant_id === config.merchant && data.merchant_id === order.merchant, 'merchant_mismatch');
}

// Wallet-scoped authentication is explicit, not a fabricated merchant identity.
// Callers must obtain data via the fixed authenticated adapter, never a callback.
export function walletInvoiceBinding(data, order, config) {
  requireValue(walletProfileEnabled(config) && config.environment === 'tcn', 'verification_profile');
  requireValue(order.verificationProfile === WALLET_PROFILE, 'verification_profile');
  return boundWalletInvoice(data, order, config, 'TCN');
}

// Shared binding only; each caller owns its profile/environment qualification.
export function boundWalletInvoice(data, order, config, asset) {
  identifier(config.wallet); identifier(order.wallet); identifier(data.wallet_id);
  requireValue(data.wallet_id === config.wallet && data.wallet_id === order.wallet, 'wallet_mismatch');
  requireValue(order.network === config.network && data.coin_symbol === asset, 'network_mismatch');
  if (data.blockchain_network_name !== undefined) requireValue(data.blockchain_network_name === config.network, 'network_mismatch');
  requireValue(!data.contract_address, 'contract_mismatch');
  merchantAttestation(data, order, config);
  identifier(order.reference); identifier(order.priceReference);
  requireValue(data.custom_data1 === order.reference && data.custom_data2 === order.priceReference, 'order_mismatch');
  const providerId = identifier(data.id), invoice = identifier(data.invoice_id), url = checkoutURL(data.url);
  if (order.invoice) requireValue(invoice === order.invoice, 'invoice_mismatch');
  if (order.providerId) requireValue(providerId === order.providerId, 'invoice_mismatch');
  return {providerId, invoice, url};
}

export function parseWalletInvoice(data, order, config) {
  const parsed = invoiceFacts(data, order, walletInvoiceBinding(data, order, config), {walletScoped: true});
  const expiresAt = /^\d{13}$/.test(String(data.expire_on_timestamp)) ? Number(data.expire_on_timestamp) : null;
  if (!expiresAt || expiresAt <= order.createdAt || expiresAt > order.createdAt + 32 * 60000) {
    parsed.issues.push('expiry_unqualified');
  }
  if (order.compatibilityExpiresAt && expiresAt !== order.compatibilityExpiresAt) parsed.issues.push('expiry_changed');
  return {...parsed, expiresAt, identityScope: 'authenticated_wallet', merchantVerified: false};
}

function historyRegression(previous, parsed) {
  if (!previous) return null;
  const history = new Map(parsed.history.map(row => [row.transaction, row]));
  for (const old of previous.history) {
    const next = history.get(old.transaction);
    if (!next || compare(old.amount, next.amount) !== 0 || (old.confirmed && !next.confirmed)) return 'history_regressed';
  }
  return null;
}

function stateRegression(previous, parsed) {
  if (!previous) return null;
  if (compare(parsed.money.paid, previous.paid) < 0) return 'received_amount_regressed';
  if (previous.status === 'Paid' && parsed.status !== 'Paid') return 'post_paid_change';
  if (['Expired', 'Cancelled'].includes(previous.status) && parsed.status !== previous.status) return 'terminal_changed';
  return null;
}

function providerTimeRegression(previous, parsed) {
  if (!previous) return null;
  if (previous.providerAt !== null && parsed.providerAt === null) return 'provider_timestamp_disappeared';
  if (previous.providerAt !== null && parsed.providerAt < previous.providerAt) return 'provider_timestamp_regressed';
  return null;
}

function verificationProblem(previous, verification, now, createdAt, profileVersion) {
  requireValue(!previous || previous.version === profileVersion, 'verification_profile');
  requireValue(verification && verification.baseSequence === (previous?.sequence ?? 0), 'verification_sequence');
  requireValue(Number.isSafeInteger(now) && now >= createdAt, 'verification_clock');
  return previous && now < previous.observedAt ? 'verification_clock_regressed' : null;
}

function lateObservation(deliveredAt, parsed, now,allowLate,profileVersion) {
  if(allowLate){requireValue(profileVersion==='coinremitter-wallet-live-v1','late_profile');return null;}
  return !deliveredAt && (!parsed.expiresAt || now >= parsed.expiresAt) ? 'late_or_unqualified_expiry' : null;
}

function observationProblem(order, parsed, verification, now, profileVersion, deliveredAt,allowLate) {
  const previous = order.walletCheckpoint;
  return verificationProblem(previous, verification, now, order.createdAt, profileVersion) ??
    historyRegression(previous, parsed) ?? stateRegression(previous, parsed) ?? providerTimeRegression(previous, parsed) ??
    lateObservation(deliveredAt, parsed, now,allowLate,profileVersion) ?? (verification.generation !== order.generation ? 'notification_during_verification' : null);
}

// Mutates only the order, inside the existing authoritative transaction/journal.
// Local sequence/observedAt are never represented as provider timestamps.
export function acceptWalletObservation(order, parsed, verification, now,
  {profileVersion = WALLET_PROFILE, deliveredAt = order.testCreditedAt,allowLate=false} = {}) {
  const previous = order.walletCheckpoint;
  const issue = observationProblem(order, parsed, verification, now, profileVersion, deliveredAt,allowLate);
  if (issue) return issue;
  const sequence = (previous?.sequence ?? 0) + 1;
  requireValue(Number.isSafeInteger(sequence) && sequence <= 1000000, 'verification_budget');
  const fingerprint = digest({status: parsed.status, money: parsed.money,
    history: [...parsed.history].sort((a, b) => a.transaction.localeCompare(b.transaction)), expiresAt: parsed.expiresAt});
  const candidate = previous?.candidate;
  const confirmedTwice = candidate?.fingerprint === fingerprint && now >= candidate.firstObservedAt + 1000;
  let nextCandidate = null;
  if (!parsed.issues.length) {
    nextCandidate = candidate?.fingerprint === fingerprint ? candidate : {fingerprint, firstObservedAt: now};
    if (!confirmedTwice) parsed.issues.push('awaiting_independent_paid_recheck');
  }
  order.walletCheckpoint = {version: profileVersion, sequence, observedAt: now,
    providerAt: parsed.providerAt, status: parsed.status, paid: parsed.money.paid,
    history: parsed.history, candidate: nextCandidate};
  return null;
}
