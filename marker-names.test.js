import test from 'node:test';import assert from 'node:assert/strict';import {installPlayerMarkers,playerMarkerData} from './assets/player-markers.js';
test('roaming labels reuse one source, declutter, stay hidden at continent scale, and update on rename',async()=>{
 const sources=new Map(),layers=new Map(),p={id:'other',name:'суслик',color:'#336699',online:true,pos:[35,32]},s={me:{id:'me'},players:[p]},opened=[];
 const map={addSource:(id,o)=>sources.set(id,{data:o.data,setData(d){this.data=d;}}),getSource:id=>sources.get(id),addLayer:l=>layers.set(l.id,l),on:()=>{},getCanvas:()=>({style:{}}),project:()=>({x:30,y:40}),queryRenderedFeatures:(point,{layers})=>{assert.ok(layers.includes('player-location-names'));return [playerMarkerData([p],'me').features[0]];}};
 const control=installPlayerMarkers(map,{getState:()=>s,getMotion:()=>[],onOpen:id=>opened.push(id)});assert.equal(sources.size,1);const label=layers.get('player-location-names');assert.equal(label.minzoom,13);assert.equal(label.layout['text-allow-overlap'],false);assert.equal(sources.get('player-locations').data.features[0].properties.name,'суслик');
 p.name='Новое имя';await new Promise(r=>setTimeout(r,110));control.update();assert.equal(sources.get('player-locations').data.features[0].properties.name,'Новое имя');assert.equal(control.pick({x:75,y:25}),true);assert.deepEqual(opened,['other']);
});
