import {xpForLevel} from './xp-rules.js';
import {panelAvailable} from './assets/feature-flags.js';
import test from 'node:test';import assert from 'node:assert/strict';import {Engine} from './engine.js';import {spawn,bank,crewCap} from './catalog.js';import {RoadRouter} from './navigation.js';import fs from 'node:fs';
import {spawn as launch} from 'node:child_process';import os from 'node:os';import path from 'node:path';
import {StateEncoder,mergeState} from './sync-protocol.js';
import {safeZones,zoneAt,safetyStatus,canFight,markCombat} from './safe-zones.js';
import {capturePoint} from './world-systems.js';
import {quickTravel,travelQuote} from './travel-core.js';
import {travelStatus,freeTravelCooldown,offerQuickTravel} from './travel-rules.js';
test('camera quick travel appears only at 1000 m or farther, including after returning toward the player',()=>{
 const p=[35,32],at=n=>[35+n/94400,32];assert.equal(offerQuickTravel(p,p),false);assert.equal(offerQuickTravel(at(999),p),false);assert.equal(offerQuickTravel(at(1001),p),true);assert.equal(offerQuickTravel(at(950),p,true),false);assert.equal(offerQuickTravel(null,p),false);
});
test('quick travel grants one hourly free trip, paid trips preserve the timer, and receipts prevent duplicate billing',()=>{
 const {g,p}=setup();p.vehicle='jet';p.garage.push('jet');p.cash=30000;p.jobs=[{id:'0'}];p.route=[[35,32]];p.delivery={to:[35,32]};
 const now=100000,first={type:'quickTravel',to:[35,32],price:0,requestId:'trip-first'};
 quickTravel(g,p,first,now);assert.deepEqual(p.pos,first.to);assert.equal(p.nextFreeTravelAt,now+freeTravelCooldown);assert.deepEqual(p.jobs,[]);assert.deepEqual(p.route,[]);assert.equal(p.delivery,null);assert.equal(p.motion.teleport,true);assert.equal(p.cash,30000);
 const second={type:'quickTravel',to:[35.1,32],price:10000,requestId:'trip-paid'};quickTravel(g,p,second,now+1000);assert.equal(p.cash,20000);assert.equal(p.nextFreeTravelAt,now+freeTravelCooldown);
 quickTravel(g,p,second,now+2000);assert.equal(p.cash,20000);assert.equal(p.quickTravelReceipts.length,2);
 assert.throws(()=>quickTravel(g,p,{...second,to:[35.2,32]},now+3000));assert.equal(p.cash,20000);
 assert.equal(travelStatus(p,now+freeTravelCooldown).free,true);quickTravel(g,p,{...first,to:[35.2,32],requestId:'trip-hour'},now+freeTravelCooldown);assert.equal(p.cash,20000);
 const restored=new Engine(points,router,structuredClone(g.state));assert.equal(restored.state.players[p.id].nextFreeTravelAt,p.nextFreeTravelAt);
});
test('quick travel validates combat, price, funds and destination atomically, and ground arrivals use roads',()=>{
 const {g,p}=setup();p.vehicle='jet';p.cash=9000;p.nextFreeTravelAt=100000;const before=structuredClone(p),base={to:[35,32],price:10000,requestId:'reject-trip'};
 assert.throws(()=>quickTravel(g,p,base,1000));assert.deepEqual(p,before);
 p.cash=20000;p.combatUntil=3000;assert.throws(()=>quickTravel(g,p,base,1000),/бою/);assert.equal(p.cash,20000);p.combatUntil=0;
 for(const to of [[0,0],[Infinity,32],[35],[35,'32']])assert.throws(()=>quickTravel(g,p,{...base,to},1000));
 assert.throws(()=>quickTravel(g,p,{...base,price:0},1000),/Стоимость/);assert.equal(p.cash,20000);
 assert.throws(()=>travelQuote(g,p,p.pos,1000),/уже рядом/);
 p.vehicle='foot';g.router={nearest:()=>({point:[35,32]})};assert.deepEqual(travelQuote(g,p,[35.0001,32],1000).to,[35,32]);assert.throws(()=>travelQuote(g,p,[35.1,32],1000),/дороги/);
});
test('quick travel motion instantly relocates existing renderer history without interpolated cross-country flight',async()=>{
 const {MotionBuffer}=await import('./world-view.js'),{makeMotion}=await import('./movement.js');const m=new MotionBuffer(),start=[34.77,32],end=[35.2,32.8];
 m.sample([{id:'a',pos:start,motion:makeMotion(start,[[34.8,32]],100,1,0)}],0,0);
 const motion={...makeMotion(end,[],100,2,1000),teleport:true};const packet=[{id:'a',pos:end,motion}];assert.deepEqual(m.sample(packet,1000,1000)[0].pos,end);assert.deepEqual(m.sample(packet,1016,1016)[0].pos,end);
});
test('safe hub blocks hostile captures from either side of its boundary, including active jobs and direct completion',()=>{
 const z=safeZones[0],inside=[...z.center],outside=[z.center[0]+105/94400,z.center[1]];
 const qs=[{id:'inside',center:inside},{id:'outside',center:outside},{id:'neutral',center:inside}];
 const g=new Engine(qs,router),p=g.join('a','A'),enemy=g.join('b','B');enemy.pos=[35,33];p.vehicle='jet';p.garage.push('jet');p.pos=outside;
 g.state.owned.inside={owner:enemy.id,cash:8};g.state.owned.outside={owner:enemy.id,cash:9};enemy.captured=2;
 assert.equal(g.pointDetails(p,'inside').safeBlocked,true);assert.equal(g.pointDetails(p,'outside').capturable,true);
 assert.throws(()=>g.command(p,{type:'raid',id:'inside'}));capturePoint(g,p,qs[0],0);assert.equal(g.state.owned.inside.owner,enemy.id);
 p.pos=inside;assert.equal(g.pointDetails(p,'outside').safeBlocked,true);assert.equal(g.pointDetails(p,'neutral').capturable,true);
 p.jobs=[{id:'outside',slot:0,elapsed:9,duration:10}];g.tick(2);assert.ok(!p.jobs.some(j=>j.id==='outside'));assert.equal(g.state.owned.outside.owner,enemy.id);
 g.tick(10);assert.equal(g.state.owned.neutral.owner,p.id);assert.equal(g.state.owned.inside.owner,enemy.id);assert.ok(g.state.owned.inside.cash>8);
 p.jobs=[];p.pos=outside;g.tick(.1);assert.ok(p.jobs.some(j=>j.id==='outside'));g.tick(10);assert.equal(g.state.owned.outside.owner,p.id);assert.ok(g.state.owned.outside.cash>=9);
});
test('safe hub services and income remain usable and personal homes remain protected',()=>{
 const z=safeZones[0],g=new Engine([{id:'food',center:z.center,food:true}],router),p=g.join('a','A');p.pos=[...z.center];p.cash=10000;p.energy=10;
 g.command(p,{type:'burger',id:'food'});assert.equal(p.energy,110);assert.equal(p.cash,9000);
 g.state.owned.food={owner:p.id,cash:4};p.firstCollect=true;p.box=4;g.command(p,{type:'collectPoint',id:'food'});assert.equal(p.cash,9004);
 p.homePoint='food';const other=g.join('other','Other');assert.equal(g.pointDetails(other,'food').capturable,false);
});
test('safe-zone combat entry delay cannot be refreshed by rejected hits and expires at 20 seconds',()=>{
 const z=safeZones[0],a={id:'a',pos:[35,32]},b={id:'b',pos:[35,32]};assert.equal(markCombat(a,b,1000),true);assert.equal(a.combatUntil,21000);
 a.pos=z.center;assert.equal(safetyStatus(a,2000).safe,false);assert.equal(safetyStatus(a,2000).combatRemaining,19000);assert.equal(canFight(a,b,2000),true);
 assert.equal(safetyStatus(a,21000).safe,true);assert.equal(markCombat(a,b,21000),false);assert.equal(b.combatUntil,21000);
 assert.equal(zoneAt([z.center[0]+(z.radius+1)/94400,z.center[1]]),null);assert.equal(zoneAt(z.center).id,z.id);
});
test('building details distinguish neutral, enemy, protected, personal-home and public utility states without leaking player records',()=>{
 const {g,p}=setup(),enemy=g.join('enemy','Enemy');p.session='private-token';enemy.session='enemy-secret';
 let d=g.pointDetails(p,'0');assert.equal(d.capturable,true);assert.equal(d.ownerId,null);assert.equal(d.inRange,true);
 g.state.owned['0']={owner:enemy.id,stars:2,cash:12,tradeCash:3,mine:{level:2,cash:50}};
 d=g.pointDetails(p,'0');assert.equal(d.capturable,true);assert.equal(d.cash,15);assert.equal(d.rate,3);assert.equal(d.mine.level,2);
 enemy.protection={'tel-aviv':Date.now()+3600000};assert.equal(g.pointDetails(p,'0').capturable,false);
 enemy.protection={};enemy.homePoint='0';assert.equal(g.pointDetails(p,'0').home,true);assert.equal(g.pointDetails(p,'0').capturable,false);
 const food=g.pointDetails(p,g.foodPoint.id);assert.ok(food.food);assert.equal(food.food.price,1000);assert.equal(food.food.energy,100);
 assert.ok(!JSON.stringify(d).includes('private-token'));assert.ok(!JSON.stringify(d).includes('enemy-secret'));assert.ok(!('session' in d));
 assert.throws(()=>g.pointDetails(p,'missing'));
});
test('individual house collection transfers only that house cash, enforces ownership and cannot be repeated',()=>{
 const {g,p}=setup(),enemy=g.join('enemy','Enemy');p.firstCollect=true;
 g.state.owned['0']={owner:p.id,cash:12.5,tradeCash:3,mine:{level:1,cash:40}};
 g.state.owned['1']={owner:p.id,cash:20,tradeCash:2};g.state.owned['2']={owner:enemy.id,cash:100};p.box=37.5;p.bankBox=9;p.displayBox=8;p.taxiBox=7;
 g.command(p,{type:'collectPoint',id:'0'});assert.equal(p.cash,15.5);assert.equal(p.box,22);assert.equal(g.state.owned['0'].cash,0);assert.equal(g.state.owned['0'].tradeCash,0);assert.equal(g.state.owned['0'].mine.cash,40);
 assert.equal(g.state.owned['1'].cash,20);assert.equal(p.bankBox,9);assert.equal(p.displayBox,8);assert.equal(p.taxiBox,7);assert.equal(p.ledger.at(-1).type,'collectPoint');
 assert.throws(()=>g.command(p,{type:'collectPoint',id:'0'}));assert.throws(()=>g.command(p,{type:'collectPoint',id:'2'}));assert.equal(g.state.owned['2'].cash,100);
});
test('house collection and global collection share one starter reward',()=>{
 const {g,p}=setup();g.state.owned['0']={owner:p.id,cash:1};p.box=1;g.command(p,{type:'collectPoint',id:'0'});assert.equal(p.cash,501);assert.equal(p.firstCollect,true);
 g.state.owned['0'].cash=2;p.box=2;g.command(p,{type:'collect'});assert.equal(p.cash,503);
});
test('house interaction menu renders contextual actions and escapes names across all ownership cases',async()=>{
 const {pointView}=await import('./point-ui.js'),{g,p}=setup(),enemy=g.join('enemy','<script>Enemy</script>');p.earned=200000;p.xp=xpForLevel(50);p.cash=50000;
 const btn=(label,type,id='',disabled=false,extra='')=>`<button data-action="${type}" data-id="${id}" ${disabled?'disabled':''} ${extra}>${label}</button>`;
 const view=id=>pointView({...g.snapshot(p.id),selectedPoint:id},g.pointDetails(p,id),btn);
 let html=view('0');assert.ok(!html.includes('Автоматический захват'));assert.ok(!html.includes('Захват начнётся автоматически'));assert.ok(!html.includes('data-action="raid"'));assert.ok(!html.includes('house-management'));
 g.state.owned['0']={owner:enemy.id,cash:5};html=view('0');assert.ok(html.includes('&lt;script&gt;Enemy'));assert.ok(!html.includes('<script>Enemy'));assert.ok(html.includes('Подойти и захватить')||html.includes('Ожидаем начало захвата'));
 enemy.homePoint='0';html=view('0');assert.ok(html.includes('Личный дом нельзя захватить'));assert.ok(!html.includes('Подойти и захватить'));
 enemy.homePoint=null;enemy.protection={'tel-aviv':Date.now()+3600000};html=view('0');assert.ok(html.includes('Под защитой'));assert.ok(!html.includes('Остановиться и захватить'));
 g.state.owned['0']={owner:p.id,cash:5};html=view('0');assert.ok(html.includes('data-action="collectPoint"'));assert.ok(html.includes('data-protect='));assert.ok(html.includes('data-point-home='));assert.ok(html.includes('data-action="mineBuild"'));
 const food=view(g.foodPoint.id);assert.ok(food.includes('Работает для всех'));assert.ok(food.includes('data-action="burger"'));
 p.jobs=[{id:'1',elapsed:1,duration:4,started:Date.now(),slot:0}];html=view('1');assert.ok(html.includes('25%'));assert.ok(html.includes('Захват идёт'));
 assert.ok(!html.includes('NaN'));assert.ok(pointView({selectedPoint:'missing'},null,btn).includes('Открываем здание'));
});
test('old crew passive data and commands retire without changing specializations',()=>{const {g,p}=setup();p.crew=100;p.crewPeak=100;p.crewPassives=['network','readiness','reach'];p.crewPassiveGuideRevision=2;const spec=structuredClone(p.specialization),base=radius({...p,crewPassives:[]});const restored=new Engine(points,router,structuredClone(g.state)),q=restored.state.players[p.id];assert.equal(q.crewPassives,undefined);assert.equal(q.crewPeak,undefined);assert.equal(q.crewPassiveGuideRevision,undefined);assert.deepEqual(q.specialization,spec);assert.equal(radius(q),base);assert.throws(()=>restored.command(q,{type:'crewPassive',id:'0:reach'}),/специализациями/);});

test('incremental state preserves claims, transfers, removals and reconnects without changing server cash',()=>{
 const encoder=new StateEncoder(),owned={a:{owner:'one',cash:1.23456,stars:1},b:{owner:'two',cash:3}};
 let client=mergeState(null,encoder.encode({owned,now:1}));
 assert.equal(client.owned.a.cash,1.23);assert.equal(owned.a.cash,1.23456);
 const unchanged=encoder.encode({owned,now:2});assert.deepEqual(unchanged.ownedChanges,{});
 owned.a.owner='two';owned.a.cash=2.5;delete owned.b;owned.c={owner:'one',cash:0,security:true};
 client=mergeState(client,encoder.encode({owned,now:3}));
 assert.equal(client.owned.a.owner,'two');assert.equal(client.owned.a.cash,2.5);assert.ok(!client.owned.b);assert.ok(client.owned.c.security);
 const reconnect=new StateEncoder().encode({owned,now:4});assert.ok(reconnect.owned);assert.deepEqual(mergeState(client,reconnect).owned,owned);
});
import {migrate,random,enchantChance,items,loot,itemList} from './content.js';import {radius,vehicles} from './catalog.js';import {piece} from './models.js';import {art} from './art.js';
const points=Array.from({length:7},(_,i)=>({id:String(i),center:[spawn[0]+i*.00002,spawn[1]]}));const router={route:(from,to)=>({points:[from,to]})};const setup=()=>{const g=new Engine(points,router),p=g.join('one','One');return {g,p}};
test('two crew run three independent jobs, complete and refill until empty',()=>{const {g,p}=setup();p.crew=2;g.tick(.1);assert.equal(p.jobs.length,3);g.tick(5);assert.equal(p.captured,3);assert.equal(p.jobs.length,3);g.tick(5);assert.equal(p.captured,6);assert.equal(p.jobs.length,1);g.tick(5);assert.equal(p.captured,7);assert.equal(p.jobs.length,0);assert.equal(p.parts.primus,undefined)});
test('movement preserves progress in range and cancels only out-of-range targets',()=>{const {g,p}=setup();g.tick(.1);g.tick(1);g.command(p,{type:'move',to:[spawn[0]+.0001,spawn[1]]});g.tick(.1);assert.ok(p.jobs[0].elapsed>1);p.pos=[spawn[0]+.01,spawn[1]];p.route=[];g.tick(.1);assert.equal(p.jobs.length,0)});
test('two simultaneous players cannot both own or earn the same point',()=>{const g=new Engine([points[0]],router),p=g.join('a','a'),q=g.join('b','b');g.tick(.1);g.tick(5);assert.equal(p.captured+q.captured,1);assert.equal(Object.keys(g.state.owned).length,1);assert.equal(q.jobs.length,0)});
test('uniform income, atomic collection, repair and security rates',()=>{const {g,p}=setup();g.state.owned['0']={owner:p.id,stars:1,security:false};g.accrue(3600);assert.equal(p.box,2);g.command(p,{type:'collect'});assert.equal(p.cash,502);assert.throws(()=>g.command(p,{type:'collect'}));g.command(p,{type:'repair',id:'0'});assert.equal(p.cash,477);assert.equal(g.rate(p),3);g.command(p,{type:'security',id:'0'});assert.equal(g.rate(p),1.5);g.command(p,{type:'security',id:'0'});assert.equal(g.rate(p),3)});
test('bank transfers conserve funds, reject negative amounts and permit remote access',()=>{const {g,p}=setup();p.earned=200000;p.xp=xpForLevel(50);p.pos=[...bank];p.cash=100;g.command(p,{type:'bank',amount:29});assert.equal(p.bank,29);g.command(p,{type:'bank',amount:29,withdraw:true});assert.equal(p.cash,100);assert.throws(()=>g.command(p,{type:'bank',amount:-1}));p.pos=[0,0];g.command(p,{type:'bank',amount:10});assert.equal(p.bank,10);assert.equal(p.cash,90)});
test('vehicles are bought with cash while old parts and collectibles are retired',()=>{const {g,p}=setup();p.xp=xpForLevel(50);p.cash=3000;p.parts.primus=10;assert.throws(()=>g.command(p,{type:'craftVehicle',id:'primus'}));g.command(p,{type:'buyVehicle',id:'primus'});assert.equal(p.cash,0);assert.throws(()=>g.command(p,{type:'buyVehicle',id:'primus'}));p.items.Samovar=1;assert.throws(()=>g.command(p,{type:'display',id:'Samovar'}));assert.throws(()=>g.command(p,{type:'sell',id:'Samovar'}));assert.equal(g.used(p),0);});
test('level six crew capacity and exact third hire price',()=>{const {g,p}=setup();p.garage.push('primus');p.vehicle='primus';p.captured=21;p.xp=xpForLevel(6);p.crew=2;p.cash=2000;assert.equal(crewCap(p),12);g.command(p,{type:'hire',expectedCrew:2,maxCost:2000});assert.equal(p.crew,3);assert.equal(p.cash,0)});
test('real road graph produces connected ground route and direct flight',()=>{const r=new RoadRouter(JSON.parse(fs.readFileSync(new URL('./roads-network.json',import.meta.url))));const end=[34.780,32.071];const walk=r.route(spawn,end,0);assert.ok(walk.points.length>2);assert.ok(walk.distance>0);assert.deepEqual(r.route(spawn,end,3).points,[spawn,end])});
test('session tokens never appear in client snapshots',()=>{const {g,p}=setup();p.session='secret';assert.ok(!JSON.stringify(g.snapshot(p.id)).includes('secret'))});
test('legacy save migration preserves cash, inventory and existing weapon copies',()=>{const {p}=setup();const old=JSON.parse(JSON.stringify(p));delete old.weaponInstances;delete old.nextWeapon;delete old.vehicleTuning;old.weapons=['weapon0','weapon0'];old.equipped='weapon0';old.cash=123;old.vehicle='primus';old.tuning=2;old.items.Samovar=1;migrate(old);assert.equal(old.cash,123);assert.equal(old.items.Samovar,undefined);assert.equal(old.retiredCollectibles.items.Samovar,1);assert.equal(old.weaponInstances.length,0);assert.equal(old.retiredCollectibles.weapons.length,2);assert.equal(old.vehicleTuning.primus,2);migrate(old);assert.equal(old.weaponInstances.length,0);assert.equal(old.retiredCollectibles.weapons.length,2)});
test('storage sums vehicle boots and owned-point bonus',()=>{const {g,p}=setup();p.garage=['foot','primus','camry','jet'];p.captured=39;assert.equal(g.capacity(p),323)});
test('retiring jewellery preserves already earned income but stops passive income and wear actions',()=>{const {g,p}=setup();p.items.Watch=1;p.accessories.watch='Watch';p.displayBox=9;migrate(p);assert.equal(p.items.Watch,undefined);assert.deepEqual(p.accessories,{});assert.equal(p.retiredCollectibles.items.Watch,1);assert.equal(p.retiredCollectibles.accessories.watch,'Watch');g.accrue(3600);assert.equal(p.displayBox,9);assert.throws(()=>g.command(p,{type:'wear',id:'Watch'}));});
test('retired home decorations archive once and stop earning while completed collection bonuses persist',()=>{const {g,p}=setup();p.display=['Samovar','Painting'];p.items.Samovar=2;p.collections=['retro','flea'];migrate(p);assert.deepEqual(p.display,[]);assert.deepEqual(p.retiredCollectibles.display,['Samovar','Painting']);migrate(p);assert.equal(p.retiredCollectibles.items.Samovar,2);assert.equal(p.retiredCollectibles.display.length,2);assert.deepEqual(p.collections,['retro','flea']);g.accrue(3600);assert.equal(p.displayBox,0);assert.equal(g.snapshot(p.id).me.retiredCollectibles,undefined);});
test('burgers restore shared energy and old drinks cannot bypass the new rules',()=>{const {g,p}=setup();p.energy=4995;p.cash=1000;p.pos=[...g.foodPoint.center];g.command(p,{type:'burger',id:g.foodPoint.id});assert.equal(p.energy,5000);assert.equal(p.cash,0);p.items['energy-black']=1;assert.throws(()=>g.command(p,{type:'drink',id:'energy-black'}));g.accrue(3600);assert.equal(p.energy,5000);p.energy=10;g.accrue(3600);assert.equal(p.energy,310)});

test('retired energy drinks cannot be purchased',()=>{const {g,p}=setup();p.cash=100000;assert.throws(()=>g.command(p,{type:'buyItem',id:'energy-red'}));assert.equal(p.cash,100000);assert.equal(p.items['energy-red'],undefined)});

test('legacy weapon parts and actions are retired without charging cash',()=>{const {g,p}=setup();p.cash=100000;p.earned=200000;p.xp=xpForLevel(50);p.parts.weapon0=20;p.items['scroll-weapon0']=4;for(const a of [{type:'craftWeapon',id:'weapon0'},{type:'equip',id:'weapon0'},{type:'buyPart',id:'weapon0'},{type:'enchant',id:'scroll-weapon0'}])assert.throws(()=>g.command(p,a));assert.equal(p.cash,100000);assert.equal(p.retiredCollectibles.parts.weapon0,20);assert.equal(p.retiredCollectibles.items['scroll-weapon0'],4);assert.deepEqual(p.weapons,[]);});
test('retired scrolls cannot modify vehicles or spend money',()=>{const {g,p}=setup();p.xp=xpForLevel(50);p.garage.push('primus');p.cash=1234;for(const id of ['scroll-primus','scroll-primus-blessed']){p.items[id]=1;assert.throws(()=>g.command(p,{type:'enchant',id}));assert.ok(p.garage.includes('primus'));assert.equal(p.armour.primus,undefined);}assert.equal(p.cash,1234);});
test('skin radius bonus applies only while equipped, and tuning stays with each vehicle',()=>{const {g,p}=setup();p.earned=200000;p.xp=xpForLevel(50);p.cash=2100000;g.command(p,{type:'buySkin',id:'giant'});assert.equal(radius(p),40);assert.equal(p.skin,'hawaiian');g.command(p,{type:'skin',id:'giant'});assert.equal(radius(p),42);p.garage.push('primus','camry');g.command(p,{type:'vehicle',id:'primus'});g.command(p,{type:'tune'});assert.equal(p.vehicleTuning.primus,1);g.command(p,{type:'vehicle',id:'camry'});assert.equal(p.tuning,0);assert.equal(p.vehicleTuning.primus,1)});
test('retired milestones and collections cannot grant duplicate obsolete rewards',()=>{const {g,p}=setup();p.xp=xpForLevel(50);p.captured=10;assert.throws(()=>g.command(p,{type:'claimGoal',id:'claim10'}));assert.equal(p.cash,0);for(const id of ['Contract','Certificate','Folder'])p.items[id]=1;assert.throws(()=>g.command(p,{type:'collection',id:'papers'}));assert.ok(!p.collections.includes('papers'));});
test('loot respects storage limits and new-player rarity gates',()=>{const {g,p}=setup();for(let n=0;n<1000;n++)loot(g,p);assert.ok(g.used(p)<=g.capacity(p));assert.ok(Object.keys(p.items).every(id=>items[id].rarity<4));assert.ok(p.lootLog.length<=8)});
test('fallback geometry is valid and every catalogue item has artwork',()=>{const signatures=new Set();for(const v of vehicles){const model=piece({vehicle:v.id,skin:'hawaiian',color:'#f77932',upgrade:1});let count=0;model.traverse(o=>{if(o.geometry){const pos=o.geometry.attributes.position;assert.ok([...pos.array].every(Number.isFinite));count+=pos.count}});assert.ok(count>0);signatures.add(count)}assert.ok(signatures.size>=7);for(const i of itemList)assert.match(art(i.id),/<(?:svg|img|span)/)});
test('HTTP multiplayer: isolated profiles, shared claims, SSE, reconnect persistence, private files',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'street-empire-test-')),save=path.join(dir,'world.json');const child=launch(process.execPath,['server.js'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:'8781',SAVE_FILE:save},stdio:['ignore','pipe','pipe']});let serverError='';child.stderr.on('data',chunk=>{serverError+=chunk;});
 try{await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>reject(Error('Server exited '+code)))});const base='http://localhost:8781';
 const join=async name=>{const legal=await fetch(base+'/api/legal/status').then(r=>r.json()),consent=await fetch(base+'/api/legal/accept',{method:'POST',body:JSON.stringify({version:legal.version,hash:legal.hash,terms:true,adult:true})});assert.equal(consent.status,200);const proof=consent.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');const r=await fetch(base+'/api/join',{method:'POST',headers:{cookie:proof},body:JSON.stringify({name})});assert.equal(r.status,200);return {cookie:r.headers.get('set-cookie').split(';')[0],state:await r.json()}};
 const asset=await fetch(base+'/client.js',{headers:{'Accept-Encoding':'gzip'}});assert.equal(asset.headers.get('content-encoding'),'gzip');const etag=asset.headers.get('etag');assert.ok((await asset.text()).includes('mergeState'));assert.equal((await fetch(base+'/client.js',{headers:{'If-None-Match':etag}})).status,304);
 const a=await join('Alice'),b=await join('Bob');assert.notEqual(a.state.me.id,b.state.me.id);assert.notEqual(a.cookie,b.cookie);assert.notEqual(a.state.me.color,b.state.me.color);
 const selectedId=a.state.foodPoint.id,detailResponse=await fetch(base+'/api/point?id='+encodeURIComponent(selectedId),{headers:{cookie:a.cookie}});assert.equal(detailResponse.status,200);const detail=await detailResponse.json();assert.equal(detail.id,selectedId);assert.ok(Array.isArray(detail.center));assert.ok(detail.food);assert.ok(!JSON.stringify(detail).includes(a.cookie.split('=')[1]));assert.equal((await fetch(base+'/api/point?id='+selectedId)).status,401);assert.equal((await fetch(base+'/api/point?id=missing',{headers:{cookie:a.cookie}})).status,404);assert.equal((await fetch(base+'/point-ui.js')).status,200);assert.equal((await fetch(base+'/point-core.js')).status,404);
 const forged=await fetch(base+'/api/state',{headers:{cookie:'empire='+a.state.me.id}});assert.equal(forged.status,401);
 const hire=await fetch(base+'/api/action',{method:'POST',headers:{cookie:a.cookie},body:JSON.stringify({type:'hire'})});assert.equal(hire.status,200);
 const bob=await (await fetch(base+'/api/state',{headers:{cookie:b.cookie}})).json();assert.equal(bob.me.crew,0);
 assert.equal((await fetch(base+'/api/events?bounds=%5B0%5D',{headers:{cookie:a.cookie}})).status,400);
 const controller=new AbortController(),events=await fetch(base+'/api/events?bounds='+encodeURIComponent(JSON.stringify([-180,-80,180,80])),{headers:{cookie:a.cookie},signal:controller.signal});assert.match(events.headers.get('content-type'),/event-stream/);const reader=events.body.getReader(),decoder=new TextDecoder();let buffer='',frames=[];while(frames.length<2){const chunk=await reader.read();assert.ok(!chunk.done);buffer+=decoder.decode(chunk.value,{stream:true});let split;while((split=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,split);buffer=buffer.slice(split+2);if(block.startsWith('data: '))frames.push(JSON.parse(block.slice(6)));}}assert.equal(frames[0].scope.mode,'overview');assert.ok(frames[0].owned);assert.ok(frames[1].ownedChanges);assert.ok(mergeState(frames[0],frames[1]).me);controller.abort();
 await new Promise(r=>setTimeout(r,5500));const sa=await (await fetch(base+'/api/state',{headers:{cookie:a.cookie}})).json(),sb=await (await fetch(base+'/api/state',{headers:{cookie:b.cookie}})).json();assert.ok(Object.keys(sa.owned).length>0);// Separate requests can straddle an income tick; compare shared ownership, not changing cash.
 for(const [id,claim] of Object.entries(sa.owned))assert.equal(sb.owned[id]?.owner,claim.owner);assert.equal(sa.players.reduce((n,p)=>n+p.captured,0),Object.keys(sa.owned).length);assert.equal(sa.players.filter(p=>p.ai&&p.online).length,5);
 const rejoin=await fetch(base+'/api/join',{method:'POST',headers:{cookie:a.cookie},body:'{}'});assert.equal((await rejoin.json()).me.id,a.state.me.id);assert.equal(JSON.parse(fs.readFileSync(save)).players[a.state.me.id].crew,1);
 for(const file of ['/data/world.json','/server.js','/server.log'])assert.equal((await fetch(base+file)).status,404);
 assert.equal((await fetch(base+'/api/action',{method:'POST',headers:{cookie:a.cookie,origin:'http://untrusted.example'},body:'{}'})).status,403);
 assert.equal((await fetch(base+'/api/travel?lng=34.78&lat=32.07')).status,401);
 const tq=await fetch(base+'/api/travel?lng=34.78&lat=32.07',{headers:{cookie:a.cookie}});assert.equal(tq.status,200);assert.equal((await tq.json()).price,0);
 const trip={type:'quickTravel',to:[34.78,32.07],price:0,requestId:'http-free-trip'};
 const travel=await fetch(base+'/api/action',{method:'POST',headers:{cookie:a.cookie},body:JSON.stringify(trip)});assert.equal(travel.status,200);const arrived=await travel.json();assert.equal(arrived.travel.price,10000);assert.equal(arrived.me.motion.teleport,true);assert.equal(arrived.me.route.length,0);
 const replay=await (await fetch(base+'/api/action',{method:'POST',headers:{cookie:a.cookie},body:JSON.stringify(trip)})).json();assert.equal(replay.me.cash,arrived.me.cash);assert.deepEqual(replay.me.pos,arrived.me.pos);
 assert.equal(JSON.parse(fs.readFileSync(save)).players[a.state.me.id].nextFreeTravelAt,arrived.me.nextFreeTravelAt);
 assert.equal((await fetch(base+'/gear-rules.js')).status,200);assert.equal((await fetch(base+'/gear-ui.js')).status,200);assert.equal((await fetch(base+'/gear-core.js')).status,404);
 const gearResponse=await fetch(base+'/api/state',{headers:{cookie:a.cookie}});assert.equal(gearResponse.status,200,serverError);const gearState=await gearResponse.json();assert.ok(Array.isArray(gearState.me.gear));assert.equal(gearState.stats.gearScore,0);assert.ok(Array.isArray(gearState.gearMarket));const badGear=await fetch(base+'/api/action',{method:'POST',headers:{cookie:a.cookie},body:JSON.stringify({type:'gearUpgrade',id:'forged-item',requestId:'invalid-gear-uid'})});assert.equal(badGear.status,400);
 assert.equal((await fetch(base+'/travel-ui.js')).status,200);assert.equal((await fetch(base+'/travel-core.js')).status,404);
 console.log('Isolated test save retained at '+save);
 }catch(error){if(serverError)console.error('Integration server stderr:',serverError);throw error;}finally{child.kill()}
});

 test('imported original assets match provenance hashes and models are self-contained',async()=>{const {createHash}=await import('node:crypto');const manifest=JSON.parse(fs.readFileSync(new URL('./rmr-assets-manifest.json',import.meta.url)));assert.equal(manifest.assets.length,162);for(const asset of manifest.assets){const b=fs.readFileSync(new URL('.'+asset.local,import.meta.url));assert.equal(b.length,asset.bytes,asset.id);assert.equal(createHash('sha256').update(b).digest('hex'),asset.sha256,asset.id);if(asset.kind==='model'){assert.equal(b.toString('ascii',0,4),'glTF');const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));assert.ok([...(j.buffers||[]),...(j.images||[])].every(v=>!v.uri||v.uri.startsWith('data:')),asset.id)}}assert.equal(items.Watch.value,200);assert.equal(items.Samovar.value,300)});

test('profile updates validate all fields atomically and preserve progression',()=>{const {g,p}=setup();const old=JSON.stringify(p);assert.throws(()=>g.command(p,{type:'profile',name:'Test',color:'red',emoji:'👤'}));assert.equal(JSON.stringify(p),old);assert.throws(()=>g.command(p,{type:'profile',name:'',color:'#ffffff',emoji:'👤'}));const cash=p.cash;g.command(p,{type:'profile',name:'New name',color:'#12ab34',emoji:'🦊'});assert.equal(p.name,'New name');assert.equal(p.color,'#12ab34');assert.equal(p.emoji,'🦊');assert.equal(p.cash,cash);assert.equal(g.snapshot(p.id).players[0].color,'#12ab34')});
test('every redesigned menu renders for fresh and developed local profiles',async()=>{globalThis.localStorage={getItem:()=>null};const {page,labels,ui}=await import('./royale-ui.js');const {g,p}=setup(),btn=(label,type,id='',disabled=false)=>'<button '+(disabled?'disabled':'')+' data-action="'+type+'" data-id="'+id+'">'+label+'</button>';for(const rich of [false,true]){if(rich){p.cash=1e8;p.crew=2;p.garage=['foot','primus','jet'];p.vehicle='jet';p.items.Samovar=2;p.display=['Watch'];p.accessories.chain='Bracelet';p.captured=100}for(const panel of Object.keys(labels).filter(k=>!['Point','Storage','Collections','Catalogue','Goals'].includes(k))){const h=page(panel,g.snapshot(p.id),btn);if(!panelAvailable(panel)){assert.equal(h,null);continue;}assert.equal(typeof h,'string',panel);assert.ok(!h.includes('NaN'),panel);assert.ok(!h.includes('undefined'),panel)}for(const tab of ['sell','buy','points']){ui.market=tab;assert.equal(typeof page('Market',g.snapshot(p.id),btn),'string')}}delete globalThis.localStorage});
test("cash ledger records actual changes once, rejects failures, prunes old entries and survives reload",()=>{const {g,p}=setup();p.earned=200000;p.xp=xpForLevel(50);p.cash=100;p.pos=[...bank];p.ledger=[{at:Date.now()-15*86400000,delta:7,balance:7,type:"old"}];g.command(p,{type:"bank",amount:10});assert.equal(p.ledger.length,1);assert.equal(p.ledger[0].delta,-10);assert.equal(p.ledger[0].balance,90);assert.throws(()=>g.command(p,{type:"bank",amount:9}));assert.equal(p.ledger.length,1);g.command(p,{type:"bank",amount:10,withdraw:true});assert.equal(p.ledger[1].delta,10);const restored=new Engine(points,router,JSON.parse(JSON.stringify(g.state)));assert.equal(restored.state.players[p.id].ledger.length,2);assert.ok(!("ledger" in g.snapshot(p.id).players[0]));});
test('retired Camry scrolls cannot be sold or grant cash',()=>{const {g,p}=setup();p.items['scroll-camry-blessed']=1;assert.throws(()=>g.command(p,{type:'sell',id:'scroll-camry-blessed'}));assert.equal(p.cash,0);});
test("rotor clips exclude demo flight and camera, facing follows shortest turn",async()=>{const T=await import("./assets/three/three.module.js");const {rotorClip,Facing}=await import("./vehicle-animation.js");const clips=[new T.AnimationClip("test",1,[new T.QuaternionKeyframeTrack("Fan_L.quaternion",[0,1],[0,0,0,1,0,0,1,0]),new T.VectorKeyframeTrack("Aircraft.position",[0,1],[0,0,0,10,10,10]),new T.QuaternionKeyframeTrack("Camera.quaternion",[0,1],[0,0,0,1,0,0,1,0])])];assert.deepEqual(rotorClip(clips).tracks.map(x=>x.name),["Fan_L.quaternion"]);assert.equal(rotorClip([]),null);const f=new Facing(Math.PI-.01);const next=f.update(-Math.PI+.01,.05);assert.ok(next.heading>Math.PI-.01);assert.ok(next.heading<Math.PI+.01)});
test("profile reference tabs, help sections and balance chart use local data",async()=>{globalThis.localStorage={getItem:()=>null};const {page,ui}=await import('./royale-ui.js'),{progress,sparkline}=await import('./profile-pages.js');const {g,p}=setup();const btn=(label,type,id='',disabled=false)=>'<button '+(disabled?'disabled':'')+'>'+label+'</button>';p.cash=123;p.ledger=[{at:Date.now()-2000,type:'bank',delta:-10,balance:100},{at:Date.now()-1000,type:'deliver',delta:23,balance:123}];const state=g.snapshot(p.id);for(const panel of ['Profile','Empire','EmpirePoints','Accounting','Character','Earn','Settings']){const h=page(panel,state,btn);assert.ok(h&&!h.includes('undefined')&&!h.includes('NaN'),panel)}for(const tab of ['today','faq','guide','about','history']){ui.help=tab;assert.ok(page('Guide',state,btn).includes('data-guide-search'));assert.ok(page('Guide',state,btn).includes('data-guide-category'));}ui.ledger='out';const h=page('Accounting',state,btn);assert.ok(h.includes('Банк: вклад'));assert.ok(h.includes('История баланса'));assert.ok(!h.includes('<b>Доставка</b>'));ui.ledger='all';ui.help='today';assert.equal(progress({...p,xp:xpForLevel(5)+100},5).remaining,1150);assert.ok(!sparkline([0,0]).includes('NaN'));});
test('shared 5000 energy pool costs one per capture independent of crew count and stops crew at zero',()=>{const {g,p}=setup();assert.equal(p.energy,5000);p.crew=2;p.energy=2;g.tick(.1);g.tick(5);assert.ok(p.energy>=0&&p.energy<1);assert.equal(p.captured,2);assert.ok(p.jobs.every(j=>j.slot===0));g.tick(5);assert.equal(p.captured,3);assert.equal(p.energy,0)});
test('enemy capture transfers point cash and mining, removes old income and preserves old level',()=>{const {g,p}=setup(),q=g.join('enemy','Enemy');p.earned=200000;p.xp=xpForLevel(50);p.crew=1;q.captured=30;q.pos=[0,0];g.state.owned['0']={owner:q.id,stars:2,cash:12,security:false,mine:{level:2,cash:99},foodBusiness:true};q.box=12;p.jobs=[];g.command(p,{type:'raid',id:'0'});g.tick(.01);g.tick(5);assert.equal(g.state.owned['0'].owner,p.id);assert.ok(g.state.owned['0'].cash>=12);assert.equal(g.state.owned['0'].mine.level,2);assert.ok(g.state.owned['0'].mine.cash>=99);assert.equal(q.box,0);assert.equal(q.captured,29);assert.equal(q.progressPoints,30);const money=p.cash;g.command(p,{type:'collect'});assert.ok(p.cash>=money+12);assert.equal(g.state.owned['0'].cash,0);assert.throws(()=>g.command(q,{type:'mineCollect',id:'0'}));});
test('food is public, requires proximity, caps energy and pays owned business ten percent',()=>{const {g,p}=setup(),q=g.join('shop','Shop');p.energy=1;p.cash=3000;p.pos=[...g.foodPoint.center];g.command(p,{type:'burger',id:g.foodPoint.id});assert.equal(p.energy,101);q.earned=200000;q.xp=xpForLevel(50);q.cash=25000;g.state.owned[g.foodPoint.id]={owner:q.id,stars:1,cash:0};g.command(q,{type:'foodBusiness',id:g.foodPoint.id});g.command(p,{type:'burger',id:g.foodPoint.id});assert.equal(q.box,100);p.pos=[0,0];assert.throws(()=>g.command(p,{type:'burger',id:g.foodPoint.id}));assert.equal(p.cash,1000);});
test('mining construction upgrades payout cap and duplicate collection are authoritative',()=>{const {g,p}=setup();p.earned=200000;p.xp=xpForLevel(50);p.cash=50000;g.state.owned['0']={owner:p.id,stars:1,cash:0};g.command(p,{type:'mineBuild',id:'0'});assert.equal(p.cash,45000);assert.throws(()=>g.command(p,{type:'mineBuild',id:'0'}));g.accrue(3600);assert.equal(g.state.owned['0'].mine.cash,50);g.command(p,{type:'mineUpgrade',id:'0'});g.accrue(30*3600);assert.equal(g.state.owned['0'].mine.cash,2400);const before=p.cash;g.command(p,{type:'mineCollect',id:'0'});assert.equal(p.cash,before+2400);assert.throws(()=>g.command(p,{type:'mineCollect',id:'0'}));});
test('removed capture training is rejected and the base capture lasts five seconds',()=>{const {g,p}=setup();p.cash=10000;p.captureTraining=10;p.captured=18;p.xp=xpForLevel(5);p.crew=2;assert.throws(()=>g.command(p,{type:'captureUpgrade'}));g.tick(.01);assert.ok(p.jobs.length);assert.ok(p.jobs.every(j=>j.duration===5));assert.equal(p.cash,10000);});
test('day cycle UTC boundaries, color blend and motion interpolation are deterministic',async()=>{const {nightAt}=await import('./progression.js');const {MotionBuffer,blendColor}=await import('./world-view.js');for(const [time,night]of [['05:59',true],['06:00',false],['19:59',false],['20:00',true]])assert.equal(nightAt(Date.parse('2026-11-12T'+time+':00Z')),night);assert.equal(blendColor('#000000','#ffffff',.5),'#808080');const m=new MotionBuffer({delay:120}),a=[{id:'a',pos:[0,0],heading:0,moving:true}],b=[{id:'a',pos:[1,0],heading:0,moving:true}];m.sample(a,0);m.sample(b,100);const mid=m.sample(b,170)[0];assert.equal(mid.pos[0],.5);});
test('legacy point cash migration preserves total and only runs once',t=>{t.mock.method(Date,'now',()=>1794614400000);const old={players:{},owned:{'0':{owner:'legacy',stars:1},'1':{owner:'legacy',stars:1}},time:Date.now()};const {p}=setup();old.players.legacy={...p,id:'legacy',box:19,energy:50,energyVersion:undefined};const g=new Engine(points,router,old);assert.ok(g.state.players.legacy.box>=19);assert.equal(g.state.players.legacy.energy,2500);const saved=JSON.parse(JSON.stringify(g.state));const h=new Engine(points,router,saved);assert.ok(h.state.players.legacy.box<19.01);assert.equal(h.state.players.legacy.energy,2500)});
test('NPC commission is not erased by the building cash accumulation cap',()=>{const {g,p}=setup();g.state.owned['0']={owner:p.id,stars:1,cash:24,tradeCash:100};g.accrue(3600);assert.equal(p.box,124);g.command(p,{type:'collect'});assert.equal(p.cash,624);g.accrue(3600);assert.equal(p.box,2)});

test('every offered avatar saves and survives reload; invalid emoji is rejected atomically',async()=>{const {avatarEmojis}=await import('./catalog.js');const {g,p}=setup();for(const emoji of avatarEmojis){g.command(p,{type:'profile',name:p.name,color:p.color,emoji});assert.equal(p.emoji,emoji)}const restored=new Engine(points,router,JSON.parse(JSON.stringify(g.state)));assert.equal(restored.state.players[p.id].emoji,avatarEmojis.at(-1));const before=p.emoji;assert.throws(()=>g.command(p,{type:'profile',name:p.name,color:p.color,emoji:'not-an-emoji'}));assert.equal(p.emoji,before)});
import {cities,quote,protectedPoint,paymentItems} from './empire-core.js';
test('cash protection is atomic, ignores obsolete credit and caps at 24 hours',()=>{const {g,p}=setup();p.xp=xpForLevel(2);g.state.owned['0']={owner:p.id,cash:12};p.cash=0;const a={type:'protection',city:'tel-aviv',hours:24,method:'cash',maxCost:24};assert.throws(()=>g.command(p,a));assert.equal(p.protection,undefined);p.policeCredit=30;assert.throws(()=>g.command(p,a));p.cash=12;g.command(p,a);assert.ok(protectedPoint(g,points[0]));assert.equal(p.policeCredit,30);assert.equal(p.cash,0);const q=quote(cities(g,p),p,{city:'all',hours:24});assert.ok(q.rows[0].added<100);assert.ok(q.cost<=1);});
test('protection charges a quarter of hourly house income with cent precision; items and crypto are never consumed',()=>{const {g,p}=setup();p.xp=xpForLevel(2);g.state.owned['0']={owner:p.id,cash:0};p.cash=100;p.items['scroll-primus']=5;p.gameCoins={BTK:1};const a={type:'protection',city:'all',hours:6,maxCost:6};for(const method of ['items','crypto'])assert.throws(()=>g.command(p,{...a,method,items:['scroll-primus'],coin:'BTK'}),/деньгами/);assert.equal(p.items['scroll-primus'],5);assert.equal(p.gameCoins.BTK,1);g.command(p,{...a,method:'cash'});assert.equal(p.cash,97);assert.deepEqual(paymentItems(p),[]);assert.equal(cities(g,p)[0].hourly,.5);const large=quote([{id:'large',rate:1000,hourly:500,until:0}],p,{city:'large',hours:6});assert.equal(large.cost,3000);});

test('protection stops in-flight capture and expires; home stays immune',()=>{const {g,p}=setup();const enemy=g.join('enemy','Enemy');g.state.owned['0']={owner:p.id,cash:19};enemy.raidTarget='0';enemy.jobs=[{id:'0',elapsed:3.9}];p.protection={'tel-aviv':Date.now()+60000};g.tick(.2);assert.equal(g.state.owned['0'].owner,p.id);assert.ok(!enemy.jobs.some(j=>j.id==='0'));p.protection['tel-aviv']=Date.now()-1;assert.equal(protectedPoint(g,points[0]),false);g.command(p,{type:'setHome',id:'0'});assert.equal(protectedPoint(g,points[0]),true);g.state.owned['1']={owner:p.id};assert.throws(()=>g.command(p,{type:'setHome',id:'1'}));});
test('courier collects owned house cash with the once-only first bonus and preserves other income',()=>{const {g,p}=setup();g.state.owned['0']={owner:p.id,cash:12,tradeCash:3};p.bankBox=40;p.taxiBox=20;p.displayBox=10;g.command(p,{type:'courier'});assert.equal(p.cash,515);assert.equal(p.firstCollect,true);assert.equal(p.bankBox,40);assert.equal(p.taxiBox,20);assert.equal(p.displayBox,10);assert.throws(()=>g.command(p,{type:'courier'}),/пусты/);assert.equal(p.cash,515);});
test('single city payment does not protect another city',()=>{const g=new Engine([{...points[0],city:'a'},{...points[1],city:'b'}],router),p=g.join('one','One');p.xp=xpForLevel(2);g.state.owned={'0':{owner:p.id},'1':{owner:p.id}};p.cash=10;p.policeCredit=1000;g.command(p,{type:'protection',city:'a',hours:6,method:'cash',maxCost:300});assert.ok(protectedPoint(g,g.points[0]));assert.equal(protectedPoint(g,g.points[1]),false);});
test('public profile transfers are atomic, charge per-transfer fees, and respect blocks',()=>{const {g,p}=setup(),q=g.join('other','Other');p.cash=100000;p.xp=xpForLevel(20);const before=q.cash;g.command(p,{type:'giveMoney',id:q.id,amount:50000});assert.equal(q.cash,before+50000);assert.equal(p.cash,46500);g.command(p,{type:'giveMoney',id:q.id,amount:10000});assert.equal(p.cash,35800);assert.equal(q.cash,before+60000);for(const amount of [-1,0,.5,Infinity,100000])assert.throws(()=>g.command(p,{type:'giveMoney',id:q.id,amount}));assert.equal(p.cash,35800);g.command(q,{type:'blockPlayer',id:p.id});assert.throws(()=>g.command(p,{type:'giveMoney',id:q.id,amount:1}));assert.throws(()=>g.command(p,{type:'giveMoney',id:p.id,amount:1}));assert.equal(g.snapshot(p.id).players.find(x=>x.id===q.id).public.donated,0);});
test('friend and report actions persist without exposing sessions',()=>{const {g,p}=setup(),q=g.join('other','Other');g.command(p,{type:'friendPlayer',id:q.id});assert.deepEqual(p.friendOutgoing,[q.id]);assert.deepEqual(q.friendRequests,[p.id]);g.command(q,{type:'friendRespond',id:p.id,accept:true});assert.deepEqual(p.friends,[q.id]);g.command(p,{type:'friendPlayer',id:q.id});assert.deepEqual(p.friends,[]);assert.throws(()=>g.command(p,{type:'reportPlayer',id:q.id,reason:'invalid'}));g.command(p,{type:'reportPlayer',id:q.id,reason:'Спам',comment:'x'.repeat(500)});assert.equal(g.state.reports[0].text.length,300);const restored=new Engine(points,router,JSON.parse(JSON.stringify(g.state)));assert.equal(restored.state.reports.length,1);assert.equal(g.snapshot(p.id).players.find(x=>x.id===q.id).session,undefined);});


test('AI players capture, collect and unlock starter cars through ordinary progression',async()=>{
 const {AIPlayers}=await import('./ai-players.js');const g=new Engine(points,router);const ai=new AIPlayers(g,{count:1});const p=g.state.players[ai.ids[0]];
 assert.equal(p.cash,0);assert.equal(p.captured,0);assert.equal(p.vehicle,'foot');
 for(let n=0;n<120;n++){g.tick(1);ai.tick(1)}
 assert.ok(p.captured>0);assert.ok(p.crew>=1);p.cash=3000;ai.decide(p);ai.decide(p);assert.ok(p.garage.includes('primus'));assert.equal(p.vehicle,'primus');
 g.accrue(3600);ai.decide(p);assert.ok(p.earned>0);assert.ok(p.cash>=0);
 const snap=g.snapshot(p.id).players.find(q=>q.id===p.id);assert.equal(snap.ai,true);assert.equal(snap.online,true);
 const count=Object.keys(g.state.players).length;const cash=p.cash;new AIPlayers(g,{count:1});assert.equal(Object.keys(g.state.players).length,count);assert.equal(p.cash,cash);
});
test('AI explores without raiding human houses or bypassing purchase requirements',async()=>{
 const {AIPlayers}=await import('./ai-players.js');const far={id:'far',center:[spawn[0]+.006,spawn[1]]};const g=new Engine([...points,far],router);const human=g.join('human','Human');
 for(const q of points)g.state.owned[q.id]={owner:human.id,stars:1,cash:0};
 const ai=new AIPlayers(g,{count:1}),p=g.state.players[ai.ids[0]];p.pos=[...spawn];ai.decide(p);
 assert.ok(p.route.length>0);assert.equal(p.raidTarget,null);assert.equal(ai.command(p,{type:'buyVehicle',id:'jet'}),false);assert.equal(p.cash,0);
 for(const q of points)assert.equal(g.state.owned[q.id].owner,human.id);
});

test('profile daily rank agrees with leaderboard for snapshot scores and midnight reset',async()=>{
 globalThis.localStorage={getItem:()=>null};
 const {page}=await import('./royale-ui.js');
 const {dailyRanking}=await import('./progression.js');
 const {g,p}=setup();p.name='Zebra';
 const rival=g.join('rival','Alpha');
 const today=new Date().toISOString().slice(0,10);
 p.captureDay=rival.captureDay=today;p.dailyCaptures=12;rival.dailyCaptures=3;
 const btn=label=>'<button>'+label+'</button>';
 for(const reset of [false,true]){
  if(reset)p.captureDay='2000-01-01';g._sharedSnapshot=null;
  const state=g.snapshot(p.id),rank=dailyRanking(state.players).findIndex(q=>q.id===p.id)+1;
  assert.equal(rank,reset?2:1);
  assert.ok(page('Profile',state,btn).includes('data-daily-rank>'+rank+'</strong>'));
  assert.equal(dailyRanking(state.players)[0].id,reset?rival.id:p.id);
 }
});

test('daily reset countdown follows UTC midnight',async()=>{const {dailyResetCountdown}=await import('./progression.js');assert.equal(dailyResetCountdown(Date.parse('2026-11-13T23:59:59Z')),'00:00:01');assert.equal(dailyResetCountdown(Date.parse('2026-11-14T00:00:00Z')),'24:00:00');assert.equal(dailyResetCountdown(Date.parse('2026-11-14T12:30:15Z')),'11:29:45')});

test('territory module is included in public server routes',async()=>{const {publicFile}=await import('./backend/assets.js');const {fileURLToPath}=await import('node:url');assert.ok(publicFile(path.dirname(fileURLToPath(import.meta.url)),'/territory.js'));});

test('explicit session recovery preserves original login and does not match names',async()=>{
 const {playerForSession}=await import('./sessions.js');
 const original={id:'old',name:'Same',session:'original-token'},fresh={id:'new',name:'Same',session:'new-token'};
 const state={players:{old:original,new:fresh},sessionAliases:{'new-token':'old'}};
 assert.equal(playerForSession(state,'new-token'),original);
 assert.equal(playerForSession(state,'original-token'),original);
 assert.equal(playerForSession(state,'unknown'),undefined);
 assert.equal(playerForSession(state,undefined),undefined);
 const {g,p}=setup();g.state.sessionAliases={'private-token':p.id};
 assert.ok(!JSON.stringify(g.snapshot(p.id)).includes('private-token'));
});


test('automatic enemy capture excludes personal homes and city protection and transfers cash',()=>{
 const localPoints=[{id:'enemy',center:spawn},{id:'home',center:spawn},{id:'protected',center:spawn,city:'guarded'}];
 const g=new Engine(localPoints,router),p=g.join('one','One'),q=g.join('two','Two');q.pos=[35,33];q.homePoint='home';q.protection={guarded:Date.now()+60000};q.captured=3;
 for(const point of localPoints)g.state.owned[point.id]={owner:q.id,stars:1,cash:5};
 g.tick(.1);assert.deepEqual(p.jobs.map(j=>j.id),['enemy']);g.tick(5);
 assert.equal(g.state.owned.enemy.owner,p.id);assert.ok(g.state.owned.enemy.cash>=5);assert.equal(g.state.owned.home.owner,q.id);assert.equal(g.state.owned.protected.owner,q.id);
});

test('mobile motion stays continuous between 300ms packets and prediction never mutates routes',async()=>{
 const {MotionBuffer}=await import('./world-view.js');const m=new MotionBuffer();
 const a=[{id:'a',pos:[34.77,32],heading:0,moving:true,speed:10,route:[[34.77,32.001]]}],b=[{...a[0],pos:[34.77,32+3/111200]}];
 m.sample(a,0);m.sample(b,300);const p1=m.sample(b,500)[0],p2=m.sample(b,550)[0];assert.ok(p2.pos[1]>p1.pos[1]);
 const before=JSON.stringify(b);m.sample(b,1000);assert.equal(JSON.stringify(b),before);
 const stopped=[{...b[0],moving:false,route:[]}];m.sample(stopped,1100);assert.deepEqual(m.sample(stopped,1800)[0].pos,stopped[0].pos);
});

test('capture presentation advances across packet gaps without reversing or completing early',async()=>{
 const {CaptureClock}=await import('./world-view.js');const c=new CaptureClock(),job={id:'a',started:1,elapsed:1,duration:4},packet={};
 const a=c.sample(job,0,packet),b=c.sample(job,200,packet);assert.ok(b>a);
 const next=c.sample({...job,elapsed:1.1},250,{});assert.ok(next>=b);
 assert.ok(c.sample(job,10000,packet)<1);c.retain([]);assert.equal(c.rows.size,0);
});

test('garage model rotates around the podium center at a constant hover height',async()=>{
 const T=await import('./assets/three/three.module.js'),{createPreviewRig}=await import('./preview-rig.js');const model=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(8,3,2),new T.MeshBasicMaterial());mesh.position.set(3,6,4);model.add(mesh);
 const display=createPreviewRig(model);for(const angle of [0,.8,Math.PI,4.5]){display.spinner.rotation.z=angle;display.rig.updateMatrixWorld(true);const box=new T.Box3().setFromObject(model,true),center=box.getCenter(new T.Vector3());assert.ok(Math.abs(center.x)<1e-6);assert.ok(Math.abs(center.y)<1e-6);assert.ok(box.min.z>0);assert.equal(display.podium.position.x,0);assert.equal(display.podium.position.y,0);}
});


test('buffered movement never jumps backward when server travel is below advertised speed',async()=>{
 const {MotionBuffer}=await import('./world-view.js');const m=new MotionBuffer();let packet,previous=-Infinity;
 for(let frame=0;frame<180;frame++){
  const now=frame*1000/60,index=Math.floor(now/300);
  if(!packet||packet[0].index!==index)packet=[{id:'a',index,pos:[34.77,32+index*2/111200],route:[[34.77,32.01]],speed:10,heading:0,moving:true}];
  const north=(m.sample(packet,now)[0].pos[1]-32)*111200;
  assert.ok(north+1e-7>=previous,'Model moved backward by '+(previous-north)+' metres at '+now+'ms');previous=north;
 }
});


test('late action responses cannot rewind newer movement or ownership',()=>{
 const current={now:300,me:{pos:[1,2]},owned:{a:{owner:'new'}},players:[]};
 const stale={now:200,me:{pos:[0,0]},owned:{a:{owner:'old'}},players:[]};
 assert.equal(mergeState(current,stale),current);
 assert.equal(mergeState(current,{now:250,ownedChanges:{a:{owner:'old'}}}),current);
 assert.equal(current.owned.a.owner,'new');
});

test('observed movement follows corners and reaches exact endpoints at packet boundaries',async()=>{
 const {MotionBuffer,observedPath}=await import('./world-view.js');
 const start=[34.77,32],corner=[34.77,32+2/111200],end=[34.77+2/94400,corner[1]];
 const a={id:'a',pos:start,route:[corner,end],moving:true,speed:1000,heading:0};
 const b={...a,pos:end,route:[],moving:false};const path=observedPath(a,b);assert.ok(Math.abs(path.length-4)<1e-6);
 const m=new MotionBuffer({delay:0});m.sample([a],0);m.sample([b],400);
 const middle=m.sample(m.last,200)[0];assert.ok(Math.abs(middle.pos[0]-corner[0])<1e-9);assert.ok(Math.abs(middle.pos[1]-corner[1])<1e-9);
 assert.deepEqual(m.sample(m.last,400)[0].pos,end);assert.deepEqual(m.sample(m.last,1000)[0].pos,end);assert.equal(m.sample(m.last,1000)[0].moving,false);
});


test('timed routes keep constant visual speed through jitter and missing packets',async()=>{
 const {makeMotion,sampleMotion}=await import('./movement.js'),{MotionBuffer}=await import('./world-view.js'),{distance}=await import('./navigation.js');
 const plan=makeMotion([34.77,32],[[34.77,32.02]],80,1,1000),m=new MotionBuffer(),arrivals=[0,83,450,900,917,1800,3100],frameMs=1000/60;let packet,arrival=0,previous=null;
 for(let frame=0;frame<240;frame++){
  const now=frame*frameMs;
  if(!packet||now>=arrivals[arrival]){const delayed=Math.max(0,now-(frame%3)*50);packet=[{id:'a',motion:structuredClone(plan),pos:sampleMotion(plan,1000+delayed).pos,route:[],moving:true,heading:0,speed:80}];while(arrival<arrivals.length&&arrivals[arrival]<=now)arrival++;}
  const visible=m.sample(packet,now,1000+now)[0];
  if(previous)assert.ok(Math.abs(distance(previous.pos,visible.pos)-80*frameMs/1000)<1e-6,'Speed changed at frame '+frame);
  previous=visible;
 }
 assert.equal(m.rows.size,0);
});

test('delayed short routes animate from the visible origin even after the server has arrived',async()=>{
 const {makeMotion}=await import('./movement.js'),{MotionBuffer}=await import('./world-view.js'),{distance}=await import('./navigation.js');
 const start=[34.77,32],end=[34.77,32+20/111200],m=new MotionBuffer();
 m.sample([{id:'a',pos:start,motion:makeMotion(start,[],100,1,0)}],0,0);
 const packet=[{id:'a',pos:end,moving:false,motion:makeMotion(start,[end],100,2,100)}];
 assert.deepEqual(m.sample(packet,1000,1000)[0].pos,start);
 assert.ok(Math.abs(distance(start,m.sample(packet,1100,1000)[0].pos)-10)<1e-6);
 // Fresh packets for the same revision must not skip the remaining animation.
 assert.ok(Math.abs(distance(start,m.sample(structuredClone(packet),1150,1200)[0].pos)-15)<1e-6);
 assert.deepEqual(m.sample(packet,1300,1200)[0].pos,end);
});

test('rerouting a moving model preserves its visible position and speed',async()=>{
 const {makeMotion}=await import('./movement.js'),{MotionBuffer}=await import('./world-view.js'),{distance}=await import('./navigation.js');
 const start=[34.77,32],m=new MotionBuffer(),first=[{id:'a',pos:start,motion:makeMotion(start,[[34.77,32.01]],100,1,0)}];
 m.sample(first,0,0);const before=m.sample(first,1000,0)[0].pos;
 const second=[{id:'a',pos:[34.78,32],motion:makeMotion([34.77,32.002],[[34.78,32]],100,2,900)}];
 assert.deepEqual(m.sample(second,1000,1400)[0].pos,before);
 assert.ok(Math.abs(distance(before,m.sample(second,1100,1400)[0].pos)-10)<1e-6);
});

test('connecting to an idle completed route does not replay historical movement',async()=>{
 const {makeMotion}=await import('./movement.js'),{MotionBuffer}=await import('./world-view.js');
 const end=[34.77,32.01],m=new MotionBuffer(),packet=[{id:'a',pos:end,motion:makeMotion([34.77,32],[end],100,4,0)}];
 assert.deepEqual(m.sample(packet,0,20000)[0].pos,end);
 assert.equal(m.sample(packet,100,20000)[0].moving,false);
});

test('server and client evaluate the same route through irregular ticks and an explicit stop',async()=>{
 const {sampleMotion}=await import('./movement.js'),{distance}=await import('./navigation.js'),{g,p}=setup();
 g.command(p,{type:'move',to:[spawn[0],spawn[1]+.01]});const revision=p.motion.revision;
 for(const dt of [.1,.7,.025,1.6,.2]){g.tick(dt);assert.ok(distance(p.pos,sampleMotion(p.motion,g.clock).pos)<1e-7);}
 const snap=g.snapshot(p.id);assert.equal(snap.simulationTime,g.clock);assert.equal(snap.players.find(q=>q.id===p.id).motion.revision,revision);
 g.command(p,{type:'stop'});assert.ok(p.motion.revision>revision);assert.equal(p.motion.total,0);const stopped=[...p.pos];g.tick(3);assert.deepEqual(p.pos,stopped);
});

test('timed ground routes preserve constant distance around corners and stop exactly at destination',async()=>{
 const {makeMotion,sampleMotion}=await import('./movement.js');const start=[34.77,32],corner=[34.77,32+10/111200],end=[34.77+10/94400,corner[1]];
 const plan=makeMotion(start,[start,corner,end],10,1,0);assert.ok(Math.abs(plan.total-20)<1e-6);
 const middle=sampleMotion(plan,1000);assert.ok(Math.abs(middle.pos[0]-corner[0])<1e-9);assert.ok(Math.abs(middle.pos[1]-corner[1])<1e-9);
 assert.deepEqual(sampleMotion(plan,3000).pos,end);assert.equal(sampleMotion(plan,3000).done,true);
});

test('parallel capture clocks run at a steady visual speed through delayed and stale packets',async()=>{
 const {CaptureClock}=await import('./world-view.js');const c=new CaptureClock(),jobs=Array.from({length:26},(_,i)=>({id:'capture-'+i,started:10,elapsed:0,duration:5}));let last=0;
 for(let frame=0;frame<=240;frame++){const now=frame*1000/60,packet={};for(const job of jobs){const progress=c.sample({...job,elapsed:Math.floor(now/700)*.6},now,packet);assert.ok(progress>=last-1e-8);assert.ok(progress<1);if(job===jobs[0]){assert.ok(Math.abs(progress-now/5000)<1e-6);last=progress;}}}
 c.retain([]);assert.equal(c.rows.size,0);
});

test('parallel capture completion never builds world snapshots in its loot hot path',()=>{
 const points=Array.from({length:26},(_,n)=>({id:'burst-'+n,center:[35+n*.000001,32]})),router={nearest:pos=>({point:pos}),route:(pos,to)=>({points:[to]})},g=new Engine(points,router),p=g.join('burst-player','Burst');p.pos=[35,32];p.captured=10000;p.xp=xpForLevel(50);p.crew=25;p.vehicle='jet';p.garage.push('jet');p.energy=5000;p.storageUpgrades=100;p.rng=16;
 p.jobs=points.map((q,slot)=>({id:q.id,slot,elapsed:3.99,duration:4,started:1}));g.snapshot=()=>{throw Error('World snapshot must never run inside a capture tick');};g.tick(.02);assert.equal(p.captured,10026);assert.equal(p.jobs.length,0);assert.ok(p.lootLog.every(e=>e.gearUid));
 g.command(p,{type:'move',to:[35.001,32]});assert.ok(p.route.length>0);const before=[...p.pos];g.tick(.1);assert.notDeepEqual(p.pos,before);
});

test('retired collectibles never drop, take storage or appear in catalogue and protection payments',()=>{const {g,p}=setup();p.captured=50000;p.earned=1e9;p.garage.push('jet');for(let n=0;n<3000;n++)loot(g,p);assert.ok(Object.keys(p.items).every(id=>!items[id].retired));assert.ok(itemList.every(i=>!i.retired));p.items.Cassette=100;p.items['scroll-primus']=2;assert.ok(!paymentItems(p).some(i=>i.id==='Cassette'));const used=g.used(p);p.items.Cassette+=100;assert.equal(g.used(p),used);});

test('storage, catalogue and collection views exclude retired loot, scrolls and parts',async()=>{globalThis.localStorage={getItem:()=>null};const {expansionUI}=await import('./inventory-ui.js'),{page}=await import('./royale-ui.js');const {g,p}=setup();p.items.Cassette=7;p.items['scroll-primus']=2;p.parts.primus=3;const state=g.snapshot(p.id),btn=(label,type,id)=>'<button data-action="'+type+'" data-id="'+id+'">'+label+'</button>';for(const tab of ['Storage','Catalogue']){const html=expansionUI(tab,state,btn);assert.ok(!html.includes('data-detail="Cassette"'));assert.ok(!html.includes('data-detail="Watch"'));assert.ok(!html.includes('<option >Retro</option>'));assert.ok(!html.includes(items['scroll-primus'].name));}const retired=page('Collections',state,btn);assert.ok(retired.includes('временно убраны'));assert.ok(!retired.includes('Сдать коллекцию'));});

test('legacy item catalogue and capture drops contain no scrolls or vehicle parts',()=>{const {g,p}=setup();assert.equal(itemList.length,0);for(let n=0;n<10000;n++)loot(g,p);assert.deepEqual(p.parts,{});assert.deepEqual(p.items,{});});
test('obsolete supplies and lunar items archive once without changing modern gear or progression',()=>{const {g,p}=setup();const ids=Object.values(items).filter(i=>['Energy','Goods','Materials','Relics'].includes(i.category)||i.target==='weapon0').map(i=>i.id);assert.ok(ids.length>10);for(const id of ids)p.items[id]=2;p.parts.weapon1=7;p.weapons=['weapon1'];p.weaponInstances=[{id:'weapon1',uid:'old',level:6}];p.equippedUid='old';p.equipped='weapon1';p.cash=4321;p.crew=25;const gear=JSON.stringify(p.gear);migrate(p);migrate(p);assert.ok(ids.every(id=>p.items[id]===undefined&&p.retiredCollectibles.items[id]===2));assert.equal(p.retiredCollectibles.weapons.length,1);assert.equal(p.retiredCollectibles.weapons[0].level,6);assert.equal(p.retiredCollectibles.parts.weapon1,7);assert.equal(p.cash,4321);assert.equal(p.crew,25);assert.equal(JSON.stringify(p.gear),gear);assert.equal(p.equipped,null);});

