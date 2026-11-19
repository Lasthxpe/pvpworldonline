// Pace automatic education, not player actions or urgent game alerts.
// The normal world render advances this state; no polling or server queue.
export const guidanceTiming={welcome:1200,arrival:8000,between:6000};
export class GuidancePacer{
 constructor(){this.player=null;}
 opened(){this.wasBusy=true;}
 ready({id,now,busy=false,blocked=false,primary=false}){
  if(this.player!==id){this.player=id;this.arrived=now;this.nextAt=now;this.wasBusy=false;}
  if(busy)this.wasBusy=true;
  else if(this.wasBusy){this.wasBusy=false;this.nextAt=now+guidanceTiming.between;}
  return !busy&&!blocked&&now>=Math.max(this.nextAt,this.arrived+(primary?guidanceTiming.welcome:guidanceTiming.arrival));
 }
}
const pacer=new GuidancePacer();
export function guidanceOpened(){pacer.opened();}
// A visible legacy guide/toast owns the slot until ready() observes its close.
export const guidanceQuietUntil=()=>pacer.wasBusy?Infinity:pacer.nextAt||0;
const surfaces='#first-vehicle-guide,#tutorial-coach,dialog[open],#intro-campaign-hint,#crew-recruit-guide,#gear-first-guide,#mining-guide-hint,.account-save-guide,.city-protection-notice,#progression-hint,#friend-alert,#cartel-alert,#combat-invite';
export function guidanceReady(state,{primary=false}={}){
 const p=state.me,join=document.querySelector('#join'),toast=document.querySelector('#toast');
 return pacer.ready({id:p.id,now:performance.now(),primary,
  busy:!!document.querySelector(surfaces)||!!(toast?.style.display&&toast.style.display!=='none'),
  blocked:document.hidden||!!p.activeFight||!!state.combat||!!p.territoryFight||document.body.classList.contains('panel-open')||!!(join&&join.style.display!=='none')||!primary&&(p.introGuideStage===0||p.introGuideStage===1)
 });
}
