import {pathToFileURL} from 'node:url';
import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {identifier, requireValue} from '../backend/coinremitter/values.js';

// Output is captured in the PRIVATE PowerShell process, never a report.
// Only wallet metadata is returned; no credentials or wallet balances.
export async function walletProbe(env, options = {}) {
  const key = env.COINREMITTER_TCN_API_KEY, password = env.COINREMITTER_TCN_API_PASSWORD;
  requireValue(typeof key === 'string' && key.length >= 8, 'credentials');
  requireValue(typeof password === 'string' && password.length >= 8, 'credentials');
  requireValue(!/[\r\n]/.test(key + password), 'credentials');
  const adapter = new CoinremitterAdapter({key, password, enabled: true, settlement: false,
    emergency: env.COINREMITTER_TCN_EMERGENCY_STOP === '1'}, options);
  const wallet = await adapter.wallet();
  requireValue(wallet.coin_symbol === 'TCN', 'not_test_coin');
  const walletId = identifier(wallet.wallet_id), network = wallet.blockchain_network_name;
  requireValue(typeof network === 'string' && network.length > 0 && network.length <= 100, 'network_configuration');
  requireValue(!wallet.contract_address, 'contract_mismatch');
  let merchant = wallet.merchant_id ? identifier(wallet.merchant_id) : null;
  const existingInvoice = env.COINREMITTER_TCN_DISCOVERY_INVOICE;
  if (existingInvoice) {
    const invoice = await adapter.get(identifier(existingInvoice));
    requireValue(invoice.wallet_id === walletId && invoice.coin_symbol === 'TCN', 'wallet_mismatch');
    const found = identifier(invoice.merchant_id);
    if (merchant) requireValue(merchant === found, 'merchant_mismatch');
    merchant = found;
  }
  return {walletId, network, merchant, coin: 'TCN', readOnly: true};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(JSON.stringify(await walletProbe(process.env))); }
  catch (error) {
    process.stderr.write('Private read-only lookup refused: ' +
      (error.code?.startsWith('coinremitter_') ? error.code : 'lookup_failed') + '\n');
    process.exitCode = 1;
  }
}
