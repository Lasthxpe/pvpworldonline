import {firstVehicleRules as rules,firstVehiclePending} from './first-vehicle-rules.js';
import {coachPlacement} from './tutorial-coordinator.js';
import {interfaceIcon} from './interface-icons.js';
import {guidanceOpened} from './guidance-flow.js';
let player='',card=null,target=null,controls=null,running=false,offered=false,paused=false,busy=false,lastPanel='',phaseKey='',layoutKey='';
function clear(){card?.remove();card=null;target?.classList.remove('tutorial-target');target=null;phaseKey='';layoutKey='';}
export function finishFirstVehicleExit(){if(phaseKey==='exit'){clear();running=false;}}
function visible(selector){return [...document.querySelectorAll(selector)].find(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden';});}
export function vehicleGuideStep(p,panel,selectedPrimus=false){
 if(p.firstVehicle?.status==='completed')return 'done';
 if(panel==='Garage')return !selectedPrimus?'select':p.garage.includes(rules.vehicle)?'equip':p.cash<rules.cash?'funds':'buy';
 return panel==='MobileMenu'?'garage':'menu';
}
export async function resumeFirstVehicle(state,c){
 if(!firstVehiclePending(state.me)||busy)return false;
 controls=c;busy=true;try{if(!await c.action({type:'firstVehicleGuide',step:'start'}))return false;running=true;paused=false;offered=true;clear();lastPanel='';if(!['Garage','MobileMenu'].includes(c.panel))c.close();requestAnimationFrame(()=>updateFirstVehicle(c.getState?.()||{me:latestPlayer||state.me},c));return true;}finally{busy=false;}
}
function blocked(state){const join=document.querySelector('#join');return document.hidden||state.me.activeFight||state.me.territoryFight||state.combat||document.querySelector('dialog[open],[data-checkout-active],.legal-overlay,#tutorial-coach,#combat-invite,#friend-alert,#cartel-alert')||join&&join.style.display!=='none';}
export function updateFirstVehicle(state,c){
 const p=state.me;latestPlayer=p;controls=c;
 if(player!==p.id){clear();player=p.id;running=p.firstVehicle?.status==='active';offered=running;paused=false;lastPanel='';}
 if(running&&p.firstVehicle?.status==='completed'&&p.vehicle===rules.vehicle&&c.panel==='Garage'&&['buy','exit'].includes(phaseKey)){
  if(blocked(state)){target?.classList.remove('tutorial-target');target=null;}
  else highlight('exit','#drawer:not([hidden]) #close');
  return;
 }
 if(!firstVehiclePending(p)){
  clear();running=false;return;
 }
 if(p.firstVehicle.status==='deferred'&&!busy){clear();running=false;paused=true;return;}
 if(blocked(state)){card?.setAttribute('hidden','');target?.classList.remove('tutorial-target');target=null;return;}
 if(p.introGuideStage===0||p.introGuideStage===1)return;
 if(running&&!['','MobileMenu','Garage'].includes(c.panel)){clear();running=false;paused=true;if(!busy)c.action({type:'firstVehicleGuide',step:'later'});return;}
 if(running&&(['Garage','MobileMenu'].includes(lastPanel))&&!['Garage','MobileMenu'].includes(c.panel)){clear();running=false;paused=true;c.action({type:'firstVehicleGuide',step:'later'});return;}
 lastPanel=c.panel;
 if(!running){
  if(c.panel){clear();return;}
  if(card&&phaseKey==='intro'){card.hidden=false;position();return;}
  if(paused||offered)return;
  offered=true;show('intro','Первый автомобиль',`На уровне 2 ты получил $${rules.cash.toLocaleString('ru-RU')} на транспорт. Примус ускорит поездки по дорогам. Покажем, как купить и выбрать машину.`,null,true);
  return;
 }
 const selected=!!document.querySelector('[data-vehicle-preview="primus"][aria-pressed="true"]'),step=vehicleGuideStep(p,c.panel,selected);
 const selectors={
  menu:'#desktop-main-menu,[data-menu="MobileMenu"]',
  garage:'#content [data-menu="Garage"],#content [data-action="panel"][data-id="Garage"]',
  select:'.garage-row[data-garage-vehicle="primus"]',
  buy:'[data-action="buyVehicle"][data-id="primus"]',
  equip:'[data-action="vehicle"][data-id="primus"]',
  funds:'[data-collect-income]:not([disabled])'
 };
 highlight(step,selectors[step]);
}
function highlight(step,selector){
 const changed=phaseKey!==step;card?.remove();card=null;phaseKey=step;
 const next=selector?visible(selector):null;
 if(next!==target){target?.classList.remove('tutorial-target');target=next;if(changed)target?.scrollIntoView({block:'nearest',behavior:'instant'});}
 // DOM updates may reuse the control while replacing its class attribute.
 target?.classList.add('tutorial-target');
}

function show(phase,title,body,selector,intro=false){
 const changed=phaseKey!==phase;
 if(changed){clear();phaseKey=phase;card=document.createElement('aside');card.id='first-vehicle-guide';card.className='tutorial-coach';if(!intro)card.style.animation='none';card.setAttribute('role','region');card.setAttribute('aria-label','Первый автомобиль');
  const heading=document.createElement('div');heading.className='tutorial-heading';heading.innerHTML=interfaceIcon('garage');const copy=document.createElement('div');copy.innerHTML='<small>ПЕРВЫЙ АВТОМОБИЛЬ · УРОВЕНЬ 2</small>';const h=document.createElement('h3');h.textContent=title;copy.append(h);heading.append(copy);const p=document.createElement('p');p.textContent=body;card.append(heading,p);
  const actions=document.createElement('div');actions.className='tutorial-actions';
  if(intro){const start=document.createElement('button');start.textContent='Показать';start.onclick=async()=>{if(busy)return;start.disabled=true;try{const ok=await resumeFirstVehicle({me:latestPlayer},controls);if(!ok)controls.toast?.('Не удалось начать обучение. Попробуй ещё раз.');}catch{controls.toast?.('Не удалось начать обучение. Попробуй ещё раз.');}finally{if(start.isConnected)start.disabled=false;}};actions.append(start);}
  const later=document.createElement('button');later.className='secondary';later.textContent='Позже';later.onclick=async()=>{if(busy)return;busy=true;later.disabled=true;try{if(await controls.action({type:'firstVehicleGuide',step:'later'})){paused=true;running=false;clear();}else later.disabled=false;}finally{busy=false;}};actions.append(later);card.append(actions);document.body.append(card);guidanceOpened();
 }
 card.hidden=false;
 const next=selector?visible(selector):null;if(next!==target){target?.classList.remove('tutorial-target');target=next;target?.classList.add('tutorial-target');if(changed)target?.scrollIntoView({block:'nearest',behavior:'instant'});}
 position();
}
// The current authoritative state is supplied by the normal world render.
let latestPlayer=null;
function position(){if(!card)return;const vp=window.visualViewport,width=vp?.width||innerWidth,height=vp?.height||innerHeight,top=vp?.offsetTop||0,left=vp?.offsetLeft||0;
 const key=[width,height,phaseKey].join(':');if(layoutKey!==key){card.classList.remove('tutorial-compact');layoutKey=key;}
 const bounds={width,height,top,left,cardWidth:card.offsetWidth,cardHeight:card.offsetHeight,target:target?.getBoundingClientRect(),navTop:document.querySelector('#nav')?.getBoundingClientRect().top||top+height};
 let place=coachPlacement(bounds);if(!place){card.classList.add('tutorial-compact');place=coachPlacement({...bounds,cardHeight:card.offsetHeight})||coachPlacement({...bounds,cardHeight:card.offsetHeight,target:null});}
 card.style.left=place.x+'px';card.style.top=place.y+'px';
}
if(typeof window!=='undefined'){window.addEventListener('resize',position,{passive:true});window.visualViewport?.addEventListener('resize',position,{passive:true});}
