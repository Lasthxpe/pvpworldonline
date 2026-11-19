import test from 'node:test';import assert from 'node:assert/strict';
import {TerritoryIndex,territoryUnproject,territoryProject} from './assets/territory-grid.js';
import {overviewGeometry,overviewBorders,updateTerritoryOverview} from './territory.js';
import {mergeState,StateEncoder} from './sync-protocol.js';
import {fixture} from './scripts/simulate-campaign.js';import {installOwnershipIndex,refreshOwnedIndex} from './ownership-index.js';
import {interestSnapshot,validateMapZoom} from './backend/interest.js';
const bounds=[-.002,-.002,.002,.002],players=[{id:'a',color:'#4285ff'},{id:'z',color:'#24b88a'}],point=(owner,x,y)=>({owner,center:territoryUnproject([x,y])});
const centroid=f=>{const b=f.geometry.coordinates[0];return territoryProject([(b[0][0]+b[2][0])/2,(b[0][1]+b[2][1])/2]);};
test('regional views retain filled territories and preserve the area proportions of every owner',()=>{
 const t=new TerritoryIndex();for(let i=0;i<100;i++)t.change(null,point(i%5?'a':'z',50+i,50));
 const view=t.view([-.01,-.01,.01,.01],'a',1200,10),data=overviewGeometry(view,players,'a');assert.equal(data.features.length,2);assert.ok(data.features.every(f=>f.geometry.type==='Polygon'));assert.equal(data.features.reduce((n,f)=>n+f.properties.count,0),100);assert.equal(data.features.find(f=>f.properties.owner==='a').properties.count,80);
});
test('full action snapshots cannot erase a remote camera overview or replace it with the player area',()=>{
 const {g,p}=fixture();g.indexOwnership=true;installOwnershipIndex(g);const overview={mode:'clusters',cells:[{owner:'a',count:7,cx:-8000000,cy:4900000}]},base={...g.snapshot(p.id),now:100,territoryOverview:overview};
 const action=interestSnapshot({...g.snapshot(p.id),now:200},g,null);assert.ok(!Object.hasOwn(action,'territoryOverview'));
 const merged=mergeState(base,action);assert.equal(merged.territoryOverview,overview);
 const cleared=mergeState(merged,{now:210,territoryOverview:{cells:[]}});assert.deepEqual(cleared.territoryOverview.cells,[]);
});
test('mixed-owner filled cells keep consistent proportions, IDs and coordinates for every viewer',()=>{
 const t=new TerritoryIndex();t.change(null,point('z',20,30));t.change(null,point('a',100,100));const view=t.view(bounds,'a',1200,15),one=overviewGeometry(view,players,'a'),two=overviewGeometry(view,[...players].reverse(),'z');assert.deepEqual(one.features.map(f=>[f.id,f.geometry]),two.features.map(f=>[f.id,f.geometry]));assert.equal(new Set(one.features.map(f=>f.id)).size,2);const xs=one.features.map(f=>f.geometry.coordinates[0].map(territoryProject));assert.ok(Math.abs(xs[0][1][0]-xs[1][0][0])<.001);
});
test('zoomed-out ownership remains a bounded filled-area overlay, without point clusters',()=>{
 const t=new TerritoryIndex();t.change(null,{owner:'a',center:[-73.95,40.71]});for(const zoom of [0,3,6,9,12]){const view=t.view([-125,24,-66,50],'a',1200,zoom),data=overviewGeometry(view,players,'a');assert.equal(view.mode,'areas');assert.equal(data.features[0].geometry.type,'Polygon');assert.equal(data.features[0].properties.count,1);}
});
test('panning and different players do not shift existing geometry or redefine the zoom tier',()=>{
 const t=new TerritoryIndex();for(let i=0;i<60;i++)t.change(null,point(i%2?'a':'z',i*27,60));
 const a=t.view([-.01,-.01,.03,.02],'a',1200,13.6),b=t.view([-.009,-.01,.031,.02],'z',1200,13.6);assert.equal(a.level,b.level);assert.deepEqual(a.cells,b.cells);assert.deepEqual(overviewGeometry(a,players,'a').features.map(f=>f.geometry),overviewGeometry(b,players,'z').features.map(f=>f.geometry));
});
test('removing an edge building shrinks its local bounds and preserves exact counts after transfer',()=>{
 const t=new TerritoryIndex(),a=point('a',20,20),edge=point('a',110,110);t.change(null,a);t.change(null,edge);let row=t.view(bounds,'a',1200,15).cells[0];assert.equal(row.count,2);assert.ok(row.bounds[2]>110);
 t.change(edge,{...edge,owner:'z'});row=t.view(bounds,'a',1200,15).cells.find(c=>c.owner==='a');assert.equal(row.count,1);assert.ok(row.bounds[2]<40);assert.ok(Math.abs(row.cx-20)<.001);
 t.change(a,null);t.change({...edge,owner:'z'},null);assert.ok(t.levels.every(l=>l.size===0));
});
test('footprint bounds survive index refresh and income updates do not rebuild territory',()=>{
 const {g,p,points}=fixture(),q=points[0];q.bounds=[34.9999,31.9999,35.0001,32.0001];g.state.owned[q.id]={owner:p.id,cash:0};g.indexOwnership=true;const index=installOwnershipIndex(g),revision=index.territory.revision;g.state.owned[q.id].cash=10;refreshOwnedIndex(g,q.id);assert.equal(index.territory.revision,revision);const row=index.territory.view([34.99,31.99,35.01,32.01],p.id,1200,16).cells[0];assert.ok(row.bounds[0]<territoryProject(q.center)[0]-10);
});
test('source initialization, style reload and unchanged cash frames cannot leave missing or stale overlays',()=>{
 const map={sources:new Map(),getSource(id){return this.sources.get(id);}},view={mode:'areas',size:128,cells:[{x:0,y:0,owner:'a',count:1}]},source=()=>({calls:0,setData(data){this.calls++;this.data=data;}});
 updateTerritoryOverview(map,view,players,'a');for(const id of ['territory-overview','territory-overview-border'])map.sources.set(id,source());updateTerritoryOverview(map,view,players,'a');const first=map.getSource('territory-overview');assert.equal(first.calls,1);updateTerritoryOverview(map,view,[...players].reverse(),'a');assert.equal(first.calls,1);
 updateTerritoryOverview(map,undefined,players,'a');assert.equal(first.calls,1);map.sources.set('territory-overview',source());updateTerritoryOverview(map,view,players,'a');assert.equal(map.getSource('territory-overview').calls,1);updateTerritoryOverview(map,{...view,cells:[]},players,'a');assert.equal(map.getSource('territory-overview').data.features.length,0);
});
test('unchanged territory is omitted from wire deltas; compact replies cannot swallow delayed updates',()=>{
 const encoder=new StateEncoder(),overview={mode:'areas',cells:[]},base={now:10,me:{id:'a'},players:[],owned:{},territoryOverview:overview};encoder.encode(base);assert.ok(!Object.hasOwn(encoder.encode({...base,now:20}),'territoryOverview'));
 const moved=mergeState(base,{now:30,meChanges:{cash:20}}),next={mode:'clusters',cells:[{owner:'a',count:2,cx:0,cy:0}]},updated=mergeState(moved,{now:25,territoryOverview:next});assert.equal(updated.territoryOverview,next);assert.equal(updated.me.cash,20);assert.equal(mergeState(updated,{now:24,territoryOverview:overview}).territoryOverview,next);
});
test('old clients cannot mistake the cluster format for giant ownership squares; zoom input is bounded',()=>{
 const {g,p}=fixture(),s=interestSnapshot(g.snapshot(p.id),g,[34,31,36,33]);assert.deepEqual(s.territoryOverview.cells,[]);
 for(const value of [NaN,Infinity,-1,25,'12'])assert.throws(()=>validateMapZoom(value));assert.equal(validateMapZoom(12.5),12.5);assert.equal(validateMapZoom(undefined),undefined);
});
test('dense multi-owner country views and repeated transfers stay within geometry limits',()=>{
 const t=new TerritoryIndex();for(let i=0;i<10000;i++)t.change(null,{owner:'p'+i%17,center:[-124+i%100*.55,25+Math.floor(i/100)*.24]});const view=t.view([-125,24,-66,50],'p0',1200,5);assert.ok(view.cells.length<=1200);assert.equal(view.mode,'areas');assert.ok(overviewGeometry(view,[],'p0').features.every(f=>f.geometry.coordinates[0].every(p=>p.every(Number.isFinite))));
 const a=point('a',30,30),z={...a,owner:'z'},small=new TerritoryIndex();small.change(null,a);for(let i=0;i<1000;i++){small.change(a,z);small.change(z,a);}const row=small.view(bounds,'a',1200,15).cells[0];assert.equal(row.count,1);assert.ok(Math.abs(row.cx-30)<1e-6);
});
