import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {fixture,runChapter} from './scripts/simulate-campaign.js';
import {capturePoint} from './world-systems.js';import {hireCost} from './economy-rules.js';
import {FileStore} from './backend/store.js';import {Runtime} from './backend/runtime.js';
import {Engine} from './engine.js';import {createHireInteraction,bindHireControls} from './assets/hire-interaction.js';
import {FirstCaptureRecap} from './assets/first-capture-recap.js';
import {cities,quote} from './empire-core.js';import {protectionUntil} from './assets/protection-rules.js';

async function stored(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-first-session-'));
 assert.ok(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('pvp-first-session-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const f=fixture({legacy:false});f.p.cash=5000;f.store=new FileStore(path.join(dir,'synthetic.json'));
 await f.store.commit(f.g.state);f.runtime=new Runtime(f.g,f.store);return f;
}
const free=id=>({type:'hire',expectedCrew:0,maxCost:0,requestId:id});

test('old free requests remain free; stale or unquoted paid requests cannot spend money',()=>{
 const {g,p}=fixture({legacy:false});p.cash=3000;
 g.command(p,{type:'hire'});assert.equal(p.crew,1);assert.equal(p.cash,3000);
 for(const a of [{type:'hire'},free('stale'),{type:'hire',expectedCrew:0,maxCost:1000}]){
  assert.throws(()=>g.command(p,a));assert.equal(p.cash,3000);assert.equal(p.crew,1);
 }
 g.command(p,{type:'hire',expectedCrew:1,maxCost:hireCost(p)});
 assert.equal(p.crew,2);assert.equal(p.cash,2000);
 for(const maxCost of [-1,NaN,Infinity,1])assert.throws(()=>g.command(p,{type:'hire',expectedCrew:2,maxCost}));
 assert.equal(p.cash,2000);
});

test('two separately queued free intentions accept one hire; failed batch entry cannot spend',async t=>{
 const f=await stored(t),results=await Promise.allSettled([
  f.runtime.command(f.p.id,free('first')),f.runtime.command(f.p.id,free('second'))
 ]);
 assert.deepEqual(results.map(x=>x.status),['fulfilled','rejected']);
 assert.equal(f.p.crew,1);assert.equal(f.p.cash,5000);
 assert.ok(await f.store.receipt(f.g.state,f.p.id,'first'));
 assert.equal(await f.store.receipt(f.g.state,f.p.id,'second'),null);
 await f.runtime.command(f.p.id,free('first'));assert.equal(f.p.crew,1);
 const loaded=await f.store.load(),again=new Engine(f.points,f.router,loaded),runtime=new Runtime(again,f.store);
 await runtime.command(f.p.id,free('first'));assert.equal(again.state.players[f.p.id].crew,1);
 await assert.rejects(runtime.command(f.p.id,{...free('first'),maxCost:1000}),/использован/);
});

test('hire UI preserves the DOM quote, coalesces pending taps and retries the saved intention after lost reply',async t=>{
 const f=await stored(t);let view=structuredClone(f.p),ids=0,calls=0,release,lost=true;
 const gate=new Promise(r=>release=r),requests=[],notices=[];
 const ui=createHireInteraction({getPlayer:()=>view,idFactory:()=>`intent-${++ids}`,notify:m=>notices.push(m),send:async a=>{
  calls++;requests.push(a);await gate;await f.runtime.command(f.p.id,a);
  if(lost){lost=false;return false;}view=structuredClone(f.p);return true;
 }});
 const button={dataset:{hireCrew:'0',hireMaxCost:'0'}},root={querySelectorAll:()=>[button]};
 bindHireControls(root,{action:a=>ui.run(a)});
 const first=button.onclick();assert.equal(ui.pendingFor(view.id),true);
 assert.equal(await button.onclick(),false);assert.equal(calls,1);release();
 assert.equal(await first,false);assert.equal(f.p.crew,1);assert.equal(view.crew,0);
 assert.equal(await button.onclick(),true);assert.equal(requests[0].requestId,requests[1].requestId);
 assert.equal(f.p.crew,1);assert.equal(f.p.cash,5000);assert.equal(ui.pendingFor(view.id),false);
 // This stale DOM still says free even though the latest view has a helper.
 assert.equal(await button.onclick(),false);assert.equal(calls,2);assert.equal(notices.length,1);
 button.dataset.hireCrew='1';button.dataset.hireMaxCost='1000';
 assert.equal(await button.onclick(),true);assert.equal(f.p.crew,2);assert.equal(f.p.cash,4000);
 assert.notEqual(requests[1].requestId,requests[2].requestId);
});

test('hire pending state clears on exceptions and refresh failures; identity change cannot reuse old intention',async()=>{
 let p={id:'a',crew:0},n=0,throws=true;const sent=[];
 const ui=createHireInteraction({getPlayer:()=>p,idFactory:()=>String(++n),send:async a=>{sent.push(a);if(throws)throw Error('offline');return true;}});
 await assert.rejects(ui.run(free()),/offline/);assert.equal(ui.pendingFor('a'),false);
 assert.equal(ui.pendingFor(undefined),false);
 throws=false;p={id:'b',crew:0};assert.equal(await ui.run(free()),true);
 assert.notEqual(sent[0].requestId,sent[1].requestId);
 const broken=createHireInteraction({getPlayer:()=>p,refresh:()=>{throw Error('view');},send:()=>{throw Error('must not send');}});
 await assert.rejects(broken.run(free()),/view/);assert.equal(broken.pendingFor('b'),false);
});

for(const type of ['collect','collectPoint','courier'])test(`${type}: positive collection pays the same one-time bonus; restart and another surface cannot repeat it`,async t=>{
 const f=await stored(t);capturePoint(f.g,f.p,f.points[0],0);f.g.accrue(60);
 const before=f.p.cash,box=f.p.box;
 await f.runtime.command(f.p.id,{type,id:f.points[0].id,requestId:'income'});
 assert.ok(Math.abs(f.p.cash-before-box-500)<1e-7);assert.equal(f.p.firstCollect,true);
 await f.runtime.command(f.p.id,{type,id:f.points[0].id,requestId:'income'});
 assert.ok(Math.abs(f.p.cash-before-box-500)<1e-7);
 const again=new Engine(f.points,f.router,await f.store.load()),p=again.state.players[f.p.id];again.accrue(60);
 const runtime=new Runtime(again,f.store),cash=p.cash,nextBox=p.box;
 const nextType={collect:'collectPoint',collectPoint:'courier',courier:'collect'}[type];
 await runtime.command(p.id,{type:nextType,id:f.points[0].id,requestId:'later'});
 assert.ok(Math.abs(p.cash-cash-nextBox)<1e-7);assert.equal(p.firstCollect,true);
});

test('empty collections never unlock the first bonus or collected campaign step',()=>{
 for(const type of ['collect','collectPoint','courier']){
  const {g,p,points}=fixture({legacy:false});capturePoint(g,p,points[0],0);
  assert.throws(()=>g.command(p,{type,id:points[0].id}));
  assert.equal(p.cash,0);assert.equal(p.firstCollect,false);assert.equal(!!p.campaign.facts.collected,false);
 }
});

test('protection copy matches unchanged billing: only quoted houses are paid, new ones are not free coverage',()=>{
 const {g,p,points}=fixture({legacy:false});runChapter(g,p,0);
 const city=cities(g,p)[0].id,offer=quote(cities(g,p),p,{city,hours:6}),before=p.cash;
 assert.equal(offer.cost,30);
 g.command(p,{type:'protection',city,hours:6,auto:false,method:'cash',maxCost:offer.cost});
 assert.equal(p.cash,before-30);assert.ok(protectionUntil(p,points[0])>Date.now());
 capturePoint(g,p,points[10],0);assert.equal(protectionUntil(p,points[10]),0);
 const next=quote(cities(g,p),p,{city,hours:6});
 assert.ok(next.cost>0,'additional coverage/extension is priced, not silently granted');
});

test('late persistence failure rolls back hire and collection money, markers and receipts',async t=>{
 const f=await stored(t);capturePoint(f.g,f.p,f.points[0],0);f.g.accrue(60);
 const before=structuredClone(f.g.state),commit=f.store.commit.bind(f.store);
 f.store.commit=async()=>{throw Error('synthetic late failure');};
 for(const action of [free('failed-hire'),{type:'courier',requestId:'failed-income'}]){
  await assert.rejects(f.runtime.command(f.p.id,action),/late failure/);
  assert.deepEqual(f.g.state,before);assert.equal(await f.store.receipt(f.g.state,f.p.id,action.requestId),null);
 }
 f.store.commit=commit;await f.runtime.command(f.p.id,{type:'courier',requestId:'failed-income'});
 assert.equal(f.p.firstCollect,true);
});

test('recap waits behind intro/guidance, survives suppression and only changes bounded presentation state',()=>{
 const {p}=fixture({legacy:false}),recap=new FirstCaptureRecap();p.campaign.captures=2;
 const before=structuredClone(p),options={ready:true};assert.equal(recap.visible(p,options),false);
 p.introGuideStage=2;assert.equal(recap.visible(p,{ready:false}),false);
 assert.equal(recap.visible(p,{ready:true,expanded:false}),false);assert.equal(recap.seen.size,0);
 assert.equal(recap.visible(p,options),true);assert.equal(recap.visible(p,{ready:false}),false);
 assert.equal(recap.visible(p,options),true);recap.dismiss(p.id);assert.equal(recap.visible(p,options),false);
 assert.deepEqual({...p,introGuideStage:before.introGuideStage},before);
 // Reload can recap a historical real capture, without inventing another reward.
 assert.equal(new FirstCaptureRecap().visible(p,options),true);
 for(let i=0;i<50;i++)recap.visible({...p,id:'synthetic-'+i},options);
 assert.ok(recap.seen.size<=32);
});

test('recap skips legacy/later/no-capture accounts and respects hint preferences and character identity',()=>{
 const {p}=fixture({legacy:false});p.introGuideStage=2;p.campaign.captures=1;
 const r=new FirstCaptureRecap(),opts={ready:true};
 assert.equal(r.visible(p,{...opts,hints:false}),false);
 assert.equal(r.visible({...p,campaign:{...p.campaign,version:2}},opts),false);
 assert.equal(r.visible({...p,campaign:{...p.campaign,chapter:1}},opts),false);
 assert.equal(r.visible({...p,campaign:{...p.campaign,captures:0}},opts),false);
 assert.equal(r.visible(p,opts),true);assert.equal(r.visible({...p,id:'other'},opts),true);
 assert.equal(r.visible(p,opts),false);
});

test('recap expires five seconds after showing even if temporarily hidden',()=>{
 const {p}=fixture({legacy:false}),r=new FirstCaptureRecap();p.introGuideStage=2;p.campaign.captures=1;
 assert.equal(r.visible(p,{now:100,ready:false}),false);
 assert.equal(r.visible(p,{now:200,ready:true}),true);
 assert.equal(r.visible(p,{now:2000,ready:false}),false);
 assert.equal(r.visible(p,{now:5199,ready:true}),true);
 assert.equal(r.visible(p,{now:5200,ready:true}),false);
});

test('registered welcome gate survives reload and a failed confirmation before allowing capture',async()=>{
 const house={id:'welcome-house',center:[35,32]},router={nearest:point=>({point})};
 const original=new Engine([house],router),p=original.join('pending','Pending');
 p.pos=house.center;p.captureIntroPending=true;
 const g=new Engine([house],router,structuredClone(original.state)),newcomer=g.state.players.pending;
 const legacy=g.join('legacy','Legacy');legacy.pos=[36,33];
 g.tick(10);assert.deepEqual(newcomer.jobs,[]);assert.equal(capturePoint(g,newcomer,house,0),false);
 assert.equal(g.state.owned[house.id],undefined);assert.equal(newcomer.xp,0);assert.equal(newcomer.campaign.captures,0);
 let fail=true;const rt=new Runtime(g,{commit:async()=>{if(fail)throw Error('synthetic failure');}});
 await assert.rejects(rt.run(game=>game.command(game.state.players.pending,{type:'introGuide',step:2})),/synthetic failure/);
 assert.equal(newcomer.captureIntroPending,true);assert.equal(newcomer.introGuideStage,0);
 fail=false;await rt.run(game=>game.command(game.state.players.pending,{type:'introGuide',step:2}));
 g.tick(.1);assert.equal(newcomer.jobs[0].elapsed,0);assert.equal(g.state.owned[house.id],undefined);
 g.tick(5);assert.equal(g.state.owned[house.id].owner,newcomer.id);assert.notEqual(legacy.captureIntroPending,true);
});

test('a capture can finish during movement and leaving range cancels the unfinished job',()=>{
 const point={id:'capture-house',center:[35,32]},router={nearest:point=>({point})};
 const g=new Engine([point],router),p=g.join('runner','Runner');
 const positions=[35,35.00004,34.99996].map(x=>[x,32]);
 p.pos=[35+(g.snapshot(p.id).stats.radius-1)/94400,32];g.beginMotion(p,[[35.001,32]]);
 g.tick(.1);assert.equal(p.jobs[0].id,point.id);
 for(let i=0;i<100&&p.jobs.length;i++)g.tick(.1);
 assert.equal(g.state.owned[point.id],undefined);assert.equal(p.jobs.length,0);
 p.pos=positions[0];g.beginMotion(p,Array.from({length:12},(_,i)=>positions[1+i%2]));
 for(let i=0;i<100&&!g.state.owned[point.id];i++)g.tick(.1);
 assert.ok(p.route.length>0);assert.equal(g.state.owned[point.id]?.owner,p.id);
 assert.equal(p.campaign.captures,1);
});
