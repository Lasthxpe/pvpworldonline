import {digest} from './values.js';

function scalar(value) {
  if (typeof value === 'number') value = String(value);
  if (typeof value !== 'string') return null;
  if (value.length > 100) return '[omitted]';
  return /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value) ? value : '[unrecognized]';
}

function fields(data, names) {
  return Object.fromEntries(names.map(name => [name, scalar(data?.[name])]));
}

// Allowlist rather than recursive key-name redaction: unexpected provider
// fields cannot introduce credentials, addresses, names or custom references.
export function sanitized(data) {
  const result = fields(data, ['status_code', 'amount',
    'usd_amount', 'invoice_timestamp', 'expire_on_timestamp', 'last_updated_date_timestamp']);
  result.coin_symbol = data.coin_symbol === 'TCN' ? 'TCN' : '[other_asset]';
  result.fiat_currency = data.fiat_currency === 'USD' ? 'USD' : '[other_fiat]';
  const statuses = ['Pending', 'Paid', 'Under Paid', 'Over Paid', 'Expired', 'Cancelled'];
  result.status = statuses.includes(data.status) ? data.status : '[unknown]';
  result.total_amount = fields(data.total_amount ?? {}, ['USD', 'TCN']);
  result.paid_amount = fields(data.paid_amount ?? {}, ['USD', 'TCN']);
  result.conversion_rate = fields(data.conversion_rate ?? {}, ['USD_TCN', 'TCN_USD']);
  result.payment_history = [];
  if (Array.isArray(data.payment_history)) result.payment_history = data.payment_history.slice(0, 512)
    .map(row => ({...fields(row, ['amount', 'confirmation', 'required_confirmations']), transactionHash: digest(row?.txid ?? null)}));
  result.invoiceHash = digest([data.id, data.invoice_id]);
  result.walletHash = digest(data.wallet_id ?? null);
  return result;
}

export function emit(observer, event) {
  try { observer(event); } catch { /* Observation failure must not change money state. */ }
}
