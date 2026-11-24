import {identifier, decimal, compare, sum, dollars, digest, checkoutURL, requireValue} from './values.js';

const states = ['Pending', 'Paid', 'Under Paid', 'Over Paid', 'Expired', 'Cancelled'];

export function walletIdentity(data, config) {
  requireValue(data.wallet_id === config.wallet, 'wallet_mismatch');
  requireValue(data.coin_symbol === 'TCN', 'not_test_coin');
  requireValue(data.blockchain_network_name === config.network, 'network_mismatch');
  requireValue(!data.contract_address, 'contract_mismatch');
  return digest([data.wallet_id, data.coin_symbol, data.blockchain_network_name]);
}

function historyItem(row, minimumConfirmations) {
  const txid = identifier(row.txid);
  decimal(row.amount);
  requireValue(/^\d{1,8}$/.test(String(row.confirmation)), 'confirmations');
  requireValue(/^[1-9]\d{0,7}$/.test(String(row.required_confirmations)), 'confirmations');
  return {txid, amount: row.amount, confirmed: BigInt(row.confirmation) >= BigInt(row.required_confirmations) &&
    BigInt(row.confirmation) >= BigInt(minimumConfirmations)};
}

function paymentHistory(rows, minimumConfirmations) {
  requireValue(Array.isArray(rows), 'history');
  requireValue(rows.length <= 512, 'history_budget');
  const result = rows.map(row => historyItem(row, minimumConfirmations));
  requireValue(new Set(result.map(row => row.txid)).size === result.length, 'duplicate_transaction');
  return result;
}

function identities(data, order, config) {
  // Configuration normally enforces these. Keep direct/test callers and legacy
  // persisted nulls from accidentally satisfying three equal missing values.
  identifier(data.merchant_id); identifier(order.merchant); identifier(config.merchant);
  requireValue(data.merchant_id === order.merchant && data.merchant_id === config.merchant, 'merchant_mismatch');
  requireValue(data.wallet_id === order.wallet && data.wallet_id === config.wallet, 'wallet_mismatch');
  requireValue(data.coin_symbol === 'TCN', 'not_test_coin');
  requireValue(data.custom_data1 === order.reference, 'order_mismatch');
  requireValue(data.custom_data2 === order.priceReference, 'price_reference');
  if (order.invoice) requireValue(data.invoice_id === order.invoice, 'invoice_mismatch');
  if (order.providerId) requireValue(data.id === order.providerId, 'invoice_mismatch');
  if (data.blockchain_network_name !== undefined) {
    requireValue(data.blockchain_network_name === config.network, 'network_mismatch');
  }
  requireValue(!data.contract_address, 'contract_mismatch');
}

function amounts(data, walletScoped, asset) {
  const result = {
    usd: data.usd_amount, totalUSD: data.total_amount?.USD,
    due: walletScoped && data.amount === undefined ? data.total_amount?.[asset] : data.amount,
    [asset === 'TCN' ? 'totalTCN' : 'totalCrypto']: data.total_amount?.[asset], paid: data.paid_amount?.[asset],
    paidUSD: data.paid_amount?.USD
  };
  Object.values(result).forEach(decimal);
  requireValue(compare(result.due, '0') > 0, 'due');
  return result;
}

function observation(data, order, history, money) {
  const issues = [];
  if (data.fiat_currency !== 'USD') issues.push('fiat_currency');
  if (compare(money.usd, dollars(order.cents)) !== 0) issues.push('requested_usd');
  if (compare(money.totalUSD, money.usd) !== 0) issues.push('usd_rounding_unqualified');
  if (compare(money.due, money.totalCrypto ?? money.totalTCN) !== 0) issues.push('crypto_due_inconsistent');
  if (order.originalDue && compare(money.due, order.originalDue) !== 0) issues.push('due_changed');
  if (compare(sum(history.map(row => row.amount)), money.paid) !== 0) issues.push('history_incomplete');
  return issues;
}

export function invoiceBinding(data, order, config) {
  identities(data, order, config);
  const providerId = identifier(data.id), invoice = identifier(data.invoice_id), url = checkoutURL(data.url);
  return {providerId, invoice, url};
}

export function parseInvoice(data, order, config) {
  const binding = invoiceBinding(data, order, config);
  return invoiceFacts(data, order, binding);
}

export function invoiceFacts(data, order, binding, {walletScoped = false, asset = 'TCN', minimumConfirmations = 1} = {}) {
  requireValue(Number.isSafeInteger(minimumConfirmations) && minimumConfirmations >= 1 && minimumConfirmations <= 1000000, 'confirmation_policy');
  const code = String(data.status_code);
  requireValue(/^[0-5]$/.test(code), 'status');
  requireValue(data.status === states[Number(code)], 'status_contradiction');
  const absentTimestamp = walletScoped && data.last_updated_date_timestamp === undefined;
  requireValue(absentTimestamp || /^\d{13}$/.test(String(data.last_updated_date_timestamp)), 'timestamp');
  const history = paymentHistory(data.payment_history, minimumConfirmations), money = amounts(data, walletScoped, asset);
  const issues = observation(data, order, history, money);
  const confirmed = sum(history.filter(row => row.confirmed).map(row => row.amount));
  if (data.status !== 'Paid') issues.push('non_exact_paid_status');
  if (compare(money.paid, money.due) !== 0) issues.push('non_exact_paid_amount');
  if (compare(confirmed, money.due) < 0) issues.push('unconfirmed');
  return {...binding, status: data.status, code, money, confirmed,
    providerAt: absentTimestamp ? null : Number(data.last_updated_date_timestamp), issues,
    history: history.map(row => ({transaction: digest(row.txid), amount: row.amount, confirmed: row.confirmed}))};
}

// Only these fields enter shareable experiment artifacts. Provider IDs, URLs,
// addresses, personal fields and opaque custom references never leave the lab.
export function evidence(parsed) {
  return {status: parsed.status, code: parsed.code, money: parsed.money, confirmed: parsed.confirmed,
    providerAt: parsed.providerAt, issues: parsed.issues, history: parsed.history};
}
