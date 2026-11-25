import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {Runtime} from './backend/runtime.js';
import {initTutorials,tutorialCommand} from './tutorial-core.js';
import {tutorialLessons,lessonById,lessonStatus,lessonEligible} from './assets/tutorial-rules.js';
import {guideArticles,searchGuide} from './assets/guide-content.js';
import {TutorialScheduler,coachPlacement,coachLayout,tutorialContext,lessonContextMatches,criticalGuidanceState,helpAvailable,campaignHelpLesson} from './assets/tutorial-coordinator.js';
import {xpForLevel} from './xp-rules.js';
import {protectionFraction} from './assets/protection-rules.js';
import {campaignChapters} from './campaign-rules.js';
const game=()=>new Engine([],{nearest:point=>({point})});
const event=(g,p,id,event)=>g.command(p,{type:'tutorialEvent',id,event});
test('fresh lesson gates match gameplay; no unlock or action is granted by reading',()=>{
 const g=game(),p=g.join('fresh','QA'),before=structuredClone({cash:p.cash,xp:p.xp,gear:p.gear,campaign:p.campaign});
 for(const l of tutorialLessons){const allowed=lessonEligible(p,l);if(!allowed)assert.throws(()=>event(g,p,l.id,'shown'));}
 event(g,p,'map','visit');event(g,p,'map','shown');assert.equal(lessonStatus(p,lessonById('map')),'active');event(g,p,'map','ack');
 assert.deepEqual({cash:p.cash,xp:p.xp,gear:p.gear,campaign:p.campaign},before);assert.ok(p.tutorials.visits.map);assert.ok(p.tutorials.lessons.map.completedAt);
 assert.throws(()=>event(g,p,'unknown','ack'));assert.throws(()=>event(g,p,'map','complete'));
});
test('acknowledgement and genuine actions remain distinct; failed purchases cannot complete lessons',()=>{
 const g=game(),p=g.join('p','QA');p.xp=xpForLevel(20);p.lifetimeCaptures=20;
 event(g,p,'crew','shown');event(g,p,'crew','ack');assert.equal(p.tutorials.lessons.crew.status,'active');
 g.command(p,{type:'hire'});assert.equal(p.tutorials.lessons.crew.status,'completed');
 event(g,p,'enhancement','ack');assert.throws(()=>g.command(p,{type:'gearUpgrade',id:'missing'}));assert.equal(p.tutorials.lessons.enhancement.status,'active');
 event(g,p,'combat','ack');g.command(p,{type:'combatTutorial'});assert.equal(p.tutorials.lessons.combat.status,'active');assert.equal(p.combatTutorialCompleted,undefined);
});
test('migration respects legacy flags; possessions alone do not acknowledge important lessons',()=>{
 const p={introGuideStage:2,crewRecruitGuideSeen:true,gearGuideSeen:true,combatTutorialCompleted:true,miningGuide:{completed:true},gear:[{upgrade:2}],homePoint:'x'};
 const t=initTutorials(p,123);assert.equal(t.lessons.crew.status,'completed');assert.equal(t.lessons.mining.status,'completed');assert.equal(t.lessons.enhancement,undefined);assert.equal(t.lessons.protection,undefined);assert.equal(initTutorials(p,456),t);assert.equal(t.createdAt,123);
});
test('finishing the existing welcome or free-mine flow suppresses duplicate introductory lessons',()=>{
 const g=game(),p=g.join('bridge','QA');event(g,p,'map','shown');g.command(p,{type:'introGuide',step:2});assert.equal(p.tutorials.lessons.map.status,'completed');
 p.miningGuide.completed=true;g.command(p,{type:'introGuide',step:2});assert.equal(p.tutorials.lessons.mining.status,'completed');assert.equal(p.tutorials.lessons.mining.source,'existing-tutorial');
});
test('dismissal, deferral, visits and completed replays survive restoration without changing rewards',()=>{
 const g=game(),p=g.join('p','QA');p.xp=xpForLevel(20);p.lifetimeCaptures=20;event(g,p,'crew','defer');event(g,p,'bank','dismiss');event(g,p,'workshop','visit');event(g,p,'workshop','shown');event(g,p,'workshop','ack');
 const rewards=JSON.stringify([p.xp,p.cash,p.gear,p.campaign,p.miningGuide]);const record=structuredClone(p.tutorials.lessons.workshop);
 const restored=new Engine([],{nearest:point=>({point})},JSON.parse(JSON.stringify(g.state))),q=restored.state.players.p;
 for(let i=0;i<3;i++)for(const e of ['shown','ack','dismiss','defer'])event(restored,q,'workshop',e);
 assert.deepEqual(q.tutorials.lessons.workshop,record);assert.equal(q.tutorials.lessons.crew.status,'deferred');assert.equal(q.tutorials.lessons.bank.status,'dismissed');assert.ok(q.tutorials.visits.workshop);assert.equal(JSON.stringify([q.xp,q.cash,q.gear,q.campaign,q.miningGuide]),rewards);
});
test('failed persistence rolls back nested tutorial state and can be retried',async()=>{
 const g=game(),p=g.join('p','QA'),before=structuredClone(p.tutorials);let fail=true;const runtime=new Runtime(g,{commit:async()=>{if(fail)throw Error('disk');}});
 await assert.rejects(runtime.run(g=>event(g,g.state.players.p,'map','ack')));assert.deepEqual(g.state.players.p.tutorials,before);
 // Runtime intentionally fails closed after storage errors; recovery uses a new instance.
 fail=false;const resumed=new Runtime(g,{commit:async()=>{}});await resumed.run(g=>event(g,g.state.players.p,'map','ack'));assert.equal(g.state.players.p.tutorials.lessons.map.status,'completed');
});
test('twentieth capture makes recruitment help available without scheduling a popup',()=>{
 const g=game(),p=g.join('p','QA'),s=new TutorialScheduler();p.introGuideStage=2;s.reset(p.id);
 p.lifetimeCaptures=19;assert.equal(helpAvailable(p,'crew'),false);p.lifetimeCaptures=20;p.captured=1;assert.equal(helpAvailable(p,'crew'),true);
 assert.equal(s.choose(p,{now:900000,context:'Map'}),null);assert.equal(s.choose(p,{now:900000,context:'Crew'}),null);
 event(g,p,'crew','defer');assert.equal(helpAvailable(p,'crew'),false);s.request('crew','Crew');assert.equal(s.choose(p,{context:'Crew'}).id,'crew');
 assert.equal(tutorialContext('Gear','craft'),'Workshop');assert.equal(tutorialContext('Clans',null,'headquarters'),'headquarters');
});
test('handbook covers all lessons, searches Russian text and uses real progression and protection values',()=>{
 const articles=guideArticles({crew:0});for(const l of tutorialLessons)assert.ok(articles.some(a=>a.id===l.id));assert.ok(articles.length>=33);
 assert.ok(searchGuide(articles,'ЗАЩИТА').some(a=>a.id==='protection'));assert.deepEqual(searchGuide(articles,'наёмник').map(a=>a.id),searchGuide(articles,'НАЕМНИК').map(a=>a.id));assert.equal(searchGuide(articles,'noSuchMechanic987').length,0);
 assert.ok(articles.find(a=>a.id==='protection').sections.flat().join(' ').includes(protectionFraction*100+'%'));
 assert.ok(campaignChapters[1].steps[0].help.includes(protectionFraction*100+'%'));
 assert.equal(articles.find(a=>a.id==='mining').level,12);assert.equal(articles.find(a=>a.id==='transfers').level,20);
 assert.ok(!articles.map(a=>a.sections.flat().join(' ')).join(' ').includes('сдай коллекцию'));
});
test('ordinary background captures do not starve education; combat still blocks it',()=>{
 const state={me:{jobs:[{id:'1'},{id:'2'}]}};assert.equal(criticalGuidanceState(state),false);
 state.me.activeFight='battle';assert.equal(criticalGuidanceState(state),true);
});
test('menus, rapid leveling and elapsed time never launch mechanic guides by themselves',()=>{
 const g=game(),p=g.join('timing','QA'),s=new TutorialScheduler();p.introGuideStage=2;p.lifetimeCaptures=1000;p.gear=[{uid:'item'}];s.reset(p.id);
 for(const level of [1,3,6,12,20,50]){p.xp=xpForLevel(level);for(const context of ['Map',...tutorialLessons.map(l=>l.context||l.panel)])for(const now of [0,8000,60000,86400000])assert.equal(s.choose(p,{context,now}),null);}
});
test('requested help opens promptly, waits for critical interactions and remains available after dismissal',()=>{
 const g=game(),p=g.join('timing','QA'),s=new TutorialScheduler();p.xp=xpForLevel(20);s.reset(p.id);s.request('bank','Bank');
 assert.equal(s.choose(p,{context:'Bank',blocked:true}),null);assert.equal(s.manual,'bank');assert.equal(s.choose(p,{context:'Bank',busy:true}),null);
 assert.equal(s.choose(p,{context:'Bank',now:0,quietUntil:Infinity}).id,'bank');
 event(g,p,'bank','dismiss');assert.equal(helpAvailable(p,'bank'),false);s.request('bank','Bank');assert.equal(s.choose(p,{context:'Bank'}).id,'bank');
});
test('campaign show actions resolve to the matching optional walkthrough',()=>{
 assert.equal(campaignHelpLesson('Protection',{}),'protection');assert.equal(campaignHelpLesson('Combat',{}),'combat');assert.equal(campaignHelpLesson('Workshop',{}),'workshop');assert.equal(campaignHelpLesson('Map',{}),null);
 assert.equal(campaignHelpLesson('Starter',{campaign:{learned:{equipped:true}}}),'enhancement');
});
test('pending manual help and suspended follow cards cannot leak into a different menu',()=>{
 const g=game(),p=g.join('timing','QA');p.xp=xpForLevel(20);const s=new TutorialScheduler();s.reset(p.id,0);s.request('bank','Bank');
 assert.equal(s.choose(p,{now:10000,context:'Map'}),null);assert.equal(s.manual,null);
 assert.equal(lessonContextMatches(lessonById('crew'),'Map','Map'),true);
 assert.equal(lessonContextMatches(lessonById('crew'),'Bank','Map'),false);
 assert.equal(lessonContextMatches(lessonById('crew'),'Crew','Map',true),true);
 assert.equal(lessonContextMatches(lessonById('crew'),'Map','Map',true),false);
});
test('coach positioning stays inside mobile and desktop viewports and avoids visible controls',()=>{
 for(const width of [320,360,390,430,1280])for(const top of [0,100]){
  const cardWidth=Math.min(360,width-24),height=800,cardHeight=220;
  for(const target of [{left:30,right:width-30,top:top+250,bottom:top+300},{left:12,right:140,top:top+20,bottom:top+64}]){
   const r=coachPlacement({width,height,top,cardWidth,cardHeight,target,navTop:top+700});assert.ok(r);assert.ok(r.x>=12&&r.x+cardWidth<=width-12);assert.ok(r.y>=top+12&&r.y+cardHeight<=top+688);assert.ok(r.y+cardHeight<=target.top||r.y>=target.bottom||r.x+cardWidth<=target.left||r.x>=target.right);
  }
 }
});
test('a guide that only fits when compact stays compact over repeated frames',()=>{
 const bounds={width:390,height:600,cardWidth:360,navTop:530,target:{left:12,right:378,top:230,bottom:300}};
 // Reproduce the old feedback loop: the compact height fits, so the next
 // frame expands; the expanded height does not fit, so it collapses again.
 let compact=false;const old=[];for(let frame=0;frame<6;frame++){compact=!coachPlacement({...bounds,cardHeight:compact?120:300});old.push(compact);}
 assert.deepEqual(old,[true,false,true,false,true,false]);
 const expected=coachLayout(bounds,300,120);assert.equal(expected.compact,true);
 for(let frame=0;frame<120;frame++)assert.deepEqual(coachLayout(bounds,300,120),expected);
 assert.ok(expected.y+120<=bounds.target.top||expected.y>=bounds.target.bottom);
 const resized=coachLayout({...bounds,height:1000,navTop:930},300,120);assert.equal(resized.compact,false);
});
