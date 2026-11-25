import {wishlistSection} from './assets/gift-ui.js';
import {guidePage} from './assets/guide-ui.js';
import {groupAccountingEntries,accountingEntryMarkup,accountingMoney} from './assets/accounting-groups.js';
import {cashAmount} from './assets/income-collection-ui.js';
import {accountingNames} from './assets/accounting-labels.js';
import {xpProgress} from './xp-rules.js';
import {progressionSummary} from './progression-ui.js';
import {features} from './assets/feature-flags.js';
import {gearPage} from './gear-ui.js';
import {empireView} from './empire-ui.js';
import {ui,money,esc,vn} from './royale-ui.js';
import {skins,equippedWeapon,enchantChance} from './content.js';
import {weapons,vehicles} from './catalog.js';
import {art} from './art.js';
const detail=(label,body)=>`<details class="how"><summary>${label}</summary><div>${body}</div></details>`;
const card=(title,body,cls='')=>`<section class="reference-card ${cls}"><h4>${title}</h4>${body}</section>`;
export const progress=xpProgress;
export function sparkline(values){if(values.length<2)return '<div class="chart-empty">График появится после двух операций</div>';const lo=Math.min(...values),range=Math.max(1,Math.max(...values)-lo),xy=values.map((v,i)=>`${i/(values.length-1)*320},${78-(v-lo)/range*65}`).join(' ');return `<svg class="cash-chart" viewBox="0 0 320 85" role="img" aria-label="История баланса"><polyline points="${xy}" fill="none" stroke="var(--blue)" stroke-width="2"/></svg>`}
export function accounting(state,btn,tabs){
 const now=state.now||Date.now(),p=state.me,entries=(p.ledger||[]).filter(x=>x.at>=now-14*86400000&&x.at<=now&&Number.isFinite(x.delta)&&x.delta!==0).slice().sort((a,b)=>b.at-a.at),day=entries.filter(x=>x.at>=now-86400000);
 const sum=(xs,positive)=>xs.reduce((n,x)=>n+(positive?Math.max(0,x.delta):-Math.min(0,x.delta)),0),income=sum(day,true),expense=sum(day,false);
 const names=accountingNames;
 const category=x=>['buyVehicle','buyPart','buySkin','buyItem'].includes(x.type)?'Покупки':['repair','tune','storageUpgrade','captureUpgrade','mineUpgrade'].includes(x.type)?'Ремонт и улучшения':x.type==='bank'?'Банк: вклад':x.type==='buyGameCoin'?'Крепковалюта':names[x.type]||'Другие расходы';
 const groups={};for(const x of day)if(x.delta<0){const k=category(x);groups[k]=(groups[k]||0)-x.delta;}
 const filter=ui.ledger||'all',filtered=groupAccountingEntries(entries.filter(x=>filter==='all'||(filter==='in'?x.delta>0:x.delta<0))),limit=ui.ledgerLimit||20,visible=filtered.slice(0,limit);
 const dateKey=t=>new Date(t).toLocaleDateString('ru-RU'),today=dateKey(now),yesterdayDate=new Date(now);yesterdayDate.setDate(yesterdayDate.getDate()-1);const yesterday=dateKey(yesterdayDate),days=new Map();for(const x of filtered){const key=dateKey(x.at);if(!days.has(key))days.set(key,[]);days.get(key).push(x);}
 let previous='';const rows=visible.map(x=>{const date=dateKey(x.at),totals=days.get(date),plus=sum(totals,true),minus=sum(totals,false),head=date!==previous?`<div class="journal-date"><b>${date===today?'Сегодня':date===yesterday?'Вчера':date}</b><span>${plus?'<b class="positive">+'+accountingMoney(plus)+'</b>':''} ${minus?'<b class="negative">−'+accountingMoney(minus)+'</b>':''}</span></div>`:'';previous=date;return head+accountingEntryMarkup(x);}).join('');
 return tabs('Accounting',btn)+`<div class="reference-columns journal-layout"><section><div class="subtabs journal-filters" aria-label="Фильтр операций">${['all','in','out'].map((x,i)=>`<button data-ledger-filter="${x}" aria-pressed="${filter===x}" ${filter===x?'disabled':''}>${['Всё','Приход','Расход'][i]}</button>`).join('')}</div><div class="journal-list">${rows||'<div class="empty">Нет операций за последние 14 дней по выбранному фильтру.</div>'}</div>${filtered.length>limit?'<button class="journal-more" data-ledger-more>Показать ещё</button>':''}<button data-accounting-archive>Полная история операций</button><p class="journal-note">Только наличные за 14 дней. Деньги во вкладе, в кассах точек${features.cryptoMarket?' и в крепковалюте':''} сюда не входят — они не в кармане.</p></section><section class="reference-card journal-summary"><div class="section-row"><span>Сейчас в кармане</span><strong class="big-gold">${cashAmount(p.cash)}</strong></div><div class="section-row"><span>За 24 часа</span><b class="positive" data-accounting-income>+${accountingMoney(income)}</b><b class="negative" data-accounting-expense>−${accountingMoney(expense)}</b></div><h4>Куда ушло больше всего</h4>${Object.entries(groups).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,v])=>`<div class="expense-row"><b>${esc(k)}</b><i><em style="width:${v/Math.max(1,expense)*100}%"></em></i><b>−${accountingMoney(v)}</b></div>`).join('')||'<p class="muted">За последние сутки расходов нет.</p>'}${sparkline(entries.slice().reverse().map(x=>x.balance))}</section></div>`;
}
export function character(state,btn,tabs){return tabs('Character',btn)+progressionSummary(state.me)+btn('Специализации · '+(state.me.specialization?.available||0)+' очк.','panel','Specializations')+btn('Развитие персонажа','panel','Progression')+gearPage(state);}
export function empire(state,btn,tabs){return empireView(state)}
export function earn(state,btn,tabs){return tabs('Earn',btn)+`<div class="reference-columns"><section>`+card('♧ МОИ ИЗОБРЕТЕНИЯ','<p class="muted">Патенты пока недоступны.</p>')+card('♟ ПРИГЛАСИ ДРУГА','<p>Отправь другу ссылку на игру. Вы сможете играть вместе на одной карте.</p><p class="muted">Привяжи почту в настройках, чтобы входить в своего персонажа с других устройств. Реферальные выплаты пока не подключены.</p>'+btn('Игроки и подключение','panel','Connect'))+card('＄ ЗАРАБОТАТЬ В ИГРЕ',btn('Доставка','panel','Deliveries')+btn('Цели и награды','panel','Goals')+btn('Собрать кассу','panel','Income'))+`</section>`+wishlistSection(state,state.me,true)+`</div>`;}
export function help(state){return guidePage(state);}
