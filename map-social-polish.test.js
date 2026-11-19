import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {VectorTile} from '@mapbox/vector-tile';import Pbf from 'pbf';
import {Engine} from './engine.js';import {AIPlayers,retireLegacyAI,retiredAIIds} from './ai-players.js';import {config} from './backend/config.js';
import {buildingHeight,buildingBase,applyBuildingLOD} from './assets/building-lod.js';import {buildingVectorTile} from './backend/building-vector-tile.js';import {worldTile} from './assets/world-stream.js';import {ownershipIndex} from './ownership-index.js';import {territoryOverview} from './backend/territory-overview.js';import {plantationPage,selectCartelTab} from './assets/cartel-ui.js';
const game=()=>new Engine([{id:'house',center:[35,32]}],{nearest:point=>({point})});
test('exactly five retired AI slots release their land, preserve humans and never respawn',()=>{
 const g=game(),human=g.join('real','Human');for(let n=0;n<10;n++){const p=g.join('ai-player-'+n,'Bot');p.ai=true;g.state.owned['bot-house-'+n]={owner:p.id,stars:1,cash:0};}g.state.owned.human={owner:human.id,stars:1,cash:10};
 const ai=new AIPlayers(g);assert.equal(ai.ids.length,5);assert.equal(config({}).aiCount,5);assert.equal(Object.values(g.state.players).filter(p=>p.ai&&!p.deleted).length,5);
 for(const id of retiredAIIds){assert.equal(g.state.players[id].deleted,true);assert.equal(g.state.players[id].aiRetired,true);assert.equal(Object.values(g.state.owned).some(o=>o.owner===id),false);}
 assert.equal(g.state.owned.human.cash,10);assert.deepEqual(retireLegacyAI(g),[]);const restored=new Engine(g.points,g.router,JSON.parse(JSON.stringify(g.state)));const retried=new AIPlayers(restored,{count:10});assert.equal(retried.ids.length,5);
});
function expression(e,p,z){if(!Array.isArray(e))return e;const [op,...args]=e,val=x=>expression(x,p,z);if(op==='get')return p[args[0]];if(op==='zoom')return z;if(op==='to-number')return Number.isFinite(Number(val(args[0])))?Number(val(args[0])):val(args[1]);if(op==='min')return Math.min(...args.map(val));if(op==='max')return Math.max(...args.map(val));if(op==='*')return val(args[0])*val(args[1]);if(op==='+')return val(args[0])+val(args[1]);if(op==='/')return val(args[0])/val(args[1]);if(op==='interpolate'){const stops=args.slice(2);if(z<=stops[0])return val(stops[1]);for(let i=2;i<stops.length;i+=2)if(z<stops[i]){const t=(z-stops[i-2])/(stops[i]-stops[i-2]);return val(stops[i-1])*(1-t)+val(stops[i+1])*t;}return val(stops.at(-1));}throw Error(op);}
test('building height/base stays ordered without coplanar hard caps across all zooms',()=>{
 for(const z of [13.5,14,14.75,15.5,16.5,17.5,19]){let last=0;for(const h of [.5,1,2,3,4,8,18,40,120,400]){const height=expression(buildingHeight(),{h},z);assert.ok(height>last,`${z}/${h}`);last=height;for(const min_height of [0,h/2,h]){const base=expression(buildingBase(),{h,min_height},z);assert.ok(base>=0&&base<=height);if(min_height<h)assert.ok(base<height);}}}
 const native=expression(buildingBase('render_min_height','render_height'),{render_min_height:3,render_height:8},18);assert.equal(native,3);
});
test('MVT preserves raised floors and stable house IDs at parent zooms',()=>{
 const pos=[37.62,55.76],geometry={type:'Polygon',coordinates:[[[37.619,55.759],[37.621,55.759],[37.621,55.761],[37.619,55.761],[37.619,55.759]]]};
 for(const z of [12,13,14]){const [x,y]=worldTile(pos,z),body=buildingVectorTile([{properties:{id:'ru-house',h:8,min_height:3},geometry}],z,x,y),p=new VectorTile(new Pbf(new Uint8Array(body))).layers.buildings.feature(0).properties;assert.deepEqual(p,{id:'ru-house',h:8,min_height:3});}
});
test('pending native tiles cannot render a second overlapping local extrusion layer',()=>{
 const layout=new Map(),paint=new Map(),map={__usBuildingTiles:true,__nativeBuildingTiles:false,getLayer:()=>true,setLayoutProperty:(id,key,v)=>layout.set(id,v),setPaintProperty:(id,key,v)=>paint.set(id+key,v)};applyBuildingLOD(map,true);assert.equal(layout.get('houses'),'none');assert.equal(paint.get('world-housesfill-extrusion-opacity'),0);
});
test('Moscow and US territories survive unloaded point geometry with original footprints',()=>{
 for(const [country,center]of [['RU',[37.62,55.76]],['US',[-73.98,40.75]]]){const g=game(),p=g.join('owner','Owner'),[x,y]=center,q={id:'saved-'+country,country,center,bounds:[x-.001,y-.001,x+.001,y+.001],geometry:{type:'Polygon',coordinates:[[[x-.001,y-.001],[x+.001,y-.001],[x,y+.001],[x-.001,y-.001]]]}};g.state.owned[q.id]={owner:p.id,stars:1,cash:0,mapPoint:q};g.indexOwnership=true;const index=ownershipIndex(g);assert.equal(index.rows.get(q.id).footprint,q.geometry);const view=territoryOverview(g,[x-.01,y-.01,x+.01,y+.01],p.id,15),data=index.territory.outlineData(view.outline.range,p.id);assert.equal(data.shapes.reduce((n,s)=>n+s.count,0),1);assert.ok(data.shapes[0].ring.length>=6);}
});
test('individual plantation view contains one site and live ownership, not the world list',()=>{
 const g=game(),p=g.join('test','QA'),s=g.snapshot(p.id),site=s.plantations[0];selectCartelTab('plantations',site.id);let html=plantationPage(s);assert.equal((html.match(/data-plantation-card=/g)||[]).length,1);assert.ok(html.includes(site.name));assert.ok(!html.includes('data-plantation-explanation'));site.owner='rival';site.ownerName='New Owner';html=plantationPage(s);assert.ok(html.includes('New Owner'));assert.ok(html.includes('allPlantations'));
});
test('Moscow arena display correction preserves every capture point and footprint',async()=>{
 const data=JSON.parse(await fs.readFile('assets/contested/moscow.json'));assert.equal(data.points.length,1000);assert.equal(new Set(data.points.map(p=>p.id)).size,1000);const points=new Map(data.points.map(p=>[p.id,p]));for(const f of data.buildings)assert.deepEqual(f.geometry,points.get(f.properties.id).geometry);assert.ok(data.buildings.some(f=>f.properties.min_height>0));
});
