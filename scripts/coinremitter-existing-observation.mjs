import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {identifier, digest, compare, decimal, checkoutURL, requireValue, dollars} from '../backend/coinremitter/values.js';
import {sanitized} from '../backend/coinremitter/evidence.js';

export function dashboardInvoiceId(value) {
  requireValue(typeof value === 'string', 'identity');
  const entered = value.trim();
  // The dashboard's presentation prefix is not part of the API identifier.
  return identifier(entered.startsWith('#') ? entered.slice(1) : entered);
}

export function identityShape(data) {
  return Object.fromEntries(['id', 'invoice_id', 'merchant_id', 'wallet_id', 'merchant', 'merchantId',
    'amount', 'custom_data1', 'custom_data2', 'status_code', 'last_updated_date_timestamp', 'payment_history']
    .map(name => [name, {present: Object.hasOwn(data, name), type: data[name] === null ? 'null' : typeof data[name]}]));
}

export function qualificationShape(data) {
  const required = ['merchant_id', 'amount', 'custom_data1', 'custom_data2', 'status_code',
    'last_updated_date_timestamp', 'payment_history'];
  const missingFields = required.filter(name => data[name] === undefined || data[name] === null);
  return {scope: 'read_only_schema_not_settlement', missingFields,
    merchantIdentity: data.merchant_id === undefined || data.merchant_id === null ? 'missing' : 'present_not_independently_pinned',
    amountSource: data.amount !== undefined && data.amount !== null ? 'amount' : 'total_amount.TCN',
    fullStrictValidationPerformed: false, creditsEnabled: false};
}

// A read-only observation capability, NOT the settlement verifier. A missing
// merchant is reported as unverified; the strict grant path is never called.
export function existingInvoiceObservation(data, wallet, proof) {
  requireValue(data.wallet_id === wallet.walletId && data.coin_symbol === 'TCN', 'wallet_mismatch');
  requireValue(digest(data.wallet_id) === proof.walletHash, 'wallet_mismatch');
  requireValue(digest([data.id, data.invoice_id]) === proof.invoiceHash, 'invoice_mismatch');
  identifier(data.id); identifier(data.invoice_id);
  const cents = proof.cents ?? 100;
  requireValue(cents === 100 || cents === 200, 'observation_amount');
  requireValue(data.fiat_currency === 'USD' && compare(data.usd_amount, dollars(cents)) === 0, 'price_mismatch');
  const url = checkoutURL(data.url);
  const due = data.amount ?? data.total_amount?.TCN;
  decimal(due); requireValue(compare(due, '0') > 0, 'due');
  const merchantAvailable = typeof data.merchant_id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(data.merchant_id);
  return {url, observation: sanitized(data), schema: identityShape(data), qualification: qualificationShape(data), merchantAvailable, due,
    merchantVerified: false, creditsEnabled: false, realMoneyFulfillment: false};
}

export function observationView(result) {
  const data = result.observation;
  return {status: data.status, code: data.status_code,
    money: {usd: data.usd_amount, totalUSD: data.total_amount.USD, due: result.due,
      totalTCN: data.total_amount.TCN, paid: data.paid_amount.TCN, paidUSD: data.paid_amount.USD},
    confirmed: null, issues: ['merchant_identity_unqualified'], providerAt: data.last_updated_date_timestamp};
}

export class ExistingInvoiceReader {
  constructor(config, wallet, proof, options = {}) {
    this.adapter = options.adapter ?? new CoinremitterAdapter({...config, enabled: true, settlement: false}, options);
    this.wallet = wallet; this.proof = proof;
    this.shadow = options.shadow;
  }
  async read(invoice) {
    const data = await this.adapter.get(dashboardInvoiceId(invoice));
    const result = existingInvoiceObservation(data, this.wallet, this.proof);
    if (this.shadow) result.shadow = this.shadow.evaluate(data, this.wallet);
    return result;
  }
}
