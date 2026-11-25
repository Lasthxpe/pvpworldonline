import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMapDetail,sliceMapDetail} from './assets/map-detail-selection.js';
import {installCountryMap} from './country-map.js';
import {viewportBounds,applyBuildingLOD,installBuildingFallback,EXTRUSION_ZOOM} from './assets/building-lod.js';

const house=(id,x,y)=>({type:'Feature',properties:{id,h:6},geometry:{type:'Polygon',coordinates:[[[x,y],[x+.00001,y],[x+.00001,y+.00001],[x,y+.00001],[x,y]]]}});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('tiled fallback adds no source/cache and stays 3D a full zoom level farther out',()=>{
 const layers=new Map([['building',{source:'existing-vector',sourceLayer:'building'}]]),map={getLayer:id=>layers.get(id),addLayer:l=>layers.set(l.id,l)};
 installBuildingFallback(map);installBuildingFallback(map);assert.equal(layers.size,2);const fallback=layers.get('world-houses');assert.equal(fallback.source,'existing-vector');assert.equal(fallback['source-layer'],'building');assert.equal(fallback.minzoom,EXTRUSION_ZOOM);assert.equal(fallback.paint['fill-extrusion-opacity'].at(-2),15.5);
});
test('dense local country geometry retains bounded 3D when the base tiles have sparse buildings',async()=>{
 const original={fetch:globalThis.fetch,window:globalThis.window,matchMedia:globalThis.matchMedia},handlers=new Map(),sources=new Map(),layers=new Map();
 const map={getZoom:()=>15.5,getCenter:()=>({lng:35.0005,lat:32.0005}),getBounds:()=>({getWest:()=>35,getEast:()=>35.001,getSouth:()=>32,getNorth:()=>32.001}),addSource:(id,o)=>sources.set(id,{setData(d){this.data=d;}}),getSource:id=>sources.get(id),addLayer:l=>layers.set(l.id,l),getLayer:id=>layers.get(id),moveLayer:()=>{},setPaintProperty:(id,k,v)=>{layers.get(id).paint??={};layers.get(id).paint[k]=v;},on:(id,fn)=>handlers.set(id,fn)};
 for(const id of ['houses','house-footprints','world-houses','building'])layers.set(id,{id});for(const id of ['buildings','real-roads','streetlights'])map.addSource(id,{});
 globalThis.window={};globalThis.matchMedia=()=>({matches:true});globalThis.fetch=async url=>new Response(JSON.stringify(url.includes('manifest')?{chunks:['1750,1600']}:{buildings:Array.from({length:7000},(_,i)=>house('dense-'+i,35.0001+i*.00000001,32.0001)),roads:[],land:[]}));
 try{const loader=installCountryMap(map,()=>({me:{}}),()=>{});await sleep(300);assert.equal(loader.debug.detailReady,true);assert.equal(loader.debug.detailReason,'density');assert.equal(loader.debug.visibleBuildings,6000);assert.ok(loader.debug.cacheBytes<=12*1024*1024);assert.equal(layers.get('world-houses').paint['fill-extrusion-opacity'],0);assert.ok(Array.isArray(layers.get('houses').paint['fill-extrusion-opacity']));}finally{handlers.get('remove')();Object.assign(globalThis,original);}
});
test('cached viewport slices keep intersecting footprints, discard offscreen geometry and omit server-only capture records',()=>{
 const crossing=house('crossing',34.999999,32),inside=house('inside',35.001,32),outside=house('outside',34,31);
 const slice=sliceMapDetail({buildings:[outside,crossing,inside],points:[{large:'server-only'}],banks:[{}]},[35,31.99,35.01,32.01]);
 assert.deepEqual(slice.buildings,[crossing,inside]);assert.deepEqual(Object.keys(slice),['buildings','roads','land']);assert.equal(slice.buildings[0],crossing);
});
test('the padded building view includes the whole wide, pitched viewport, without a centre radius clamp',()=>{
 const map={getBounds:()=>({getWest:()=>-74.2,getEast:()=>-73.8,getSouth:()=>40.5,getNorth:()=>41})};
 assert.deepEqual(viewportBounds(map),[-74.2,40.5,-73.8,41]);
 const b=viewportBounds(map,.04);assert.ok(b[0]<-74.2&&b[2]>-73.8&&b[1]<40.5&&b[3]>41);
});
test('dense geometry budgets distribute detail to every part of the viewport',()=>{
 const central=Array.from({length:7000},(_,i)=>house('dense-'+i,35+i*.00000001,32));
 const corners=[[34.991,31.991],[35.009,31.991],[34.991,32.009],[35.009,32.009]].map(([x,y],i)=>house('corner-'+i,x,y));
 const selected=selectMapDetail([{buildings:[...central,...corners]}],[34.99,31.99,35.01,32.01],[35,32]);
 for(const corner of corners)assert.ok(selected.buildings.includes(corner));
 assert.equal(selected.buildings.length,6000);assert.equal(selected.truncated,true);
});
test('incomplete detail uses full-viewport tiled 3D instead of a central island',()=>{
 const paint=new Map(),map={getLayer:()=>true,setPaintProperty:(id,key,value)=>paint.set(id+key,value)};
 applyBuildingLOD(map,false);assert.equal(paint.get('housesfill-extrusion-opacity'),0);assert.equal(paint.get('house-footprintsfill-opacity'),0);assert.equal(paint.get('world-housesfill-extrusion-opacity').at(-1),.87975);
 applyBuildingLOD(map,true);assert.equal(paint.get('world-housesfill-extrusion-opacity'),0);assert.equal(paint.get('housesfill-extrusion-opacity').at(-1),.87975);assert.deepEqual(paint.get('house-footprintsfill-opacity').at(-1),['case',['has','outline_only'],.2,0]);
});
test('a continent-sized viewport falls back to tiled footprints without requesting centre-only detail',async()=>{
 const original={fetch:globalThis.fetch,window:globalThis.window,matchMedia:globalThis.matchMedia};const handlers=new Map(),layers=new Map();let requests=0;
 const map={getZoom:()=>16,getCenter:()=>({lng:-74,lat:40.7}),getBounds:()=>({getWest:()=>-120,getEast:()=>-70,getSouth:()=>25,getNorth:()=>48}),addSource:()=>{},addLayer:l=>layers.set(l.id,l),getLayer:id=>layers.get(id),moveLayer:()=>{},on:(id,fn)=>handlers.set(id,fn)};
 globalThis.window={};globalThis.matchMedia=()=>({matches:false});globalThis.fetch=async url=>{if(!url.includes('manifest'))requests++;return new Response(JSON.stringify({chunks:[]}));};
 try{const loader=installCountryMap(map,()=>({me:{}}),()=>{});await sleep(20);loader.update();assert.equal(requests,0);assert.equal(loader.debug.detailReady,false);assert.equal(loader.debug.detailReason,'viewport');assert.equal(loader.debug.plannedAreas,0);}finally{handlers.get('remove')();Object.assign(globalThis,original);}
});
test('dense offscreen houses cannot exhaust the visible geometry budget; nearest visible houses take priority',()=>{
 const offscreen=Array.from({length:7000},(_,i)=>house('off-'+i,34+i*.00001,31));
 const onscreen=Array.from({length:6500},(_,i)=>house('visible-'+i,35.00001+i*.0000001,32.00001));
 const selected=selectMapDetail([{buildings:[...offscreen,...onscreen]}],[34.99,31.99,35.01,32.01],[35,32]);
 assert.equal(selected.buildings.length,6000);assert.equal(selected.buildings[0].properties.id,'visible-0');assert.equal(selected.buildings.at(-1).properties.id,'visible-5999');assert.ok(selected.buildingVertices<=90000);
});
test('moving the camera in the same area does not cancel its requests, and the primary houses render before a slow neighbour',async()=>{
 const original={fetch:globalThis.fetch,window:globalThis.window,matchMedia:globalThis.matchMedia,maplibregl:globalThis.maplibregl};
 let longitude=35.0005;
 const handlers=new Map(),sources=new Map(),layers=new Map(),aborted=[];
 const map={getZoom:()=>17,getCenter:()=>({lng:longitude,lat:32.0005}),getBounds:()=>({getWest:()=>longitude-.001,getEast:()=>longitude+.001,getSouth:()=>32.0001,getNorth:()=>32.0009}),addSource:(id,options)=>sources.set(id,{data:options.data,setData(data){this.data=data;}}),getSource:id=>sources.get(id),addLayer:layer=>layers.set(layer.id,layer),getLayer:id=>layers.get(id),removeLayer:id=>{layers.get(id)?.onRemove?.();layers.delete(id);},moveLayer:()=>{},on:(event,fn)=>{if(!handlers.has(event))handlers.set(event,[]);handlers.get(event).push(fn);}};
 const emit=event=>{for(const fn of handlers.get(event)||[])fn();};for(const id of ['buildings','real-roads','streetlights'])map.addSource(id,{});
 globalThis.window={};globalThis.matchMedia=()=>({matches:false});globalThis.maplibregl={MercatorCoordinate:{fromLngLat:p=>({x:p[0]||p.lng,y:p[1]||p.lat,meterInMercatorCoordinateUnits:()=>1})}};
 globalThis.fetch=async(url,{signal}={})=>{if(url.includes('manifest'))return new Response(JSON.stringify({chunks:['1750,1600','1749,1600','1751,1600']}));const primary=url.includes('/1750,1600.'),remote=url.includes('/1751,1600.');return new Promise((resolve,reject)=>{const timer=setTimeout(()=>resolve(new Response(JSON.stringify({buildings:[house(remote?'remote':primary?'near':'neighbour',remote?35.0205:primary?35.0005:34.9998,32.0005)],roads:[],land:[]}))),remote?50:primary?100:2000);signal?.addEventListener('abort',()=>{clearTimeout(timer);aborted.push(url);reject(new DOMException('Aborted','AbortError'));},{once:true});});};
 try{installCountryMap(map,()=>({me:{pos:[35.0005,32.0005]}}),()=>{});for(let i=0;i<12;i++){emit('movestart');emit('move');emit('moveend');await sleep(25);}assert.ok(sources.get('buildings').data.features.some(f=>f.properties.id==='near'));assert.equal(sources.get('buildings').data.features.some(f=>f.properties.id==='neighbour'),false);assert.equal(aborted.length,0);assert.equal(map.__worldStreaming.requests,1);assert.equal(map.__worldStreaming.detailReady,false);assert.ok(map.__worldStreaming.cacheBytes<=map.__worldStreaming.cacheLimit);longitude=35.0205;emit('move');emit('moveend');await sleep(400);assert.ok(aborted.some(url=>url.includes('/1749,1600.')));assert.ok(sources.get('buildings').data.features.some(f=>f.properties.id==='remote'));assert.equal(sources.get('buildings').data.features.some(f=>f.properties.id==='near'),false);assert.equal(map.__worldStreaming.detailReady,true);
 }finally{emit('remove');await sleep(5);Object.assign(globalThis,original);}
});
