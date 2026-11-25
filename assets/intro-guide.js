import {guidanceReady,guidanceOpened} from './guidance-flow.js';
import {interfaceIcon} from './interface-icons.js';
const offered=new Set();
export function updateIntroGuide(state,{action,onMap}){
 const p=state.me,stage=p.introGuideStage;
 if(stage!==0)return;
 if(document.querySelector('#join')?.style.display!=='none')return;
 if(!offered.has(p.id)&&guidanceReady(state,{primary:true})){
  offered.add(p.id);const d=document.createElement('dialog');d.className='intro-dialog';d.setAttribute('aria-labelledby','intro-title');
  d.innerHTML=`<button type="button" data-intro-skip class="intro-close" aria-label="Закрыть введение">×</button><span class="intro-emblem" aria-hidden="true">${interfaceIcon('premium')}</span><small>ДОБРО ПОЖАЛОВАТЬ</small><h2 id="intro-title">Твоя империя начинается здесь</h2><ul><li><span>${interfaceIcon('locate')}</span><div><b>Двигайся по карте</b><p>Нажми на дорогу или проложи маршрут к дому.</p></div></li><li><span>${interfaceIcon('house')}</span><div><b>Захватывай здания</b><p>Подходящие здания захватываются автоматически, если оставаться в радиусе до конца таймера. Двигаться можно.</p></div></li><li><span>${interfaceIcon('crew')}</span><div><b>Расширяй команду и возможности</b><p>Наёмники, транспорт и снаряжение ускоряют рост.</p></div></li></ul><p class="intro-next">«Путь к империи» подскажет первую цель и даст награды за освоение игры.</p><button type="button" data-intro-next class="intro-primary">На карту</button>`;
  const buttons=d.querySelectorAll('button'),next=d.querySelector('[data-intro-next]');
  next.autofocus=true;
  let pending=false;
  const advance=async showMap=>{
   if(pending)return;
   pending=true;buttons.forEach(b=>b.disabled=true);
   try{
    if(await action({type:'introGuide',step:2})){
     d.close();d.remove();if(showMap)onMap();
    }
   }finally{
    pending=false;buttons.forEach(b=>b.disabled=false);
    if(d.open)next.focus();
   }
  };
  next.onclick=()=>advance(true);d.querySelector('[data-intro-skip]').onclick=()=>advance(false);d.oncancel=e=>{e.preventDefault();advance(false);};document.body.append(d);guidanceOpened();d.showModal();
 }
}
