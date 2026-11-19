import test from 'node:test';import assert from 'node:assert/strict';
import {Engine} from './engine.js';import {xpForLevel} from './xp-rules.js';import {generateGear} from './gear-core.js';
import {captureSlots,effectiveCrew} from './gear-rules.js';import {crewCap} from './catalog.js';
import {menuNotificationState} from './assets/menu-notifications.js';import {unreadVehicleUnlocks} from './assets/vehicle-unlocks.js';
import {foodMarkerGroups,foodMarkerMinZoom} from './assets/food-map.js';
const fixture=()=>{const points=Array.from({length:30},(_,i)=>({id:String(i),center:[35+i*.000001,32]})),router={nearest:p=>({point:p}),route:(a,b)=>({points:[a,b]})},g=new Engine(points,router),p=g.join('test','Tester');return {g,p,points,router};};
test('level-based vehicle unlocks feed Garage and aggregate menu badges, then clear permanently on read',()=>{
 const {g,p,points,router}=fixture();p.xp=xpForLevel(6);assert.deepEqual(unreadVehicleUnlocks(p),['camry']);const state=g.snapshot(p.id),before=menuNotificationState(state,0);assert.equal(before.counts.Garage,1);
 g.command(p,{type:'vehicleUnlocksSeen',ids:['camry']});assert.equal(menuNotificationState(g.snapshot(p.id),0).total,before.total-1);g.command(p,{type:'vehicleUnlocksSeen',ids:['camry']});assert.deepEqual(p.vehicleUnlockSeen,['camry']);
 const restored=new Engine(points,router,JSON.parse(JSON.stringify(g.state))),q=restored.state.players[p.id];assert.deepEqual(unreadVehicleUnlocks(q),[]);q.xp=xpForLevel(10);assert.deepEqual(unreadVehicleUnlocks(q),['huesla']);q.garage.push('huesla');assert.deepEqual(unreadVehicleUnlocks(q),[]);restored.command(q,{type:'vehicleUnlocksSeen',ids:['huesla']});assert.ok(q.vehicleUnlockSeen.includes('huesla'));
});
test('vehicle reads cannot pre-dismiss locked vehicles or diamond purchases',()=>{
 const {g,p}=fixture();p.xp=xpForLevel(6);for(const ids of [['rocket'],['gt9rs'],['no-such-car'],null,Array(30).fill('camry')])assert.throws(()=>g.command(p,{type:'vehicleUnlocksSeen',ids}));assert.equal(p.vehicleUnlockSeen,undefined);p.xp=xpForLevel(40);assert.equal(unreadVehicleUnlocks(p).filter(id=>['drodster','brabus'].includes(id)).length,2);
});
test('capture capacity matches engine jobs when equipment adds crew, and resets on unequip or empty energy',()=>{
 const {g,p}=fixture();p.xp=xpForLevel(20);p.crew=7;p.energy=5000;p.pos=[35,32];const a=generateGear('gloves','uncommon'),b=generateGear('weapon','uncommon');for(const item of [a,b]){item.stats=[{id:'crew',start:1,max:1}];p.gear.push(item);}assert.equal(captureSlots(p,crewCap(p)),8);
 g.command(p,{type:'gearEquip',id:a.uid,slot:'gloves'});assert.equal(captureSlots(p,crewCap(p)),9);g.command(p,{type:'gearEquip',id:b.uid,slot:'weapon'});assert.equal(effectiveCrew(p),9);assert.equal(captureSlots(p,crewCap(p)),10);g.tick(.01);assert.equal(p.jobs.length,10);
 g.command(p,{type:'gearUnequip',id:'gloves'});assert.equal(captureSlots(p,crewCap(p)),9);g.tick(.01);assert.equal(p.jobs.length,9);p.energy=0;assert.equal(captureSlots(p,crewCap(p)),1);
});
test('food markers remain visible at wider neighbourhood zooms without increasing the city pin cap',()=>{
 const points=Array.from({length:40},(_,i)=>({id:String(i),center:[40+i%8*35,150+Math.floor(i/8)*40]})),opts={project:p=>({x:p[0],y:p[1]}),width:390,height:740,mobile:true};
 assert.deepEqual(foodMarkerGroups(points,{...opts,zoom:foodMarkerMinZoom-.01}),[]);for(const zoom of [foodMarkerMinZoom,13,13.49]){const groups=foodMarkerGroups(points,{...opts,zoom});assert.ok(groups.length>0&&groups.length<=4);assert.equal(groups.flatMap(g=>g.members).length,40);}
});
