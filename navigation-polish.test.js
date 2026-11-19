import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {xpForLevel,characterLevel} from './xp-rules.js';
import {transferQuote,maxTransfer} from './assets/money-transfer.js';
import {gearHoverMarkup} from './assets/gear-hover.js';
import {generateGear} from './gear-core.js';
import {currentClan} from './assets/clan-navigation.js';
import {playerProfileView} from './assets/player-profile-view.js';
test('transfers gate the sender at level 20, never the recipient, and price each transfer independently',()=>{
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('sender','Sender'),q=g.join('recipient','Recipient');p.cash=500000;p.xp=xpForLevel(19);
 assert.throws(()=>g.command(p,{type:'giveMoney',id:q.id,amount:1}));assert.equal(p.cash,500000);assert.equal(q.cash,0);
 p.xp=xpForLevel(20);g.command(p,{type:'giveMoney',id:q.id,amount:100000});assert.equal(p.cash,393000);assert.equal(q.cash,100000);assert.equal(characterLevel(q),1);
 g.command(p,{type:'giveMoney',id:q.id,amount:100001});assert.ok(Math.abs(p.cash-285998.93)<1e-7);assert.equal(q.cash,200001);assert.equal(p.lastTransfer.fee,7000.07);
 g.command(p,{type:'giveMoney',id:q.id,amount:100000});assert.ok(Math.abs(p.cash-178998.93)<1e-7);assert.equal(q.cash,300001);
 const before=p.cash;assert.throws(()=>g.command(p,{type:'giveMoney',id:q.id,amount:190000}));assert.equal(p.cash,before);assert.equal(q.cash,300001);
 for(const amount of [0,-1,.5,Infinity,NaN,Number.MAX_SAFE_INTEGER])assert.throws(()=>g.command(p,{type:'giveMoney',id:q.id,amount}));
 g.command(q,{type:'blockPlayer',id:p.id});assert.throws(()=>g.command(p,{type:'giveMoney',id:q.id,amount:1}));
});
test('fee preview and max button agree at the flat seven percent fee and cent boundaries',()=>{
 assert.deepEqual(transferQuote(100000),{amount:100000,fee:7000,total:107000});assert.deepEqual(transferQuote(100001),{amount:100001,fee:7000.07,total:107001.07});
 for(const cash of [0,.99,1,99999.99,100000,100001,105000,105001.04,105001.05,500000]){const n=maxTransfer(cash);if(n)assert.ok(transferQuote(n).total<=cash+1e-7);assert.ok(transferQuote(n+1).total>cash);}
});
test('gear hover shows actual upgraded stats and comparison without a per-item gear score or +0',()=>{
 const item=generateGear('weapon','uncommon'),other=generateGear('weapon','common'),p={gear:[item,other],gearEquipped:{weapon:other.uid}};item.upgrade=1;
 const html=gearHoverMarkup(p,item);assert.match(html,/Пистолет-пулемёт \+1/);assert.match(html,/Атака/);assert.match(html,/Изменения относительно/);assert.doesNotMatch(html,/КС|\+0</);
 assert.match(gearHoverMarkup(p,other),/Надето/);
});
test('clan navigation resolves membership without forcing a clan on solo players',()=>{
 assert.equal(currentClan({me:{id:'one'},clans:[]}),null);assert.equal(currentClan({me:{id:'one',clanId:'a'},clans:[{id:'a',name:'Север'}]}).name,'Север');assert.equal(currentClan({me:{id:'one'},clans:[{id:'b',members:['one']}]}).id,'b');
});
test('public profiles count all owned houses independently of the viewers local map and separate lifetime captures',()=>{
 const g=new Engine([],{nearest:point=>({point})}),p=g.join('one','One'),q=g.join('two','Two');for(let i=0;i<7;i++)g.state.owned[i]={owner:q.id,cash:0,stars:1};g.state.owned.other={owner:p.id,cash:0,stars:1};q.captured=1200;
 const state=g.snapshot(p.id),publicPlayer=state.players.find(x=>x.id===q.id);assert.equal(publicPlayer.public.owned,7);assert.equal(publicPlayer.captured,1200);
 state.owned={};const html=playerProfileView(state,publicPlayer);assert.match(html,/Владений<\/small><strong title="7">7/);assert.match(html,/Захватов за всё время/);assert.doesNotMatch(html,/ХОЧЕТ В ПОДАРОК|Цацки|data-public="gift"|data-public="follow"|data-public="protect"/);assert.match(html,/data-public="money" disabled/);assert.match(html,/С уровня 20/);
});
