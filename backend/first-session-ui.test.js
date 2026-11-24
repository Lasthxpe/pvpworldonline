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
 const dialog=document.createElement('dialog');dialog.open=true;document.body.append(dialog);updateCampaignUI(f.state,controls);
 assert.equal(document.querySelector('.campaign-first-recap'),null);dialog.remove();updateCampaignUI(f.state,controls);now+=7000;updateCampaignUI(f.state,controls);
 note=document.querySelector('.campaign-first-recap');assert.ok(note);note.querySelector('button').focus();note.querySelector('button').click();
 assert.equal(document.querySelector('.campaign-first-recap'),null);updateCampaignUI(f.state,controls);assert.equal(document.querySelector('.campaign-first-recap'),null);
 assert.deepEqual(f.state.me,before);assert.equal(popups,0);
});

for(const width of [320,360,390,430,1280])test(`money labels and controls render in the existing ${width}px navigation structure`,
 {skip:!domModule},async t=>{
 const f=await browser(t,width),{shell,page}=await import('../royale-ui.js');f.p.cash=4800;f.p.box=.2;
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
