import {identifier, requireValue} from './values.js';

function flag(env, name) {
  const value = env[name] ?? '0';
  requireValue(['0', '1'].includes(value), 'configuration');
  return value === '1';
}

function credentials(env) {
  const key = env.COINREMITTER_TCN_API_KEY;
  const password = env.COINREMITTER_TCN_API_PASSWORD;
  requireValue(typeof key === 'string' && key.length >= 8, 'credentials');
  requireValue(typeof password === 'string' && password.length >= 8, 'credentials');
  requireValue(!/[\r\n]/.test(key + password), 'credentials');
  return {key, password};
}

function callbackConfiguration(value) {
  if (!value) return;
  const callback = new URL(value);
  requireValue(callback.protocol === 'https:', 'callback_configuration');
  requireValue(!callback.username && !callback.password, 'callback_configuration');
  requireValue(!/(^|\.)pvpworld\.online$/i.test(callback.hostname), 'production_callback_forbidden');
}

export function configuration(env = process.env, {discoverMerchant = false} = {}) {
  const enabled = flag(env, 'COINREMITTER_TCN_ENABLED');
  const settlement = flag(env, 'COINREMITTER_TCN_SETTLEMENT');
  const emergency = flag(env, 'COINREMITTER_TCN_EMERGENCY_STOP');
  const testFulfillment = flag(env, 'COINREMITTER_TCN_TEST_FULFILLMENT');
  const result = {enabled, settlement, emergency, testFulfillment, environment: 'tcn'};
  if (!enabled && !settlement) return Object.freeze(result);
  Object.assign(result, credentials(env), {
    wallet: identifier(env.COINREMITTER_TCN_WALLET_ID),
    merchant: discoverMerchant ? null : identifier(env.COINREMITTER_TCN_MERCHANT_ID),
    network: env.COINREMITTER_TCN_NETWORK,
    fiatParameter: env.COINREMITTER_TCN_FIAT_PARAMETER ?? 'fiat_currency',
    notifyURL: env.COINREMITTER_TCN_NOTIFY_URL || ''
  });
  requireValue(typeof result.network === 'string' && result.network.length > 0, 'network_configuration');
  requireValue(result.network.length <= 100, 'network_configuration');
  requireValue(!discoverMerchant || !testFulfillment, 'discovery_must_be_observation_only');
  requireValue(['fiat_currency', 'currency'].includes(result.fiatParameter), 'fiat_configuration');
  callbackConfiguration(result.notifyURL);
  return Object.freeze(result);
}

export function assertExperiment(runtime) {
  const world = runtime.store.world;
  requireValue(/^coinremitter-test-[a-f0-9]{32}$/.test(world), 'isolated_world');
  requireValue(runtime.game.state.coinremitterExperiment === world, 'isolated_world');
}
