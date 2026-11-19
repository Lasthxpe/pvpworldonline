import {finalizeDueAccount} from './backend/account-deletion.js';
import {totalCashbox,hireCost} from './economy-rules.js';
import {gearSlots,slotCategory,gearItemScore} from './gear-rules.js';
import {crewCap,level,radius,vehicles} from './catalog.js';
import {distance} from './navigation.js';
import {protectedPoint} from './empire-core.js';
import {requirement} from './progression.js';

// Decisions are staggered; movement, capture, income and purchases remain authoritative.
export class AIPlayers {
 constructor(game,{count=5}={}) {
  this.game=game;retireLegacyAI(game);this.clock=0;this.cursor=0;this.wait=0;
  const human=Object.values(game.state.players).find(p=>!p.ai);
  const anchors=[human?.pos||[34.776,32.067],human?.pos||[34.78,32.07],[34.99,32.8],[35.22,31.78],[34.80,31.25],[34.95,29.56]];
  const names=['Север','Искра','Кедр','Луна','Атлас','Ветер'];
  const colors=['#edaa45','#a78bfa','#28c49c','#eb75a2','#50b9e9','#e87949'];
  this.ids=[];
  for(let i=0;i<count;i++) {
   const id='ai-player-'+i;if(retiredAIIds.includes(id))continue;let p=game.state.players[id];if(p?.deleted||p?.aiRetired)continue;
   if(!p){
    const anchor=anchors[i%anchors.length];
    const nearby=game.nearby(anchor,2000).filter(q=>!game.state.owned[q.id]&&!protectedPoint(game,q));
    nearby.sort((a,b)=>distance(a.center,anchor)-distance(b.center,anchor));
    const target=nearby[Math.min(nearby.length-1,20+i*40)]||game.points[Math.floor(game.points.length*(i+.5)/count)];
    if(!target)continue;
    p=game.join(id,names[i%names.length]+' · AI');
    p.pos=[...(game.router.nearest?.(target.center,0)?.point||target.center)];
    p.color=colors[i%colors.length];p.emoji=['🦊','🌟','🌲','🌙','🦁','🦅'][i%6];
   }
   p.ai=true;p.aiState??={decisions:0,recent:[]};this.ids.push(id);
  }
 }
 command(p,a){if(level(p)<requirement(a))return false;try{this.game.command(p,a);return true}catch{return false}}
 tick(dt){
  this.clock+=dt;this.wait-=dt;if(this.wait>0||!this.ids.length)return;
  // At most one planner runs per server tick, once per bot every 12 seconds.
  this.wait=12/this.ids.length;
  const p=this.game.state.players[this.ids[this.cursor++%this.ids.length]];
  if(p)this.decide(p);
 }
 decide(p){
  const g=this.game,s=p.aiState;if(p.activeFight)return;s.decisions++;s.recent??=[];
  // Equip naturally earned gear through the same authoritative commands as humans.
  for(const slot of gearSlots){const worn=p.gear?.find(i=>i.uid===p.gearEquipped?.[slot]),candidate=(p.gear||[]).filter(i=>i.category===slotCategory(slot)&&(!Object.values(p.gearEquipped||{}).includes(i.uid)||i.uid===worn?.uid)).sort((a,b)=>gearItemScore(b)-gearItemScore(a))[0];if(candidate&&(!worn||gearItemScore(candidate)>gearItemScore(worn)))this.command(p,{type:'gearEquip',id:candidate.uid,slot});}
  if((p.defeatedUntil||0)>Date.now())return;
  if(totalCashbox(p)>=1)this.command(p,{type:'collect'});
  // One investment per decision, with reserves instead of immediate spending sprees.
  let invested=false;
  if(!p.garage.includes('primus')&&p.cash>=3000)invested=this.command(p,{type:'buyVehicle',id:'primus'});
  const best=vehicles.filter(v=>p.garage.includes(v.id)).sort((a,b)=>b.speed-a.speed)[0];
  if(!p.route.length&&best&&best.id!==p.vehicle)this.command(p,{type:'vehicle',id:best.id});
  if(!invested&&p.crew<Math.min(4,crewCap(p))&&(p.crew===0||p.cash>=hireCost(p)+500))invested=this.command(p,{type:'hire'});
  if(!invested){const next=vehicles.find(v=>v.price>0&&!p.garage.includes(v.id)&&v.speed>(best?.speed||0)&&p.cash>=v.price+1000&&level(p)>=requirement({type:'buyVehicle',id:v.id}));if(next)this.command(p,{type:'buyVehicle',id:next.id})}
  if(p.route.length||p.jobs.length)return;
  if(p.energy<100&&p.cash>=1000&&distance(p.pos,g.foodPoint.center)<40)this.command(p,{type:'burger',id:g.foodPoint.id});
  const valid=q=>!g.state.owned[q.id]&&!protectedPoint(g,q);
  const local=g.nearby(p.pos,radius(p)).some(q=>valid(q)&&distance(q.center,p.pos)<=radius(p));
  if(local)return; // The regular capture loop assigns all available crew slots.
  // Occasional pauses make exploration less mechanical; no teleporting or free resources.
  if(s.decisions%5===0)return;
  const reach=s.decisions%8===0?6000:1800;
  const choices=g.nearby(p.pos,reach).filter(q=>valid(q)&&!s.recent.includes(q.id)&&distance(q.center,p.pos)<=reach);
  choices.sort((a,b)=>distance(a.center,p.pos)-distance(b.center,p.pos));
  const target=choices[Math.min(choices.length-1,s.decisions%7)];
  if(!target){s.recent=[];return}
  s.recent.push(target.id);s.recent=s.recent.slice(-30);
  this.command(p,{type:'move',to:target.center});
 }
}

// Fixed retirement list, independent of later environment/count changes.
export const retiredAIIds=Object.freeze([5,6,7,8,9].map(n=>'ai-player-'+n));
export function retireLegacyAI(game,now=Date.now()){
 const retired=[];for(const id of retiredAIIds){const p=game.state.players[id];if(!p?.ai||p.deleted)continue;
  game.state.accountLifecycle??={};game.state.accountLifecycle[id]??={requestedAt:now,deleteAfter:now};
  p.route=[];p.jobs=[];p.motion=null;if(p.commerce?.autoCapture)p.commerce.autoCapture.enabled=false;
  if(finalizeDueAccount(game,now,id)){Object.assign(game.state.players[id],{ai:true,aiRetired:true});retired.push(id);}
 }return retired;
}
