import test from 'node:test';import assert from 'node:assert/strict';
import {overviewGeometry,overviewBorders,updateTerritoryOverview} from './territory.js';import {territoryProject} from './assets/territory-grid.js';
const players=[{id:'a',color:'#4285ff'},{id:'b',color:'#24b88a'}];
function fakeMap(){const sources=new Map();for(const id of ['territory-overview','territory-overview-border'])sources.set(id,{full:0,patches:[],busy:false,setData(data){this.full++;this.data=data;},updateData(diff){this.patches.push(diff);},loaded(){return !this.busy;}});return {sources,getSource:id=>sources.get(id)};}
test('a capture in an existing territory patches one label without reloading geometry or borders',()=>{
 const map=fakeMap(),view={mode:'areas',zoom:12,size:128,cells:Array.from({length:1000},(_,x)=>({x,y:0,owner:'a',count:5}))};updateTerritoryOverview(map,view,players,'a');const fill=map.getSource('territory-overview'),border=map.getSource('territory-overview-border');assert.equal(fill.full,1);assert.equal(border.full,1);
 const next={...view,cells:view.cells.map((r,i)=>i===500?{...r,count:6}:r)};updateTerritoryOverview(map,next,players,'a');assert.equal(fill.full,1);assert.equal(border.full,1);assert.equal(fill.patches.length,1);assert.equal(fill.patches[0].update.length,1);assert.equal(fill.patches[0].update[0].newGeometry,undefined);assert.equal(border.patches.length,0);
 updateTerritoryOverview(map,structuredClone(next),players,'a');assert.equal(fill.patches.length,1);assert.equal(fill.full,1);
});
test('ownership transfer updates only the affected filled cells and removes the previous owner',()=>{
 const map=fakeMap(),view={size:128,cells:[{x:0,y:0,owner:'a',count:5},{x:1,y:0,owner:'a',count:5}]};updateTerritoryOverview(map,view,players,'a');updateTerritoryOverview(map,{...view,cells:[{x:0,y:0,owner:'b',count:5},view.cells[1]]},players,'a');const patch=map.getSource('territory-overview').patches[0];assert.deepEqual(patch.remove,['0,0:a']);assert.equal(patch.add[0].id,'0,0:b');assert.equal(patch.update.length,0);
});
test('mixed-cell T junctions cancel their shared intervals instead of leaving bright internal seams',()=>{
 const data=overviewGeometry({size:128,cells:[{x:0,y:0,owner:'a',count:1},{x:0,y:0,owner:'b',count:3},{x:0,y:1,owner:'a',count:3},{x:0,y:1,owner:'b',count:1}]},players,'a'),border=overviewBorders(data),horizontal=border.features.filter(f=>f.properties.owner==='a').map(f=>f.geometry.coordinates.map(territoryProject)).filter(([a,b])=>Math.abs(a[1]-128)<.01&&Math.abs(b[1]-128)<.01);assert.equal(horizontal.length,1);assert.ok(Math.abs(horizontal[0][0][0]-32)<.02);assert.ok(Math.abs(horizontal[0][1][0]-96)<.02);
});
test('bursts coalesce to the newest state while the map worker is busy',async()=>{
 const map=fakeMap(),view={size:128,cells:[{x:0,y:0,owner:'a',count:1}]};updateTerritoryOverview(map,view,players,'a');const source=map.getSource('territory-overview');source.busy=true;for(let count=2;count<=30;count++)updateTerritoryOverview(map,{...view,cells:[{...view.cells[0],count}]},players,'a');assert.equal(source.patches.length,0);source.busy=false;await new Promise(r=>setTimeout(r,75));assert.equal(source.patches.length,1);const values=source.patches[0].update[0].addOrUpdateProperties;assert.equal(values.find(p=>p.key==='count').value,30);assert.equal(source.full,1);
});
