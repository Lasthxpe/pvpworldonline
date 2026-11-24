import {randomInt} from 'node:crypto';
import {gearCategories,gearName,rarityOf} from './gear-rules.js';
import {campaignRules,campaignChapters,campaignTotalCaptures,campaignChaptersFor,campaignCaptureTarget,campaignStepDone,campaignMomentumStatus,campaignLearningSteps,campaignReady} from './campaign-rules.js';
import {characterLevel} from './xp-rules.js';
import {awardXP} from './xp-core.js';
import {generateGear} from './gear-core.js';

export function initCampaign(p){
 if(p.ai)return;
 if(p.campaign){if(p.campaign.learningVersion!==2){p.campaign.learningVersion=2;p.campaign.learned={};}return;}
 p.campaign={version:campaignRules.version,learningVersion:2,learned:{},active:characterLevel(p)<=10,chapter:0,completed:[],captures:Math.min(campaignCaptureTarget(8,{campaign:{version:campaignRules.version}}),Math.max(0,p.lifetimeCaptures||p.captured||0)),captureIds:{},facts:{},visits:{},grants:{},revision:0,startedAt:Date.now()};
}
const visits=new Set(['empire','protection','daily','item','workshop','market','listing','compare','trade','clans','social','improvement']);
// Educational views are client acknowledgements. Purchases, captures and combat
// facts are exclusively derived from successful authoritative game actions.
export function campaignCommand(g,p,a){
 if(!['campaignVisit','campaignStart','campaignReview','campaignProtectionHelp','campaignClaim'].includes(a.type))return false;
 initCampaign(p);const c=p.campaign;if(!c)throw Error('Кампания недоступна');
 if(a.type==='campaignProtectionHelp'){if(!c.active||c.chapter!==1||c.facts.protected||c.grants.protectionRecovery||p.cash>=campaignRules.protectionCredit)throw Error('Помощь недоступна');c.grants.protectionRecovery=true;g.earn(p,campaignRules.protectionCredit);return true;}
 if(a.type==='campaignStart'){c.active=true;syncCampaign(g,p);return true;}
 if(a.type==='campaignClaim'){
  syncCampaign(g,p);if(String(c.chapter)!==String(a.id)||!campaignReady(p)||c.completed.includes(c.chapter))throw Error('Награда главы недоступна');
  const id=c.chapter,chapter=campaignChaptersFor(p)[id];c.completed.push(id);c.chapter++;c.revision++;delete c.readyAt;c.lastReward={chapter:id,xp:chapter.xp,cash:chapter.cash,at:Date.now()};if(chapter.gearRarity){c.grants??={};if(!c.grants.finalGearUid){const item=generateGear(gearCategories[randomInt(gearCategories.length)].id,chapter.gearRarity);item.campaignReward='empire-finale';p.gear??=[];p.gear.push(item);c.grants.finalGearUid=item.uid;c.lastReward.gear={uid:item.uid,category:item.category,rarity:item.rarity,name:gearName(item)};p.lootLog=[{name:rarityOf(item).name+': '+gearName(item),at:Date.now(),gearUid:item.uid,rarity:item.rarity,source:'campaign'},...(p.lootLog||[])].slice(0,100);}}g.earn(p,chapter.cash);awardXP(p,chapter.xp,'campaign:'+id);if(c.chapter===campaignChapters.length)c.completedAt=Date.now();else syncCampaign(g,p);return true;
 }
 if(!c.active||c.completedAt)return true;
 if(a.type==='campaignReview'){
  if(!campaignLearningSteps.has(a.id)||!campaignChapters[c.chapter]?.steps.some(s=>s.id===a.id)||!c.facts[a.id])throw Error('Сначала выполни действие');
  if(['guard','battle'].includes(a.id))throw Error('Пройди учебный бой в этой главе');
  c.learned[a.id]=true;syncCampaign(g,p);return true;
 }
 if(!visits.has(a.id))throw Error('Неизвестный этап кампании');
 const index=campaignChapters.findIndex(ch=>ch.steps.some(s=>s.id===a.id));
 // Visits to later features cannot pre-complete their future introduction.
 if(index<=c.chapter){c.visits[a.id]=true;if(a.id==='item')p.gearGuideSeen=true;syncCampaign(g,p);}return true;
}
export function campaignCapture(g,p,q,eligible){
 initCampaign(p);const c=p.campaign;if(p.ai||!c?.active||!eligible)return;
 if(c.completedAt){
  const momentum=campaignMomentumStatus(p);if(!momentum.bonus||q.contestedZone||c.captureIds[q.id])return;
  c.captureIds[q.id]=true;c.momentumCaptures=(c.momentumCaptures||0)+1;
  awardXP(p,momentum.bonus,'onboardingMomentum');return;
 }
 if(c.captures>=campaignCaptureTarget(8,p))return;
 // A real building counts once across the entire campaign, even on recapture.
 if(c.captureIds[q.id])return;c.captureIds[q.id]=true;c.captures++;syncCampaign(g,p);
}
export function campaignAfterCommand(g,p,a){
 const c=p.campaign;if(p.ai||!c?.active||c.completedAt)return;
 if(['collect','courier','collectPoint','economySweep'].includes(a.type))c.facts.collected=true;
 if(a.type==='gearEquip')c.facts.equipped=true;
 if(a.type==='gearUpgrade')c.facts.enhanced=true;
 if(a.type==='protection')c.facts.protected=true;
 if(a.type==='combatGuard'&&g.state.battles?.[p.activeFight]?.tutorial===p.id)c.facts.guard=true;
 const learned=({protection:'protected',hire:'crew',setHome:'home',homeUpgrade:'homeUpgrade',repair:a.id===p.homePoint?'homeUpgrade':null,gearEquip:'equipped',gearUpgrade:'enhanced',combatGuard:g.state.battles?.[p.activeFight]?.tutorial===p.id?'guard':null,collect:'collected',courier:'collected',collectPoint:'collected'})[a.type];
 if(learned&&campaignChapters[c.chapter]?.steps.some(s=>s.id===learned))c.learned[learned]=true;
 syncCampaign(g,p);
}
export function syncCampaign(g,p){
 initCampaign(p);const c=p.campaign;if(p.ai||!c?.active||c.completedAt)return;
 c.facts.crew ||= p.crew>=1;
 c.facts.home ||= !!p.homePoint;
 c.facts.homeUpgrade ||= !!p.homePoint&&(g.state.owned[p.homePoint]?.stars||1)>=2;
 c.facts.protected ||= Object.values(p.protection||{}).some(until=>until>Date.now());
 c.facts.enhanced ||= (p.gear||[]).some(i=>i.upgrade>=1);
 c.facts.equipped ||= Object.values(p.gearEquipped||{}).some(Boolean);
 c.facts.battle ||= !!p.combatTutorialCompleted;
 c.facts.collected ||= !!p.firstCollect;

 // Cash assistance is spendable wallet money; home/upgrade coupons are purpose-specific.
 const grant=(id,fn)=>{if(!c.grants[id]){c.grants[id]=true;fn();}};
 for(let n=0;n<campaignChapters.length;n++){
  if(c.chapter===1&&!c.facts.protected)grant('protection',()=>{g.earn(p,campaignRules.protectionCredit);});
  if(c.chapter===3&&!c.facts.homeUpgrade)grant('home',()=>{c.homeCredit=campaignRules.homeCredit;});
  if(c.chapter===4&&(!c.facts.enhanced||!p.gear.length))grant('starter',()=>{
   const item=generateGear('gloves','common',()=>.5);item.accountBound=true;item.campaignStarter=true;item.locked=true;p.gear.push(item);c.starterUid=item.uid;c.enhancementCredit=campaignRules.enhancementCredit;
  });
  if(campaignReady(p))c.readyAt??=Date.now();else delete c.readyAt;
  break;
 }
}
