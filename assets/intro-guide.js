import {guidanceReady,guidanceOpened} from './guidance-flow.js';
import {interfaceIcon} from './interface-icons.js';
const offered=new Set();
export function updateIntroGuide(state,{action,open}){
 const p=state.me,stage=p.introGuideStage;let hint=document.querySelector('#intro-campaign-hint');
 if(stage===undefined||stage>=2){hint?.remove();document.querySelector('#campaign-tracker')?.classList.remove('ftue-focus');return;}
 if(document.querySelector('#join')?.style.display!=='none')return;
 if(stage===0&&!offered.has(p.id)&&guidanceReady(state,{primary:true})){
  offered.add(p.id);const d=document.createElement('dialog');d.className='intro-dialog';d.setAttribute('aria-labelledby','intro-title');
  d.innerHTML=`<button type="button" data-intro-skip class="intro-close" aria-label="Закрыть введение">×</button><span class="intro-emblem" aria-hidden="true">${interfaceIcon('premium')}</span><small>ДОБРО ПОЖАЛОВАТЬ</small><h2 id="intro-title">Твоя империя начинается здесь</h2><ul><li><span>${interfaceIcon('locate')}</span><div><b>Двигайся по карте</b><p>Нажми на дорогу или проложи маршрут к дому.</p></div></li><li><span>${interfaceIcon('house')}</span><div><b>Остановись рядом с серыми домами</b><p>Они захватываются автоматически и приносят доход.</p></div></li><li><span>${interfaceIcon('crew')}</span><div><b>Расширяй команду и возможности</b><p>Наёмники, транспорт и снаряжение ускоряют рост.</p></div></li></ul><p class="intro-next">«Путь к империи» подскажет первую цель и даст награды за освоение игры.</p><button type="button" data-intro-next class="intro-primary">Покажи мою первую цель →</button>`;
  const advance=async step=>{d.querySelectorAll('button').forEach(b=>b.disabled=true);if(await action({type:'introGuide',step:2})){d.close();d.remove();if(step===1)open('Campaign');}else d.querySelectorAll('button').forEach(b=>b.disabled=false);};
  d.querySelector('[data-intro-next]').onclick=()=>advance(1);d.querySelector('[data-intro-skip]').onclick=()=>advance(2);d.oncancel=e=>{e.preventDefault();advance(2);};document.body.append(d);guidanceOpened();d.showModal();
 }
 // Older sessions may still have stage 1 saved. The tracker is enough;
 // opening the campaign explicitly will finish that old handoff.
 hint?.remove();document.querySelector('#campaign-tracker')?.classList.remove('ftue-focus');
}
