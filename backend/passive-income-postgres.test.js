import test from 'node:test';import assert from 'node:assert/strict';import {PostgresStore} from './store.js';import {Runtime} from './runtime.js';import {Engine} from '../engine.js';import {xpForLevel} from '../xp-rules.js';
import {capturePoint} from '../world-systems.js';
const url=process.env.PERFORMANCE_TEST_DATABASE_URL||process.env.CARTELS_TEST_DATABASE_URL;
const setup=()=>{const points=[{id:'home',center:[35,32]}],router={nearest:point=>({point}),route:(a,b)=>({points:[a,b]})},g=new Engine(points,router),p=g.join('owner','Owner');p.xp=xpForLevel(12);p.firstCollect=true;p.campaign.active=false;return {g,p,points,router};};
test('timestamped house and mining income survive restart without per-tick ownership writes, and collection cannot recover twice',{skip:!url},async t=>{
 let now=Date.parse('2026-11-16T12:00:00Z');t.mock.method(Date,'now',()=>now);const {g,p,points,router}=setup(),options={databaseURL:url,world:'passive-checkpoint-test-'+crypto.randomUUID()};let store=await new PostgresStore(options).open();
 try{g.state.owned.home={owner:p.id,stars:1,cash:0,mine:{level:1,cash:0},incomeAt:now};g.state.time=now;await store.commit(g.state);const runtime=new Runtime(g,store);now+=3600000;await runtime.run(()=>{g.clock=now;g.accrue(3600,now);g.state.time=now;});assert.equal(p.box,1);assert.equal(p.mineBox,50);
 const row=await store.pool.query('SELECT data FROM building_ownership WHERE world_id=$1',[store.world]);assert.equal(row.rows[0].data.cash,0);assert.equal(row.rows[0].data.mine.cash,0);
 await store.close();store=await new PostgresStore(options).open();let restored=new Engine(points,router,await store.load()),owner=restored.state.players[p.id];assert.equal(owner.box,1);assert.equal(owner.mineBox,50);await store.commit(restored.state);await new Runtime(restored,store).command(owner.id,{type:'collect',requestId:'collect-once'});assert.equal(owner.cash,51);
 await store.close();now+=1800000;store=await new PostgresStore(options).open();restored=new Engine(points,router,await store.load());owner=restored.state.players[p.id];assert.equal(owner.cash,51);assert.equal(owner.box,.5);assert.equal(owner.mineBox,25);
 }finally{await store.close();}
});
test('owner collection checkpoints avoid mass ownership writes and preserve courier, mining, partial saves and same-tick transfers across restarts',{skip:!url},async t=>{
 let now=Date.parse('2026-11-16T12:00:00Z');t.mock.method(Date,'now',()=>now);
 const {g,p,points,router}=setup();points.push({id:'transfer',center:[35.00001,32]});g.pointById.set('transfer',points[1]);const other=g.join('other','Other');other.pos=[36,33];other.firstCollect=true;p.captured=1;
 g.state.owned.home={owner:p.id,stars:1,cash:3,tradeCash:2,mine:{level:1,cash:7},incomeAt:now};g.accrue(0,now);
 const options={databaseURL:url,world:'collection-generations-'+crypto.randomUUID()};let store=await new PostgresStore(options).open(),game=g,runtime=new Runtime(game,store);
 const restart=async()=>{await store.close();store=await new PostgresStore(options).open();game=new Engine(points,router,await store.load());runtime=new Runtime(game,store);return game.state.players[p.id];};
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
 try{
  await store.commit(game.state);const baseline=store.baseline.ownership.get('home');now+=3600000;game.clock=now;game.state.time=now;await runtime.command(p.id,{type:'collect',requestId:'bulk'});close(p.cash,63);assert.deepEqual(JSON.parse(store.baseline.ownership.get('home')),JSON.parse(baseline),'collection must not rewrite ownership rows');
  let player=await restart();close(player.cash,63);close(player.box,0);close(player.mineBox,0);
  await runtime.command(p.id,{type:'collect',requestId:'bulk'});close(player.cash,63); // durable receipt
  now+=1800000;game.clock=now;game.state.time=now;await runtime.command(p.id,{type:'courier',requestId:'courier'});close(player.cash,63.5);close(player.mineBox,25);assert.deepEqual(JSON.parse(store.baseline.ownership.get('home')),JSON.parse(baseline));
  player=await restart();close(player.box,0);close(player.mineBox,25);
  // A later per-building mutation checkpoints current generations and preserves
  // the farm's independently uncollected money.
  await runtime.command(p.id,{type:'repair',id:'home',requestId:'upgrade'});player=await restart();close(player.box,0);close(player.mineBox,25);assert.equal(game.state.owned.home.stars,2);
  await runtime.command(p.id,{type:'collect',requestId:'before-transfer'});close(player.mineBox,0);
  await runtime.run(()=>{game.state.owned.transfer={owner:other.id,stars:1,cash:4,mine:{level:1,cash:8},incomeAt:now};game.state.players[other.id].box=4;game.state.players[other.id].mineBox=8;assert.ok(capturePoint(game,game.state.players[p.id],points[1],0));});
  player=await restart();close(player.box,4);close(player.mineBox,8);close(game.state.owned.transfer.cash,4);
  const before=player.cash;await runtime.command(p.id,{type:'collect',requestId:'transfer-income'});player=await restart();close(player.cash,before+12);close(player.box,0);close(player.mineBox,0);
  // A farm created after earlier bulk collections belongs to the current
  // generation; a later upgrade must not erase its saved, uncollected income.
  const fresh={id:'fresh-farm',center:[35.00002,32]};points.push(fresh);game.pointById.set(fresh.id,fresh);
  await runtime.run(()=>{game.state.players[p.id].cash+=30000;assert.ok(capturePoint(game,game.state.players[p.id],fresh,0));});
  await runtime.command(p.id,{type:'mineBuild',id:fresh.id,requestId:'new-farm'});
  now+=3600000;game.clock=now;game.state.time=now;await runtime.command(p.id,{type:'mineUpgrade',id:fresh.id,requestId:'new-farm-upgrade'});player=await restart();close(game.state.owned[fresh.id].mine.cash,50);
  now+=1800000;await runtime.run(()=>{game.clock=now;game.state.time=now;game.accrue(1800,now);});await restart();close(game.state.owned[fresh.id].mine.cash,100);
 }finally{await store.close();}
});
test('cash ledger is fully archived before bounding live history and archive IDs survive JSONB key reordering',{skip:!url},async()=>{
 const {g,p}=setup(),options={databaseURL:url,world:'ledger-archive-test-'+crypto.randomUUID()};let store=await new PostgresStore(options).open();
 try{p.ledger=Array.from({length:600},(_,i)=>({at:Date.now()-600000+i,type:'collect',delta:1,balance:i+1}));await store.commit(g.state);assert.equal(p.ledger.length,256);let result=await store.pool.query('SELECT count(*) FROM player_ledger WHERE world_id=$1',[store.world]);assert.equal(Number(result.rows[0].count),600);await store.close();store=await new PostgresStore(options).open();const loaded=await store.load();await store.commit(loaded);result=await store.pool.query('SELECT count(*) FROM player_ledger WHERE world_id=$1',[store.world]);assert.equal(Number(result.rows[0].count),600);assert.equal(loaded.players[p.id].ledger.length,256);
 }finally{await store.close();}
});
