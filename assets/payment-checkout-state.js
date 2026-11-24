import {firstDepositBonus} from './first-deposit-rules.js';
import {usdText} from './payment-rules.js';
import {esc} from '../gear-display.js';

const coinAmount=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:10});
function matchingQuote(cents,coin,quote,provider){
  if(!quote)return false;
  return quote.coin===coin.id&&quote.cents===cents&&(quote.provider??'nowpayments')===provider;
}
function payLabel(busy,cents,matching,eligible){
  if(busy)return 'Создаём защищённый счёт…';
  if(!cents)return 'Введи сумму пополнения';
  if(!matching)return 'Проверяем сумму…';
  return eligible?'Перейти к оплате · $'+usdText(cents):'Сумма ниже минимума';
}
function quoteHTML(cents,coin,quote,matching){
  if(!cents)return 'Введи сумму от $0.01 до $100 000 · не больше двух знаков после запятой.';
  if(!matching)return 'Уточняем минимум и курс…';
  const header=`<span>Минимум для ${esc(coin.symbol)}</span><strong>$${usdText(quote.minimumCents)} <small>≈ ${coinAmount(quote.minCrypto)} ${esc(coin.symbol)}</small></strong>`;
  return header+(quote.eligible?`<p>К оплате примерно ${coinAmount(quote.estimatedCrypto)} ${esc(coin.symbol)}</p>`:'<p>Выбери другую валюту или увеличь сумму.</p>');
}
export function checkoutState({cents,coin,quote,provider,enabled,busy,bonusEligible}){
  const matching=matchingQuote(cents,coin,quote,provider),eligible=matching&&quote.eligible===true;
  return {payDisabled:busy||!enabled||!cents||!eligible,minimumHidden:!matching||eligible||busy,
    payText:payLabel(busy,cents,matching,eligible),quoteHTML:quoteHTML(cents,coin,quote,matching),
    ...depositPreview(cents,bonusEligible)};
}
function depositPreview(cents,eligible){
  const bonus=firstDepositBonus(cents,eligible);
  return {diamonds:cents?coinAmount((cents+bonus)/100):'—',
    breakdown:bonus?coinAmount(cents/100)+' 💎 + '+coinAmount(bonus/100)+' бонусных 💎':'Алмазы поступят на твой баланс'};
}
export function checkoutEvent(intent){return {product:intent?.product??null,placement:intent?.placement??'shop_catalog'};}
export function checkoutResult(order,requestId){return order.canRetryCreation===true?
 {requestId:'',message:'Счёт не был создан. Нажми кнопку оплаты, чтобы попробовать снова.'}:
 {requestId,message:'Счёт ещё проверяется. Посмотри историю перед новой оплатой.'};}
export function continuationLabel(intent,orders){
  if(!intent)return null;
  const credited=orders.some(o=>o.status==='credited'&&o.creditedAt>=intent.at);
  if(!credited)return null;
  return 'Алмазы зачислены · вернуться к '+(intent.kind==='gift'?'подарку':'товару');
}
