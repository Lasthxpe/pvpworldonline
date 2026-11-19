import {guidanceReady,guidanceOpened} from './guidance-flow.js';
export {installInterfaceIcons as installDiamondEffects} from './interface-icons.js';
import {fadeNotification} from './notification-lifetime.js';
import {characterLevel} from '../xp-rules.js';
let noticeSeen='';const citySeen=new Set();
function showCityProtectionNotice(state,{action,open}){
 if(characterLevel(state.me)<2&&!state.me.legacyAccess?.protection||!guidanceReady(state)||document.querySelector('.city-protection-notice'))return;
 const n=(state.me.cityProtectionNotices||[]).find(n=>!citySeen.has(state.me.id+':'+n.id));if(!n)return;
 citySeen.add(state.me.id+':'+n.id);while(citySeen.size>128)citySeen.delete(citySeen.values().next().value);
 const el=document.createElement('aside');el.className='city-protection-notice';el.setAttribute('role','status');
 const title=document.createElement('strong');title.textContent=n.name+' — первый дом твой';
 const text=document.createElement('p');text.textContent='Защищай новые дома автоматически. Стоимость растёт с владениями; перед оплатой покажем сумму.';
 const button=document.createElement('button');button.dataset.cityAuto='';button.textContent='Настроить автозащиту';
 const close=document.createElement('button');close.dataset.dismissCity='';close.setAttribute('aria-label','Закрыть');close.textContent='×';
 el.append(title,text,button,close);document.body.append(el);guidanceOpened();
 const acknowledge=()=>action({type:'protectionNoticeSeen',cityIntroduction:n.id});
 const dismiss=()=>{el.remove();};close.onclick=dismiss;
 button.onclick=()=>{dismiss();open('Empire');const target=[...document.querySelectorAll('#content [data-protect]')].find(b=>b.dataset.protect===n.city);if(target&&!target.disabled){target.dataset.autoProtection='true';target.click();}};
 acknowledge();fadeNotification(el,{lifetime:5000});
}

export function showProtectionNotice(state,{toast,action,open,introductions=false}){const n=state.me.protectionNotice,key=state.me.id+':'+n?.id;if(!n||n.id<=(state.me.protectionNoticeSeen||0)||noticeSeen===key){if(introductions)showCityProtectionNotice(state,{action,open});return;}noticeSeen=key;toast(n.text);action({type:'protectionNoticeSeen'});}
