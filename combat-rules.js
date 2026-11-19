// Pure, shared combat math. Randomness and battle settlement belong to the server.
export const combatRules={version:3,guardDuration:1,guardCooldown:8,perfectWindow:.3,heavyEvery:5,heavyWarning:1.2,heavyMultiplier:1.5,range:300,countdown:3000,maxSeconds:60,recovery:60000,gsWeight:.5,baseHit:.97,damageVariance:.05};
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const gsMultiplier=(own,enemy)=>1+combatRules.gsWeight*(own-enemy)/(own+enemy||1);
export function createCombatState(participants){
 const f=participants.map(p=>({...p,health:clamp(p.startHealth??p.stats.health,1,p.stats.health),shield:p.stats.health*p.stats.shield,next:1/p.stats.attackSpeed,attackNo:0,guardAt:-100,guardReadyAt:0,totals:{damage:0,absorbed:0,healing:0,hits:0,crits:0,misses:0}})),frames=[],log=[];
 return {f,frames,log,elapsed:0,finished:false};
}
export function activateGuard(state,id,at){
 const p=state.f.find(p=>p.id===id);if(!p||state.finished)throw Error("Активного боя нет");if(at<p.guardReadyAt)throw Error("Защита восстанавливается");p.guardAt=at;p.guardReadyAt=at+combatRules.guardCooldown;
}
export function advanceCombat(state,target,rng=Math.random){
 const {f,frames,log}=state;let elapsed=state.elapsed;
 while(!state.finished&&f.every(p=>p.health>0)){
  const at=Math.min(...f.map(p=>p.next));if(at>Math.min(target,combatRules.maxSeconds)){if(target>=combatRules.maxSeconds){elapsed=combatRules.maxSeconds;state.finished=true;}break;}elapsed=at;
  const attacks=[];
  for(const [i,a] of f.entries()){
   if(Math.abs(a.next-at)>1e-8)continue;a.next+=1/a.stats.attackSpeed;a.attackNo++;const heavy=a.attackNo%combatRules.heavyEvery===0;const d=f[1-i],s=a.stats;
   const hit=clamp(combatRules.baseHit+s.accuracy-d.stats.evasion,.2,.99);
   if(rng()>=hit){a.totals.misses++;attacks.push({at,from:a.id,to:d.id,miss:true,crit:false,damage:0,absorbed:0,dealt:0,heal:0});continue;}
   const crit=rng()<clamp(s.crit-d.stats.critResist,0,.6),armor=d.stats.defense*(1-clamp(s.penetration,0,.75));
   let damage=s.attack*100/(100+armor)*gsMultiplier(a.score,d.score)*(1-combatRules.damageVariance+2*combatRules.damageVariance*rng())*(crit?Math.max(1,s.critDamage-d.stats.critDefense):1);
   damage*=heavy?combatRules.heavyMultiplier:1;const guarded=heavy&&at>=d.guardAt&&at-d.guardAt<=combatRules.guardDuration,perfect=guarded&&at-d.guardAt<=combatRules.perfectWindow,blocked=guarded?damage*(perfect?.75:.5):0;damage-=blocked;
   attacks.push({at,from:a.id,to:d.id,miss:false,crit,heavy,guarded,perfect,blocked,damage,absorbed:Math.min(d.shield,damage),dealt:0,heal:0});
  }
  // Resolve all attacks at this timestamp before healing: no first-player advantage.
  for(const e of attacks){const a=f.find(p=>p.id===e.from),d=f.find(p=>p.id===e.to);d.shield-=e.absorbed;e.dealt=Math.min(d.health,e.damage-e.absorbed);d.health=Math.max(0,d.health-e.dealt);a.totals.damage+=e.dealt;d.totals.absorbed+=e.absorbed;if(!e.miss)a.totals.hits++;if(e.crit)a.totals.crits++;}
  for(const e of attacks){const a=f.find(p=>p.id===e.from);e.heal=a.health>0?Math.min(a.stats.health-a.health,e.dealt*a.stats.lifesteal):0;a.health+=e.heal;a.totals.healing+=e.heal;}
  log.push(...attacks);frames.push({at,attacks,health:f.map(p=>p.health),shield:f.map(p=>p.shield),totals:f.map(p=>({...p.totals}))});
 }
 state.elapsed=elapsed;if(f.some(p=>p.health<=0))state.finished=true;return state;
}
export function combatResult(state){
 const {f,frames,log,elapsed}=state;
 const alive=f.map(p=>p.health>0),winner=alive[0]&&!alive[1]?f[0].id:alive[1]&&!alive[0]?f[1].id:null;
 return {version:combatRules.version,winner,loser:winner?f.find(p=>p.id!==winner).id:null,draw:!winner,seconds:elapsed,participants:f.map(p=>({id:p.id,name:p.name,emoji:p.emoji,color:p.color,score:p.score,stats:p.stats,startHealth:p.startHealth??p.stats.health,maxHealth:p.stats.health,maxShield:p.stats.health*p.stats.shield,hp:p.health,shield:p.shield,totals:p.totals})),frames,log};
}
export function simulateCombat(participants,rng=Math.random){const state=createCombatState(participants);advanceCombat(state,combatRules.maxSeconds,rng);return combatResult(state);}
export function battleView(battle,now){
 if(battle.live){const result=combatResult(battle.live),elapsed=Math.max(0,(now-battle.startedAt)/1000);return {id:battle.id,version:3,startedAt:battle.startedAt,endsAt:battle.startedAt+60000,status:now<battle.startedAt?"countdown":"fighting",elapsed,participants:result.participants.map((p,i)=>{const f=battle.live.f[i];return {...p,guardAt:f.guardAt,guardReadyAt:f.guardReadyAt,heavyAt:(f.attackNo+1)%combatRules.heavyEvery===0?f.next:null};}),log:result.log.slice(-8),attackCount:result.log.length};}

 const elapsed=Math.max(0,(now-battle.startedAt)/1000),frames=battle.frames.filter(f=>f.at<=elapsed),last=frames.at(-1);
 return {id:battle.id,version:battle.version,startedAt:battle.startedAt,endsAt:battle.startedAt+battle.seconds*1000,status:now<battle.startedAt?'countdown':'fighting',elapsed,
  participants:battle.participants.map((p,i)=>({...p,hp:last?.health[i]??p.startHealth,shield:last?.shield[i]??p.maxShield,totals:last?.totals[i]??{damage:0,absorbed:0,healing:0,hits:0,crits:0,misses:0}})),
  log:frames.flatMap(f=>f.attacks).slice(-8),attackCount:frames.reduce((n,f)=>n+f.attacks.length,0)};
}
