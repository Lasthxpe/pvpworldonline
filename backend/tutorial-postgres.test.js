import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';import {Engine} from '../engine.js';import {Runtime} from './runtime.js';import {xpForLevel} from '../xp-rules.js';
test('lessons persist per character through PostgreSQL reload and replay is economically inert',{skip:!process.env.AUTH_TEST_DATABASE_URL},async()=>{
 const store=await new PostgresStore({databaseURL:process.env.AUTH_TEST_DATABASE_URL,world:'tutorial-'+randomUUID()}).open();
 try{const g=new Engine([],{nearest:point=>({point})}),p=g.join('tutorial-player','QA');p.xp=xpForLevel(20);p.cash=12345;const rt=new Runtime(g,store);
 for(const [id,event] of [['bank','visit'],['bank','shown'],['bank','ack'],['crew','defer'],['protection','dismiss']]){if(id==='crew')p.lifetimeCaptures=20;await rt.run(g=>g.command(g.state.players[p.id],{type:'tutorialEvent',id,event}));}
 const saved=await store.load(),q=saved.players[p.id];assert.equal(q.tutorials.lessons.bank.status,'completed');assert.ok(q.tutorials.visits.bank);assert.equal(q.tutorials.lessons.crew.status,'deferred');assert.equal(q.tutorials.lessons.protection.status,'dismissed');
 const restored=new Engine([],{nearest:point=>({point})},saved),record=structuredClone(q.tutorials.lessons.bank),before=[q.cash,q.xp,q.gear.length,q.miningGuide.freeUsed];const rt2=new Runtime(restored,store);
 await rt2.run(g=>g.command(g.state.players[p.id],{type:'tutorialEvent',id:'bank',event:'shown'}));await rt2.run(g=>g.command(g.state.players[p.id],{type:'tutorialEvent',id:'bank',event:'ack'}));const again=(await store.load()).players[p.id];assert.deepEqual(again.tutorials.lessons.bank,record);assert.deepEqual([again.cash,again.xp,again.gear.length,again.miningGuide.freeUsed],before);
 }finally{await store.close();}
});
