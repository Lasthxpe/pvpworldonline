import {tutorialLessons,lessonById,lessonEligible} from './assets/tutorial-rules.js';
const states=new Set(['active','dismissed','deferred','completed']);
export function initTutorials(p,now=Date.now()){
 if(p.tutorials?.version===1)return p.tutorials;
 const t=p.tutorials={version:1,lessons:{},visits:{},createdAt:now};
 // Explicit old acknowledgements remain respected; possessions are evidence of
 // actions, not evidence that the player read an important explanation.
 const seen={map:p.introGuideStage>=2,crew:p.crewRecruitGuideSeen,equipment:p.gearGuideSeen,mining:p.miningGuide?.completed,combat:p.combatTutorialCompleted};
 for(const [id,value] of Object.entries(seen))if(value)t.lessons[id]={status:'completed',acknowledgedAt:now,completedAt:now,migrated:true};
 return t;
}
export function tutorialCommand(g,p,a){
 if(a.type!=='tutorialEvent')return false;
 const l=lessonById(a.id);if(!l||!['shown','ack','dismiss','defer','visit'].includes(a.event))throw Error('Неизвестный урок');
 if(!lessonEligible(p,l))throw Error('Урок пока недоступен');
 const now=g._commandAt||Date.now(),t=initTutorials(p,now);
 if(a.event==='visit'){if(!t.visits[l.id])t.visits[l.id]=now;return true;}
 const r=t.lessons[l.id]??={status:'available'};
 if(r.status==='completed')return true; // replay is presentation only
 if(a.event==='shown'){r.status='active';r.firstShownAt??=now;r.lastShownAt=now;}
 if(a.event==='dismiss'){r.status='dismissed';r.dismissedAt=now;}
 if(a.event==='defer'){r.status='deferred';r.deferredAt=now;}
 if(a.event==='ack'){r.acknowledgedAt=now;r.status='active';if(l.knowledge||!l.action||r.actionAt){r.status='completed';r.completedAt=now;}}
 return true;
}
export function tutorialAfterCommand(g,p,a){
 const t=initTutorials(p),now=g._commandAt||Date.now();
 // Existing guided flows are authoritative too. Finishing their explicit
 // explanation must not immediately schedule a duplicate introduction.
 const bridges={map:a.type==='introGuide'&&p.introGuideStage>=2,mining:p.miningGuide?.completed,combat:p.combatTutorialCompleted};
 for(const [id,done] of Object.entries(bridges))if(done&&t.lessons[id]?.status!=='completed')t.lessons[id]={...t.lessons[id],status:'completed',acknowledgedAt:now,completedAt:now,source:'existing-tutorial'};
 // Navigation and unrelated actions need no inventory/protection scans.
 if(a.type!=='tutorialEvent'&&a.type!=='repair'&&!tutorialLessons.some(l=>l.action===a.type))return;
 for(const l of tutorialLessons){if(l.action!==a.type||l.id==='combat')continue;const r=t.lessons[l.id]??={status:'available'};r.actionAt=now;if(r.acknowledgedAt&&r.status!=='completed'){r.status='completed';r.completedAt=now;}}
 // Existing actions can satisfy the action part, while the explanation still
 // awaits acknowledgement. These checks never spend money or grant anything.
 const facts={crew:p.crew>0,equipment:Object.keys(p.gearEquipped||{}).length>0,enhancement:p.gear?.some(i=>i.upgrade>0),home:!!p.homePoint&&(g.state.owned[p.homePoint]?.stars||1)>=2,protection:Object.values(p.protection||{}).some(until=>until>now),combat:p.combatTutorialCompleted,mining:p.miningGuide?.freeUsed};
 for(const [id,done] of Object.entries(facts))if(done){const r=t.lessons[id]??={status:'available'};r.actionAt??=now;if(r.acknowledgedAt&&r.status!=='completed'){r.status='completed';r.completedAt=now;}}
}
export const validTutorialState=status=>states.has(status);
