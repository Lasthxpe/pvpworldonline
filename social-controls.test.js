import test from 'node:test';import assert from 'node:assert/strict';
import {Engine} from './engine.js';import {Runtime} from './backend/runtime.js';import {creditDiamonds} from './economy-core.js';
import {giftProduct} from './assets/gift-rules.js';import {playerName} from './assets/player-name.js';import {publicMessage} from './backend/chat-store.js';import {leaderboardResponse} from './backend/leaderboards.js';
import {recordPlayerPresence,restorePlayerPresence} from './backend/player-presence.js';import {lastOnlineLabel} from './assets/player-presence.js';
const setup=()=>{const g=new Engine([],{nearest:point=>({point})}),buyer=g.join('buyer','Даритель'),target=g.join('target','Получатель');creditDiamonds(buyer,20000,'synthetic-only');return {g,buyer,target};};
const wish=(g,p,product)=>{g.command(p,{type:'economyWishAdd',product});return p.commerce.wishes.at(-1);};
const gift=(p,w)=>({type:'economyGift',recipient:p.id,wishId:w.id,product:w.product,expectedPrice:giftProduct(w.product).price,requestId:crypto.randomUUID()});
test('nickname color is independent of map color, validated before mutation and public in profiles, chat and rankings',()=>{
 const {g,buyer:p}=setup(),mapColor=p.color;g.command(p,{type:'profile',nameColor:'#a8d5ff'});assert.equal(p.color,mapColor);assert.equal(g.snapshot(p.id).players.find(q=>q.id===p.id).public.nameColor,'#a8d5ff');
 assert.equal(publicMessage({id:'m',sender:p.id,at:Date.now()},g.state.players).nameColor,'#a8d5ff');
 assert.ok(JSON.stringify(leaderboardResponse(g,p)).includes('#a8d5ff'));assert.match(playerName(p),/style="color:#a8d5ff"/);
 for(const nameColor of ['#1234','red','" onmouseover="alert(1)',null,{},12]){assert.throws(()=>g.command(p,{type:'profile',name:'Changed',nameColor}),/цвет/);assert.notEqual(p.name,'Changed');assert.equal(p.nameColor,'#a8d5ff');}
 g.command(p,{type:'profile',nameColor:'#123abc'});const restored=new Engine([],g.router,structuredClone(g.state));assert.equal(restored.state.players[p.id].nameColor,'#123abc');for(const nameColor of ['#000000','#FFFFFF','#9a28c7']){g.command(p,{type:'profile',nameColor});assert.equal(p.nameColor,nameColor);assert.match(playerName(p),/style="color:/);}g.command(p,{type:'profile',nameColor:''});assert.doesNotMatch(playerName(p),/style=/);
});
for(const product of ['vehicle-jet','vehicle-gt9rs'])test(product+' gifts grant permanent level-independent ownership offline, with idempotence and duplicate protection',async()=>{
 const {g,buyer,target}=setup(),w=wish(g,target,product),command=gift(target,w),runtime=new Runtime(g,{commit:async()=>{},receipt:async()=>null});const before=buyer.commerce.balanceCents;
 const previousVehicle=target.vehicle;target.route=[[35,32]];const route=structuredClone(target.route);
 await runtime.command(buyer.id,command);await runtime.command(buyer.id,command);assert.equal(target.vehicle,previousVehicle);assert.deepEqual(target.route,route);
 const vehicle=giftProduct(product).vehicle;assert.equal(target.garage.filter(id=>id===vehicle).length,1);assert.ok(target.commerce.paidVehicles.includes(vehicle));assert.equal(buyer.commerce.balanceCents,before-giftProduct(product).price);assert.equal(target.commerce.wishes.length,0);assert.equal(target.commerce.gifts.length,1);
 g.command(target,{type:'vehicle',id:vehicle});assert.equal(target.vehicle,vehicle);assert.throws(()=>wish(g,target,product),/уже/);
 const restored=new Engine([],g.router,structuredClone(g.state));assert.ok(restored.state.players[target.id].commerce.paidVehicles.includes(vehicle));assert.equal(restored.state.players[target.id].commerce.gifts[0].product,product);await runtime.drain();
});
test('vehicle already acquired after wishing and a failed database commit cannot debit the gift buyer',async()=>{
 const {g,buyer,target}=setup(),w=wish(g,target,'vehicle-jet'),command=gift(target,w),balance=buyer.commerce.balanceCents;target.garage.push('jet');assert.throws(()=>g.command(buyer,command),/уже/);assert.equal(buyer.commerce.balanceCents,balance);target.garage=target.garage.filter(id=>id!=='jet');
 const rt=new Runtime(g,{commit:async()=>{throw Error('synthetic write failure');},receipt:async()=>null});await assert.rejects(rt.command(buyer.id,command),/synthetic write/);assert.equal(buyer.commerce.balanceCents,balance);assert.ok(!target.garage.includes('jet'));assert.equal(target.commerce.wishes[0].id,w.id);await rt.drain();
});
test('presence checkpoints are monotonic, restore historical session activity, persist and skip AI',()=>{
 const {g,buyer,target}=setup();target.ai=true;recordPlayerPresence(g,[buyer.id,buyer.id,target.id,'missing'],1000);assert.equal(buyer.lastOnlineAt,1000);assert.equal(target.lastOnlineAt,undefined);recordPlayerPresence(g,[buyer.id],500);assert.equal(buyer.lastOnlineAt,1000);
 g.state.authSessions={a:{playerId:buyer.id,lastSeenAt:2000},b:{playerId:buyer.id,lastSeenAt:1200},c:{playerId:target.id,lastSeenAt:3000}};restorePlayerPresence(g,4000);assert.equal(buyer.lastOnlineAt,2000);assert.equal(target.lastOnlineAt,undefined);
 const restored=new Engine([],g.router,structuredClone(g.state));assert.equal(restored.snapshot(buyer.id).players.find(p=>p.id===buyer.id).public.lastOnlineAt,2000);
});
test('offline labels distinguish unknown, just now, minutes, yesterday and older dates',()=>{
 const now=new Date(2026,10,18,14,0).getTime();assert.equal(lastOnlineLabel(null,now),'Не в сети');assert.equal(lastOnlineLabel(now-1000,now),'Был(а) только что');assert.equal(lastOnlineLabel(now-5*60000,now),'Был(а) 5 мин. назад');assert.match(lastOnlineLabel(now-3600000,now),/сегодня/);assert.match(lastOnlineLabel(now-86400000,now),/вчера/);assert.match(lastOnlineLabel(now-86400000*5,now),/13/);
});
