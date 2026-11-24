// Explicit mock-only invoice server. Never selected by a network/provider error.
export function walletProfileMock(config, observer, now = Date.now) {
  const invoices = new Map();
  return {
    async wallet() {return {wallet_id: config.wallet, coin_symbol: 'TCN', blockchain_network_name: config.network};},
    async create(fields) {
      const id = 'wallet_mock_' + (invoices.size + 1), createdAt = now();
      const data = {id, invoice_id: id, wallet_id: config.wallet, coin_symbol: 'TCN',
        url: 'https://invoice.coinremitter.com/view/' + id, fiat_currency: 'USD',
        usd_amount: fields.amount, total_amount: {USD: fields.amount, TCN: fields.amount},
        paid_amount: {USD: '0.00', TCN: '0.00000000'}, payment_history: [],
        status: 'Pending', status_code: 0, custom_data1: fields.custom_data1, custom_data2: fields.custom_data2,
        invoice_timestamp: String(createdAt), expire_on_timestamp: String(createdAt + 1800000)};
      invoices.set(id, data); observer({operation: 'mock_wallet_create', mocked: true});
      return structuredClone(data);
    },
    async get(id) {
      const data = structuredClone(invoices.get(id));
      if (!data) throw Error('Unknown mock invoice');
      data.status = 'Paid'; data.status_code = 1;
      data.paid_amount = {USD: data.usd_amount, TCN: data.total_amount.TCN};
      data.payment_history = [{txid: 'wallet_mock_transaction', amount: data.total_amount.TCN,
        confirmation: '2', required_confirmations: '1'}];
      return data;
    }
  };
}
