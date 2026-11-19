import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWorldCities} from './backend/city-identity.js';
import {RoadRouter,toLL} from './navigation.js';
import {Engine} from './engine.js';
import {cities,protectedPoint} from './empire-core.js';
test('localized city aliases merge without extending individually paid house coverage',()=>{
 const now=Date.now(),points=[{id:'a',city:'tel-aviv',cityName:'Тель-Авив',center:[34.77,32.08]},{id:'b',city:'278472603',cityName:'Tel Aviv',center:[34.78,32.08]},{id:'c',city:'278472603',cityName:'Tel Aviv',center:[34.79,32.08]}],g=new Engine(points,{}),p=g.join('city-test','City');
 p.protectionVersion=2;p.protection={'tel-aviv':now+10000,'278472603':now+20000};p.protectionPolicy={'tel-aviv':{until:now+10000,covered:{a:now+10000},auto:true,paused:false,hours:6},'278472603':{until:now+20000,covered:{b:now+15000},auto:false,paused:false,hours:12}};
 for(const q of points)g.state.owned[q.id]={owner:p.id,stars:1,cash:0};normalizeWorldCities(points,g.state.players);
 assert.equal(cities(g,p).length,1);assert.equal(cities(g,p)[0].name,'Тель-Авив');assert.equal(cities(g,p)[0].points,3);assert.equal(p.protectionPolicy['tel-aviv'].covered.a,now+10000);assert.equal(p.protectionPolicy['tel-aviv'].covered.b,now+15000);assert.equal(protectedPoint(g,points[2],now),false);assert.equal(protectedPoint(g,points[0],now+11000),false);assert.equal(protectedPoint(g,points[1],now+11000),true);assert.equal(p.protectionPolicy['tel-aviv'].auto,true);assert.equal(p.protectionPolicy['tel-aviv'].paused,false);
 const before=JSON.stringify(p.protectionPolicy);normalizeWorldCities(points,g.state.players);assert.equal(JSON.stringify(p.protectionPolicy),before);
});
test('startup converts legacy localized city protection without charging or losing coverage',()=>{
 const now=Date.now(),points=[{id:'a',city:'278472603',cityName:'Tel Aviv',center:[34.77,32.08]}],base=new Engine(points,{}),p=base.join('legacy','Legacy');p.cash=123;p.protectionVersion=1;p.protection={'278472603':now+60000};delete p.protectionPolicy;base.state.owned.a={owner:p.id,stars:1,cash:0};const restored=new Engine(points,{},structuredClone(base.state));assert.equal(restored.state.players[p.id].cash,123);assert.equal(protectedPoint(restored,points[0],now),true);assert.equal(restored.state.players[p.id].protectionPolicy['tel-aviv'].covered.a,now+60000);
});
test('cars and walking can use thin paths and motor roads without mutating the shared graph',()=>{
 const graph={nodes:[[0,0],[100,0],[200,0],[100,100]],edges:[[0,1,1,1],[1,2,1,0],[1,3,0,1]]},before=structuredClone(graph),router=new RoadRouter(graph,{compact:true});assert.deepEqual(graph,before);
 for(const mode of [0,1]){assert.ok(Math.abs(router.route(toLL([0,0]),toLL([200,0]),mode).distance-200)<1e-6);assert.ok(Math.abs(router.route(toLL([200,0]),toLL([100,100]),mode).distance-200)<1e-6);}
});
test('contested city identities remain separate from ordinary city protection',()=>{const q={id:'sector',city:'sector-id',cityName:'Tel Aviv',contestedZone:'test'};normalizeWorldCities([q],{});assert.equal(q.city,'sector-id');});

import {cartelPage,selectCartelTab} from './assets/cartel-ui.js';
test('plantations remain a standalone screen when returning to cartel navigation',()=>{const s={me:{id:'test'},stats:{level:20},players:[],clans:[],plantations:[]};selectCartelTab('plantations');assert.ok(cartelPage(s,true).includes('cartel-plantations'));assert.ok(!cartelPage(s).includes('cartel-plantations'));assert.ok(!cartelPage(s).includes('data-cartel-tab="plantations" role="tab"'));selectCartelTab('overview');});

import {cartelLabel} from './assets/clan-navigation.js';
import {navigationMenu} from './assets/ui-navigation.js';
import {treasuryAmount} from './assets/headquarters-ui.js';
import {fadeNotification} from './assets/notification-lifetime.js';
test('cartel labels follow joining and leaving in the general menu',()=>{const state={me:{id:'player'},clans:[],cartel:{own:null}};assert.equal(cartelLabel(state),'Картели');state.cartel.own={id:'cartel'};assert.equal(cartelLabel(state),'Картель');assert.match(navigationMenu(state),/<b>Картель<\/b>/);state.cartel.own=null;state.me.clanId='stale-cartel';state.clans=[{id:'stale-cartel',members:[{id:'player'}]}];assert.equal(cartelLabel(state),'Картели');assert.match(navigationMenu(state),/<b>Картели<\/b>/);});
test('treasury values stay compact and readable from small sums to safe-integer balances',()=>{assert.equal(treasuryAmount(0),'$0');assert.equal(treasuryAmount(123),'$1,23');for(const cents of [999999,1000000,99999999,12345678900,Number.MAX_SAFE_INTEGER]){assert.ok(treasuryAmount(cents).length<=12,treasuryAmount(cents));assert.ok(!treasuryAmount(cents).includes('e+'));}});
test('notifications fade at three seconds and a newer toast cancels the previous dismissal',t=>{t.mock.timers.enable({apis:['setTimeout']});const classes=new Set(),e={isConnected:true,style:{},classList:{add:n=>classes.add(n),remove:n=>classes.delete(n)},remove(){this.isConnected=false;} };let dismissed=0;fadeNotification(e,{remove:false,onDismiss:()=>dismissed++});t.mock.timers.tick(2999);assert.equal(classes.has('notification-fading'),false);t.mock.timers.tick(1);assert.equal(classes.has('notification-fading'),true);fadeNotification(e,{remove:false,onDismiss:()=>dismissed++});assert.equal(classes.has('notification-fading'),false);t.mock.timers.tick(200);assert.equal(dismissed,0);t.mock.timers.tick(2800);assert.equal(classes.has('notification-fading'),true);t.mock.timers.tick(200);assert.equal(e.style.display,'none');assert.equal(dismissed,1);});

import {pointWindowTitle} from './point-ui.js';
test('building title follows HQ designation and reverts when the building becomes ordinary',()=>{const state={headquarters:[{pointId:'hq'}]};assert.equal(pointWindowTitle(state,'hq',null),'Штаб-квартира картеля');assert.equal(pointWindowTitle(state,'hq',{id:'hq',headquarters:{level:1}}),'Штаб-квартира картеля');assert.equal(pointWindowTitle(state,'hq',{id:'hq',headquarters:null}),'Точка');assert.equal(pointWindowTitle({headquarters:[]},'house',null),'Точка');});
