import {esc} from '../gear-display.js';
import {usdText} from './payment-rules.js';
const labels={cancelled:'Счёт отменён',review:'Нужна проверка платежа · обратись в поддержку',partially_refunded:'Частичный возврат',creating:'Создаём счёт',creation_unknown:'Счёт требует проверки — если ты оплатил, обратись в поддержку',waiting:'Ожидает оплаты',confirming:'Подтверждение сети',confirmed:'Платёж подтверждён',sending:'Обрабатывается',partially_paid:'Оплачено не полностью',finished:'Проверяем платёж',credited:'Алмазы зачислены',expired:'Счёт истёк',failed:'Платёж не прошёл',refunded:'Возвращён',review_underpaid:'Недостаточная сумма — нужна проверка',sandbox_finished:'Тест завершён · алмазы не начисляются',archived:'Не оплачен · архив'};
const amount=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
function orderCard(o){
 const archived=o.status==='archived',payable=o.url&&!['archived','credited','expired','failed','refunded','sandbox_finished','cancelled','review'].includes(o.status);
 return `<article class="crypto-order${archived?' is-archived':''}"><div><b>${amount((o.cents+(o.bonusCents||0))/100)} 💎 · $${usdText(o.cents)}</b>${o.bonusCents?`<small>Включая +${amount(o.bonusCents/100)} бонусных 💎</small>`:''}<small>${new Date(o.createdAt).toLocaleString('ru-RU')}</small><span>${esc(labels[o.status]||'Проверяем платёж')}</span><small>№ ${esc(o.id)}</small></div>${payable?`<a class="ui-button" href="${esc(o.url)}" rel="noopener noreferrer">К оплате</a>`:''}</article>`;
}
export function paymentHistory(orders,{archiveOpen=false}={}){
 const visible=orders.filter(o=>o.status!=='archived'),archive=orders.filter(o=>o.status==='archived');
 return (visible.map(orderCard).join('')||'<p class="crypto-history-empty">Активных или завершённых пополнений пока нет.</p>')+(archive.length?`<details class="crypto-archive" data-payment-archive${archiveOpen?' open':''}><summary>Неоплаченные · ${archive.length}</summary><p>Через 24 часа без оплаты счёт уходит в архив игры. Счёт в NOWPayments не отменяется. Поздний платёж проверим перед зачислением алмазов.</p>${archive.map(orderCard).join('')}</details>`:'');
}
