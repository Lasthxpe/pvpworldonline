import {syncCampaign} from './campaign-core.js';
import {assertUnlocked} from './progression.js';
import {victoryXP} from './xp-core.js';
import {contestedRules} from './assets/contested-world.js';
import {randomUUID,randomInt} from 'node:crypto';
import {gearScore,combatStats} from './gear-rules.js';
import {combatRules,simulateCombat,battleView,createCombatState,advanceCombat,activateGuard,combatResult} from './combat-rules.js';
import {canFight} from './safe-zones.js';
import {distance} from './navigation.js';
import {plantationCombatSite} from './assets/combat-availability.js';
const random=()=>randomInt(0,2**32)/2**32;
export function resolveGearFight(a,b,rng=random){
 const result=simulateCombat([a,b].map(p=>({id:p.id,name:p.name,avatarId:p.avatarId||null,emoji:p.emoji||'👤',color:p.color,score:gearScore(p),stats:combatStats(p),startHealth:Math.max(1,Math.min(combatStats(p).health,p.gearHealth??combatStats(p).health))})),rng);
 return {id:randomUUID(),at:Date.now(),...result};
}
export function startBattle(g,p,id,now=Date.now(),{territory,plantation,consent=false}={}){
 const q=g.state.players[id];if(!q||(!territory&&!q.ai&&!g.online?.has(q.id)))throw Error('Игрок не в сети');
 if(p.id===q.id)throw Error('Выбери другого игрока');
 if(!territory&&!canFight(p,q,now))throw Error('В безопасной зоне бой недоступен');
 if(!territory&&distance(p.pos,q.pos)>combatRules.range)throw Error('Подойди к игроку на '+combatRules.range+' м');
 if([p,q].some(x=>x.activeFight||x.territoryFight||(!territory&&Math.max(x.combatUntil||0,x.defeatedUntil||0)>now)))throw Error('Игрок пока не готов к бою');
 assertUnlocked(p,{type:'gearFight'});assertUnlocked(q,{type:'gearFight'});
 const zone=!territory&&plantationCombatSite(q,g.state.plantations||{});if(zone){consent=true;plantation={id:zone.id,attemptId:zone.attempt?.id,attacker:zone.attempt?.attacker};}
 // Outside plantation zones, ordinary human encounters require consent.
 if(!territory&&!q.ai&&!consent){q.combatInvitation={id:randomUUID(),from:p.id,name:p.name,until:now+60000};return q.combatInvitation.id;}
 const participants=[p,q].map(x=>({id:x.id,name:x.name,avatarId:x.avatarId||null,emoji:x.emoji,color:x.color,score:gearScore(x),stats:combatStats(x),startHealth:territory?combatStats(x).health:Math.max(1,Math.min(combatStats(x).health,x.gearHealth??combatStats(x).health))}));
 const battle={territory,plantation,id:randomUUID(),version:3,seconds:60,participants,live:createCombatState(participants),at:now,startedAt:now+combatRules.countdown,pausedJobs:Object.fromEntries([p,q].map(x=>[x.id,x.jobs.map(j=>({...j}))]))};g.state.battles??={};g.state.battles[battle.id]=battle;
 for(const player of [p,q]){delete player.combatInvitation;if(territory&&player.id===territory.owner){player.territoryFight=battle.id;continue;}player.activeFight=battle.id;player.combatUntil=battle.startedAt+battle.seconds*1000;player.jobs=[];g.beginMotion(player,[]);}
 return battle.id;
}
function settle(g,battle,now){
 const result={...battle,...(battle.live?combatResult(battle.live):{}),...(battle.reason?{winner:battle.winner,loser:battle.loser,draw:false,reason:battle.reason,seconds:battle.seconds}:{})};delete result.live;delete result.frames;delete result.surrenderBy;delete result.pausedJobs;delete result.guide;
 if(battle.tutorial){const p=g.state.players[battle.tutorial];if(p){if(battle.reason!=='surrender'){result.winner=p.id;result.loser=result.participants.find(f=>f.id!==p.id).id;result.draw=false;result.reason='tutorial';p.combatTutorialCompleted=true;if(p.campaign?.active){p.campaign.facts.battle=true;if(p.campaign.chapter===5&&p.campaign.learned?.guard)p.campaign.learned.battle=true;}}if(battle.healthBefore===undefined)delete p.gearHealth;else p.gearHealth=battle.healthBefore;p.lastGearFight=result;delete p.activeFight;p.combatUntil=now;p.jobs=battle.pausedJobs?.[p.id]||[];syncCampaign(g,p);}delete g.state.battles[battle.id];return;}
 victoryXP(g,battle,result,now);
 if(battle.territory){const t=battle.territory;g.state.contestedCooldowns??={};g.state.contestedCooldowns[t.sector]=now+contestedRules.cooldownMs;if(result.winner===t.attacker){g.state.contestedWindows??={};g.state.contestedWindows[t.sector]={...t,until:now+contestedRules.windowMs};}}
 for(const f of result.participants){const p=g.state.players[f.id];if(!p)continue;if(battle.territory&&p.id===battle.territory.owner){p.lastGearFight=result;delete p.territoryFight;if(result.winner===p.id)p.gearWins=(p.gearWins||0)+1;if(result.loser===p.id)p.gearLosses=(p.gearLosses||0)+1;continue;}p.gearHealth=Math.max(1,f.hp);p.lastGearFight=result;p.jobs=battle.pausedJobs?.[p.id]||[];delete p.activeFight;p.combatUntil=now;
  if(result.winner===p.id)p.gearWins=(p.gearWins||0)+1;
  if(result.loser===p.id){p.gearLosses=(p.gearLosses||0)+1;p.defeatedUntil=now+combatRules.recovery;}
 }
 g.onBattleSettled?.(battle,result,now);delete g.state.battles[battle.id];
}
export function tickBattles(g,now=Date.now()){
 const wallNow=now;for(const battle of Object.values(g.state.battles||{})){const pending=[...(g.pendingGuardInputs?.values()||[])].filter(input=>input.battleId===battle.id);const battleNow=pending.length?Math.min(wallNow,...pending.map(input=>input.at)):wallNow;
  if(battle.guide?.pausedAt!=null){readyLessonGuard(battle);continue;}
  if(battle.guide?.step==='watch'){const warningAt=(combatRules.heavyEvery/battle.live.f[1].stats.attackSpeed)-.25;if((battleNow-battle.startedAt)/1000>=warningAt){advanceCombat(battle.live,warningAt,()=>.5);pauseLesson(battle,'guard',warningAt,battleNow);continue;}}
  if(battle.tutorial&&battleNow>=battle.startedAt+30000){const enemy=battle.live.f.find(f=>f.id!==battle.tutorial);enemy.health=0;battle.live.finished=true;battle.live.elapsed=30;settle(g,battle,battleNow);continue;}
  if(battle.live){advanceCombat(battle.live,Math.max(0,(battleNow-battle.startedAt)/1000),battle.tutorial?()=>.5:random);if(battle.guide?.step==='blocked'&&battle.live.log.some(e=>e.to===battle.tutorial&&e.heavy&&e.guarded)){pauseLesson(battle,'result',battle.live.elapsed,battleNow);continue;}if(battle.live.finished){settle(g,battle,battleNow);continue;}for(const f of battle.live.f){const p=g.state.players[f.id];const enemy=battle.live.f.find(x=>x.id!==f.id);if(p?.ai&&(enemy.attackNo+1)%combatRules.heavyEvery===0&&enemy.next-battle.live.elapsed>.3&&enemy.next-battle.live.elapsed<.9&&battle.live.elapsed>=f.guardReadyAt&&random()<.15)activateGuard(battle.live,f.id,battle.live.elapsed);}}
  if(battleNow>=battle.startedAt+battle.seconds*1000){settle(g,battle,battleNow);continue;}
  const view=battleView(battle,battleNow);for(const f of view.participants){const p=g.state.players[f.id];if(p&&!(battle.territory&&p.id===battle.territory.owner))p.gearHealth=Math.max(1,f.hp);}
 }
}
export function surrenderBattle(g,p,now=Date.now()){
 const battle=g.state.battles?.[p.activeFight||p.territoryFight];if(!battle)throw Error('Активного боя нет');
 tickBattles(g,now);if(!g.state.battles[battle.id])return;
 const observedAt=battle.guide?.pausedAt??now,current=battleView(battle,observedAt);battle.participants=current.participants;battle.log=(battle.live?.frames||battle.frames).filter(f=>f.at<=Math.max(0,(observedAt-battle.startedAt)/1000)).flatMap(f=>f.attacks);battle.seconds=Math.max(0,(observedAt-battle.startedAt)/1000);battle.winner=battle.participants.find(q=>q.id!==p.id).id;battle.loser=p.id;battle.draw=false;battle.reason='surrender';settle(g,battle,now);
}
export function currentBattle(g,p,now=Date.now()){const battle=g.state.battles?.[p.activeFight||p.territoryFight];return battle?{...battleView(battle,battle.guide?.pausedAt??now),guide:battle.guide||null,territory:battle.territory||null,plantation:battle.plantation||null,tutorial:!!battle.tutorial}:null;}

// Only the frozen teaching step forgives an early Guard. Normal PvP cooldowns stay intact.
function readyLessonGuard(battle){if(!battle.tutorial||battle.guide?.step!=='guard'||battle.guide.pausedAt==null)return;const f=battle.live?.f.find(f=>f.id===battle.tutorial);if(!f)return;const elapsed=Math.max(0,(battle.guide.pausedAt-battle.startedAt)/1000);f.guardReadyAt=Math.min(f.guardReadyAt||0,elapsed);if(elapsed-f.guardAt<=combatRules.guardDuration)f.guardAt=-100;}
function pauseLesson(battle,step,elapsed,now){battle.startedAt=now-elapsed*1000;battle.guide.step=step;battle.guide.pausedAt=now;readyLessonGuard(battle);}
function resumeLesson(battle,p,now){battle.startedAt+=now-battle.guide.pausedAt;delete battle.guide.pausedAt;p.combatUntil=battle.startedAt+30000;}
export function continueCombatLesson(g,p,step,now=Date.now()){
 const battle=g.state.battles?.[p.activeFight];if(battle?.tutorial!==p.id||!battle.guide)throw Error('Учебного боя нет');
 if(step!==battle.guide.step)return; // stale/double clicks never skip the next lesson
 if(!['intro','result'].includes(step)||battle.guide.pausedAt==null)throw Error('Сначала примени защиту');
 resumeLesson(battle,p,now);battle.guide.step=step==='intro'?'watch':'done';
}
export function guardBattle(g,p,now=g._commandAt??Date.now()){
 tickBattles(g,now);const battle=g.state.battles?.[p.activeFight||p.territoryFight];if(!battle?.live)throw Error('Активного боя нет');
 if(battle.guide?.pausedAt!=null){if(battle.guide.step!=='guard')throw Error('Сначала продолжи обучение');resumeLesson(battle,p,now);battle.guide.step='blocked';}
 if(now<battle.startedAt)throw Error('Дождись начала боя');activateGuard(battle.live,p.id,(now-battle.startedAt)/1000);
}

// Reuses the live combat/Guard renderer. The opponent never enters the player/world tables.
export function startTutorial(g,p,now=Date.now()){
 assertUnlocked(p,{type:'combatTutorial'});if(p.activeFight||p.territoryFight)throw Error('Сначала заверши текущий бой');
 const own=combatStats(p),participants=[{id:p.id,name:p.name,avatarId:p.avatarId||null,emoji:p.emoji,color:p.color,score:gearScore(p),stats:{...own,health:Math.max(own.health,10000)},startHealth:Math.max(own.health,10000)},
 {id:'tutorial-'+p.id,name:'Учебная тень',emoji:'🥷',color:'#8996a9',score:0,stats:{...own,attack:1,attackSpeed:1,health:Math.max(own.attack*25,2500),defense:0,crit:0,lifesteal:0,evasion:0,shield:0},startHealth:Math.max(own.attack*25,2500)}];
 const battle={id:randomUUID(),tutorial:p.id,healthBefore:p.gearHealth,version:3,seconds:30,participants,live:createCombatState(participants),at:now,startedAt:now+combatRules.countdown,pausedJobs:{[p.id]:p.jobs.map(j=>({...j}))}};
 if(!p.combatTutorialCompleted&&(!p.lastGearFight||p.lastGearFight.tutorial))battle.guide={step:'intro',pausedAt:now};
 g.state.battles??={};g.state.battles[battle.id]=battle;p.activeFight=battle.id;p.combatUntil=battle.startedAt+30000;p.jobs=[];g.beginMotion(p,[]);return battle.id;
}
