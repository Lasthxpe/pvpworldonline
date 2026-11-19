import sharp from 'sharp';
import {AvatarStore,normalizeAvatar} from './avatar-store.js';
import {linkEmail} from './email-login.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import {PostgresStore} from './store.js';
import {Runtime,mutationJournal} from './runtime.js';
import {types} from 'node:util';
import {generateGear} from '../gear-core.js';
import {Engine} from '../engine.js';
import {campaignChaptersFor,campaignRules} from '../campaign-rules.js';
import {capturePoint} from '../world-systems.js';
import {spawn} from '../catalog.js';
import {addSession, sessionPlayer, hashPassword, verifyPassword, migrateSessions} from './security.js';
import {processOutbox} from './outbox.js';
import {StateEncoder, mergeState} from '../sync-protocol.js';

test('PostgreSQL migrations, atomic rollback, retries, restart, sessions, ledger and outbox', {timeout:120000}, async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mapwars-db-test-'));
 const pg=new EmbeddedPostgres({databaseDir:directory,port:55440,user:'postgres',password:'integration-only',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],onLog:()=>{},onError:()=>{}});
 let store;
 try{
  await pg.initialise();await pg.start();
  const options={databaseURL:'postgresql://postgres:integration-only@localhost:55440/postgres',world:'integration'};
  store=await new PostgresStore(options).open();
  const game=new Engine([{id:'test-house',center:spawn}],{nearest:()=>({point:spawn})});
  const player=game.join('alice','Alice');player.cash=5000;
  player.gear.push(generateGear('weapon','rare'));
  linkEmail(game.state,player.id,'alice@example.test');
  const token=addSession(game.state,player.id);
  await store.commit(game.state,{reason:'test.initial'});
  const runtime=new Runtime(game,store);
  await assert.rejects(runtime.run(g=>{g.state.players.alice.cash=1;throw Error('cancel');}),/cancel/);
  assert.equal(player.cash,5000);
  await assert.rejects(runtime.run(g=>{g.state.players.alice.cash=-1;}));
  assert.equal(player.cash,5000);
  await runtime.command(player.id,{type:'hire',requestId:'hire-once'});
  await runtime.command(player.id,{type:'hire',requestId:'hire-once'});
  assert.equal(player.crew,1);
  const retries=await Promise.all(Array.from({length:20},()=>runtime.command(player.id,{type:'hire',requestId:'hire-once'})));
  assert.ok(retries.every(result=>result.duplicate));assert.equal(player.crew,1);
  const mixed=await Promise.allSettled([runtime.command(player.id,{type:'unknown',requestId:'bad'}),runtime.command(player.id,{type:'stop',requestId:'valid-stop'})]);
  assert.equal(mixed[0].status,'rejected');assert.equal(mixed[1].status,'fulfilled');
  await assert.rejects(runtime.command(player.id,{type:'collect',requestId:'hire-once'}),/использован/);
  await runtime.run(g=>{g.state.players.alice.cash-=123;g.state.owned['test-house']={owner:'alice',cash:7,stars:1};},{reason:'test.purchase'});
  assert.equal((await store.pool.query('SELECT email FROM email_accounts WHERE character_id=$1',[player.id])).rows[0].email,'alice@example.test');
  const ledger=await store.pool.query("SELECT delta FROM currency_ledger WHERE reason='test.purchase'");
  assert.equal(Number(ledger.rows[0].delta),-123);
  const events=await processOutbox(store.pool,options.world);
  assert.ok(events>0);assert.equal(await processOutbox(store.pool,options.world),0);
  const avatars=new AvatarStore(store),raw=await sharp({create:{width:128,height:128,channels:3,background:'#4285ff'}}).jpeg().toBuffer(),image=await normalizeAvatar('data:image/jpeg;base64,'+raw.toString('base64'));const avatarId=await avatars.put(player.id,image,id=>runtime.run(g=>{g.state.players.alice.avatarId=id;},{reason:'avatar.test'}));const reread=new AvatarStore(store);assert.deepEqual(await reread.get(avatarId),image);assert.equal((await store.load()).players.alice.avatarId,avatarId);
  await store.close();store=await new PostgresStore(options).open();
  const restored=await store.load();

  assert.equal(restored.emailAccounts['alice@example.test'].playerId,'alice');assert.equal(restored.players.alice.cash,4877);assert.equal(restored.players.alice.crew,1);
  assert.equal(restored.owned['test-house'].cash,7);
  assert.equal(restored.players.alice.gear[0].rarity,'rare');
  restored.owned['test-house'].owner=null;await store.commit(restored,{reason:'release'});
  assert.equal((await store.load()).owned['test-house'].owner,null);
  assert.equal(sessionPlayer(restored,token).id,'alice');
  assert.ok(await store.receipt(restored,'alice','hire-once'));
  assert.ok(!JSON.stringify(restored).includes(token));
  await store.close();store=await new PostgresStore({...options,world:'legacy-import-check'}).open();
  // A clean clone must never depend on an operator's historical player snapshot.
  const legacyGame=new Engine([{id:'synthetic-legacy-house',center:spawn}],{nearest:()=>({point:spawn})});
  const legacyPlayer=legacyGame.join('synthetic-legacy-player','Synthetic Legacy');legacyPlayer.cash=1234;
  legacyPlayer.gear.push(generateGear('weapon','common'));legacyPlayer.session='synthetic-legacy-session';
  const legacy=legacyGame.state;legacy.owned['synthetic-legacy-house']={owner:legacyPlayer.id,cash:7,stars:1};
  migrateSessions(legacy);await store.commit(legacy,{reason:'legacy.import.check'});
  const recovered=await store.load();
  assert.deepEqual(Object.keys(recovered.players).sort(),Object.keys(legacy.players).sort());
  assert.deepEqual(Object.keys(recovered.owned).sort(),Object.keys(legacy.owned).sort());
  for(const id of Object.keys(legacy.players)){
   assert.ok(Math.abs(recovered.players[id].cash-(legacy.players[id].cash||0))<1e-7);
   assert.deepEqual(recovered.players[id].gear,legacy.players[id].gear||[]);
  }
  await store.close();store=await new PostgresStore({...options,world:'campaign-persistence'}).open();
  const captureCount=campaignChaptersFor({campaign:{version:campaignRules.version}})[0].captures;
  const introPoints=Array.from({length:captureCount},(_,i)=>({id:'intro-'+i,center:[...spawn]})),introRouter={nearest:to=>({point:to})};
  const intro=new Engine(introPoints,introRouter),beginner=intro.join('intro','Newcomer');
  for(const point of introPoints)capturePoint(intro,beginner,point,0);
  await store.commit(intro.state,{reason:'campaign.before.reward'});
  const introRuntime=new Runtime(intro,store);
  const captureXP=beginner.xp,firstChapter=campaignChaptersFor(beginner)[0];
  await introRuntime.command(beginner.id,{type:'campaignVisit',id:'empire',requestId:'campaign-first-visit'});assert.equal(beginner.cash,0);assert.equal(beginner.xp,captureXP);await introRuntime.command(beginner.id,{type:'campaignClaim',id:'0',requestId:'campaign-first-grant'});
  await introRuntime.command(beginner.id,{type:'campaignClaim',id:'0',requestId:'campaign-first-grant'});
  await store.close();store=await new PostgresStore({...options,world:'campaign-persistence'}).open();
  const introRestored=new Engine(introPoints,introRouter,await store.load()),again=introRestored.state.players.intro;
  introRestored.command(again,{type:'campaignVisit',id:'empire'});
  assert.equal(again.xp,captureXP+firstChapter.xp);assert.equal(again.cash,firstChapter.cash+campaignRules.protectionCredit);assert.equal(again.campaign.grants.protection,true);assert.deepEqual(again.campaign.completed,[0]);
 }finally{if(store)await store.close();await pg.stop();}
});

test('passwords and delta reconnect baselines',async()=>{
 const hash=await hashPassword('a-long-test-password');
 assert.equal(await verifyPassword('a-long-test-password',hash),true);
 assert.equal(await verifyPassword('wrong',hash),false);
 const encoder=new StateEncoder(),first={me:{id:'a',cash:1},players:[{id:'a'}],owned:{one:{owner:'a'}}};
 const baseline=encoder.encode(first),delta=encoder.encode({...first,me:{id:'a',cash:2},owned:{}});
 assert.equal(mergeState(baseline,delta).me.cash,2);
 assert.deepEqual(mergeState(baseline,delta).owned,{});
 assert.deepEqual(new StateEncoder().encode(first).me,first.me);
});

test('rollback journal never retains proxy objects inside assigned arrays',()=>{
 const raw={jobs:[{id:'one',elapsed:1}]};
 const journal=mutationJournal(raw);
 journal.state.jobs=journal.state.jobs.filter(()=>true);
 assert.equal(types.isProxy(raw.jobs[0]),false);
 journal.state.jobs[0].elapsed=3;journal.rollback();
 assert.equal(raw.jobs[0].elapsed,1);
});

test('nearby animation budget preserves the complete player roster',async()=>{
 const {interestSnapshot}=await import('./interest.js');
 const players=Array.from({length:100},(_,i)=>({id:String(i),pos:[35+i*.0001,32],moving:true,route:[[35,32]],jobs:[]}));
 const snapshot={me:players[0],players,owned:{}};
 const result=interestSnapshot(snapshot,{pointById:new Map(),_sharedSnapshot:{}},null);
 assert.equal(result.players.length,100);assert.equal(result.players.filter(p=>!p.distant).length,49);
 assert.ok(result.players.filter(p=>p.distant).every(p=>!p.moving&&p.route.length===0));
});
