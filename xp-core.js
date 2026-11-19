import {specializationSpent} from './specialization-rules.js';
import {firstVehicleRules} from './assets/first-vehicle-rules.js';
import {xpRules,xpForLevel,xpToNext,legacyLevel,levelFromXP,specializationMilestones,specializationPointsAt} from './xp-rules.js';
export function syncMilestones(p){p.specialization??={grants:[],spent:0};p.specialization.ranks??={};p.specialization.grants??=[];p.specialization.spent=specializationSpent(p);for(const l of specializationMilestones)if(p.level>=l&&!p.specialization.grants.includes(l))p.specialization.grants.push(l);p.specialization.grants=specializationMilestones.filter(l=>p.level>=l);p.specialization.total=p.specialization.grants.reduce((n,l)=>n+specializationPointsAt(l),0);p.specialization.available=Math.max(0,p.specialization.total-p.specialization.spent);}
export function migrateXP(p,{fresh=false}={}){
 if(p.xpVersion===1){p.level=levelFromXP(p.xp||0);syncMilestones(p);return;}
 const old=legacyLevel(p),points=Math.max(p.progressPoints||0,(p.captured||0)+Math.floor((p.earned||0)/500)+(p.gearExperience||0));
 p.legacyProgression={level:old,points,migratedAt:Date.now()};
 const l=fresh?1:Math.min(50,old),fraction=Math.max(0,Math.min(.999999,(points-.84*(old-1)**2)/(.84*(old**2-(old-1)**2))));
 p.xp=fresh?0:xpForLevel(l)+(l<50?Math.floor(fraction*xpToNext(l)):0);p.level=l;p.xpVersion=1;
 p.progressionSeen=fresh?[]:[1,2,3,4,5,6,7,8,10].filter(n=>n<=l);p.progressionRevision=0;p.pvpXPHistory??={};
 // Preserve earned access in old saves. Future levels still follow the new schedule.
 if(!fresh){p.legacyAccess={protection:true,gearUpgrade:true,gearCraft:true,gearList:true,gearBuy:true,gearOffer:true,gearAcceptOffer:true,gearFight:true,claimGoal:true};p.legacyCrewLimit=p.crew||0;}
 syncMilestones(p);
}
export function awardXP(p,amount,source,now=Date.now()){
 migrateXP(p);if(!Number.isFinite(amount)||amount<=0)return 0;
 const before=p.level;p.xp+=amount;p.level=levelFromXP(p.xp);syncMilestones(p);
 if(before<firstVehicleRules.level&&p.level>=firstVehicleRules.level&&p.firstVehicle?.eligible)p.firstVehicle.reachedAt??=now;
 p.lastXP={amount,source,at:now};if(p.level>before){p.progressionRevision=(p.progressionRevision||0)+1;p.lastLevelUp={from:before,to:p.level,at:now};}return amount;
}
export function captureXP(g,p,q,now=Date.now()){
 const o=g.state.owned[q.id];if(o?.owner!==p.id)return 0;o.xpByPlayer??={};
 if(o.xpByPlayer[p.id]!==undefined&&now-o.xpByPlayer[p.id]<xpRules.captureCooldownMs)return 0;
 for(const [id,at]of Object.entries(o.xpByPlayer))if(now-at>=xpRules.captureCooldownMs)delete o.xpByPlayer[id];
 o.xpByPlayer[p.id]=now;return awardXP(p,q.contestedZone?xpRules.contestedCapture:xpRules.ordinaryCapture,'capture',now);
}
export function combatPower(f){const s=f.stats;return Math.max(1,s.attack*s.attackSpeed*(1+s.crit*Math.max(0,s.critDamage-1))*(1+s.accuracy+s.penetration+s.lifesteal)*(s.health*(1+s.shield))*(1+s.defense/100)*(1+s.evasion+s.critResist)*(1+(f.score||0)/200));}
export function victoryXP(g,battle,result,now){
 if(battle.tutorial||battle.xpSettled||!result.winner||result.reason==='surrender')return 0;battle.xpSettled=true;
 const winner=g.state.players[result.winner],opponent=result.participants.find(f=>f.id!==result.winner);if(!winner||!opponent)return 0;
 const fighters=result.participants;if(result.seconds<xpRules.pvpMinSeconds||fighters.some(f=>(f.totals?.damage||0)<f.stats.health*xpRules.pvpMinDamageFraction))return 0;
 const powers=fighters.map(combatPower);if(Math.max(...powers)/Math.min(...powers)>xpRules.pvpMaxPowerRatio)return 0;
 migrateXP(winner);const visits=(winner.pvpXPHistory[opponent.id]||[]).filter(at=>now-at<xpRules.opponentWindowMs),factor=xpRules.repeatVictoryFactors[visits.length]||0;
 winner.pvpXPHistory[opponent.id]=[...visits,now].slice(-3);return awardXP(winner,xpRules.pvpVictory*factor,'pvp',now);
}
