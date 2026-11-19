import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {attachFoodLocations} from './food-core.js';
import {maxCrewEnergy} from './gear-rules.js';

test('food purchases and both range displays allow 249 m and reject 251 m',()=>{
 const center=[35,32],g=new Engine([{id:'food',center,food:true}],{}),p=g.join('range','Range');
 p.energy=10;p.cash=3000;
 p.pos=[35,32+249/111200];
 assert.equal(g.pointDetails(p,'food').food.inRange,true);
 assert.equal(g.snapshot(p.id).foodPoint.inRange,true);
 g.command(p,{type:'burger',id:'food'});assert.equal(p.energy,110);assert.equal(p.cash,2000);
 p.pos=[35,32+251/111200];
 assert.equal(g.pointDetails(p,'food').food.inRange,false);
 assert.equal(g.snapshot(p.id).foodPoint.inRange,false);
 assert.throws(()=>g.command(p,{type:'burger',id:'food'}),/250/);
 assert.equal(p.energy,110);assert.equal(p.cash,2000);
});

test('passive recovery grants five per minute, handles split ticks and respects the cap',()=>{
 const g=new Engine([{id:'food',center:[35,32],food:true}],{}),p=g.join('recovery','Recovery');
 p.energy=0;for(let i=0;i<600;i++)g.accrue(.1);
 assert.ok(Math.abs(p.energy-5)<1e-8);
 p.energy=maxCrewEnergy(p)-1;g.accrue(60);assert.equal(p.energy,maxCrewEnergy(p));
 g.accrue(600);assert.equal(p.energy,maxCrewEnergy(p));
 p.energy=0;g.accrue(120);assert.equal(p.energy,10);
});

test('offline recovery is restored once and reconnects do not award the elapsed time again',()=>{
 const points=[{id:'food',center:[35,32],food:true}],g=new Engine(points,{}),p=g.join('offline','Offline');
 p.energy=100;g.state.time=Date.now()-60000;
 const restored=new Engine(points,{},structuredClone(g.state));
 assert.ok(restored.state.players.offline.energy>=105&&restored.state.players.offline.energy<105.1);
 const connected=new Engine(points,{},structuredClone(restored.state));
 assert.ok(connected.state.players.offline.energy<105.1);
});

test('real food locations reuse nearby buildings, deduplicate and retain remote locations',()=>{
 const points=[{id:'house',center:[34.78,32.07]}];
 assert.equal(attachFoodLocations(points,[{osmType:'node',osmId:1,center:[34.78,32.07]},{osmType:'node',osmId:2,center:[34.780001,32.07]},{osmType:'way',osmId:3,center:[35,32]}]),2);
 assert.equal(points.length,2);assert.ok(points.every(q=>q.food));
 assert.equal(points[0].foodBrand,"McDonald's");assert.equal(points[1].id,'food-osm-way-3');
});

test('every restaurant serves energy, enforces its own range and pays its own owner',()=>{
 const g=new Engine([{id:'a',center:[34.78,32.07],food:true},{id:'b',center:[35,32],food:true}],{});
 const p=g.join('buyer','Buyer'),owner=g.join('owner','Owner');
 p.cash=10000;p.energy=20;p.pos=[35,32];
 g.state.owned.b={owner:owner.id,cash:0,foodBusiness:true};
 assert.ok(g.pointDetails(p,'b').food.inRange);
 assert.throws(()=>g.command(p,{type:'burger',id:'a'}),/250/);
 g.command(p,{type:'burger',id:'b'});
 assert.equal(p.energy,120);assert.equal(p.cash,9000);assert.equal(g.state.owned.b.tradeCash,100);
 assert.equal(g.snapshot(p.id).foodPoint.id,'b');assert.equal(g.snapshot(p.id).foodPoints.length,2);
 p.pos=[34.78,32.07];g.command(p,{type:'burger',id:'a'});assert.equal(p.energy,220);
 assert.equal(g.state.owned.a,undefined);
});
