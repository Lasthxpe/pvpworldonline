import {rememberPurchaseIntent,rememberedPurchaseIntent} from './commerce-intent.js';
import {shopProducts} from '../economy-rules.js';
import {trackCommerce} from './commerce-tracking.js';
import {firstDepositBanner} from './first-deposit-ui.js';
import {checkoutState,checkoutEvent,continuationLabel,checkoutResult} from './payment-checkout-state.js';
import {paymentCoins,amountCents,usdText} from './payment-rules.js';
import {paymentHistory} from './payment-history.js';
import {checkoutPresentation,coinOptions,coinMinimums} from './payment-provider-ui.js';
async function api(url,body){const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});const data=await r.json();if(!r.ok)throw Error(data.error||'Не удалось получить платёж');return data;}
const coinAmount=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:10});
export function openPaymentCheckout({cents:requested=1000,intent:requestedIntent=null}={}){
 if(document.querySelector('#crypto-checkout'))return;
 const intent=requestedIntent?rememberPurchaseIntent(requestedIntent):rememberedPurchaseIntent();
 const initial=Number.isSafeInteger(requested)&&requested>0?requested:1000;
 const dialog=document.createElement('dialog');dialog.id='crypto-checkout';dialog.className='shop-confirm crypto-checkout';dialog.setAttribute('aria-labelledby','crypto-title');
 dialog.innerHTML=`<header><div><small>АЛМАЗНЫЙ БАЛАНС</small><h2 id="crypto-title">Пополнить алмазы</h2></div><button type="button" data-close aria-label="Закрыть">×</button></header><div class="crypto-body"><div data-first-deposit-promo></div><div data-payment-loading role="status">Загружаем способы оплаты…</div><form data-payment-form hidden><div class="crypto-value"><span class="crypto-gem" aria-hidden="true">💎</span><div><strong data-diamonds></strong><small data-deposit-breakdown>Алмазы поступят на твой баланс</small></div></div>${requested!==1000?`<p class="crypto-purpose">Для выбранной покупки нужно ещё <b>${usdText(initial)} 💎</b></p>`:''}<label class="crypto-label" for="crypto-amount">Сумма пополнения, USD</label><div class="crypto-amount-wrap"><span>$</span><input id="crypto-amount" inputmode="decimal" type="text" autocomplete="off" maxlength="12" value="${usdText(initial)}" aria-describedby="crypto-amount-help"><span>USD</span></div><small id="crypto-amount-help">1 💎 = $1 США · введи любую сумму с точностью до цента</small><label class="crypto-label" for="crypto-coin">Валюта и сеть</label><div class="crypto-coin-wrap"><span data-coin-mark aria-hidden="true"></span><select id="crypto-coin">${paymentCoins.map(c=>`<option value="${c.id}" ${c.disabled?'disabled':''}>${c.symbol} · ${c.network}${c.disabled?' · недоступна':''}</option>`).join('')}</select></div><section class="crypto-quote" aria-live="polite"><div data-quote></div><button type="button" data-minimum hidden>Ввести минимум</button></section><p data-payment-error role="alert" hidden></p><button type="submit" id="crypto-submit" class="crypto-pay" disabled>Проверяем сумму…</button><p class="crypto-trust">Защищённая оплата через NOWPayments. Адрес и точная сумма появятся на следующем шаге.</p><details class="crypto-minimums"><summary>Минимумы по валютам</summary><p>Минимум задаётся в монете. При оплате проверяем актуальный лимит сервиса и курс; он может быть выше указанного.</p>${paymentCoins.map(c=>`<div><span>${c.symbol}<small>${c.network}</small></span><b>${c.disabled?'Недоступна':coinAmount(c.minimum)+' '+c.symbol}</b></div>`).join('')}</details></form><details class="crypto-history"><summary>Твои пополнения <span data-order-count></span></summary><div data-orders></div><button type="button" data-refresh>Обновить статус</button></details><p class="crypto-disclaimer">Алмазы — игровая валюта без вывода и обмена на деньги. Комиссии оплачивает игра; отправляй точную сумму на указанной сети. Зачисление — после подтверждения платежа.</p></div>`;
 const estimate=document.createElement('small');estimate.textContent='Расчёт предварительный. Точная сумма монеты может отличаться — используй сумму в счёте.';dialog.querySelector('.crypto-quote').append(estimate);
 const legalNotice=document.createElement('p');legalNotice.className='crypto-trust';legalNotice.innerHTML='Перед оплатой: <a href="/legal/payments-and-refunds.html" target="_blank" rel="noopener">условия покупки и возврата</a> · <a href="/legal/privacy-policy.html" target="_blank" rel="noopener">конфиденциальность</a>. Для отмены покупки: <a href="mailto:support@pvpworld.online">support@pvpworld.online</a>.';dialog.querySelector('.crypto-body').append(legalNotice);
 const continuation=document.createElement('button');continuation.type='button';continuation.className='commerce-payment-return';continuation.hidden=!intent;continuation.textContent='Вернуться к выбранному '+(intent?.kind==='gift'?'подарку':'товару');dialog.querySelector('.crypto-body').prepend(continuation);
 document.body.append(dialog);let stopped=false,timer,debounce,busy=false,data=null,quote=null,quoteVersion=0,formReady=false,requestId='',coins=paymentCoins,quoteKey='',quotePending=null;
 const $=selector=>dialog.querySelector(selector),input=$('#crypto-amount'),select=$('#crypto-coin');
 const older=document.createElement('button');older.type='button';older.textContent='Показать предыдущие';older.hidden=true;$('.crypto-history').append(older);
 let historyNext=null,historyBusy=false;const olderOrders=new Map();
 older.onclick=async()=>{if(historyBusy||!historyNext)return;historyBusy=true;older.disabled=true;try{const page=await api('/api/payments/history?'+new URLSearchParams({after:historyNext}));if(stopped)return;for(const order of page.orders)olderOrders.set(order.id,order);while(olderOrders.size>200)olderOrders.delete(olderOrders.keys().next().value);historyNext=page.next;renderOrders();}catch(e){showError(e.message);}finally{historyBusy=false;older.disabled=false;}};
 function renderOrders(){const merged=new Map([...olderOrders,...data.orders.map(o=>[o.id,o])]);$('[data-orders]').innerHTML=paymentHistory([...merged.values()],{archiveOpen:!!$('[data-payment-archive]')?.open});older.hidden=!historyNext;}
 const close=()=>{stopped=true;quoteVersion++;clearTimeout(timer);clearTimeout(debounce);dialog.close();dialog.remove();};
 continuation.onclick=()=>{close();if(intent)document.dispatchEvent(new CustomEvent('pvp-commerce-return',{detail:intent}));};
 const showError=text=>{const e=$('[data-payment-error]');e.hidden=!text;e.textContent=text;};
 const update=()=>{
  const coin=coins.find(c=>c.id===select.value);if(!coin){$('.crypto-pay').disabled=true;return;}
  const state=checkoutState({cents:amountCents(input.value),coin,quote,provider:data?.provider??'nowpayments',
    enabled:!!data?.enabled,busy,bonusEligible:!!data?.firstDeposit?.eligible});
  $('[data-diamonds]').textContent=state.diamonds;$('[data-deposit-breakdown]').textContent=state.breakdown;
  $('[data-coin-mark]').textContent=coin.mark;$('[data-coin-mark]').style.setProperty('--coin-color',coin.color);
  $('[data-minimum]').hidden=state.minimumHidden;$('.crypto-pay').disabled=state.payDisabled;
  $('.crypto-pay').textContent=state.payText;input.disabled=select.disabled=busy;$('[data-quote]').innerHTML=state.quoteHTML;
 };
 const inputKey=()=>JSON.stringify([data?.provider??'nowpayments',select.value,amountCents(input.value)]);
 const quoteFresh=()=>Number(quote?.expiresAt??(quote?.checkedAt??0)+10000)>Date.now();
 async function refreshQuote(){
  clearTimeout(debounce);const key=inputKey(),cents=amountCents(input.value);
  if(quote&&quoteKey===key&&quoteFresh()){update();return;}
  if(quotePending?.key===key){quotePending.version=++quoteVersion;return quotePending.promise;}
  const job={key,version:++quoteVersion};quote=null;showError('');update();if(!cents||!data?.enabled)return;
  quotePending=job;const coin=select.value,provider=data.provider??'nowpayments';
  job.promise=(async()=>{
   try{const result=await api('/api/payments/quote?'+new URLSearchParams({coin,cents:String(cents),provider}));if(stopped||job.version!==quoteVersion)return;quote=result;quoteKey=key;update();}
   catch(e){if(!stopped&&job.version===quoteVersion){showError(e.name==='TimeoutError'?'Не удалось получить свежий курс. Попробуй позже.':e.message);$('.crypto-pay').textContent='Не удалось проверить сумму';}}
   finally{if(quotePending===job)quotePending=null;}
  })();return job.promise;
 }
 function edited(){if(quote&&inputKey()===quoteKey&&quoteFresh()){update();return;}quoteVersion++;quote=null;requestId='';showError('');update();clearTimeout(debounce);debounce=setTimeout(refreshQuote,450);}
 input.addEventListener('input',edited);select.addEventListener('change',()=>{requestId='';refreshQuote();});
 $('[data-minimum]').onclick=()=>{if(quote){input.value=usdText(quote.minimumCents);requestId='';refreshQuote();}};
 $('[data-payment-form]').onsubmit=async e=>{e.preventDefault();if(busy||$('.crypto-pay').disabled)return;if(!quoteFresh()){await refreshQuote();return;}busy=true;showError('');requestId||=crypto.randomUUID();update();try{trackCommerce('topup_initiated',checkoutEvent(intent));const order=await api('/api/payments/checkout',{cents:amountCents(input.value),coin:select.value,requestId,provider:data.provider??'nowpayments'});if(stopped)return;if(order.url)location.assign(order.url);else{const result=checkoutResult(order,requestId);requestId=result.requestId;showError(result.message);}}catch(e){showError(e.message);}finally{busy=false;if(!stopped){update();await load();}}};
 function renderCatalog(){
   const presentation=checkoutPresentation(data),chosen=select.value;
   coins=presentation.coins;select.innerHTML=coinOptions(coins);
   if(coins.some(c=>c.id===chosen&&!c.disabled))select.value=chosen;
   $('.crypto-trust').textContent='Защищённая оплата через '+presentation.name+'. Адрес, сеть и точная сумма появятся в счёте.';
   $('.crypto-minimums').innerHTML='<summary>Минимумы сети</summary><p>Минимум пополнения учитывает комиссии и может быть выше.</p>'+coinMinimums(coins);
   $('.crypto-disclaimer').textContent='Алмазы — игровая валюта без вывода и обмена на деньги. Отправляй точную сумму в указанной сети; комиссия твоего кошелька оплачивается отдельно. Зачисление — после проверки подтверждений.';
 }
 function renderPaymentState(){
   $('[data-first-deposit-promo]').innerHTML=firstDepositBanner(data.firstDeposit,{compact:true});
   const loading=$('[data-payment-loading]');loading.hidden=!!data.enabled;loading.textContent='Приём платежей ещё не включён. Деньги не списываются.';
   $('[data-payment-form]').hidden=!data.enabled;
   if(data.enabled&&!formReady){formReady=true;refreshQuote();}else if(data.enabled&&formReady)update();else{formReady=false;quote=null;$('.crypto-pay').disabled=true;}
   $('[data-order-count]').textContent=data.orders.length?'· '+data.orders.length:'';
   if(!olderOrders.size)historyNext=data.historyNext??null;renderOrders();
 }
 async function load(){
   clearTimeout(timer);
   try{
     data=await api('/api/payments');if(stopped)return;
     const label=continuationLabel(intent,data.orders);if(label)continuation.textContent=label;
     renderCatalog();renderPaymentState();
   }catch(e){
     if(!stopped){$('[data-payment-loading]').hidden=false;$('[data-payment-loading]').textContent=e.message;
       $('[data-payment-form]').hidden=true;$('.crypto-pay').disabled=true;quote=null;formReady=false;quoteVersion++;}
   }
   if(!stopped)timer=setTimeout(load,15000);
 }
 $('[data-close]').onclick=close;$('[data-refresh]').onclick=load;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();load();
 api('/api/auth/status').then(status=>{if(stopped||status.secured)return;const note=document.createElement('section');note.className='crypto-quote';const text=document.createElement('p');text.textContent='Перед первой оплатой рекомендуем привязать Google или Email — так ты сохранишь доступ к покупкам на другом устройстве.';const button=document.createElement('button');button.type='button';button.textContent='Защитить доступ к персонажу';button.onclick=async()=>{close();const {showAccount}=await import('./account-ui.js');await showAccount();};note.append(text,button);$('.crypto-body').prepend(note);}).catch(()=>{});
}
export function resumePaymentCheckout(){const url=new URL(location.href);if(!['return','cancel'].includes(url.searchParams.get('payment')))return;url.searchParams.delete('payment');history.replaceState(null,'',url);openPaymentCheckout();document.querySelector('#crypto-checkout .crypto-history')?.setAttribute('open','');}
