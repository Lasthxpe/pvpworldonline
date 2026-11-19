import test from 'node:test';import assert from 'node:assert/strict';
import {movementDestination} from './assets/movement-destination.js';
import {WorldStream} from './backend/world-stream.js';
import {TerritoryIndex} from './assets/territory-grid.js';
import {overviewGeometry} from './territory.js';
import {overviewBorders} from './territory.js';
import {mergeState} from './sync-protocol.js';
import {fixture} from './scripts/simulate-campaign.js';
import {installOwnershipIndex,refreshOwnedIndex} from './ownership-index.js';
import {interestSnapshot} from './backend/interest.js';
import {xpForLevel} from './xp-rules.js';import {migrateXP} from './xp-core.js';
import {specializationSkills,skillRequirement} from './specialization-rules.js';
import {garagePage} from './assets/garage-ui.js';import {vehicleSpeed,vehicles} from './catalog.js';
test('map clicks keep destinations in their actual region after quick travel',()=>{
 const ny=[-73.95,40.709],to=[-73.949,40.7095];assert.deepEqual(movementDestination(ny,to),to);
 for(const [from,dest]of [[[34.78,32.07],[34.781,32.071]],[[-118.25,34.05],[-118.251,34.051]],[[-157.85,21.3],[-157.851,21.301]]])assert.deepEqual(movementDestination(from,dest),dest);
 assert.throws(()=>movementDestination(ny,[34.78,32.07]),/дорожной сети/);assert.throws(()=>movementDestination(ny,[0,0]),/регион/);
});
test('US road preparation receives the New York click, using car and walking modes',async()=>{
 const calls=[],fake={isUS:()=>true,shouldRoute:()=>true,ensure:async()=>{},prepareRoute:async(...a)=>calls.push(a)},from=[-73.95,40.709],to=movementDestination(from,[-73.949,40.71]);
 for(const vehicle of ['camry','foot'])await WorldStream.prototype.prepare.call(fake,{pos:from,vehicle},{type:'move',to});
 assert.deepEqual(calls,[[from,to,1],[from,to,0]]);
 await assert.rejects(WorldStream.prototype.prepare.call(fake,{pos:from,vehicle:'camry'},{type:'move',to:[34.78,32.07]}),/дорожной сети/);
});
test('all nine skills offer meaningful early choices and focused builds remain possible',()=>{
 const {g,p}=fixture();p.xp=xpForLevel(10);migrateXP(p);
 assert.equal(specializationSkills.filter(s=>!skillRequirement(p,s).reason).length,9);
 g.command(p,{type:'specializationUpgrade',id:'movement',rank:1});g.command(p,{type:'specializationUpgrade',id:'radius',rank:1});assert.equal(p.specialization.available,0);
 for(const l of [13,15,20,30,40]){p.xp=xpForLevel(l);migrateXP(p);const rank=p.specialization.ranks.movement||0;if(rank<5&&!skillRequirement(p,specializationSkills.find(s=>s.id==='movement')).reason)g.command(p,{type:'specializationUpgrade',id:'movement',rank:rank+1});}
 assert.equal(p.specialization.ranks.movement,5);assert.equal(p.specialization.ranks.captureSpeed,undefined);
 assert.equal(p.specialization.ranks.income,undefined);p.xp=xpForLevel(50);migrateXP(p);assert.equal(p.specialization.total,20);assert.equal(p.specialization.available,14);
});
test('legacy specialization investments survive the more generous rank gates',()=>{
 const {p}=fixture();p.specialization.ranks={captureSpeed:5,attack:2};p.xp=xpForLevel(50);migrateXP(p);assert.equal(p.specialization.spent,7);assert.equal(p.specialization.available,13);
});
test('territory overview tracks captures, ownership transfers and removal without depending on loaded geometry',()=>{
 const t=new TerritoryIndex(),a={owner:'a',center:[-73.95,40.71]},b={...a,owner:'b'};t.change(null,a);t.change(null,a);const bounds=[-74,40.6,-73.8,40.8];let view=t.view(bounds,'a');assert.equal(view.cells.reduce((n,c)=>n+c.count,0),2);
 const revision=t.revision;t.change(a,{...a,cash:50});assert.equal(t.revision,revision);
 t.change(a,b);view=t.view(bounds,'a');assert.equal(view.cells.find(c=>c.owner==='a').count,1);assert.equal(view.cells.find(c=>c.owner==='b').count,1);
 const rendered=overviewGeometry(t.view([-73.951,40.709,-73.949,40.711],'a',1200,15),[{id:'a',color:'#4285ff'},{id:'b',color:'#24b88a'}],'a');assert.equal(rendered.features.length,2);assert.equal(rendered.features.filter(f=>f.properties.self===1).length,1);
 t.change(a,null);t.change(b,null);assert.equal(t.view(bounds,'a').cells.length,0);assert.ok(t.levels.every(l=>l.size===0));
});
test('continent overview stays bounded and ownership index updates do not rebuild on cash accrual',()=>{
 const t=new TerritoryIndex();for(let i=0;i<10000;i++)t.change(null,{owner:'a',center:[-124+i%100*.55,25+Math.floor(i/100)*.24]});const view=t.view([-125,24,-66,50],'a');assert.ok(view.cells.length<=1200);assert.ok(view.size>128);
 const {g,p,points}=fixture();g.indexOwnership=true;g.state.owned[points[0].id]={owner:p.id,cash:0};const index=installOwnershipIndex(g),rev=index.territory.revision;g.state.owned[points[0].id].cash=10;refreshOwnedIndex(g,points[0].id);assert.equal(index.territory.revision,rev);
 const s=interestSnapshot(g.snapshot(p.id),g,[34,31,36,33],10);assert.equal(s.scope.mode,'overview');assert.equal(s.territoryOverview.cells.reduce((n,c)=>n+c.count,0),1);
 delete g.state.owned[points[0].id];refreshOwnedIndex(g,points[0].id);assert.equal(index.territory.view([34,31,36,33],p.id).cells.length,0);
});
test('garage compares actual gameplay values and omits retired vehicle capacities and armour',()=>{
 const {g,p}=fixture();p.vehicle='camry';p.garage.push('camry');p.vehicleTuning.camry=2;const s=g.snapshot(p.id),btn=(text,type,id,disabled)=>`<button data-action="${type}" data-id="${id}" ${disabled?'disabled':''}>${text}</button>`,html=garagePage(s,'camry',btn);
 assert.equal(vehicleSpeed(p),g.movementSpeed(p));assert.match(html,/210/);assert.match(html,/Используется/);assert.doesNotMatch(html,/Наёмники бесплатно|В гараже:|Броня|К кассам/);
 for(const v of vehicles)assert.doesNotMatch(garagePage(s,v.id,btn),/NaN|undefined|Infinity/);
});
test('adjacent owned areas have one outer border rather than internal grid lines',()=>{
 const data=overviewGeometry({size:128,cells:[{x:0,y:0,owner:'a',count:1},{x:1,y:0,owner:'a',count:1}]},[{id:'a',color:'#4285ff'}],'a');assert.equal(overviewBorders(data).features.length,4);
});
test('a compact movement reply cannot swallow the next territory update',()=>{
 const baseline={now:10,me:{id:'a'},players:[],owned:{},territoryOverview:{cells:[]}},moved=mergeState(baseline,{now:30,meChanges:{cash:100}}),territory={cells:[{x:1,y:2,owner:'a',count:5}]},next=mergeState(moved,{now:20,territoryOverview:territory});assert.deepEqual(next.territoryOverview,territory);assert.equal(next.me.cash,100);assert.equal(mergeState(next,{now:15,territoryOverview:{cells:[]}}).territoryOverview,territory);
});
