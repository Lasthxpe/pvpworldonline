import {territoryColor} from './assets/map-presentation.js';
import test from 'node:test';import assert from 'node:assert/strict';
import {Engine} from './engine.js';import {startTutorial,tickBattles,currentBattle,continueCombatLesson,guardBattle} from './combat-core.js';import {xpForLevel} from './xp-rules.js';import {gearIllustration} from './gear-art.js';import fs from 'node:fs';
const setup=()=>{const points=[{id:'a',center:[35,32]}],router={nearest:p=>({point:p}),route:(p,to)=>({points:[to]})},g=new Engine(points,router),p=g.join('learner','Learner');p.xp=xpForLevel(6);return {g,p,points,router};};
test('first training battle pauses durably, requires an actual guard and resumes without advancing paused time',()=>{
 let {g,p,points,router}=setup();startTutorial(g,p,100000);let b=g.state.battles[p.activeFight];const cash=p.cash,xp=p.xp;
 tickBattles(g,1000000);assert.equal(b.live.log.length,0);assert.equal(currentBattle(g,p,1000000).guide.step,'intro');
 const restored=new Engine(points,router,structuredClone(g.state));g=restored;p=g.state.players.learner;b=g.state.battles[p.activeFight];
 continueCombatLesson(g,p,'intro',1000000);const started=b.startedAt;continueCombatLesson(g,p,'intro',1000010);assert.equal(b.startedAt,started);
 tickBattles(g,b.startedAt+6000);assert.equal(b.guide.step,'guard');const count=b.live.log.length;tickBattles(g,b.startedAt+100000);assert.equal(b.live.log.length,count);assert.throws(()=>continueCombatLesson(g,p,'guard'),/защиту/);
 guardBattle(g,p,b.guide.pausedAt+20000);tickBattles(g,b.startedAt+5100);assert.equal(b.guide.step,'result');assert.ok(b.live.log.some(e=>e.to===p.id&&e.perfect));
 continueCombatLesson(g,p,'result',b.guide.pausedAt+1000);tickBattles(g,b.startedAt+31000);assert.equal(p.lastGearFight.winner,p.id);assert.equal(p.cash,cash);assert.equal(p.xp,xp);assert.equal(p.gearWins,0);
 startTutorial(g,p,2000000);assert.equal(g.state.battles[p.activeFight].guide,undefined);
});
test('all equipment rarities and empty slots use existing standalone PNGs, without nested SVG',()=>{
 for(const category of ['weapon','armor','gloves','helmet','boots','backpack','ring','chain','watch','gadget'])for(const rarity of ['common','uncommon','rare','epic',undefined]){const html=gearIllustration(category,rarity);assert.match(html,/^<img /);assert.ok(!html.includes('<image'));const file=html.match(/src="\/([^\"]+)"/)[1];assert.ok(fs.statSync(file).size>1000);assert.equal(fs.readFileSync(file).subarray(1,4).toString(),'PNG');}
});
import {OwnershipPaint} from './territory.js';
test('cash and capture-progress packets do not repaint every building; ownership and viewport swaps do',()=>{
 const paint=new OwnershipPaint(),a={properties:{id:'a'}},b={properties:{id:'b'}},map={features:[a,b]},players=[{id:'p',color:'#123456'}];
 let update=paint.update(map,{a:{owner:'p',cash:1}},players);assert.deepEqual(update.changes,[{id:'a',color:territoryColor('#123456')}]);assert.equal(update.buildings.features.length,1);
 update=paint.update(map,{a:{owner:'p',cash:2}},players);assert.equal(update.dirty,false);assert.deepEqual(update.changes,[]);
 update=paint.update(map,{a:{owner:'p'},b:{owner:'p'}},players);assert.deepEqual(update.changes,[{id:'b',color:territoryColor('#123456')}]);
 update=paint.update(map,{b:{owner:'p'}},players);assert.deepEqual(update.changes,[{id:'a',color:null}]);
 update=paint.update({features:[b]},{b:{owner:'p'}},[{id:'p',color:'#abcdef'}]);assert.deepEqual(update.changes,[{id:'b',color:territoryColor('#abcdef')}]);assert.equal(update.dirty,true);
 update=paint.update({features:[a]}, {},players);assert.equal(update.dirty,true);assert.equal(update.rebuilt,true);assert.equal(update.buildings.features.length,0);
});
