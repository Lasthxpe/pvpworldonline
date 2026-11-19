import {guidanceReady,guidanceOpened} from './guidance-flow.js';
import {openGearDropGuide} from '../gear-ui.js';

export const gearGuidePending=p=>!!p.firstGearDrop&&!p.gearGuideSeen;
const offered=new Set();
export function showGearGuide(state,{action,open}){
 const p=state.me;
 if(!gearGuidePending(p)||!guidanceReady(state)||p.ai||p.activeFight||offered.has(p.id)||document.querySelector('dialog[open]'))return;
 offered.add(p.id);
 const dialog=document.createElement('dialog');
 dialog.id='gear-first-guide';dialog.className='crew-recruit-guide gear-first-guide';
 dialog.setAttribute('aria-labelledby','gear-first-title');
 dialog.innerHTML='<button class="crew-recruit-close" aria-label="Закрыть подсказку о снаряжении">×</button><span class="crew-recruit-eyebrow">ПЕРВОЕ СНАРЯЖЕНИЕ</span><h2 id="gear-first-title">Твоя первая находка</h2><p>Снаряжение даёт бонусы к захвату, энергии и боевым характеристикам. Чтобы бонусы работали, предмет нужно надеть.</p><p>Открой находку в инвентаре, посмотри характеристики и нажми <b>«Надеть»</b>. Редкость и улучшения повышают класс снаряжения. Улучшения и мастерская откроются на 5 уровне.</p><button class="crew-recruit-continue">Показать находку →</button><button class="crew-recruit-later">Позже</button>';
 const dismiss=()=>{dialog.close();dialog.remove();action({type:'gearGuideSeen'});};
 dialog.querySelector('.crew-recruit-close').onclick=dismiss;
 dialog.querySelector('.crew-recruit-later').onclick=dismiss;
 dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
 dialog.querySelector('.crew-recruit-continue').onclick=()=>{
  dismiss();openGearDropGuide(p.firstGearDrop.uid);open('Gear');
  const target=document.querySelector('.g-first-drop [data-gear="select"]');
  target?.scrollIntoView({block:'center'});target?.focus({preventScroll:true});
 };
 document.body.append(dialog);guidanceOpened();dialog.showModal();
}
