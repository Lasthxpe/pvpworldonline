import {firstDepositStatus} from '../../assets/first-deposit-rules.js';
import {dollars, decimal, compare, requireValue} from './values.js';
import {feeMinimumCents} from './fee-policy.js';
import {lateCodes} from './late-permission.js';
import {compareHistory} from '../payment-history-page.js';

const names={BTC:['Bitcoin','Bitcoin','#f7931a','₿'],DOGE:['Dogecoin','Dogecoin','#c6a54d','Ð'],
  LTC:['Litecoin','Litecoin','#6b99ec','Ł'],BNB:['BNB','BNB Smart Chain (BSC)','#f3ba2f','BNB']};
export function purchaseCoins(configs) {
  return Object.entries(configs).map(([asset,cfg])=>({id:asset.toLowerCase(),symbol:asset,name:names[asset][0],
    network:names[asset][1],color:names[asset][2],mark:names[asset][3],minimum:cfg.minimumDeposit,disabled:false}));
}
export function purchaseView(order) {
  const status=displayStatus(order);
  return {id:order.id,provider:'coinremitter',coin:order.asset.toLowerCase(),cents:order.cents,
    createdAt:order.createdAt,creditedAt:order.creditedAt??null,bonusCents:order.bonusCents??0,status,
    reviewRequired:status==='review',canRetryCreation:order.status==='creation_rejected'&&!order.invoice&&!order.providerId,url:status==='waiting'?order.url??null:null};
}
function displayStatus(order){
  const observed=order.observation?.status,issues=order.observation?.issues ?? [];
  const hard=Object.values(order.reviews).some(row=>lateCodes.includes(row.code)&&!order.creditedAt||row.code!=='observation'&&row.state!=='reviewed');
  return hard?'review':order.creditedAt?'credited':purchaseStatus(order.status,observed,issues);
}
function purchaseStatus(status,observed,issues) {
  if(status==='creation_rejected')return 'failed';
  if (['creating','creation_unknown'].includes(status)) return status;
  const states={Pending:'waiting',Paid:'confirming','Under Paid':'partially_paid','Over Paid':'review',Expired:'expired',Cancelled:'cancelled'};
  if (issues.some(code=>!['non_exact_paid_status','non_exact_paid_amount','unconfirmed','awaiting_independent_paid_recheck'].includes(code))) return 'review';
  return states[observed]??'waiting';
}
export function purchaseStatusView(game,player,configs,enabled) {
  return {enabled,provider:'coinremitter',providerName:'Coinremitter',mode:'live',
    firstDeposit:firstDepositStatus(game.state.players[player]??{id:player},Object.values(game.state.paymentOrders??{}),game.paymentRecords?.paidPlayers.has(player)),
    coins:purchaseCoins(configs),maxCents:10000000,packs:[10,20,50,100].map(usd=>({cents:usd*100,diamonds:usd})),
    orders:Object.values(game.state.paymentOrders??{}).filter(o=>o.provider==='coinremitter'&&o.player===player).map(purchaseView).sort(compareHistory).slice(0,20)};
}
export function quoteView(policy,cents,rows,fee) {
  requireValue(Array.isArray(rows)&&rows.length<=128,'rate_shape');
  const matches=rows.filter(row=>row.short_name===policy.asset);requireValue(matches.length===1,'rate_identity');
  const rate=matches[0].price;requireValue(compare(rate,'0')>0,'rate');
  const minimum=decimal(policy.minimumDeposit),unit=decimal(rate);
  const numerator=minimum.n*10n**BigInt(unit.scale)*100n,denominator=unit.n*10n**BigInt(minimum.scale);
  const depositFloor=(numerator+denominator-1n)/denominator,feeFloor=fee?feeMinimumCents(fee,rate):0n;
  const floor=depositFloor>feeFloor?depositFloor:feeFloor;requireValue(floor<=10000000n,'rate_limit');
  return {provider:'coinremitter',coin:policy.asset.toLowerCase(),cents,minCrypto:Number(rate)*Number(floor)/100,
    depositMinimum:policy.minimumDeposit,feeCapPercent:fee?.targetPercent??null,
    minimumCents:Number(floor),eligible:BigInt(cents)>=floor,estimatedCrypto:Number(rate)*Number(dollars(cents))};
}

export function checkoutError(code){
  const messages={coinremitter_checkout_disabled:'Приём платежей пока отключён.',
    coinremitter_active_invoice_limit:'У тебя уже есть неоплаченные счета. Проверь историю пополнений.',
    coinremitter_unresolved_capacity:'Сейчас много платежей на проверке. Попробуй позже.',
    coinremitter_provider_queue_full:'Сервис оплаты занят. Попробуй чуть позже.',
    coinremitter_provider_queue_timeout:'Не удалось получить свежие данные оплаты. Попробуй позже.',
    coinremitter_quote_waiters_full:'Сейчас много запросов курса. Попробуй позже.',
    coinremitter_payment_queue_full:'Сейчас много платежей. Проверь историю и попробуй позже.',
    coinremitter_payment_queue_timeout:'Проверка ещё занята. Проверь историю пополнений.',
    coinremitter_below_wallet_minimum:'Сумма ниже минимума этой валюты.',
    coinremitter_busy:'Сервис занят. Попробуй чуть позже.',coinremitter_backpressure:'Сервис занят. Попробуй чуть позже.',
    coinremitter_provider_throttled:'Сервис занят. Попробуй чуть позже.',
    coinremitter_request_reused:'Этот запрос уже использован. Проверь историю пополнений.',
    coinremitter_asset_unavailable:'Эта валюта временно недоступна.',coinremitter_checkout_rate:'Не создавай новые счета: проверь историю пополнений.'};
  return messages[code]??'Не удалось проверить платёж. Проверь историю пополнений перед новой оплатой или обратись в поддержку.';
}
