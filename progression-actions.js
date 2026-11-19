import {acknowledgeVehicleUnlocks} from './assets/vehicle-unlocks.js';
import {unlocks,assertUnlocked} from './progression.js';
import {migrateXP} from './xp-core.js';
import {startTutorial,startBattle} from './combat-core.js';
import {goals} from './content.js';
import {acknowledgeRecruitGuide} from './crew-recruitment.js';
export function dailyGoal(p,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10),template=goals.find(g=>g.id==='claim10');
 return {id:day,name:'Захвати 10 зданий сегодня',target:template.target,reward:template.reward,progress:p.captureDay===day?p.dailyCaptures||0:0,claimed:p.dailyGoalClaims?.includes(day)||false};
}
export function progressionCommand(g,p,a){
 if(!['vehicleUnlocksSeen','gearGuideSeen','crewRecruitGuide','progressionSeen','claimDailyGoal','homeUpgrade','combatTutorial','combatAccept','combatDecline'].includes(a.type))return false;
 migrateXP(p);assertUnlocked(p,a);
 if(a.type==='vehicleUnlocksSeen'){acknowledgeVehicleUnlocks(p,a.ids);return true;}
 if(a.type==='gearGuideSeen'){if(!p.firstGearDrop)throw Error('Сначала найди снаряжение');p.gearGuideSeen=true;return true;}
 if(a.type==='crewRecruitGuide'){acknowledgeRecruitGuide(p);return true;}
 if(a.type==='progressionSeen'){const l=Number(a.id);if(!unlocks.some(u=>u.level===l)||l>p.level)throw Error('Возможность ещё не открыта');if(!p.progressionSeen.includes(l))p.progressionSeen.push(l);return true;}
 if(a.type==='claimDailyGoal')throw Error('Открой обновлённые цели');
 if(a.type==='homeUpgrade'){if(!p.homePoint||g.state.owned[p.homePoint]?.owner!==p.id)throw Error('Сначала выбери личный дом');g.command(p,{type:'repair',id:p.homePoint});return true;}
 if(a.type==='combatTutorial'){startTutorial(g,p);return true;}
 if(a.type==='combatDecline'){delete p.combatInvitation;return true;}
 if(a.type==='combatAccept'){
  const invite=p.combatInvitation,other=g.state.players[invite?.from];if(!invite||invite.id!==a.id||invite.until<Date.now()||!other)throw Error('Вызов истёк');
  startBattle(g,other,p.id,Date.now(),{consent:true});delete p.combatInvitation;return true;
 }
 throw Error('Неизвестное действие развития');
}
