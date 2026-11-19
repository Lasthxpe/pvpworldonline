import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {randomUUID} from 'node:crypto';import {FileStore,PostgresStore} from './store.js';import {ChatStore,chatTarget} from './chat-store.js';import {Engine} from '../engine.js';import {Runtime} from './runtime.js';import {chatNotificationKey,mutedChatKeys} from '../assets/chat-notification-rules.js';
async function exercise(store){
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('p','Self'),q=g.join('q','Other'),r=g.join('r','Third'),rt=new Runtime(g,store);g.state.clans={c:{id:'c',archived:false,members:{p:{},q:{}}}};p.clanId='c';q.clanId='c';await store.commit(g.state);const chat=new ChatStore(store),now=Date.now()-60000;
 for(let i=0;i<3;i++)await chat.send(q.id,{channel:'direct',peer:p.id},'first '+i,'direct-q-'+i,now+i*1000);
 for(let i=0;i<2;i++)await chat.send(r.id,{channel:'direct',peer:p.id},'second '+i,'direct-r-'+i,now+4000+i*1000);
 for(let i=0;i<2;i++)await chat.send(q.id,{channel:'cartel',cartelId:'c',peer:null},'cartel '+i,'cartel-q-'+i,now+7000+i*1000);
 await chat.send(q.id,{channel:'global',peer:null},'public','global-qa',now+10000);await chat.send(q.id,{channel:'market',peer:null},'market','market-qa',now+12000);
 assert.equal(await chat.unread(p.id,'c'),9);
 await rt.run(g=>{const player=g.state.players.p;player.chatMuted={[chatNotificationKey(chatTarget(g.state,player,{channel:'direct',peer:'q'}))]:true};});
 assert.equal(await chat.unread(p.id,'c',mutedChatKeys(p)),6);let rows=await chat.threads(p.id,mutedChatKeys(p));assert.equal(rows.find(t=>t.peer==='q').unread,0);assert.equal(rows.find(t=>t.peer==='q').muted,true);assert.equal(rows.find(t=>t.peer==='r').unread,2);
 await rt.run(g=>{g.state.players.p.chatMuted['cartel:c']=true;});assert.equal(await chat.unread(p.id,'c',mutedChatKeys(p)),4);assert.equal((await chat.history(p.id,{channel:'direct',peer:'q'})).messages.length,3);
 const saved=await store.load();assert.deepEqual(saved.players.p.chatMuted,{'direct:q':true,'cartel:c':true});const restored=new ChatStore(store);assert.equal(await restored.unread(p.id,'c',mutedChatKeys(saved.players.p)),4);
 await rt.run(g=>{delete g.state.players.p.chatMuted['direct:q'];});assert.equal(await chat.unread(p.id,'c',mutedChatKeys(p)),7);assert.equal((await chat.threads(p.id,mutedChatKeys(p))).find(t=>t.peer==='q').unread,3);assert.equal(await chat.unread(r.id,null,mutedChatKeys(r)),2);
 assert.throws(()=>chatTarget(g.state,r,{channel:'cartel',cartelId:'c'}),/участникам/);assert.throws(()=>chatTarget(g.state,p,{channel:'direct',peer:'unknown'}));
}
test('muted conversation counts, unchanged history and durable per-player preferences in file saves',async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chat-mute-'));try{await exercise(new FileStore(path.join(dir,'state.json')));}finally{await fs.rm(dir,{recursive:true,force:true});}});
test('muted direct/cartel unread SQL and saved preferences survive PostgreSQL reload',{skip:!process.env.AUTH_TEST_DATABASE_URL},async()=>{const store=await new PostgresStore({databaseURL:process.env.AUTH_TEST_DATABASE_URL,world:'chat-mute-'+randomUUID()}).open();try{await exercise(store);}finally{await store.close();}});
