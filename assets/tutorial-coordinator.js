import {tutorialLessons,lessonById,lessonEligible,lessonStatus} from './tutorial-rules.js';
import {selectGuideArticle} from './guide-ui.js';
import {guidanceOpened} from './guidance-flow.js';
import {interfaceIcon} from './interface-icons.js';
// Pure arbitration is also exercised without a DOM or a running game.
export class TutorialScheduler{
 constructor(){this.reset(null);}
 reset(id){this.player=id;this.active=null;this.manual=null;this.manualContext=null;}
 request(id,context=null){this.manual=id;this.manualContext=context;}
 choose(p,{context,blocked=false,busy=false}){
  if(this.player!==p.id)this.reset(p.id);
  if(blocked||busy)return null;
  if(!this.manual)return null;
  if(this.manualContext&&context!==this.manualContext){this.manual=null;this.manualContext=null;return null;}
  const l=lessonById(this.manual);return lessonEligible(p,l)?l:null;
 }
 shown(l){this.active=l.id;this.manual=null;this.manualContext=null;}
 closed(){this.active=null;}
}
export const tutorialScheduler=new TutorialScheduler();
const otherEducation='#first-vehicle-guide,#intro-campaign-hint,#crew-recruit-guide,#gear-first-guide,#mining-guide-hint,.account-save-guide,.city-protection-notice,#progression-hint,#friend-alert,#cartel-alert,#combat-invite';
const visitsInFlight=new Set();
let card=null,current=null,manual=false,controls=null,pending=false,lastPosition='',target=null,suspended=false,originContext='',resumeAt=0,following=false,measurements=null,completedAtStart=false;
function resolveTarget(selector){return [...document.querySelectorAll(selector)].find(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden';})||null;}
function removeCard(){card?.remove();card=null;target?.classList.remove('tutorial-target');target=null;lastPosition='';measurements=null;}
export function tutorialContext(panel,gearTab,cartelTab){if(panel==='Clans'&&cartelTab==='headquarters')return 'headquarters';return panel==='Gear'?({craft:'Workshop',market:'MarketGear',trade:'Trade',combat:'Combat'}[gearTab]||'Gear'):panel||'Map';}
export function requestTutorial(id,state,c){const l=lessonById(id);if(!lessonEligible(state.me,l))return false;if(tutorialScheduler.player!==state.me.id)tutorialScheduler.reset(state.me.id,performance.now());removeCard();current=null;suspended=false;following=false;document.querySelectorAll('#intro-campaign-hint,#mining-guide-hint,.account-save-guide,.city-protection-notice,#progression-hint').forEach(e=>e.remove());tutorialScheduler.request(id,l.context||l.panel);c.navigate(l);if(unsafe(state))c.toast?.('Подсказка появится после завершения важного действия.');return true;}
export function criticalGuidanceState(state){const p=state.me;return !!p.activeFight||!!p.territoryFight||!!state.combat;}
function unsafe(state){const join=document.querySelector('#join');return document.hidden||criticalGuidanceState(state)||!!document.querySelector('dialog[open],.legal-overlay,[data-checkout-active]')||!!(join&&join.style.display!=='none');}
export function lessonContextMatches(l,context,origin,following=false){return context===(following?(l.context||l.panel):origin);}
export function helpAvailable(p,id){const l=lessonById(id);return lessonEligible(p,l)&&!['completed','dismissed','deferred'].includes(lessonStatus(p,l));}
export function updateHelpInvitations(state){
 // A small marker replaces the automatic third-capture recruitment popup.
 const crew=helpAvailable(state.me,'crew')&&state.me.crew===0;
 document.querySelectorAll('#nav [data-menu="Crew"] .dock-glyph').forEach(el=>el.classList.toggle('help-available',crew));
}
export function campaignHelpLesson(destination,p){
 return ({Protection:'protection',Crew:'crew',Home:'home',Starter:p.campaign?.learned?.equipped?'enhancement':'equipment',Workshop:'workshop',Combat:'combat',MarketGear:'market',Listing:'market',Compare:'market',Trade:'trading',Daily:'goals',Clans:'cartels',Specializations:'specializations'})[destination]||null;
}
export function updateTutorials(state,c){
 const now=performance.now(),p=state.me;controls=c;
 if(tutorialScheduler.player!==p.id){removeCard();current=null;suspended=false;following=false;tutorialScheduler.reset(p.id,now);}
 const context=tutorialContext(c.panel,c.gearTab,c.cartelTab);
 const busy=!!document.querySelector(otherEducation),blocked=unsafe(state);
 document.body.classList.toggle('guidance-suspended',blocked);
 if(p.activeFight||p.territoryFight||state.combat)document.querySelectorAll('dialog.intro-dialog,dialog#mining-intro').forEach(d=>{d.close();d.remove();});
 const visited=tutorialLessons.find(l=>(l.context||l.panel)===context&&lessonEligible(p,l));if(visited&&!p.tutorials?.visits?.[visited.id]&&!visitsInFlight.has(p.id+':'+visited.id)){const key=p.id+':'+visited.id;visitsInFlight.add(key);c.action({type:'tutorialEvent',id:visited.id,event:'visit'}).then(ok=>{if(!ok)visitsInFlight.delete(key);});}
 if(current){
  const finishedEncounter=current.id==='combat'&&p.combatTutorialCompleted||current.id==='mining'&&p.miningGuide?.completed;
  if(!pending&&(!manual&&lessonStatus(p,current)==='completed'||!completedAtStart&&finishedEncounter)){removeCard();current=null;suspended=false;tutorialScheduler.closed(now);return;}
  // Check relevance before resuming: removed DOM cannot retain follow state.
  if(!lessonContextMatches(current,context,originContext,following)){removeCard();current=null;suspended=false;tutorialScheduler.closed(now);return;}
  if(blocked||busy){if(card){removeCard();suspended=true;}resumeAt=0;return;}
  if(!card&&suspended){if(!resumeAt)resumeAt=now+1200;if(now<resumeAt)return;mount(current,state);suspended=false;}
  if(card)positionCard();return;
 }
 const l=tutorialScheduler.choose(p,{now,context,blocked,busy});if(!l)return;
 manual=tutorialScheduler.manual===l.id;current=l;originContext=context;following=l.id!=='mining'||!!p.miningGuide?.started;suspended=false;completedAtStart=lessonStatus(p,l)==='completed'||l.id==='combat'&&!!p.combatTutorialCompleted||l.id==='mining'&&!!p.miningGuide?.completed;tutorialScheduler.shown(l,now);mount(l,state);send('shown');
}
async function send(event){if(!current||pending)return false;pending=true;const id=current.id;try{return await controls.action({type:'tutorialEvent',id,event});}finally{pending=false;}}
function mount(l,state){
 removeCard();card=document.createElement('aside');card.id='tutorial-coach';card.className='tutorial-coach';const ownCard=card;card.setAttribute('role','region');card.setAttribute('aria-label','Обучение: '+l.title);if(following)card.dataset.follow='true';
 const heading=document.createElement('div');heading.className='tutorial-heading';heading.innerHTML=interfaceIcon('help');const text=document.createElement('div');text.innerHTML='<small>КАК ИГРАТЬ · '+(completedAtStart?'ПОВТОР':'ПО ШАГАМ')+'</small>';const h=document.createElement('h3');h.textContent=l.title;text.append(h);heading.append(text);card.append(heading);
 const body=document.createElement('p');body.textContent=l.body;card.append(body);
 const buttons=document.createElement('div');buttons.className='tutorial-actions';const go=document.createElement('button');go.textContent='Показать';const ack=document.createElement('button');ack.textContent='Понятно';ack.className='secondary';const later=document.createElement('button');later.textContent='Позже';later.className='secondary';buttons.append(go,ack,later);card.append(buttons);
 const status=document.createElement('small');status.className='tutorial-feedback';status.setAttribute('role','status');card.append(status);
 const finish=async event=>{if(pending)return;buttons.querySelectorAll('button').forEach(b=>b.disabled=true);const ok=await send(event);if(card!==ownCard||current?.id!==l.id)return;if(ok){removeCard();current=null;tutorialScheduler.closed(performance.now());}else{buttons.querySelectorAll('button').forEach(b=>b.disabled=false);status.textContent='Не удалось сохранить. Попробуй ещё раз — награды не изменились.';}};
 ack.onclick=()=>finish('ack');later.onclick=()=>finish('defer');
 card.dismissLesson=()=>finish('defer');
 go.onclick=async()=>{if(l.id==='mining'&&!state.me.miningGuide?.started&&!state.me.miningGuide?.completed){go.disabled=true;if(!await controls.action({type:'miningGuideStart'})){go.disabled=false;status.textContent='Не удалось начать. Попробуй ещё раз.';return;}go.disabled=false;}if(card!==ownCard||current?.id!==l.id)return;following=true;controls.navigate(l);card.dataset.follow='true';target?.classList.remove('tutorial-target');target=l.target==='#map'?null:resolveTarget(l.target);if(target){target.classList.add('tutorial-target');target.scrollIntoView({block:'nearest',behavior:'instant'});status.textContent='Нажми выделенную кнопку. Действие остаётся за тобой.';}else{status.textContent='Раздел открыт. Если нужной кнопки ещё нет, сначала выбери подходящий дом или предмет.';}positionCard();};
 const more=document.createElement('button');more.className='tutorial-reference';more.textContent='Статья в руководстве';more.onclick=()=>{const id=l.id;finish('defer').then(()=>{if(!current){selectGuideArticle(id);controls.open('Guide');}});};card.append(more);
 card.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish('defer');}};
 document.body.append(card);if(following&&l.target!=='#map'){target=resolveTarget(l.target);target?.classList.add('tutorial-target');target?.scrollIntoView({block:'nearest',behavior:'instant'});}guidanceOpened();positionCard();if(manual)go.focus({preventScroll:true});
}
export function coachPlacement({width,height,top=0,left=0,cardWidth,cardHeight,target,navTop=height}){
 const gap=12,xMin=left+gap,xMax=left+width-cardWidth-gap,yMin=top+gap,yMax=Math.max(yMin,Math.min(top+height-gap,navTop-gap)-cardHeight);
 let x=xMax,y=yMax;
 if(target){const above=target.top-cardHeight-gap,below=target.bottom+gap;
  if(above>=yMin)y=Math.min(above,yMax);else if(below<=yMax)y=below;else if(target.left-cardWidth-gap>=xMin)x=target.left-cardWidth-gap;else if(target.right+cardWidth+gap<=left+width)x=target.right+gap;else return null;
 }
 return {x:Math.max(xMin,Math.min(xMax,x)),y:Math.max(yMin,Math.min(yMax,y))};
}
export function coachLayout(bounds,expandedHeight,compactHeight){
 const expanded=coachPlacement({...bounds,cardHeight:expandedHeight});
 if(expanded)return {...expanded,compact:false};
 const compact=coachPlacement({...bounds,cardHeight:compactHeight})||coachPlacement({...bounds,cardHeight:compactHeight,target:null});
 return {...compact,compact:true};
}
function measureCard(width,height){
 const key=[width,height,card.textContent].join(':');
 if(measurements?.key===key)return measurements;
 // Measure both modes offscreen once per content/viewport change. Choosing
 // expanded mode from the collapsed card's height caused a frame-by-frame loop.
 const probe=card.cloneNode(true);probe.removeAttribute('id');probe.hidden=false;probe.inert=true;probe.setAttribute('aria-hidden','true');
 Object.assign(probe.style,{left:'-10000px',top:'0',visibility:'hidden',animation:'none',pointerEvents:'none'});
 probe.classList.remove('tutorial-compact');document.body.append(probe);const expanded=probe.offsetHeight;
 probe.classList.add('tutorial-compact');const compact=probe.offsetHeight;probe.remove();
 return measurements={key,expanded,compact};
}
function positionCard(){if(!card)return;const vp=window.visualViewport,width=vp?.width||innerWidth,height=vp?.height||innerHeight,top=vp?.offsetTop||0,left=vp?.offsetLeft||0;const editing=/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);card.hidden=editing;if(editing)return;
 if(target&&!target.isConnected)target=null;
 if(card.dataset.follow==='true'){const next=current.target==='#map'?null:resolveTarget(current.target);if(next!==target){target?.classList.remove('tutorial-target');target=next;target?.classList.add('tutorial-target');}}
 const rect=target?.getBoundingClientRect(),nav=document.querySelector('#nav')?.getBoundingClientRect(),sizes=measureCard(width,height);
 const safe=coachLayout({width,height,top,left,cardWidth:card.offsetWidth,target:rect,navTop:nav?.top>top?nav.top:top+height},sizes.expanded,sizes.compact);
 card.classList.toggle('tutorial-compact',safe.compact);const value=safe.x+':'+safe.y;if(value!==lastPosition){card.style.left=safe.x+'px';card.style.top=safe.y+'px';lastPosition=value;}
}
if(typeof window!=='undefined'){window.addEventListener('resize',positionCard,{passive:true});window.visualViewport?.addEventListener('resize',positionCard,{passive:true});window.visualViewport?.addEventListener('scroll',positionCard,{passive:true});document.addEventListener('scroll',positionCard,{passive:true,capture:true});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&card){e.preventDefault();e.stopImmediatePropagation();card.dismissLesson();}},true);}
