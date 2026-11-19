import {xpForLevel} from './xp-rules.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {creditDiamonds,shopStatus} from './economy-core.js';
import {shopProducts,paidBonuses,hireCost} from './economy-rules.js';
import {captureSeconds} from './progression.js';
import {generateGear} from './gear-core.js';
import {gearStats,gearScore} from './gear-rules.js';
const setup=()=>{const points=[{id:'home',city:'test',center:[35,32]}],router={nearest:pos=>({point:pos}),route:(pos,to)=>({points:[to]})},g=new Engine(points,router),p=g.join('economy-test','Tester');p.pos=[35,32];p.captured=10000;p.xp=xpForLevel(50);p.crew=0;p.garage.push('jet');p.vehicle='jet';return {g,p,points,router};};
const buy=(g,p,product,category='gloves',requestId='purchase-'+crypto.randomUUID())=>{const a={type:'economyBuy',product,category,requestId};g.command(p,a);return a;};

test('epic helmet accepts every purchased supply pack, including after binding and reload',()=>{
 const {g,p,points,router}=setup();p.cash=0;p.gear=[generateGear('helmet','epic',()=>.5)];creditDiamonds(p,10000,'qa-epic-packs');buy(g,p,'supplies-epic');
 let game=g,player=p;const helmet=p.gear[0],diamonds=p.commerce.balanceCents;
 for(let level=1;level<=5;level++){
  const command={type:'gearUpgrade',id:helmet.uid,useSupply:true,requestId:crypto.randomUUID()};game.command(player,command);game.command(player,command);
  assert.equal(player.gear[0].upgrade,level);assert.equal(player.commerce.supplies.epic,5-level);assert.equal(player.gear[0].accountBound,true);assert.equal(player.cash,0);assert.equal(player.commerce.balanceCents,diamonds);
  game=new Engine(points,router,structuredClone(game.state));player=game.state.players[p.id];
 }
 assert.throws(()=>game.command(player,{type:'gearUpgrade',id:helmet.uid,useSupply:true,requestId:crypto.randomUUID()}),/Максимальное/);assert.equal(player.commerce.supplies.epic,0);
});

test('cash upgrade between epic supply upgrades does not prevent using remaining packs',()=>{
 const {g,p}=setup();p.cash=1e9;const helmet=generateGear('helmet','epic',()=>.5);p.gear=[helmet];creditDiamonds(p,10000,'qa-mixed-packs');buy(g,p,'supplies-epic');
 g.command(p,{type:'gearUpgrade',id:helmet.uid,useSupply:true,requestId:crypto.randomUUID()});
 g.command(p,{type:'gearUpgrade',id:helmet.uid,requestId:crypto.randomUUID()});const cash=p.cash;
 g.command(p,{type:'gearUpgrade',id:helmet.uid,useSupply:true,requestId:crypto.randomUUID()});
 assert.equal(helmet.upgrade,3);assert.equal(p.commerce.supplies.epic,3);assert.equal(p.cash,cash);
});

test('GT9RS store purchase costs 50 diamonds once and retired car offers cannot charge the player',()=>{
 const {g,p,points,router}=setup();assert.ok(!shopProducts.some(x=>['vehicle-camry','vehicle-huesla'].includes(x.id)));creditDiamonds(p,4999,'qa-low');assert.throws(()=>buy(g,p,'vehicle-gt9rs'));assert.ok(!p.garage.includes('gt9rs'));creditDiamonds(p,1,'qa-top');const a=buy(g,p,'vehicle-gt9rs');assert.equal(p.commerce.balanceCents,0);assert.equal(p.garage.filter(id=>id==='gt9rs').length,1);assert.ok(p.commerce.paidVehicles.includes('gt9rs'));const restored=new Engine(points,router,structuredClone(g.state)),q=restored.state.players[p.id];restored.command(q,a);assert.equal(q.garage.filter(id=>id==='gt9rs').length,1);assert.throws(()=>buy(restored,q,'vehicle-camry'));assert.equal(q.commerce.balanceCents,0);
});
test('wallet settlement and purchases are authoritative, atomic and idempotent after reload',()=>{
 const {g,p,points,router}=setup();creditDiamonds(p,10000,'receipt-1');creditDiamonds(p,10000,'receipt-1');assert.equal(p.commerce.balanceCents,10000);assert.throws(()=>creditDiamonds(p,1,'receipt-1'));
 const command=buy(g,p,'premium30');g.command(p,command);assert.equal(p.commerce.balanceCents,9001);assert.equal(p.commerce.orders.length,1);
 const restored=new Engine(points,router,structuredClone(g.state)),q=restored.state.players[p.id];restored.command(q,command);assert.equal(q.commerce.balanceCents,9001);assert.equal(q.commerce.orders.length,1);assert.throws(()=>restored.command(q,{...command,product:'crew5'}));
 const before=JSON.stringify(q.commerce);assert.throws(()=>buy(restored,q,'gear-epic','invalid'));assert.equal(JSON.stringify(q.commerce),before);assert.throws(()=>buy(restored,q,'does-not-exist'));q.commerce.balanceCents=0;assert.throws(()=>buy(restored,q,'crew5'));assert.equal(q.commerce.crewReserve,0);
});
test('premium and boost change actual capture, gear discovery and income without multiplying repeated purchases',()=>{
 const {g,p}=setup();creditDiamonds(p,10000,'funds');const base=captureSeconds(p),capacity=g.capacity(p);buy(g,p,'premium30');const end=p.commerce.premiumUntil;buy(g,p,'boost24');const first=paidBonuses(p);buy(g,p,'boost24');assert.equal(paidBonuses(p).capture,first.capture);assert.equal(first.capture,2.5);assert.equal(first.loot,2.25);assert.equal(captureSeconds(p),base/2.5);assert.equal(g.capacity(p),capacity+100);buy(g,p,'premium30');assert.equal(p.commerce.premiumUntil,end+30*86400000);
 g.state.owned.home={owner:p.id,cash:0};g.accrue(3600);assert.equal(g.state.owned.home.cash,3);const s=g.snapshot(p.id);assert.equal(s.stats.rate,3);assert.equal(s.empireCities[0].rate,3);assert.equal(g.pointRate(p),3);
 p.commerce.premiumUntil=p.commerce.boostUntil=0;assert.equal(paidBonuses(p).capture,1);assert.equal(captureSeconds(p),base);assert.equal(g.capacity(p),capacity);
});
test('crew packages fill available slots immediately, retain overflow and deploy it after leveling',()=>{
 const {g,p}=setup();creditDiamonds(p,10000,'funds');p.xp=xpForLevel(1);p.vehicle='foot';buy(g,p,'crew25');assert.equal(p.crew,2);assert.equal(p.crewPeak,undefined);assert.equal(p.commerce.crewReserve,23);assert.throws(()=>g.command(p,{type:'economyDeployCrew'}));p.xp=xpForLevel(13);g.tick(.1);assert.equal(p.crew,25);assert.equal(p.crewPeak,undefined);assert.equal(p.commerce.crewReserve,0);
});
test('supply-upgraded gear retains binding through crafting, fence, gifts or market',()=>{
 const {g,p,points,router}=setup(),q=g.join('recipient','Other');creditDiamonds(p,100000,'funds');const item=generateGear('gloves','uncommon');p.gear.push(item);buy(g,p,'supplies-uncommon');g.command(p,{type:'gearUpgrade',id:item.uid,useSupply:true});assert.equal(item.accountBound,true);assert.equal(item.category,'gloves');assert.equal(item.upgrade,1);
 for(const type of ['gearFence','gearList','gearOffer'])assert.throws(()=>g.command(p,{type,id:item.uid,price:1,to:q.id}));
 p.gear.push(...Array.from({length:9},()=>generateGear('gloves','uncommon')));g.command(p,{type:'gearCraft',ids:[item.uid]});assert.equal(p.gearCraftBound['gloves:uncommon'],true);
 const restored=new Engine(points,router,structuredClone(g.state)),r=restored.state.players[p.id];restored.command(r,{type:'gearCraft',ids:r.gear.map(i=>i.uid)});assert.equal(r.gear.length,1);assert.equal(r.gear[0].rarity,'rare');assert.equal(r.gear[0].accountBound,true);
 const earned=generateGear('weapon','rare');r.gear.push(earned);buy(restored,r,'supplies-rare');const cash=r.cash;restored.command(r,{type:'gearUpgrade',id:earned.uid,useSupply:true});assert.equal(earned.upgrade,1);assert.equal(earned.accountBound,true);assert.equal(r.cash,cash);assert.equal(r.commerce.supplies.rare,4);restored.command(r,{type:'gearEquip',id:earned.uid});assert.equal(gearScore(r),80);assert.ok(Object.keys(gearStats(r)).length>0);
});
test('test credits are opt-in and daily-idempotent; welcome is once per account',()=>{
 const {g,p}=setup();assert.throws(()=>g.command(p,{type:'economyTestCredit'}));assert.equal(p.commerce.balanceCents,0);g.economyTestMode=true;g.command(p,{type:'economyTestCredit'});g.command(p,{type:'economyTestCredit'});assert.equal(p.commerce.balanceCents,20000);buy(g,p,'welcome');assert.throws(()=>buy(g,p,'welcome'));assert.equal(p.commerce.supplies.common,5);assert.equal(p.commerce.crewReserve,0);assert.equal(p.crew,2);assert.equal(shopStatus(g,p).testMode,true);
});
test('diamond vehicle packages unlock immediately while removed training stays unavailable',()=>{const {g,p}=setup();creditDiamonds(p,20000,'funds');p.xp=0;const cash=p.cash;buy(g,p,'vehicle-heli');assert.ok(p.garage.includes('heli'));assert.throws(()=>buy(g,p,'vehicle-heli'));const balance=p.commerce.balanceCents;assert.throws(()=>buy(g,p,'training5'));assert.throws(()=>g.command(p,{type:'economyTrain'}));assert.equal(p.cash,cash);assert.equal(p.commerce.balanceCents,balance);});
test('retired automatic collection cannot consume or transfer house cash',()=>{const {g,p}=setup();creditDiamonds(p,10000,'funds');buy(g,p,'premium30');g.state.owned.home={owner:p.id,cash:10,tradeCash:5};const cash=p.cash;assert.throws(()=>g.command(p,{type:'economyAutoCollect',enabled:true}));assert.throws(()=>g.command(p,{type:'economySweep'}));assert.equal(p.cash,cash);assert.equal(g.state.owned.home.cash,10);assert.equal(p.commerce.autoCapture.seconds,3600);});

test('hiring curve preserves opening prices but remains finite and attainable at 100 crew',()=>{assert.equal(hireCost({crew:0}),0);assert.equal(hireCost({crew:2}),2000);assert.ok(hireCost({crew:99})<10000000);});

test('direct gear sales are unavailable and cannot change wallet or inventory',()=>{
 const {g,p}=setup();creditDiamonds(p,100000,'funds');assert.ok(!shopProducts.some(x=>x.kind==='gear'));
 const before=JSON.stringify(p);for(const id of ['gear-uncommon','gear-rare','gear-epic']){assert.throws(()=>buy(g,p,id),/Товар недоступен/);assert.equal(JSON.stringify(p),before);}
});
