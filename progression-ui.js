import {guidanceReady,guidanceOpened} from './assets/guidance-flow.js';
import {personalHomeView} from './empire-ui.js';
import {cartelPage} from './assets/cartel-ui.js';
import {specializationPage} from './specialization-ui.js';
import {goalsPage} from './goals-ui.js';
import {campaignOverview,campaignHelp,campaignTransitionSummary} from './campaign-ui.js';
import {xpProgress} from './xp-rules.js';
import {unlocks,requirement} from './progression.js';
import {goals} from './content.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>Number(n||0).toLocaleString('ru-RU');
export function progressionSummary(p){const x=xpProgress(p);return `<section class="xp-summary"><div><b>Уровень ${x.level}${x.max?' · MAX':''}</b><span>${num(x.xp)} XP</span></div><div class="xp-track" role="progressbar" aria-label="Опыт персонажа" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(x.percent)}"><i style="width:${x.percent}%"></i></div><small>${x.max?'Максимальный уровень':num(x.current)+' / '+num(x.required)+' XP · до следующего уровня '+num(x.remaining)+' XP'}</small></section>`;}
export function progressionPage(panel,state,btn){
 if(panel==='Campaign')return campaignOverview(state);
 const p=state.me,l=state.stats.level,card=(title,body)=>`<section class="reference-card xp-card"><h3>${title}</h3>${body}</section>`;
 if(panel==='Progression')return progressionSummary(p)+card('Твой следующий шаг','<p>Опыт дают завершённые захваты и подходящие победы в PvP. Кассы и покупки опыта не дают.</p>')+unlocks.map(u=>card(`${u.level<=l?'✓':'🔒'} Уровень ${u.level} · ${u.name}`,`<p>${u.text}</p>${btn(u.level<=l?'Открыть':'Нужно '+u.level+' ур.','panel',u.panel,u.level>l)}`)).join('');
 if(panel==='Specializations')return specializationPage(p);
 if(panel==='Goals')return goalsPage(state);
 if(panel==='Home'){
  const home=state.owned[p.homePoint];return personalHomeView(state)+card('Улучшение дома · уровень 4',!home?'<p>Сначала выбери принадлежащий тебе дом кнопкой выше.</p>':`<p>${home.stars||1} / 2 ★. Существующий ремонт: доход здания ×1,5 до других модификаторов. Стоимость: $25 в радиусе захвата, иначе $50.${p.campaign?.homeCredit?' Первый ремонт покрывает вводный купон.':''}</p>${btn(home.stars>=2?'Улучшено':'Отремонтировать дом','homeUpgrade','',l<4||home.stars>=2)}${l<4?'<p>Откроется на уровне 4.</p>':''}`);
 }
 if(panel==='Clans')return cartelPage(state);
 return null;
}
let lastRevision=null,lastId='';
export function updateProgressionUI(state,{action,open,toast}){
 const p=state.me;if(lastId!==p.id){lastId=p.id;lastRevision=p.progressionRevision;}
 if(lastRevision!==p.progressionRevision){if(p.lastLevelUp&&!p.lastXP?.source?.startsWith('campaign:'))toast('Новый уровень: '+p.lastLevelUp.to);lastRevision=p.progressionRevision;}
 document.querySelectorAll('[data-xp-live]').forEach(el=>{el.innerHTML=progressionSummary(p);});
 // Unlocks are discoverable in the Guide; first-use lessons own education.
 document.querySelector('#progression-hint')?.remove();
 let invite=document.querySelector('#combat-invite');const offer=p.combatInvitation;
 if(offer&&!p.activeFight&&!state.combat&&offer.until>state.now){if(!invite){invite=document.createElement('aside');invite.id='combat-invite';invite.className='xp-invite';document.body.append(invite);guidanceOpened();}if(invite.dataset.id!==offer.id){invite.dataset.id=offer.id;invite.innerHTML=`<b>${esc(offer.name)} вызывает на бой</b><small>Бой начнётся только после твоего согласия.</small><div><button data-accept>Принять</button><button data-decline>Отклонить</button></div>`;const respond=async type=>{const current=invite;current.querySelectorAll('button').forEach(b=>b.disabled=true);if(await action({type,...(type==='combatAccept'?{id:offer.id}:{})}))current.remove();else if(current.isConnected)current.querySelectorAll('button').forEach(b=>b.disabled=false);};invite.querySelector('[data-accept]').onclick=()=>respond('combatAccept');invite.querySelector('[data-decline]').onclick=()=>respond('combatDecline');}}else invite?.remove();
}
