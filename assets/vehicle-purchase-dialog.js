import {art} from '../art.js';
import {diamondValue} from '../economy-rules.js';
import {vehicleLevels} from '../progression.js';
import {esc} from '../gear-display.js';
import {interfaceIcon} from './interface-icons.js';
import {openPaymentCheckout} from './payment-checkout.js';
export function vehiclePurchaseQuote(vehicle,{balanceCents=0,cash=0,level=1,owned=false}={}){
 const diamond=!!vehicle.diamondPrice,price=diamond?Math.round(vehicle.diamondPrice*100):vehicle.price,required=diamond?1:vehicleLevels[vehicle.id]||1;
 return {diamond,price,required,short:Math.max(0,price-(diamond?balanceCents:cash)),reason:owned?'Этот транспорт уже в гараже':!price?'Этот транспорт нельзя купить':level<required?'Покупка откроется на уровне '+required:''};
}
// Both currencies share the same compact confirmation and authoritative purchase command.
export function confirmDiamondVehicle(vehicle,{balanceCents=0,cash=0,level=50,owned=false,topup=openPaymentCheckout}={}){
 return new Promise(resolve=>{
  if(document.querySelector('#vehicle-purchase'))return resolve(false);
  const q=vehiclePurchaseQuote(vehicle,{balanceCents,cash,level,owned}),{diamond,price,short,reason}=q,d=document.createElement('dialog'),previous=document.activeElement;
  d.id='vehicle-purchase';d.className='vehicle-purchase-dialog';d.setAttribute('aria-labelledby','vehicle-purchase-title');
  const value=n=>diamond?`${diamondValue(n)} ${interfaceIcon('diamond')}`:'$'+Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
  const names={primus:'Примус',camry:'Каамри 3.5',huesla:'Хуесла',drodster:'Дродстер',kubatura:'Кубатура',brabus:'Брабусевич',royce:'Ройс',heli:'Вертолёт',jet:'Джет',rocket:'Ракета'};
  const unavailable=!!reason||!diamond&&short>0;
  d.innerHTML=`<header class="vehicle-purchase-header"><div><small>ПОКУПКА ТРАНСПОРТА</small><h2 id="vehicle-purchase-title">Добавить в гараж?</h2></div><button type="button" data-vehicle-cancel aria-label="Закрыть">×</button></header><div class="vehicle-purchase-product"><div class="vehicle-purchase-art" aria-hidden="true">${art(vehicle.id,'vehicle')}</div><div><b>${esc(names[vehicle.id]||vehicle.name)}</b><small>Покупка сразу выберет транспорт</small></div></div><div class="vehicle-purchase-price"><span>Стоимость</span><strong>${value(price)}</strong></div><div class="vehicle-purchase-balance"><span>Твой баланс</span><b>${value(diamond?balanceCents:cash)}</b></div>${reason||short?`<p class="vehicle-purchase-shortage" role="status">${reason|| (diamond?'Пополни баланс на '+diamondValue(short)+' алм.':'Не хватает '+value(short)+'. Собери доход домов или выполни цели.')}</p>`:''}<footer><button type="button" data-vehicle-cancel>Отмена</button><button type="button" class="primary vehicle-purchase-buy" data-vehicle-buy ${unavailable?'disabled':''}>${reason?'Недоступно':!diamond&&short?'Недостаточно денег':short?'Пополнить на '+value(short):'Купить за '+value(price)}</button></footer>`;
  let settled=false;
  const finish=ok=>{if(settled)return;settled=true;d.close();d.remove();if(previous?.isConnected)previous.focus({preventScroll:true});resolve(ok);};
  d.querySelector('[data-vehicle-buy]').onclick=e=>{if(unavailable)return;e.currentTarget.disabled=true;finish(!short);if(short)topup({cents:short,intent:{kind:'product',product:'vehicle-'+vehicle.id,placement:'garage_vehicle'}});};
  d.querySelectorAll('[data-vehicle-cancel]').forEach(b=>b.onclick=()=>finish(false));
  d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
  d.addEventListener('keydown',e=>{if(e.key!=='Tab')return;const buttons=[...d.querySelectorAll('button:not(:disabled)')],first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
  document.body.append(d);d.showModal();d.querySelector('[data-vehicle-cancel]').focus();
 });
}
