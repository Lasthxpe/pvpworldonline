import {miningOverview} from './mining-core.js';
import {goalsSummary,goalPeriod} from './goals-rules.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from './engine.js';
import {spawn} from './catalog.js';
import {hireCost} from './economy-rules.js';
globalThis.localStorage={getItem:()=>null};
const {ui,page}=await import('./royale-ui.js');
const {systemsPage}=await import('./systems-ui.js');
const {navigationMenu}=await import('./assets/ui-navigation.js');
const btn=(label,type,id='',disabled=false)=>'<button data-action="'+type+'" data-id="'+id+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
function fixture(){const points=[{id:'0',center:spawn}],g=new Engine(points,{route:(from,to)=>({points:[from,to]})}),p=g.join('ux','UX');p.captured=10000;return {g,p};}
test('mining lists paginate real owned houses and keep farms separate from installation choices',()=>{const {g,p}=fixture();p.xp=551250;for(let i=0;i<6000;i++){const id=String(i);g.pointById.set(id,{id,center:spawn,cityName:'Тестовый город'});g.state.owned[id]={owner:p.id,...(i===5999?{mine:{level:2,cash:20}}:{})};}const farms=miningOverview(g,p);assert.equal(farms.total,1);assert.equal(farms.rows[0].level,2);const build=miningOverview(g,p,{view:'build',offset:0,limit:12});assert.equal(build.total,5999);assert.equal(build.rows.length,12);assert.ok(build.rows.every(r=>!r.level));assert.ok(JSON.stringify(build).length<10000);assert.ok(systemsPage('Mining',g.snapshot(p.id),btn).includes('mining-page'));});

test('crew hiring UI uses the same quoted price as the server economy',()=>{
 const {g,p}=fixture();p.crew=25;p.vehicle="jet";p.xp=551250;p.cash=1e9;const price=hireCost(p).toLocaleString('ru-RU',{maximumFractionDigits:0});const h=systemsPage('Crew',g.snapshot(p.id),btn);assert.ok(h.replaceAll(' ',' ').includes(price.replaceAll(' ',' ')));assert.ok(!h.includes('16 777 216 000'));
});
test('compact crew menu shows live energy and hiring without mock training systems',()=>{
 const {g,p}=fixture();p.crew=0;p.cash=0;const state=g.snapshot(p.id),h=systemsPage('Crew',state,btn);
 assert.ok(h.includes('Нанять бесплатно'));assert.ok(h.includes('Энергия банды'));assert.ok(h.includes('+5 в минуту'));
 assert.ok(!h.includes('crew-passive-fold'));assert.ok(!h.includes('Пассивные навыки'));assert.ok(!h.includes('Мышцы'));assert.ok(!h.includes('Выносливость банды'));assert.ok(!h.includes('Качалка'));
 assert.ok(h.includes('aria-valuemax="5000"'));assert.ok(!h.includes('5000%'));
});
test('grouped menu exposes core systems without resurrecting hidden cryptocurrency',()=>{
 const h=navigationMenu();for(const id of ['Gear','Crew','Garage','Empire','Business','Plantations','Bank','Market','Combat','Connect','Settings','Guide'])assert.ok(h.includes('data-menu="'+id+'"'),id);
 assert.ok(!h.includes('data-menu="Food"'));assert.ok(!h.includes('data-menu="Deliveries"'));assert.ok(!h.includes('data-menu="Exchange"'));assert.ok(h.includes('Персонаж и развитие'));assert.ok(h.includes('Империя и доход'));assert.ok(!h.includes('data-menu="Auction"'));
});

test('Goals shortcut counts unfinished daily and weekly objectives, separately from ready rewards',()=>{const now=Date.UTC(2026,10,15,12),p={};assert.deepEqual(goalsSummary(p,now),{cashRemaining:490000,total:6,remaining:6,ready:0});p.recurringGoals={daily:{id:goalPeriod('daily',now).id,captures:100,income:0,claims:[]}};assert.deepEqual(goalsSummary(p,now),{cashRemaining:490000,total:6,remaining:5,ready:1});p.recurringGoals.daily.claims.push('capture10');assert.deepEqual(goalsSummary(p,now),{cashRemaining:475000,total:6,remaining:5,ready:0});assert.deepEqual(goalsSummary(p,now+86400000),{cashRemaining:490000,total:6,remaining:6,ready:0});});
