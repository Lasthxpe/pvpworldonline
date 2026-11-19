import {esc} from '../gear-display.js';
import {accountingNames} from './accounting-labels.js';
export const accountingMoney=n=>'$'+Number(n||0).toLocaleString('ru-RU',{maximumFractionDigits:2});
const money=accountingMoney,hourMs=3600000;
// Presentation only: the audited ledger and archive cursor always retain raw charges.
export function groupAccountingEntries(entries){
 const rows=[],hours=new Map();
 for(const e of entries.slice().sort((a,b)=>b.at-a.at)){
  if(e.type!=='protectionAuto'){rows.push(e);continue;}
  const hour=Math.floor(e.at/hourMs);let group=hours.get(hour);
  if(!group){group={...e,grouped:true,hour,entries:[],delta:0,cents:0};hours.set(hour,group);rows.push(group);}
  group.entries.push(e);group.cents+=Math.round(e.delta*100);group.delta=group.cents/100;
 }
 return rows;
}
const charges=n=>n+' '+(n%10===1&&n%100!==11?'списание':[2,3,4].includes(n%10)&&![12,13,14].includes(n%100)?'списания':'списаний');
const time=at=>new Date(at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
export function accountingEntryMarkup(e,fullDate=false){
 const label=e.type==='bank'&&e.delta>0?'Банк: снятие вклада':accountingNames[e.type]||(e.delta>0?'Прочие поступления':'Прочие расходы');
 const range=e.grouped?`${time(e.hour*hourMs)}–${time((e.hour+1)*hourMs-1)} · ${charges(e.entries.length)}`:time(e.at);
 const date=fullDate?new Date(e.at).toLocaleDateString('ru-RU')+' · ':'';
 const inner=`<div><b>${esc(label)}</b><small>${date}${range} · остаток ${money(e.balance)}</small></div><strong class="${e.delta>0?'positive':'negative'}">${e.delta>0?'+':'−'}${money(Math.abs(e.delta))}</strong>`;
 return e.grouped?`<details class="journal-protection-group" data-hour="${e.hour}"><summary class="journal-row">${inner}</summary><div class="journal-protection-charges">${e.entries.map(x=>`<div><time>${time(x.at)}</time><b>−${money(Math.abs(x.delta))}</b></div>`).join('')}</div></details>`:`<div class="journal-row">${inner}</div>`;
}
