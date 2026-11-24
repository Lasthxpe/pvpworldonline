import {randomUUID} from 'node:crypto';
import {compare, decimal, digest, dollars, identifier, requireValue} from '../backend/coinremitter/values.js';
import {verifyWallet, liveNetworks} from '../backend/coinremitter/multi-asset.js';

export function roundedCents(value) {
  const {n, scale} = decimal(value);
  if (scale <= 2) return String(n * 10n ** BigInt(2 - scale));
  const divisor = 10n ** BigInt(scale - 2);
  return String((n + divisor / 2n) / divisor);
}

function binding(data, record, policy) {
  identifier(record.reference);identifier(record.priceReference);
  requireValue(data.wallet_id === policy.wallet && data.coin_symbol === policy.asset, 'wallet_mismatch');
  requireValue(data.custom_data1 === record.reference && data.custom_data2 === record.priceReference, 'order_mismatch');
  if (data.blockchain_network_name !== undefined) requireValue(data.blockchain_network_name === policy.network, 'network_mismatch');
  if (policy.asset === 'BNB' && data.chain_id !== undefined) requireValue(String(data.chain_id) === '56', 'chain_mismatch');
  requireValue(!data.contract_address, 'contract_mismatch');
  const result = {providerId: identifier(data.id), invoice: identifier(data.invoice_id)};
  if (record.invoice) requireValue(record.invoice === result.invoice && record.providerId === result.providerId, 'invoice_mismatch');
  return result;
}

function view(data, record, minimumDeposit) {
  const asset = record.coin, total = data.total_amount?.[asset];
  for (const value of [data.usd_amount, data.total_amount?.USD, total, data.paid_amount?.[asset]]) decimal(value);
  requireValue(compare(total, '0') > 0, 'due');
  const providerUSD = data.usd_amount, totalUSD = data.total_amount.USD;
  const expiry = /^\d{13}$/.test(String(data.expire_on_timestamp)) ? Number(data.expire_on_timestamp) : null;
  const knownStatuses = ['Pending','Paid','Under Paid','Over Paid','Expired','Cancelled'];
  return {coin: asset, invoiceHash: digest([record.providerId, record.invoice]), walletHash: record.walletHash,
    status: knownStatuses.includes(data.status) ? data.status : 'unknown', requestedUSD: dollars(record.cents),
    providerUSD, totalUSD, totalCrypto: total, receivedCrypto: data.paid_amount[asset], minimumDeposit,
    priceMatches: compare(providerUSD, dollars(record.cents)) === 0,
    usdTotalsExactlyEqual: compare(totalUSD, providerUSD) === 0,
    usdTotalsRoundToRequested: roundedCents(totalUSD) === String(record.cents),
    meetsDepositMinimum: compare(total, minimumDeposit) >= 0,
    topLevelAmountPresent: data.amount !== undefined, merchantPresent: data.merchant_id !== undefined,
    updateTimestampPresent: data.last_updated_date_timestamp !== undefined,
    expiryWithinRequestedWindow: expiry > record.createdAt && expiry <= record.createdAt + 32 * 60000,
    payableLinkShown: false, creditsEnabled: false, feesQualified: false, fulfillmentQualified: false};
}

// Exactly one durable intent per coin. No game/DB/fulfillment imports, callbacks,
// payment URLs, funds movement, withdrawal API or automatic Create retry.
export async function observeUnpaidInvoice({coin, walletId, walletHash, adapter, storage, now = Date.now}) {
  requireValue(Object.hasOwn(liveNetworks, coin), 'asset');
  const wallet = await adapter.wallet();
  const policy = {asset: coin, wallet: walletId, network: liveNetworks[coin],
    minimumConfirmations: 1, minimumDeposit: wallet.minimum_deposit_amount};
  verifyWallet(wallet, policy); requireValue(digest(walletId) === walletHash, 'wallet_mismatch');
  let record = await storage.read();
  if (!record) {
    const id = randomUUID();
    record = {version: 1, scope: 'unpaid_mainnet_schema', id, coin, walletHash, cents: 1000,
      createdAt: now(), state: 'intent', reference: digest(id).slice(0,30), priceReference: digest([id,1000]).slice(0,30)};
    await storage.reserve(record); // Exclusive durable reservation BEFORE Create.
    try {
      const created = await adapter.create({amount: '10.00', fiat_currency: 'USD', name: 'PvP unpaid schema check',
        custom_data1: record.reference, custom_data2: record.priceReference, expiry_time_in_minutes: '30'});
      Object.assign(record, binding(created, record, policy), {state: 'bound'});
      await storage.replace(record);
    } catch (error) {
      await storage.replace({...record, state: record.invoice ? 'bound' : 'creation_unknown'});
      throw error;
    }
  }
  requireValue(record.scope === 'unpaid_mainnet_schema' && record.coin === coin && record.walletHash === walletHash, 'observation_scope');
  requireValue(record.version === 1 && record.cents === 1000 && Number.isSafeInteger(record.createdAt), 'observation_scope');
  requireValue(record.state === 'bound' || record.state === 'observed', 'creation_uncertain');
  const data = await adapter.get(identifier(record.invoice));
  binding(data, record, policy);
  const result = view(data, record, policy.minimumDeposit);
  await storage.replace({...record, state: 'observed', result});
  return result;
}
