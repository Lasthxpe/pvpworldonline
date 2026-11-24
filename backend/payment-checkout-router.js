import {publicOrder} from './payments.js';
import {purchaseView} from './coinremitter/purchase-public.js';
import {compareHistory,historyPosition,historyCursor} from './payment-history-page.js';
// Dispatch boundary only. No credentials, provider HTTP, grant or activation.
// Missing/disabled Coinremitter service cannot fall back to NOWPayments.
export class PaymentCheckoutRouter {
  constructor(legacy, coinremitter = null, defaultProvider = 'nowpayments',lockCheckout=false) {this.legacy = legacy; this.coinremitter = coinremitter;this.defaultProvider=defaultProvider;this.lockCheckout=lockCheckout;}
  service(provider) {
    if (provider === 'nowpayments') return this.legacy;
    if (provider === 'coinremitter' && this.coinremitter) return this.coinremitter;
    throw Object.assign(Error('Этот способ оплаты пока недоступен'), {status: 503});
  }
  create(player, cents, requestId, coin, provider = this.defaultProvider) {
    return this.checkoutService(provider).create(player, cents, requestId, coin);
  }
  checkoutService(provider){
    if(this.lockCheckout&&provider!==this.defaultProvider)throw Object.assign(Error('Этот способ оплаты пока недоступен'),{status:503});
    return this.service(provider);
  }
  quote(coin,cents,provider=this.defaultProvider){return this.checkoutService(provider).quote(coin,cents);}
  status(player){
    const active=this.service(this.defaultProvider).status(player);
    if(this.defaultProvider==='nowpayments')return active;
    const orders=[...active.orders,...this.legacy.status(player).orders].sort(compareHistory).slice(0,20);
    return {...active,orders};
  }
  async statusAsync(player){
    const service=this.service(this.defaultProvider),active=await (service.statusAsync?.(player)??service.status(player));
    if(this.defaultProvider==='nowpayments')return active;
    const legacy=await (this.legacy.statusAsync?.(player)??this.legacy.status(player));
    return {...active,orders:[...active.orders,...legacy.orders].sort(compareHistory).slice(0,20)};
  }
  async history(runtime,player,after){
    const page=await runtime.enqueue(async()=>{
      if(runtime.store.paymentRecords)return runtime.store.paymentRecords.historyPage(player,{after});
      const position=historyPosition(after),all=Object.values(runtime.game.state.paymentOrders??{}).filter(o=>o.player===player)
        .sort((a,b)=>b.createdAt-a.createdAt||a.id.localeCompare(b.id)).filter(o=>!position||o.createdAt<position[0]||o.createdAt===position[0]&&o.id>position[1]);
      const orders=all.slice(0,20);return {orders,next:all.length>20?historyCursor(orders.at(-1)):null};
    });
    return {...page,orders:page.orders.map(o=>o.provider==='coinremitter'?purchaseView(o):publicOrder(o))};
  }
  async statusPage(runtime,player){
    const page=await this.history(runtime,player),active=await this.statusAsync(player);
    // Attention rows may displace recent terminal rows in the compact status.
    // Include the entire chronological first page before issuing its cursor,
    // otherwise those displaced rows could become unreachable in the UI.
    const orders=[...new Map([...page.orders,...active.orders].map(order=>[order.id,order])).values()].sort(compareHistory);
    return {...active,orders,historyNext:page.next};
  }
  // Checks always dispatch using saved provider identity, never a client field.
  async check(runtime, orderId) {
    const provider = await runtime.enqueue(async() => {
      const order = runtime.game.state.paymentOrders?.[orderId]??await runtime.store?.paymentRecords?.read(orderId);
      if (!order) throw Object.assign(Error('Платёж не найден'), {status: 404});
      return order.provider ?? 'nowpayments';
    });
    return this.service(provider).check(orderId);
  }
}
