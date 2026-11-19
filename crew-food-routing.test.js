import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {Engine} from './engine.js';import {Runtime} from './backend/runtime.js';import {mergeState} from './sync-protocol.js';
import {distributeFood} from './food-distribution.js';import {distance,RoadRouter} from './navigation.js';
import {WorldStream} from './backend/world-stream.js';import {cachedRoadRoute} from './backend/world-road-cache.js';
import {xpForLevel} from './xp-rules.js';import {hireCost} from './economy-rules.js';
test('food distribution reduces dense city services and covers sparse building districts deterministically',()=>{
 const dense=Array.from({length:120},(_,i)=>({id:'city-'+i,center:[35+i%12*.0001,32+Math.floor(i/12)*.0001],food:true,foodName:'Real restaurant'})),rural=Array.from({length:8},(_,i)=>({id:'rural-'+i,center:[35.1+i*.03,32.1]})),points=[...dense,...rural],before=structuredClone(points),foods=distributeFood(points);
 assert.ok(foods.filter(q=>q.id.startsWith('city')).length<=2);assert.equal(foods.filter(q=>q.foodGameCafe).length,8);for(let i=0;i<foods.length;i++)for(let j=i+1;j<foods.length;j++)assert.ok(distance(foods[i].foodCenter||foods[i].center,foods[j].foodCenter||foods[j].center)>=600);
 assert.deepEqual(distributeFood(before.reverse()).map(q=>q.id).sort(),foods.map(q=>q.id).sort());assert.deepEqual(distributeFood(points).map(q=>q.id).sort(),foods.map(q=>q.id).sort());
 const protectedBusiness=dense[0].id;assert.ok(distributeFood(before,{preserve:new Set([protectedBusiness])}).some(q=>q.id===protectedBusiness));
});
test('road cache cannot reuse the tail of a parallel road thirty metres away',()=>{
 const from=[-73.95,40.71],to=[-73.94,40.71],value={from,to,mode:1,route:{points:[from,to],distance:900}};
 const stream={routes:{get:()=>null,rows:new Map([['cached',{value}]])}};
 assert.equal(WorldStream.prototype.cachedRoute.call(stream,[from[0],from[1]+20/111320],to,1),null);
 const along=[from[0]+.001,from[1]];assert.ok(WorldStream.prototype.cachedRoute.call(stream,along,to,1));
});
test('local route requests never inherit a coarse long-distance road network',()=>{
 let used=false;const graphs={rows:new Map([['coarse',{value:{detailZoom:10,bounds:[-75,40,-72,42],router:{route(){used=true;return {points:[[-74,41],[-73,41]]};}}}}]]),get(){}};
 assert.equal(cachedRoadRoute(graphs,[-74,41],[-73,41],1),null);assert.equal(used,false);
});
test('road routing returns the shortest drivable path rather than a loop at edge endpoints',()=>{
 const graph={nodes:[[0,0],[50,0],[100,0],[0,100],[100,100]],edges:[[0,1,1,1],[1,2,1,1],[0,3,1,1],[3,4,1,1],[4,2,1,1]],projection:{origin:[35,32],scaleX:100000,scaleY:100000}},router=new RoadRouter(graph),r=router.route([35.0001,32],[35.0009,32],1);assert.ok(Math.abs(r.distance-80)<.01);assert.ok(r.points.every(p=>Math.abs(p[1]-32)<1e-8));
});
test('burger acknowledgement immediately contains authoritative energy and cash without map or inventory payloads',async()=>{
 const g=new Engine([{id:'cafe',center:[35,32],food:true}],{nearest:p=>({point:p})}),p=g.join('buyer','Buyer');p.cash=10000;p.energy=50;p.pos=[35,32];const state=g.snapshot(p.id),runtime=new Runtime(g,{receipt:async(state,player,id)=>state.commandReceipts?.[player+':'+id],commit:async(state,{receipts=[]})=>{state.commandReceipts??={};for(const r of receipts)state.commandReceipts[r.player+':'+r.id]=r;}}),result=await runtime.command(p.id,{type:'burger',id:'cafe',requestId:'food-fast-response'}),next=mergeState(state,result.food);
 assert.equal(next.me.energy,150);assert.equal(next.me.cash,9000);assert.equal(result.food.owned,undefined);assert.equal(result.food.meChanges.gear,undefined);assert.ok(JSON.stringify(result.food).length<1500);
 await runtime.command(p.id,{type:'burger',id:'cafe',requestId:'food-fast-response'});assert.equal(p.cash,9000);assert.equal(p.energy,150);
});
test('insufficient crew funds give a precise Russian error without charging or hiring',()=>{
 const g=new Engine([],{}),p=g.join('crew','Crew');p.xp=xpForLevel(20);p.crew=2;p.cash=1;const cost=hireCost(p);assert.throws(()=>g.command(p,{type:'hire'}),new RegExp('Не хватает \\$'+Math.ceil(cost-1).toLocaleString('ru-RU')));assert.equal(p.cash,1);assert.equal(p.crew,2);
});
test('retired crew selection UI and guide cannot return through menu rendering',()=>{
 for(const file of ['client.js','systems-ui.js','assets/crew-menu.js'])assert.doesNotMatch(fs.readFileSync(file,'utf8'),/crewPassive|crew-passive|crewMilestones|crew-guide-target/);
 assert.equal(fs.existsSync('crew-passives.js'),false);
});
