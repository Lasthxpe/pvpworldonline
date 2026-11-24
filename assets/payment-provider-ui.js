import {paymentCoins} from './payment-rules.js';
import {esc} from '../gear-display.js';
const extra={id:'bnb',symbol:'BNB',name:'BNB',network:'BNB Smart Chain (BSC)',color:'#f3ba2f',mark:'BNB'};
export function checkoutPresentation(data){
  const provider=data.provider??'nowpayments';
  if(!['nowpayments','coinremitter'].includes(provider))throw Error('Неизвестный способ оплаты');
  const available=provider==='coinremitter'?[...paymentCoins.filter(c=>['btc','doge','ltc'].includes(c.id)),extra]:paymentCoins;
  const requested=data.coins??(provider==='nowpayments'?paymentCoins:[]);
  if(!Array.isArray(requested)||requested.length>16)throw Error('Способы оплаты требуют проверки');
  const coins=requested.map(row=>{
    const known=available.find(c=>c.id===row.id);if(!known)throw Error('Валюта временно недоступна');
    const minimum=row.minimum;
    if(minimum!==null&&!/^\d+(?:\.\d+)?$/.test(String(minimum)))throw Error('Минимум оплаты требует проверки');
    return {...known,minimum,disabled:!!row.disabled};
  });
  return {provider,name:provider==='coinremitter'?'Coinremitter':'NOWPayments',coins};
}
export function coinOptions(coins){return coins.map(c=>`<option value="${esc(c.id)}" ${c.disabled?'disabled':''}>${esc(c.symbol)} · ${esc(c.network)}${c.disabled?' · недоступна':''}</option>`).join('');}
export function coinMinimums(coins){return coins.map(c=>`<div><span>${esc(c.symbol)}<small>${esc(c.network)}</small></span><b>${c.disabled?'Недоступна':esc(c.minimum)+' '+esc(c.symbol)}</b></div>`).join('');}
