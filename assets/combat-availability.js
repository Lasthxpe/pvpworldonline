import {plantationSeeds} from '../cartel-rules.js';
import {distance} from '../navigation.js';
import {canFight} from '../safe-zones.js';
import {combatRules} from '../combat-rules.js';

// Client-side guidance only. The server still validates every challenge.
export function battleAvailability(p,q,now){
 const no=(code,message,seconds=0)=>({allowed:false,code,message,seconds});
 if(!q||q.online===false)return no('offline','Соперник не в сети.');
 if(p.id===q.id)return no('self','Выбери другого игрока.');
 if(p.activeFight||q.activeFight||p.territoryFight||q.territoryFight)return no('busy',p.activeFight||p.territoryFight?'Ты уже участвуешь в бою.':'Соперник уже участвует в бою.');
 if(!canFight(p,q,now))return no('safe','В безопасной зоне бой недоступен.');
 if(distance(p.pos,q.pos)>combatRules.range)return no('range','Подойди к сопернику на '+combatRules.range+' м.');
 const ownUntil=Math.max(p.combatUntil||0,p.defeatedUntil||0),enemyUntil=Math.max(q.combatUntil||0,q.defeatedUntil||0);
 if(Math.max(ownUntil,enemyUntil)>now){
  const seconds=Math.ceil((Math.max(ownUntil,enemyUntil)-now)/1000);
  return no('recovery',(ownUntil>=enemyUntil?'Ты восстанавливаешься.':'Соперник восстанавливается.')+' Повторный бой через '+seconds+' с.',seconds);
 }
 return {allowed:true,code:'ready',message:'Можно начать бой.',seconds:0};
}

// Zone combat is mandatory for the challenged player, regardless of the challenger's side of the boundary.
export function plantationCombatSite(target,sites=plantationSeeds){
 if(!target?.pos)return null;
 return Object.values(sites).find(site=>{const definition=site.definition||site;return definition.center&&distance(target.pos,definition.center)<=definition.radius;})||null;
}
