export const firstCaptureRecapText='Первый захват засчитан. Оставайся в радиусе дома до конца таймера — двигаться можно. Доход твоих домов копится в кассах.';

export function needsFirstCaptureRecap(p){
 const c=p.campaign;
 return !p.ai&&!!c?.active&&c.version>=3&&c.chapter===0&&!c.completedAt&&c.captures>0;
}
const canPresent=(p,ready,expanded,hints)=>p.introGuideStage>=2&&ready&&expanded&&hints;

// Presentation only: no player mutations, rewards, timers, requests or world scans.
export class FirstCaptureRecap{
 constructor(){this.seen=new Set();this.active=null;this.player=null;}
 visible(p,{ready=false,expanded=true,hints=true}={}){
  if(this.player!==p.id){this.player=p.id;this.active=null;}
  if(!needsFirstCaptureRecap(p)){
   this.active=null;return false;
  }
  if(!canPresent(p,ready,expanded,hints))return false;
  if(this.active===p.id)return true;
  if(this.seen.has(p.id))return false;
  this.seen.add(p.id);this.active=p.id;
  if(this.seen.size>32)this.seen.delete(this.seen.values().next().value);
  return true;
 }
 dismiss(id){if(this.active===id)this.active=null;}
}
