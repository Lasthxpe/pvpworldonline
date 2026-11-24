import {pathToFileURL} from 'node:url';
import {CoinremitterAdapter} from '../backend/coinremitter/adapter.js';
import {identifier, decimal, compare, digest, requireValue} from '../backend/coinremitter/values.js';

// Documented network names are deliberately exact: unexpected metadata requires
// review, never automatic aliasing or a test/mainnet fallback.
const networks = Object.freeze({BTC: 'Bitcoin Main Net', DOGE: 'Mainnet', LTC: 'Mainnet', BNB: 'Binance Smart Chain (BSC)'});
export async function liveWalletProbe(coin, env, options = {}) {
  requireValue(Object.hasOwn(networks, coin), 'live_probe_asset');
  const key = env.COINREMITTER_LIVE_PROBE_KEY, password = env.COINREMITTER_LIVE_PROBE_PASSWORD;
  for (const value of [key, password]) requireValue(typeof value === 'string' && value.length >= 8 && !/[\r\n]/.test(value), 'credentials');
  const adapter = new CoinremitterAdapter({key, password, enabled: true, settlement: false}, options);
  const data = await adapter.wallet(); // ONLY /wallet/balance; no invoice or withdrawal operations.
  requireValue(data.coin_symbol === coin, 'live_probe_asset');
  const walletId = identifier(data.wallet_id);
  requireValue(data.blockchain_network_name === networks[coin], 'live_probe_network');
  requireValue(!data.contract_address, 'live_probe_contract');
  if (coin === 'BNB') requireValue(String(data.chain_id) === '56', 'live_probe_chain');
  decimal(data.minimum_deposit_amount);
  requireValue(compare(data.minimum_deposit_amount, '0') > 0, 'live_probe_minimum');
  return {coin, walletId, walletHash: digest(walletId), network: networks[coin],
    chainId: coin === 'BNB' ? '56' : null, minimumDeposit: data.minimum_deposit_amount,
    readOnly: true, checkoutEnabled: false, settlementEnabled: false,
    payoutVerified: false, apiWithdrawalsVerified: false, feesVerified: false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    requireValue(process.versions.node.startsWith('24.'), 'node_version');
    process.stdout.write(JSON.stringify(await liveWalletProbe(process.argv[2], process.env)));
  } catch (error) {
    console.error('Read-only wallet qualification refused: ' +
      (error.code?.startsWith('coinremitter_') ? error.code : 'qualification_failed'));
    process.exitCode = 1;
  }
}
