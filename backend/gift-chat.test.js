import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';import {PostgresStore,FileStore} from './store.js';import {Runtime} from './runtime.js';import {ChatStore,publicMessage} from './chat-store.js';import {Engine} from '../engine.js';import {creditDiamonds} from '../economy-core.js';import {giftChatMessages} from './gift-chat.js';
test('historical gifts without a chat receipt are not replayed',()=>{assert.deepEqual(giftChatMessages('recipient',[{id:'old',buyer:'sender',product:'premium30',price:999}]),[]);});
for(const database of ['file','postgres'])test('gift + private product receipt: atomic, concurrent/retry safe, offline and restart ('+database+')',{timeout:120000},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-gift-chat-test-'));let pg,store;
 try{
  if(database==='postgres'){pg=new EmbeddedPostgres({databaseDir:path.join(dir,'pg'),port:55480,user:'postgres',password:'synthetic-only',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],onLog:()=>{},onError:()=>{}});await pg.initialise();await pg.start();store=await new PostgresStore({databaseURL:'postgresql://postgres:synthetic-only@localhost:55480/postgres',world:'gift-chat-test'}).open();}else store=new FileStore(path.join(dir,'world.json'));
  const g=new Engine([],{nearest:point=>({point})}),a=g.join('giver','Даритель'),b=g.join('recipient','Получатель'),c=g.join('second','Другой');creditDiamonds(a,20000,'synthetic-only');creditDiamonds(c,20000,'synthetic-only');g.command(b,{type:'economyWishAdd',product:'premium30'});await store.commit(g.state);
  const runtime=new Runtime(g,store),chat=new ChatStore(store),w=b.commerce.wishes[0],command={type:'economyGift',recipient:b.id,wishId:w.id,product:w.product,expectedPrice:999,requestId:crypto.randomUUID()},balance=a.commerce.balanceCents+c.commerce.balanceCents;
  const attempts=await Promise.allSettled([runtime.command(a.id,command),runtime.command(c.id,{...command,requestId:crypto.randomUUID()})]);assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);await runtime.command(a.id,command);
  assert.equal(g.state.players[a.id].commerce.balanceCents+g.state.players[c.id].commerce.balanceCents,balance-999);assert.equal(g.state.players[b.id].commerce.gifts.length,1);
  const target={channel:'direct',peer:a.id};const history=await chat.history(b.id,target);assert.equal(history.messages.length,1);const m=history.messages[0];assert.equal(m.sender,a.id);assert.equal(m.gift.price,999);assert.equal(m.gift.product,'premium30');assert.equal(publicMessage(m,g.state.players).gift.name,'Премиум · 30 дней');assert.equal(await chat.unread(b.id),1);assert.equal((await chat.threads(b.id))[0].peer,a.id);
  const restarted=database==='file'?new FileStore(store.file):store;await restarted.load();assert.equal((await new ChatStore(restarted).history(b.id,target)).messages[0].id,m.id);
  if(database==='postgres'){
   await runtime.run(game=>game.command(game.state.players[b.id],{type:'economyWishAdd',product:'boost24'}));const wish=g.state.players[b.id].commerce.wishes[0],before=structuredClone(g.state.players),real=store.writer.query.bind(store.writer);
   store.writer.query=async(sql,...args)=>{if(String(sql).includes('INSERT INTO chat_messages'))throw Error('Synthetic gift chat failure');return real(sql,...args);};
   await assert.rejects(runtime.command(a.id,{...command,wishId:wish.id,product:wish.product,expectedPrice:799,requestId:crypto.randomUUID()}),/Synthetic gift chat failure/);store.writer.query=real;
   assert.equal(g.state.players[a.id].commerce.balanceCents,before[a.id].commerce.balanceCents);assert.equal(g.state.players[b.id].commerce.boostUntil,before[b.id].commerce.boostUntil);assert.equal(g.state.players[b.id].commerce.wishes[0].id,wish.id);assert.equal((await chat.history(b.id,target)).messages.length,1);
  }
 }finally{await store?.close();await pg?.stop();if(dir.startsWith(path.join(os.tmpdir(),'pvp-gift-chat-test-')))await fs.rm(dir,{recursive:true,force:true});}
});
