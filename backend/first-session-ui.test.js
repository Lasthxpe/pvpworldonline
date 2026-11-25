import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import {pathToFileURL} from 'node:url';import {randomUUID} from 'node:crypto';
import {Engine} from '../engine.js';import {spawn} from '../catalog.js';
import {publicFile} from './assets.js';

const domModule=process.env.FIRST_SESSION_DOM_MODULE;
async function browser(t,width=390){
 const {JSDOM}=await import(pathToFileURL(domModule).href);
 const dom=new JSDOM('<!doctype html><body><div id="join" style="display:none"></div><div id="toast" style="display:none"></div><div id="hud"></div><div id="nav"></div><div id="top-pills"></div><div id="guide"></div><div id="roster"></div><div id="captures"></div><button id="stop"></button></body>',{url:'http://127.0.0.1/',pretendToBeVisual:true});
 const values={window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,NodeFilter:dom.window.NodeFilter,innerWidth:width,innerHeight:844,matchMedia:()=>({matches:width<=800}),getComputedStyle:dom.window.getComputedStyle};
 const saved=new Map(Object.keys(values).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const [k,v]of Object.entries(values))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
 t.after(()=>{dom.window.close();for(const [k,v]of saved)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];});
 const g=new Engine([{id:'synthetic',center:spawn}],{nearest:point=>({point})}),p=g.join('synthetic-'+randomUUID(),'Synthetic');
 return {dom,g,p,state:g.snapshot(p.id)};
}

test('new browser modules are public dependencies, while collection implementation stays server-only',()=>{
 assert.ok(publicFile(process.cwd(),'/assets/hire-interaction.js'));
 assert.ok(publicFile(process.cwd(),'/assets/first-capture-recap.js'));
 assert.ok(publicFile(process.cwd(),'/crew-recruitment.js'));
 assert.equal(publicFile(process.cwd(),'/income-collection.js'),null);
});

test('active Crew renderer and actual binding preserve a free DOM quote across a newer paid state',
 {skip:!domModule},async t=>{
 const f=await browser(t),{crewMenu}=await import('../assets/crew-menu.js'),{bindHireControls,createHireInteraction}=await import('../assets/hire-interaction.js');
 const btn=(text,type,id='',disabled=false,extra='')=>`<button data-action="${type}" ${disabled?'disabled':''} ${extra}>${text}</button>`;
 const root=document.createElement('main');document.body.append(root);root.innerHTML=crewMenu(f.state,btn);
 const old=root.querySelector('[data-action="hire"]');assert.equal(old.textContent,'Нанять бесплатно');
 const requests=[],errors=[],controller=createHireInteraction({getPlayer:()=>f.p,send:async a=>{requests.push(a);return true;},notify:m=>errors.push(m)});
 bindHireControls(root,{action:a=>controller.run(a)});
 f.p.crew=1;f.p.cash=5000;await old.onclick();assert.equal(requests.length,0);assert.equal(f.p.cash,5000);assert.equal(errors.length,1);
 root.innerHTML=crewMenu(f.g.snapshot(f.p.id),btn);bindHireControls(root,{action:a=>controller.run(a)});
 await root.querySelector('[data-action="hire"]').onclick();assert.equal(requests.length,1);
 assert.equal(requests[0].expectedCrew,1);assert.equal(requests[0].maxCost,1000);
 const {ui}=await import('../royale-ui.js');ui.hiringPlayer=f.p.id;root.innerHTML=crewMenu(f.g.snapshot(f.p.id),btn);
 assert.equal(root.querySelector('[data-action="hire"]').disabled,true);
 assert.equal(root.querySelector('[data-action="hire"]').getAttribute('aria-busy'),'true');ui.hiringPlayer=null;
});

test('actual campaign updater recaps captures missed during intro, defers to dialogs and supports keyboard dismissal',
 {skip:!domModule},async t=>{
 const f=await browser(t),{updateCampaignUI}=await import('../campaign-ui.js?test='+randomUUID());
 const prior=Object.getOwnPropertyDescriptor(globalThis,'performance');let now=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 t.after(()=>Object.defineProperty(globalThis,'performance',prior));
 let popups=0;const controls={open:()=>popups++,toast:()=>popups++};
 updateCampaignUI(f.state,controls);f.state.me.campaign.captures=3;now=9000;updateCampaignUI(f.state,controls);
 assert.equal(document.querySelector('.campaign-first-recap'),null);
 f.state.me.introGuideStage=2;
 const checkout=document.createElement('div');checkout.dataset.checkoutActive='true';document.body.append(checkout);
 updateCampaignUI(f.state,controls);assert.equal(document.querySelector('.campaign-first-recap'),null);checkout.remove();
 const before=structuredClone(f.state.me);updateCampaignUI(f.state,controls);
 let note=document.querySelector('.campaign-first-recap');assert.ok(note);assert.equal(note.getAttribute('role'),'note');
 assert.match(note.textContent,/Первый захват засчитан/);assert.equal(popups,0);assert.deepEqual(f.state.me,before);
 now+=4999;updateCampaignUI(f.state,controls);
 note=document.querySelector('.campaign-first-recap');assert.ok(note);note.querySelector('button').focus();now+=1;updateCampaignUI(f.state,controls);assert.equal(document.activeElement.className,'campaign-tracker-open');
 assert.equal(document.querySelector('.campaign-first-recap'),null);updateCampaignUI(f.state,controls);assert.equal(document.querySelector('.campaign-first-recap'),null);
 assert.deepEqual(f.state.me,before);assert.equal(popups,0);
});

for(const width of [320,360,390,430,1280])test(`money labels and controls render in the existing ${width}px navigation structure`,
 {skip:!domModule},async t=>{
 const f=await browser(t,width),{shell,page}=await import('../royale-ui.js');f.p.cash=4800;f.p.box=.2;f.p.firstCollect=true;
 const state=f.g.snapshot(f.p.id);shell(state,'');
 assert.equal(document.querySelector('.hud-wallet-label').textContent,'Кошелёк');
 assert.match(document.querySelector('.hud-player').getAttribute('aria-label'),/Кошелёк/);
 const collect=document.querySelector('[data-collect-income]');assert.match(collect.textContent,/к сбору|К сбору/);assert.equal(collect.disabled,false);
 assert.ok(document.querySelector('#nav [data-menu="Crew"]'));assert.ok(document.querySelector('#nav [data-menu="MobileMenu"]'));
 const income=page('Income',state,(text,type)=>`<button data-action="${type}">${text}</button>`);
 assert.match(income,/НАКОПЛЕНО В КАССАХ/);assert.match(income,/Доход домов:/);assert.match(income,/\/ час/);
 assert.ok(!income.includes('Каждая точка даёт $1'));
});

test('active help and protection review use actual rates, movement and explicit new-house billing',async()=>{
 const {guideArticles}=await import('../assets/guide-content.js'),{crewMenu}=await import('../assets/crew-menu.js');
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('synthetic-copy','Synthetic'),articles=guideArticles(p);
 assert.match(articles.find(a=>a.id==='income').sections.flat().join(' '),/\$2 в час/);
 const crew=crewMenu(g.snapshot(p.id),()=>'<button></button>');assert.ok(!crew.includes('начинаются на остановке'));
 const source=fs.readFileSync(new URL('../campaign-ui.js',import.meta.url),'utf8');
 assert.ok(!source.includes('домов, включая новые'));assert.match(source,/Новые дома включаются за дополнительную оплату/);
});

test('welcome acknowledges once, allows retry and focuses the map tracker without opening Campaign',
 {skip:!domModule},async t=>{
 const f=await browser(t),{updateIntroGuide}=await import('../assets/intro-guide.js'),
  {updateCampaignUI}=await import('../campaign-ui.js?test='+randomUUID());
 const proto=f.dom.window.HTMLDialogElement.prototype;
 if(!proto.showModal)proto.showModal=function(){this.open=true;this.querySelector('[autofocus]')?.focus();};
 if(!proto.close)proto.close=function(){this.open=false;};
 const prior=Object.getOwnPropertyDescriptor(globalThis,'performance');let now=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 t.after(()=>Object.defineProperty(globalThis,'performance',prior));
 const opened=[],controls={open:id=>opened.push(id),toast:()=>{}};
 const requests=[];let release,ok=false;
 const introControls={onMap:()=>document.querySelector('.campaign-tracker-open').focus(),action:async command=>{
  requests.push(command);
  if(!ok)return new Promise(resolve=>release=resolve);
  f.state.me.introGuideStage=2;updateCampaignUI(f.state,controls);return true;
 }};
 updateCampaignUI(f.state,controls);updateIntroGuide(f.state,introControls);
 assert.equal(document.querySelector('#campaign-map-cue'),null);
 now=1500;updateIntroGuide(f.state,introControls);
 const dialog=document.querySelector('.intro-dialog'),next=dialog.querySelector('[data-intro-next]');
 assert.equal(next.textContent,'На карту');assert.match(dialog.textContent,/Подходящие здания захватываются автоматически.*Двигаться можно/);
 const failed=next.onclick();assert.equal(next.disabled,true);
 const status=dialog.querySelector('[role="status"]');assert.match(status.textContent,/Сохраняем/);
 dialog.dispatchEvent(new f.dom.window.Event('cancel',{cancelable:true}));
 assert.deepEqual(requests,[{type:'introGuide',step:2}]);release(false);await failed;
 assert.equal(next.disabled,false);assert.equal(document.activeElement,next);assert.ok(dialog.open);
 assert.match(status.textContent,/Не удалось сохранить/);
 ok=true;await next.onclick();assert.equal(document.querySelector('.intro-dialog'),null);
 assert.deepEqual(opened,[]);assert.equal(document.activeElement.className,'campaign-tracker-open');
 assert.match(document.querySelector('#campaign-map-cue').textContent,/Нажми на дорогу или выбери дом/);
 assert.doesNotMatch(document.querySelector('.campaign-tracker-copy').textContent,/>/);
 f.state.me.campaign.captures=1;updateCampaignUI(f.state,controls);
 assert.equal(document.activeElement.className,'campaign-tracker-open');
 assert.equal(document.activeElement.getAttribute('aria-describedby'),'campaign-map-cue');
 assert.match(document.querySelector('#campaign-map-cue').textContent,/другой доступный дом/);
 document.activeElement.click();assert.deepEqual(opened,['Campaign']);assert.equal(f.state.me.campaign.captures,1);
});

test('house card distinguishes a route, Stop, in-progress capture and authoritative ownership',async()=>{
 const {pointView}=await import('../point-ui.js'),{pointDetails}=await import('../point-core.js'),{capturePoint}=await import('../world-systems.js');
 const id='synthetic-house',g=new Engine([{id,center:spawn}],{nearest:point=>({point})}),p=g.join('synthetic-card','Synthetic');
 p.pos=spawn;g.beginMotion(p,[[spawn[0]+.001,spawn[1]]]);
 const btn=(text,type,id)=>'<button data-action="'+type+'" data-id="'+id+'">'+text+'</button>';
 const view=(overrides={})=>pointView({...g.snapshot(p.id),selectedPoint:id},{...pointDetails(g,p,id),...overrides},btn);
 assert.match(view(),/data-action="stop" data-id="">Остановиться<\/button>/);
 assert.match(view(),/Захват автоматический.*двигаться можно/);
 assert.match(view({inRange:false}),/Подойти к дому/);
 assert.match(view({capturable:false,safeBlocked:true}),/Чужие здания нельзя захватывать/);
 assert.match(view({capturable:false,home:true}),/Личный дом нельзя захватить/);
 assert.match(view({capturable:false,protectionUntil:Date.now()+60000}),/пока действует защита города/);
 p.jobs=[{id:'other',elapsed:1,duration:5}];assert.match(view(),/мест заняты/);
 p.jobs=[{id,elapsed:5,duration:5}];assert.match(view(),/aria-valuenow="99"/);assert.match(view(),/Пока никто/);assert.match(view(),/двигаться можно/);
 capturePoint(g,p,g.pointById.get(id),0);assert.match(view(),/>Ты<\/button>/);assert.doesNotMatch(view(),/data-house-capture/);
 assert.match(view({cash:.004}),/Меньше \$0,01/);
 assert.match(view({cash:.004}),/Собрать из кассы/);
 assert.match(view({cash:.004}),/Первый сбор \+\$500/);
 assert.doesNotMatch(view({cash:0}),/Первый сбор/);
});

test('dock shows the same truthful cash and bonus before collection in visible and accessible copy',
 {skip:!domModule},async t=>{
 const {state}=await browser(t),{shell}=await import('../royale-ui.js');
 for(const [amount,label] of [[0,'Касса пуста'],[.005,'Меньше $1'],[.999,'Меньше $1'],[1,'$1'],[1.257,'$1'],[25,'$25'],[99999.999,'$99 999'],[120000,'$120 тыс.']]){
  state.me.box=amount;shell(state,'');
  const dock=document.querySelector('[data-collect-income]');
  assert.equal(dock.querySelector('b').textContent,label);assert.equal(dock.disabled,amount===0);
  assert.ok(dock.getAttribute('aria-label').includes(label));
  assert.equal(dock.title,dock.getAttribute('aria-label'));
  assert.equal(dock.querySelector('.cash-first-bonus')?.textContent,amount>0?'Первый сбор +$500':undefined);
  assert.equal(dock.getAttribute('aria-label').includes('Первый сбор +$500'),amount>0);
 }
 state.me.firstCollect=true;shell(state,'');
 assert.equal(document.querySelector('.cash-first-bonus'),null);
 assert.equal(document.querySelector('[data-collect-income] small').textContent,'К сбору');
 assert.doesNotMatch(document.querySelector('[data-collect-income]').getAttribute('aria-label'),/\$500/);
 state.me.cash=500.039;shell(state,'');
 const {systemsHud}=await import('../systems-ui.js');systemsHud(state);
 assert.equal(document.querySelector('.hud-player b').textContent,'$500');
 assert.match(document.querySelector('.hud-player').getAttribute('aria-label'),/\$500\. Мой профиль/);
});

test('shared guide accepts one early exit and drops stale intent after changing panels',
 {skip:!domModule},async t=>{
 const {state}=await browser(t),{requestTutorial,updateTutorials}=await import('../assets/tutorial-coordinator.js?test='+randomUUID());
 state.me.tutorials={visits:{map:true}};
 const events=[],panels=[];let release;
 const c={panel:null,getState:()=>state,navigate:()=>{},open:id=>panels.push(id),action:({event})=>{
  events.push(event);
  return event==='shown'?new Promise(resolve=>{release=resolve;}):Promise.resolve(true);
 }};
 function show(){assert.equal(requestTutorial('map',state,c),true);updateTutorials(state,c);return document.querySelector('#tutorial-coach');}
 let card=show();const [ack,more]=card.querySelectorAll('button');
 const first=ack.onclick();assert.equal(ack.disabled,true);assert.match(card.querySelector('[role="status"]').textContent,/Сохраняем/);
 await more.onclick();assert.deepEqual(events,['shown']);
 release(false);await first;assert.deepEqual(events,['shown','ack']);assert.equal(card.isConnected,false);
 card=show();const stale=card.querySelector('.secondary').onclick();
 c.panel='Guide';updateTutorials(state,c);assert.equal(card.isConnected,false);
 release(true);await stale;
 assert.deepEqual(events,['shown','ack','shown']);assert.deepEqual(panels,[]);
});

test('Crew dock pulses at twenty captures until opened or already hired',
 {skip:!domModule},async t=>{
 const {state}=await browser(t),{shell,ui}=await import('../royale-ui.js');
 const pulse=()=>{shell(state,'');return !!document.querySelector('#nav [data-menu="Crew"].crew-invitation');};
 state.me.lifetimeCaptures=19;assert.equal(pulse(),false);
 state.me.lifetimeCaptures=20;assert.equal(pulse(),true);assert.equal(pulse(),true);
 ui.crewInviteOpening=state.me.id;assert.equal(pulse(),false);ui.crewInviteOpening=null;
 state.me.crewRecruitGuideSeen=true;assert.equal(pulse(),false);
 state.me.crewRecruitGuideSeen=false;state.me.crew=1;assert.equal(pulse(),false);
});

test('vehicle guide highlights the whole row and only guides to exit after confirmed Primus purchase',
 {skip:!domModule},async t=>{
 const {state,dom}=await browser(t),{updateFirstVehicle}=await import('../assets/first-vehicle-guide.js?test='+randomUUID());
 const drawer=document.createElement('section');drawer.id='drawer';document.body.append(drawer);
 drawer.innerHTML='<button id="close">×</button><article class="garage-row" data-garage-vehicle="primus"><button data-vehicle-preview="primus">Примус</button><button data-vehicle-preview="primus">›</button></article>';
 const proto=dom.window.HTMLElement.prototype;
 proto.getBoundingClientRect=()=>({width:360,height:60});proto.scrollIntoView=()=>{};
 const c={panel:'Garage'},p=state.me;p.firstVehicle={status:'active',grantedAt:1};p.introGuideStage=2;p.cash=3000;
 updateFirstVehicle(state,c);
 const row=drawer.querySelector('.garage-row');assert.equal(row.querySelectorAll('button').length,2);assert.ok(row.classList.contains('tutorial-target'));
 row.outerHTML='<span hidden data-vehicle-preview="primus" aria-pressed="true"></span><button data-action="buyVehicle" data-id="primus">Купить</button>';
 updateFirstVehicle(state,c);const buy=drawer.querySelector('[data-action="buyVehicle"]'),close=drawer.querySelector('#close');
 assert.ok(buy.classList.contains('tutorial-target'));
 const confirm=document.createElement('dialog');confirm.open=true;document.body.append(confirm);updateFirstVehicle(state,c);
 assert.ok(!close.classList.contains('tutorial-target'));
 confirm.remove();updateFirstVehicle(state,c);assert.ok(buy.classList.contains('tutorial-target'));
 p.firstVehicle.status='completed';p.vehicle='primus';updateFirstVehicle(state,c);
 assert.ok(close.classList.contains('tutorial-target'));assert.ok(!buy.classList.contains('tutorial-target'));
 c.panel=null;updateFirstVehicle(state,c);c.panel='Garage';updateFirstVehicle(state,c);
 assert.ok(!close.classList.contains('tutorial-target'));
});

test('income collection shares one pending intent across surfaces and restores controls after failure',
 {skip:!domModule},async t=>{
 await browser(t);
 const {createIncomeCollectionInteraction}=await import('../assets/income-collection-ui.js');
 const nav=document.querySelector('#nav'),panel=document.createElement('main');
 nav.innerHTML='<button data-collect-income></button>';
 panel.innerHTML='<button data-empire-courier></button><button data-action="collectPoint" disabled></button>';
 document.body.append(panel);
 let release;const sent=[];
 const collection=createIncomeCollectionInteraction(action=>{
  sent.push(action);return new Promise(resolve=>release=resolve);
 });
 const courier={type:'courier'},point={type:'collectPoint',id:'synthetic'};
 const first=collection.run(courier);
 assert.equal(panel.querySelector('[data-empire-courier]').disabled,true);
 assert.equal(nav.firstElementChild.getAttribute('aria-busy'),'true');
 assert.equal(await collection.run(courier),false);
 assert.equal(await collection.run({type:'collect'}),false);
 assert.equal(await collection.run(point),false);
 assert.deepEqual(sent,[courier]);
 panel.innerHTML='<button data-action="collectPoint"></button><button data-empire-courier disabled></button>';
 collection.syncControls(panel);
 assert.equal(panel.firstElementChild.disabled,true);
 release(false);assert.equal(await first,false);
 assert.equal(nav.firstElementChild.disabled,false);assert.equal(panel.firstElementChild.disabled,false);
 assert.equal(panel.lastElementChild.disabled,true);
 const next=collection.run(point);release(true);assert.equal(await next,true);
 assert.deepEqual(sent,[courier,point]);
 assert.equal(panel.firstElementChild.hasAttribute('aria-busy'),false);
});
