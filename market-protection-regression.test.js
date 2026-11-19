import test from 'node:test';import assert from 'node:assert/strict';
import {Engine} from './engine.js';import {Runtime} from './backend/runtime.js';
import {cities,quote} from './empire-core.js';import {xpForLevel} from './xp-rules.js';
import {generateGear} from './gear-core.js';import {effectiveCrew} from './gear-rules.js';
import {crewCap,radius} from './catalog.js';import {menuNotificationState} from './assets/menu-notifications.js';
import {roadRoutePlan} from './backend/road-route-plan.js';import {movementDestination} from './assets/movement-destination.js';
const fixture=()=>{const points=Array.from({length:100},(_,i)=>({id:String(i),city:'city'+i%8,cityName:'Город '+i%8,center:[35+i*.00001,32]})),router={nearest:point=>({point}),route:(a,b)=>({points:[a,b]})},g=new Engine(points,router),p=g.join('seller','Seller'),b=g.join('buyer','Buyer');for(const x of [p,b]){x.xp=xpForLevel(20);x.cash=1000000;}for(const q of points)g.state.owned[q.id]={owner:p.id,stars:1,cash:0};return {g,p,b,points,router};};
test('bulk protection pays an exact grouped quote even when existing policies and human confirmation take time',()=>{
 const {g,p}=fixture(),at=Date.now();p.protectionVersion=2;p.protectionPolicy={};p.protection={};
 for(let i=0;i<8;i++){const id='city'+i,until=at+3600000;p.protection[id]=until;p.protectionPolicy[id]={until,auto:false,hours:6,covered:Object.fromEntries(g.points.filter(q=>q.city===id).map(q=>[q.id,until]))};}
 const cs=cities(g,p,false),args={city:'all',hours:24},quotedAt=at-45000,offer=quote(cs,p,args,quotedAt),cash=p.cash;
 assert.ok(quote(cities(g,p),p,args,at).cost>offer.cost,'the old fresh-time calculation would reject this confirmation');
 g.command(p,{type:'protection',...args,maxCost:offer.cost,quotedAt,method:'cash',auto:true});assert.equal(p.cash,cash-offer.cost);
 for(const c of offer.rows){assert.equal(p.protectionPolicy[c.id].until,c.until);assert.ok(p.protectionPolicy[c.id].auto);}
 assert.throws(()=>g.command(p,{type:'protection',...args,maxCost:1e9,quotedAt:at-120000,method:'cash'}),/устарел/);
});
test('sale fee and unread notices persist once through retries; old seen receipts cannot dismiss a newer sale',async()=>{
 const {g,p,b,points,router}=fixture(),item=generateGear('weapon','rare');p.gear.push(item);g.command(p,{type:'gearList',id:item.uid,price:123});const listing=g.state.gearListings[0],before=p.cash;
 let saved;const runtime=new Runtime(g,{receipt:async()=>null,commit:async s=>{saved=structuredClone(s);}}),command={type:'gearBuy',id:listing.id,expectedPrice:123,requestId:'sale-regression-1'};
 await runtime.command(b.id,command);await runtime.command(b.id,command);assert.equal(p.cash,before+114.39);assert.equal(p.marketSaleSequence,1);assert.equal(p.marketHistory[0].fee,8.61);
 const restored=new Engine(points,router,saved),seller=restored.state.players[p.id],snap=restored.snapshot(p.id);assert.equal(menuNotificationState(snap,0).counts.Market,1);
 restored.command(seller,{type:'gearMarketSeen',through:1});assert.equal(menuNotificationState(restored.snapshot(p.id),0).counts.Market,0);
 seller.marketSaleSequence=2;restored.command(seller,{type:'gearMarketSeen',through:1});assert.equal(menuNotificationState(restored.snapshot(p.id),0).counts.Market,1);
});
test('gear crew affects total capture slots and radius without consuming permanent hire slots',()=>{
 const {g,p}=fixture();p.crew=7;const before=radius(p),item=generateGear('backpack','rare');item.stats=[{id:'crew',start:3,max:3}];p.gear.push(item);p.gearEquipped.backpack=item.uid;
 assert.equal(effectiveCrew(p),10);assert.equal(radius(p),before+3);assert.equal(crewCap(p),43);p.energy=100;p.pos=[35,32];p.jobs=[];g.state.owned={};g.tick(.01);assert.equal(p.jobs.length,11);
});
test('continental routing plans have bounded tile counts with detailed endpoints and no distance ceiling',()=>{
 for(const to of [[-74.17,40.74],[-71.06,42.36],[-118.25,34.05]]){const p=roadRoutePlan([-73.95,40.71],to);assert.ok(p.tiles.length<=43);assert.ok(p.tiles.some(t=>t.z===14));assert.ok(p.z<14);}
 assert.deepEqual(movementDestination([-73.95,40.71],[34.78,32.07],true),[34.78,32.07]);assert.throws(()=>movementDestination([-73.95,40.71],[34.78,32.07]),/дорожной сети/);
});
