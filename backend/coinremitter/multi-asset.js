import {identifier, requireValue, compare} from './values.js';
import {invoiceFacts} from './invoice.js';
import {boundWalletInvoice} from './wallet-profile.js';

export const LIVE_PROFILE = 'coinremitter-wallet-live-v1';
export const liveNetworks = Object.freeze({BTC: 'Bitcoin Main Net', DOGE: 'Mainnet', LTC: 'Mainnet', BNB: 'Binance Smart Chain (BSC)'});

function checkPolicy(policy) {
  requireValue(Object.hasOwn(liveNetworks, policy.asset), 'asset');
  identifier(policy.wallet);
  requireValue(policy.network === liveNetworks[policy.asset], 'network_policy');
  requireValue(Number.isSafeInteger(policy.minimumConfirmations) && policy.minimumConfirmations >= 1, 'confirmation_policy');
  requireValue(compare(policy.minimumDeposit, '0') > 0, 'minimum_policy');
}

export function verifyWallet(data, policy) {
  checkPolicy(policy);
  requireValue(data.wallet_id === policy.wallet && data.coin_symbol === policy.asset, 'wallet_mismatch');
  requireValue(data.blockchain_network_name === policy.network && !data.contract_address, 'network_mismatch');
  verifyChain(data, policy.asset);
}

function verifyChain(data, asset) {
  if (asset === 'BNB') requireValue(String(data.chain_id) === '56', 'chain_mismatch');
}

export function parseAssetInvoice(data, order, policy) {
  checkPolicy(policy);
  requireValue(order.provider === 'coinremitter' && order.verificationProfile === LIVE_PROFILE, 'verification_profile');
  requireValue(order.originalDue && compare(order.originalDue, '0') > 0, 'unqualified_original_due');
  requireValue(Number.isSafeInteger(order.compatibilityExpiresAt), 'unqualified_original_expiry');
  requireValue(order.asset === policy.asset && order.network === policy.network, 'asset');
  requireValue(Object.hasOwn(liveNetworks, order.asset), 'asset');
  requireValue(policy.network === liveNetworks[policy.asset], 'network_policy');
  if (data.chain_id !== undefined) verifyChain(data, order.asset);
  const binding = boundWalletInvoice(data, order, policy, order.asset);
  const parsed = invoiceFacts(data, order, binding, {walletScoped: true, asset: order.asset,
    minimumConfirmations: policy.minimumConfirmations});
  const expiry = Number(data.expire_on_timestamp);
  requireValue(/^\d{13}$/.test(String(data.expire_on_timestamp)), 'expiry');
  if (expiry <= order.createdAt || expiry > order.createdAt + 32 * 60000) parsed.issues.push('expiry_unqualified');
  if (expiry !== order.compatibilityExpiresAt) parsed.issues.push('expiry_changed');
  if (compare(parsed.money.due, policy.minimumDeposit) < 0) parsed.issues.push('below_wallet_minimum');
  return {...parsed, expiresAt: expiry, asset: order.asset, merchantVerified: false};
}
