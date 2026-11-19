import {randomInt} from 'node:crypto';
import {generateGear} from './gear-core.js';
import {gearCategories} from './gear-rules.js';
export const dailyRewardRarity=roll=>roll<.6?'common':roll<.9?'uncommon':'rare';
export const weeklyRewardRarity=roll=>roll<.05?'epic':roll<.25?'rare':'uncommon';
import {goalDefinitions,goalPeriod,goalsStatus} from './goals-rules.js';
import {awardXP} from './xp-core.js';
export function syncGoals(p,now=Date.now()){
 p.recurringGoals??={};for(const kind of ['daily','weekly']){const {id}=goalPeriod(kind,now);if(!p.recurringGoals[kind]||p.recurringGoals[kind].id<id)p.recurringGoals[kind]={id,captures:0,income:0,seen:{},claims:[]};const period=p.recurringGoals[kind];period.seen??={};period.claims??=[];period.rewards??={};for(const goal of goalDefinitions[kind]){if(period.claims.includes(goal.id))continue;const old=period.rewards[goal.id];if(!old||kind==='weekly'&&old.rarity==='common'){const rarity=(kind==='daily'?dailyRewardRarity:weeklyRewardRarity)(randomInt(1000000)/1000000);period.rewards[goal.id]=generateGear(gearCategories[randomInt(gearCategories.length)].id,rarity);}}}
}
export function recordGoal(p,kind,value,now=Date.now()){
 if(p.ai)return;syncGoals(p,now);for(const period of ['daily','weekly']){const g=p.recurringGoals[period];if(kind==='captures'){const cap=Math.max(...goalDefinitions[period].filter(x=>x.kind==='captures').map(x=>x.target));if(g.captures<cap&&!g.seen[String(value)]){g.seen[String(value)]=true;g.captures++;}}
 else if(kind==='income')g.income=Math.min(Math.max(...goalDefinitions[period].filter(x=>x.kind==='income').map(x=>x.target)),(g.income||0)+Math.max(0,value));}
}
export function claimRecurringGoal(g,p,a,now=Date.now()){
 syncGoals(p,now);const [kind,date,id]=String(a.id).split(':');if(!['daily','weekly'].includes(kind))throw Error('Неизвестная цель');const status=goalsStatus(p,kind,now),goal=status.goals.find(x=>x.id===id);if(date!==status.id||!goal||goal.claimed||goal.progress<goal.target)throw Error('Награда недоступна');p.recurringGoals[kind].claims.push(id);if(goal.gear){p.gear??=[];p.gear.push({...goal.gear,stats:goal.gear.stats.map(s=>({...s}))});}p.lastGoalReward={id:a.id,cash:goal.cash,xp:goal.xp,gear:goal.gear?{category:goal.gear.category,rarity:goal.gear.rarity}:null,at:now};g.earn(p,goal.cash);awardXP(p,goal.xp,'goal:'+kind+':'+date+':'+id,now);
}
