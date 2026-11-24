import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {CoinremitterExperiment} from './service.js';

export const config = Object.freeze({environment: 'tcn', enabled: true, settlement: true,
  emergency: false, testFulfillment: true, wallet: 'wallet_synthetic', merchant: 'merchant_synthetic',
  network: 'Synthetic TCN network', key: 'synthetic-key', password: 'synthetic-password', notifyURL: ''});

export function payload(order, status = 'Paid', extra = {}) {
  const code = ['Pending', 'Paid', 'Under Paid', 'Over Paid', 'Expired', 'Cancelled'].indexOf(status);
  return {id: order.providerId ?? 'internal_1', invoice_id: order.invoice ?? 'invoice_1',
    url: 'https://invoice.coinremitter.com/view/' + (order.providerId ?? 'internal_1'),
    merchant_id: config.merchant, wallet_id: config.wallet, coin_symbol: 'TCN',
    custom_data1: order.reference, custom_data2: order.priceReference, fiat_currency: 'USD',
    usd_amount: '10.00', total_amount: {USD: '10.00', TCN: '10.000000000000000001'},
    amount: '10.000000000000000001', paid_amount: {USD: '10.00', TCN: '10.000000000000000001'},
    payment_history: [{txid: 'transaction_1', amount: '10.000000000000000001', confirmation: '3', required_confirmations: '3'}],
    status, status_code: code, last_updated_date_timestamp: '1800000000000', ...extra};
}

export function fixture(options = {}) {
  const world = 'coinremitter-test-' + crypto.randomUUID().replaceAll('-', '');
  const store = options.store ?? {world, commit: async () => {}};
  const game = new Engine([], {nearest: point => ({point})});
  game.state.coinremitterExperiment = store.world;
  if (options.config?.compatibilityProfile) game.state.coinremitterCompatibilityProfile = options.config.compatibilityProfile;
  game.join('synthetic', 'Synthetic');
  const runtime = new Runtime(game, store), cfg = {...config, ...options.config};
  let serial = 0, now = 1800000000000;
  const adapter = {
    wallet: async () => ({wallet_id: cfg.wallet, coin_symbol: 'TCN', blockchain_network_name: cfg.network}),
    create: async fields => payload({providerId: 'internal_' + ++serial, invoice: 'invoice_' + serial,
      reference: fields.custom_data1, priceReference: fields.custom_data2}, 'Pending'),
    get: async () => payload(Object.values(game.state.paymentOrders).find(order => order.recordType === 'coinremitterOrder'))
  };
  const service = new CoinremitterExperiment(runtime, cfg, adapter, () => now);
  return {game, runtime, store, cfg, adapter, service, advance: ms => { now += ms; },
    create: () => service.create('synthetic', 1000, 'synthetic-request'),
    saved: id => game.state.paymentOrders[id]};
}
