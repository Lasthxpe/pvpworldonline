import {fixture, payload} from './testing.fixture.mjs';
import {WALLET_PROFILE} from './wallet-profile.js';

export function walletPayload(order, status = 'Paid', extra = {}) {
  const data = payload(order, status, {expire_on_timestamp: '1800001800000', ...extra});
  delete data.merchant_id; delete data.amount; delete data.last_updated_date_timestamp;
  return data;
}

export function walletFixture(options = {}) {
  const f = fixture({...options, config: {...options.config, merchant: null, compatibilityProfile: WALLET_PROFILE}});
  f.adapter.create = async fields => walletPayload({reference: fields.custom_data1,
    priceReference: fields.custom_data2}, 'Pending');
  f.adapter.get = async () => walletPayload(Object.values(f.game.state.paymentOrders).find(row => row.recordType === 'coinremitterOrder'));
  return f;
}
