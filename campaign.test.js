import test from 'node:test';
import {firstVehicleRules} from './assets/first-vehicle-rules.js';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {capturePoint} from './world-systems.js';
import {campaignChapters,campaignCaptureTarget,campaignObjective,campaignTotalCaptures} from './campaign-rules.js';
import {syncCampaign} from './campaign-core.js';
import {characterLevel,xpForLevel} from './xp-rules.js';
import {awardXP} from './xp-core.js';
import {cities,quote,protectedPoint} from './empire-core.js';
import {tickBattles,continueCombatLesson,surrenderBattle} from './combat-core.js';
import {Runtime} from './backend/runtime.js';
import {decompose,FileStore} from './backend/store.js';
import {campaignOverview,campaignMarketLesson} from './campaign-ui.js';
import {gearInspector} from './gear-inspector.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {fixture,visit,captureThrough,runChapter} from './scripts/simulate-campaign.js';

test('fresh account completes all nine chapters through real purchases, capture XP and combat',()=>{
 const {g,p}=fixture(),rows=[];
 assert.equal(characterLevel(p),1);assert.equal(p.cash,0);
 for(let n=0;n<9;n++){
  const before=p.cash;runChapter(g,p,n);
  assert.equal(p.campaign.chapter,n+1);assert.equal(characterLevel(p),n+2);
  assert.equal(p.xp,xpForLevel(n+2));
  rows.push({chapter:n+1,captures:p.campaign.captures,xp:p.xp,level:characterLevel(p),reward:campaignChapters[n].cash,cash:p.cash,change:p.cash-before});
 }
 assert.equal(p.xp,11850);assert.equal(p.campaign.captures,405);assert.equal(p.campaign.completed.length,9);
 assert.equal(p.specialization.available,2);assert.ok(p.campaign.completedAt);assert.equal(campaignObjective(p),null);
 assert.equal(campaignChapters.reduce((n,c)=>n+c.cash,0),28000);assert.equal(campaignChapters.reduce((n,c)=>n+c.xp,0),9825);
 assert.equal(p.campaign.homeCredit,0);assert.equal(p.campaign.enhancementCredit,0);assert.equal(p.policeCredit||0,0);
 assert.equal(p.gear.find(i=>i.uid===p.campaign.starterUid).upgrade,1);
 assert.equal(p.gear.find(i=>i.uid===p.campaign.starterUid).accountBound,true);
 assert.equal(protectedPoint(g,g.points[0]),true);
 assert.equal(campaignTotalCaptures,405);
});

test('required actions remain affordable even after spending all campaign cash',()=>{
 const {g,p}=fixture();
 for(let n=0;n<5;n++){p.cash=0;runChapter(g,p,n);assert.ok(p.cash>=campaignChapters[n].cash);}
 assert.equal(p.crew,1);assert.equal(p.gear.find(i=>i.campaignStarter).upgrade,1);
 const i=p.gear.find(i=>i.campaignStarter);p.cash=0;
 assert.throws(()=>g.command(p,{type:'gearUpgrade',id:i.uid}),/cash/);assert.equal(i.upgrade,1);
});

test('duplicate capture notifications and ownership swaps cannot farm campaign progress',()=>{
 const {g,p,points}=fixture();capturePoint(g,p,points[0],0);assert.equal(p.campaign.captures,1);
 assert.equal(capturePoint(g,p,points[0],0),false);assert.equal(p.campaign.captures,1);
 const enemy=g.join('enemy','Другой');enemy.pos=[35,32];capturePoint(g,enemy,points[0],0);capturePoint(g,p,points[0],0);assert.equal(p.campaign.captures,1);
 const realNow=Date.now;Date.now=()=>realNow()+86400001;
 try{capturePoint(g,enemy,points[0],0);capturePoint(g,p,points[0],0);}finally{Date.now=realNow;}
 assert.equal(p.campaign.captures,1);
});

test('extra captures are banked while educational actions remain pending',()=>{
 const {g,p}=fixture();captureThrough(g,p,1);assert.equal(p.campaign.chapter,0);assert.equal(p.campaign.captures,20);
 visit(g,p,'empire');assert.equal(p.campaign.chapter,0);assert.equal(p.cash,0);g.command(p,{type:'campaignClaim',id:'0'});assert.equal(p.campaign.chapter,1);assert.equal(characterLevel(p),2);
 runChapter(g,p,1);assert.equal(p.campaign.chapter,2);assert.equal(characterLevel(p),3);
});

test('existing progression and existing completed purchases count without XP removal',()=>{
 const {g,p}=fixture();awardXP(p,50000,'existing');const before=p.xp;p.crew=1;p.protection={'tutorial-city':Date.now()+100000};p.firstCollect=true;
 runChapter(g,p,0);assert.equal(p.xp,before+25+585);assert.ok(p.campaign.facts.crew);assert.ok(p.campaign.facts.protected);assert.ok(p.campaign.facts.collected);
 runChapter(g,p,1); // Already protected: do not require another purchase in normal UI.
 assert.ok(characterLevel(p)>10);
});

test('existing high-level accounts opt in, without granting anything on deployment',()=>{
 const {g,p,points,router}=fixture();awardXP(p,50000,'existing');delete p.campaign;
 const restored=new Engine(points,router,structuredClone(g.state)),a=restored.state.players[p.id],xp=a.xp,cash=a.cash;
 assert.equal(a.campaign.active,false);assert.equal(a.xp,xp);assert.equal(a.cash,cash);
 restored.command(a,{type:'campaignStart'});assert.equal(a.campaign.active,true);assert.equal(a.xp,xp);
});

test('tutorial requires an actual Guard, settles as victory and pays no replay rewards',()=>{
 const {g,p}=fixture();for(let n=0;n<5;n++)runChapter(g,p,n);
 g.command(p,{type:'combatTutorial'});let battle=g.state.battles[p.activeFight];continueCombatLesson(g,p,'intro',battle.at+100);tickBattles(g,battle.startedAt+31000);assert.equal(battle.guide.step,'guard');assert.ok(p.activeFight);surrenderBattle(g,p,battle.guide.pausedAt+100);
 captureThrough(g,p,5);assert.equal(p.campaign.chapter,5);assert.ok(!p.campaign.facts.battle);assert.ok(!p.campaign.facts.guard);
 runChapter(g,p,5);assert.equal(p.lastGearFight.winner,p.id);assert.equal(p.campaign.chapter,6);
 const xp=p.xp,cash=p.cash;g.command(p,{type:'combatTutorial'});battle=g.state.battles[p.activeFight];tickBattles(g,battle.startedAt+31000);syncCampaign(g,p);
 assert.equal(p.cash,cash);assert.equal(p.xp,xp);assert.equal(p.gearWins,0);assert.equal(p.gearLosses,0);
});

test('bound starter cannot leave account and the introductory upgrade is visibly free',()=>{
 const {g,p}=fixture();for(let n=0;n<4;n++)runChapter(g,p,n);const i=p.gear.find(i=>i.uid===p.campaign.starterUid);p.cash=0;
 const html=gearInspector(i,p,g.snapshot(p.id),{mode:'upgrade',slot:'',notice:''});assert.ok(html.includes('вводный купон'));assert.ok(!html.includes('Не хватает'));
 assert.throws(()=>g.command(p,{type:'gearCraft',ids:[i.uid]}));
 i.locked=false;assert.throws(()=>g.command(p,{type:'gearFence',id:i.uid}));
 g.command(p,{type:'gearUpgrade',id:i.uid});assert.equal(p.cash,0);assert.equal(p.campaign.enhancementCredit,0);
 awardXP(p,100000,'fixture');assert.throws(()=>g.command(p,{type:'gearList',id:i.uid,price:1}),/Личный/);
});

test('reward is claimed explicitly and a failed commit rolls back the entire grant',async()=>{
 const {g,p}=fixture();captureThrough(g,p,0);visit(g,p,'empire');const before=p.xp;
 const runtime=new Runtime(g,{commit:async()=>{throw Error('disk unavailable');}});
 await assert.rejects(runtime.command(p.id,{type:'campaignClaim',id:'0'}),/disk unavailable/);
 assert.equal(p.campaign.chapter,0);assert.equal(p.xp,before);assert.equal(p.cash,0);
 const retry=new Runtime(g,{commit:async()=>{}});await retry.command(p.id,{type:'campaignClaim',id:'0'});
 assert.equal(p.xp,610);assert.equal(p.cash,1800+firstVehicleRules.cash);
 await assert.rejects(retry.command(p.id,{type:'campaignClaim',id:'0'}));assert.equal(p.xp,610);assert.equal(p.cash,1800+firstVehicleRules.cash);
});

test('campaign and rewards survive actual JSON save/load and PostgreSQL decomposition',async()=>{
 const {g,p,points,router}=fixture();runChapter(g,p,0);const dir=await fs.mkdtemp(path.join(os.tmpdir(),'empire-campaign-'));
 try{
  const file=path.join(dir,'world.json'),store=new FileStore(file);await store.commit(g.state);
  const saved=JSON.parse(await fs.readFile(file,'utf8')),restored=new Engine(points,router,saved),a=restored.state.players[p.id];
  visit(restored,a,'empire');assert.equal(a.cash,1800+firstVehicleRules.cash);assert.equal(a.xp,610);assert.equal(a.policeCredit,0);
  const data=decompose(restored.state),row=data.characters.find(x=>x.id===a.id);assert.equal(row.state.campaign.chapter,1);assert.deepEqual(row.state.campaign.completed,[0]);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('all chapters can reconnect before or after a grant without duplicate XP or cash',()=>{
 let {g,p,points,router}=fixture();
 for(let i=0;i<9;i++){
  runChapter(g,p,i);const xp=p.xp,cash=p.cash;
  g=new Engine(points,router,structuredClone(g.state));p=g.state.players[p.id];
  for(let n=0;n<3;n++){syncCampaign(g,p);visit(g,p,'empire');}
  assert.equal(p.xp,xp);assert.equal(p.cash,cash);
 }
 const xp=p.xp,cash=p.cash;g.command(p,{type:'campaignStart'});assert.equal(p.xp,xp);assert.equal(p.cash,cash);
});

test('later educational events cannot pre-complete the campaign and gameplay facts cannot be forged',()=>{
 const {g,p}=fixture();visit(g,p,'workshop');assert.ok(!p.campaign.visits.workshop);
 assert.throws(()=>visit(g,p,'enhanced'),/Неизвестный/);assert.throws(()=>visit(g,p,'guard'),/Неизвестный/);
 assert.equal(p.xp,0);assert.equal(p.cash,0);
});

test('an empty market and solo clan lesson are completable without transactions',()=>{
 const {g,p}=fixture();for(let n=0;n<6;n++)runChapter(g,p,n);g.state.gearListings=[];
 const html=campaignMarketLesson(g.snapshot(p.id));assert.ok(html.includes('УЧЕБНЫЙ ПРИМЕР'));assert.ok(!html.includes('data-gear="buy"'));
 runChapter(g,p,6);runChapter(g,p,7);assert.equal(p.campaign.chapter,8);assert.equal(Object.keys(g.state.players).length,1);
});

test('overview presents one primary objective, nine chapters, rewards and no claim chores',()=>{
 const {g,p}=fixture();const html=campaignOverview(g.snapshot(p.id));assert.equal((html.match(/campaign-step is-current/g)||[]).length,1);
 assert.equal((html.match(/campaign-chapter-row /g)||[]).length,9);assert.ok(html.includes('Путь к империи'));assert.ok(html.includes('585 XP'));assert.ok(!html.includes('campaignClaim'));
});

test('finite post-campaign XP bridge tapers into normal captures and stops at 200 houses',()=>{
 const {g,p}=fixture();for(let n=0;n<9;n++)runChapter(g,p,n);
 for(let n=0;n<100;n++)capturePoint(g,p,g.points[405+n],0);
 assert.equal(p.xp,13350);assert.equal(p.campaign.momentumCaptures,100);
 for(let n=100;n<200;n++)capturePoint(g,p,g.points[405+n],0);
 assert.equal(p.xp,14350);assert.equal(characterLevel(p),11);assert.equal(p.campaign.momentumCaptures,200);
 capturePoint(g,p,g.points[605],0);assert.equal(p.xp,14355);assert.equal(p.campaign.momentumCaptures,200);
 assert.equal(Object.keys(p.campaign.captureIds).length,605);
});

test('post-campaign bridge survives reload and never rewards previously counted houses',()=>{
 const {g,p,points,router}=fixture();for(let n=0;n<9;n++)runChapter(g,p,n);
 capturePoint(g,p,points[405],0);const restored=new Engine(points,router,structuredClone(g.state)),a=restored.state.players[p.id];
 assert.equal(a.campaign.momentumCaptures,1);assert.equal(a.xp,11865);
 const enemy=restored.join('recapture-enemy','Enemy');capturePoint(restored,enemy,points[405],0);capturePoint(restored,a,points[405],0);
 assert.equal(a.campaign.momentumCaptures,1);assert.equal(a.xp,11865);
 capturePoint(restored,a,points[406],0);assert.equal(a.xp,11880);assert.equal(a.campaign.momentumCaptures,2);
});




test('campaign finale grants one random rare item on explicit claim and never again after restoration',()=>{const {g,p,router}=fixture();for(let i=0;i<9;i++)runChapter(g,p,i);const prize=p.gear.filter(i=>i.campaignReward==='empire-finale');assert.equal(prize.length,1);assert.equal(prize[0].rarity,'rare');assert.equal(p.campaign.lastReward.gear.uid,prize[0].uid);assert.ok(!p.gearSeenIds.includes(prize[0].uid));const restored=new Engine(g.points,router,structuredClone(g.state)),q=restored.state.players[p.id];assert.throws(()=>restored.command(q,{type:'campaignClaim',id:'8'}));assert.equal(q.gear.filter(i=>i.campaignReward==='empire-finale').length,1);assert.match(campaignOverview(restored.snapshot(q.id)),/Кампания завершена/);});
test('failed finale commit rolls back rare equipment together with money, XP and completion',async()=>{const {g,p}=fixture();for(let i=0;i<8;i++)runChapter(g,p,i);const before=structuredClone(g.state),runtime=new Runtime(g,{commit:async()=>{throw Error('finale-save-failed');}});await assert.rejects(runtime.run(()=>runChapter(g,g.state.players[p.id],8)),/finale-save-failed/);assert.deepEqual(g.state,before);runChapter(g,g.state.players[p.id],8);assert.equal(g.state.players[p.id].gear.filter(i=>i.campaignReward==='empire-finale').length,1);});
