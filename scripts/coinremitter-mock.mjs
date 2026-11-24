import {config, payload} from '../backend/coinremitter/testing.fixture.mjs';

// Used only by explicit --mock operator-workflow tests, never selected by a
// network error or by a missing real credential.
export const mockConfig = {...config, testFulfillment: false};
export function mockAdapter(observer, {observedShape = false} = {}) {
  const invoices = new Map(); let serial = 0;
  const invoice = (order, status = 'Paid') => {
    const data = payload(order, status);
    data.usd_amount = order.usd; data.total_amount.USD = order.usd; data.paid_amount.USD = order.usd;
    if (observedShape) {delete data.merchant_id; delete data.amount;}
    return data;
  };
  return {
    async wallet() {
      return {wallet_id: config.wallet, coin_symbol: 'TCN', blockchain_network_name: config.network};
    },
    async create(fields) {
      const order = {providerId: 'internal_' + ++serial, invoice: 'invoice_' + serial,
        reference: fields.custom_data1, priceReference: fields.custom_data2, usd: fields.amount};
      invoices.set(order.invoice, order);
      observer({operation: 'mock_create', requestedUSD: fields.amount, mocked: true});
      return invoice(order, 'Pending');
    },
    async get(id) { return invoice(invoices.get(id)); }
  };
}
