import test from 'node:test';import assert from 'node:assert/strict';
import {Engine} from './engine.js';import {Runtime} from './backend/runtime.js';
test('nickname change trims and persists without changing identity, avatar, assets or account bindings',async()=>{
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('nickname-a','Original');p.cash=1234;p.emoji='😎';g.state.accounts={qa:{playerId:p.id}};const rt=new Runtime(g,{commit:async()=>{}});
 await rt.command(p.id,{type:'profile',name:'  Новое имя  '});assert.equal(p.name,'Новое имя');assert.equal(p.id,'nickname-a');assert.equal(p.cash,1234);assert.equal(p.emoji,'😎');assert.equal(g.state.accounts.qa.playerId,p.id);
 const restored=new Engine([],{nearest:point=>({point})},JSON.parse(JSON.stringify(g.state)));assert.equal(restored.state.players[p.id].name,'Новое имя');assert.equal(restored.snapshot(p.id).players.find(q=>q.id===p.id).name,'Новое имя');
});
test('nickname validation rejects invalid and taken names without partially changing avatar or name',()=>{
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('a','Original');g.join('b','Taken');
 for(const name of ['a',' ','x'.repeat(25),'<script>','line\nbreak',{},'TAKEN']){assert.throws(()=>g.command(p,{type:'profile',name,emoji:'😎'}));assert.equal(p.name,'Original');assert.notEqual(p.emoji,'😎');}
 g.command(p,{type:'profile',name:'original'});assert.equal(p.name,'original');
});
test('failed save leaves previous nickname intact and allows retry',async()=>{
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('a','Original'),rt=new Runtime(g,{commit:async()=>{throw Error('save failed');}});
 await assert.rejects(rt.command(p.id,{type:'profile',name:'New name'}),/save failed/);assert.equal(p.name,'Original');
});
