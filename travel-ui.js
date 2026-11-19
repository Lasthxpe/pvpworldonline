import {travelStatus,travelCountdown,offerQuickTravel} from './travel-rules.js';
const money=n=>'$'+Math.ceil(Number(n)||0).toLocaleString('ru-RU');
export function installTravel({map,getState,request,action,closePanel,onArrive,toast}){
 const entry=document.createElement('button');entry.id='quick-travel-entry';entry.hidden=true;
 entry.innerHTML='<span class="travel-entry-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-8-8 18-2-8-8-2Z"/></svg></span><b>Переместиться</b><small></small>';document.body.append(entry);
 let picking=false,bar=null,marker=null,target=null,quote=null,pending=false,checking=false,serial=0,requestId=null,offered=false;
 const cancelPick=()=>{if(pending)return;picking=false;serial++;bar?.remove();bar=null;marker?.remove();marker=null;target=quote=null;document.body.classList.remove('travel-selecting');map.getCanvas().style.cursor='';update();};
 function begin(){
  if(!getState()||entry.disabled)return;closePanel();picking=true;target=quote=null;entry.hidden=true;document.body.classList.add('travel-selecting');map.getCanvas().style.cursor='crosshair';
  bar=document.createElement('section');bar.className='travel-map-picker';bar.setAttribute('aria-label','Выбор места быстрого перемещения');
  bar.innerHTML='<div class="travel-pick-copy"><b data-title>Выбери место прибытия</b><small data-message role="status">Нажми на карту</small><small data-cooldown></small><label class="travel-subsidy" hidden><input type="checkbox" data-subsidy><span><b data-subsidy-title></b><small data-subsidy-message></small></span></label></div><div class="travel-pick-actions"><button data-cancel>Отмена</button><button data-confirm hidden disabled>Переместиться</button></div>';
  bar.querySelector('[data-subsidy]').onchange=update;bar.querySelector('[data-cancel]').onclick=cancelPick;bar.querySelector('[data-confirm]').onclick=confirm;document.body.append(bar);update();
 }
 async function pick(to){
  if(!picking||pending)return;const current=++serial;target=[...to];quote=null;requestId=null;checking=true;
  marker?.remove();marker=new maplibregl.Marker({color:'#5d9fff'}).setLngLat(to).addTo(map);
  bar.querySelector('[data-title]').textContent='Переместиться сюда?';bar.querySelector('[data-message]').textContent='Проверяем место…';update();
  try{const result=await request('/api/travel?lng='+encodeURIComponent(to[0])+'&lat='+encodeURIComponent(to[1]));if(current!==serial||!picking)return;quote=result;bar.querySelector('[data-subsidy]').checked=false;marker.setLngLat(result.to);}
  catch(e){if(current===serial&&picking)bar.querySelector('[data-message]').textContent=e.message+' · выбери другое место';}
  finally{if(current===serial&&picking){checking=false;update();}}
 }
 async function confirm(){
  const button=bar?.querySelector('[data-confirm]');if(!quote||button?.disabled)return;pending=true;
  requestId||=globalThis.crypto?.randomUUID?.()||'travel-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);update();
  try{const s=getState(),status=travelStatus(s.me,s.now),subsidized=bar.querySelector('[data-subsidy]').checked&&!status.free,ok=await action({type:'quickTravel',to:target,price:subsidized?quote.subsidy.playerPrice:status.price,useCartelSubsidy:subsidized,subsidyCents:subsidized?quote.subsidy.cents:0,requestId});
   pending=false;if(ok){cancelPick();onArrive();toast('Ты прибыл в место назначения');}else{quote=null;requestId=null;if(bar)bar.querySelector('[data-message]').textContent='Выбери место ещё раз для проверки';}
  }finally{pending=false;update();}
 }
 function update(){
  const s=getState();if(!s){entry.hidden=true;return;}const c=map.getCenter(),status=travelStatus(s.me,s.now),combat=Math.max(0,(s.me.combatUntil||0)-s.now);
  offered=offerQuickTravel([c.lng,c.lat],s.me.pos,offered);
  const covered=!!document.querySelector('#drawer:not([hidden]),dialog[open],#map-tool-popover:not([hidden])');
  entry.hidden=!offered||picking||covered;entry.disabled=combat>0;entry.style.setProperty('--travel-lift',s.me.jobs?.length?'112px':'0px');
  entry.querySelector('small').textContent=combat?'В бою':status.free?'Бесплатно':money(status.price);
  entry.title=combat?'Быстрое перемещение недоступно в бою':status.free?'Быстрое перемещение · бесплатно':'Бесплатно через '+travelCountdown(status.remaining);
  entry.setAttribute('aria-label','Быстрое перемещение · '+entry.querySelector('small').textContent);
  if(!bar)return;const sub=quote?.subsidy,box=bar.querySelector('[data-subsidy]'),label=bar.querySelector('.travel-subsidy'),development=s.cartel?.own?.development,site=s.plantations?.find(p=>p.id===sub?.plantation),available=!!sub?.eligible&&site?.owner===s.me.clanId&&site?.attempt?.id===sub.incident&&(development?.availableCents||0)>=sub.cents&&(development?.operational?.travelBudgetCents||0)-(development?.operational?.usage?.travelCents||0)>=sub.cents,using=box.checked&&!status.free,price=using?sub?.playerPrice??status.price:status.price;
  label.hidden=!sub?.eligible||status.free;box.disabled=pending;bar.querySelector('[data-subsidy-title]').textContent=sub?.eligible?'Использовать субсидию картеля · '+sub.percent+'%':'';bar.querySelector('[data-subsidy-message]').textContent=available?'Казна оплатит '+money(sub.cents/100)+', ты — '+money(sub.playerPrice):'Условия изменились. Сними отметку для обычного перемещения или выбери точку заново.';
  const button=bar.querySelector('[data-confirm]');button.hidden=!target;button.disabled=!quote||pending||checking||combat>0||s.me.cash<price||using&&!available;
  button.textContent=pending?'Перемещаемся…':checking?'Проверяем…':status.free?'Переместиться бесплатно':'Переместиться · '+money(price);bar.querySelector('[data-cancel]').disabled=pending;
  bar.querySelector('[data-cooldown]').textContent=status.free?'':('Бесплатно через '+travelCountdown(status.remaining));
  if(quote&&!checking){const d=quote.distance>=1000?(quote.distance/1000).toFixed(1)+' км':Math.ceil(quote.distance)+' м';bar.querySelector('[data-message]').textContent=combat?'Недоступно в бою':s.me.cash<price?'Не хватает '+money(Math.ceil(price-s.me.cash)):d+(quote.snapped?' · на ближайшую дорогу':'')+(s.me.delivery?' · доставка отменится':'');}
 }
 entry.onclick=begin;map.on('move',update);setInterval(update,500);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking){cancelPick();e.stopImmediatePropagation();}},true);
 return {pick,cancel:cancelPick,isPicking:()=>picking,async to(position){begin();await pick(position);}};
}
