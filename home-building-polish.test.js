import test from 'node:test';import assert from 'node:assert/strict';
import {mergeState,StateEncoder} from './sync-protocol.js';import {OwnershipPaint} from './territory.js';import {territoryColor} from './assets/map-presentation.js';
import {installTiledBuildingOwnership,setBuildingFeatureState} from './assets/tiled-building-state.js';import {personalHomeView} from './empire-ui.js';
const frame=(now,owned={})=>({now,me:{id:'p'},players:[{id:'p',color:'#4285ff'},{id:'q',color:'#24b88a'}],owned,scope:{mode:'local'}});
test('a delayed capture delta survives a newer compact action reply and immediately paints its owner color',()=>{
 const encoder=new StateEncoder();let s=mergeState(null,encoder.encode(frame(10)));const capture=encoder.encode(frame(20,{house:{owner:'p'}}));s=mergeState(s,{now:30,meChanges:{cash:123}});s=mergeState(s,capture);
 assert.equal(s.now,30);assert.equal(s.me.cash,123);assert.equal(s.owned.house.owner,'p');const paint=new OwnershipPaint().update({features:[{properties:{id:'house'}}]},s.owned,s.players);assert.equal(paint.changes[0].color,territoryColor('#4285ff'));
});
test('late updates apply per house without undoing newer transfers or reviving removed ownership',()=>{
 let s=mergeState(null,frame(10,{a:{owner:'p'}}));s=mergeState(s,{now:40,ownedChanges:{a:{owner:'q'}}});s=mergeState(s,{now:50,meChanges:{cash:500}});s=mergeState(s,{now:30,ownedChanges:{a:{owner:'p'},b:{owner:'p'}}});assert.equal(s.owned.a.owner,'q');assert.equal(s.owned.b.owner,'p');
 s=mergeState(s,{now:45,ownedRemoved:['a']});assert.equal(s.owned.a,undefined);s=mergeState(s,{now:42,ownedChanges:{a:{owner:'p'}}});assert.equal(s.owned.a,undefined);s=mergeState(s,{now:48,ownedChanges:{a:{owner:'p'}}});assert.equal(s.owned.a.owner,'p');assert.equal(s.me.cash,500);
});
test('native tiles clear transient capture paint after the building moves off screen, retaining the current owner color',()=>{
 for(const source of ['country-buildings','us-buildings']){const handlers=new Map(),gpu=new Map();let visible=true;const map={getSource:id=>id===source?{}:null,getLayer:()=>true,queryRenderedFeatures:()=>visible?[{properties:{id:'house'}}]:[],on:(key,fn)=>handlers.set(key,fn),setFeatureState:(key,state)=>{const id=key.source+':'+key.id;gpu.set(id,{...gpu.get(id),...state});},removeFeatureState:()=>{}};
 const state={owned:{house:{owner:'p'}},players:[{id:'p',color:'#4285ff'},{id:'q',color:'#24b88a'}]},paint=installTiledBuildingOwnership(map,()=>state);paint.update();setBuildingFeatureState(map,'house',{captureColor:'#999999'});assert.equal(paint.hasCapture('house',source),true);
 visible=false;handlers.get('moveend')();handlers.get('render')();state.owned={house:{owner:'q'}};paint.update();setBuildingFeatureState(map,'house',{captureColor:null});assert.equal(gpu.get(source+':house').captureColor,null);assert.equal(gpu.get(source+':house').color,territoryColor('#24b88a'));assert.equal(paint.hasCapture('house',source),false);
 state.players[1].color='#f77932';paint.update();assert.equal(gpu.get(source+':house').color,territoryColor('#f77932'));handlers.get('remove')();}
});
test('local captured buildings follow owner palette changes without changing ownership or nickname colors',()=>{
 const paint=new OwnershipPaint(),features={features:[{properties:{id:'house'}}]},owned={house:{owner:'p'}},players=[{id:'p',color:'#4285ff',nameColor:'#f3d18a'}];paint.update(features,owned,players);players[0].color='#24b88a';assert.equal(paint.update(features,owned,players).changes[0].color,territoryColor('#24b88a'));players[0].nameColor='#ffc49c';assert.equal(paint.update(features,owned,players).changes.length,0);
});
test('personal home uses a compact accessible map icon, retains first-home selection and omits relocation',()=>{
 const html=personalHomeView({me:{homePoint:'remote-home'}});assert.match(html,/data-home-camera/);assert.match(html,/data-menu-icon="map"/);assert.doesNotMatch(html,/Сменить дом|data-home-choose|>На карте</);assert.match(personalHomeView({me:{}}),/data-home-choose>Выбрать дом/);
});
