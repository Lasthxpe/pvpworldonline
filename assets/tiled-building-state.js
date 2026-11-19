import {territoryColor} from './map-presentation.js';
const definitions=[{source:'country-buildings',sourceLayer:'buildings',layers:['country-houses','country-house-footprints']},{source:'us-buildings',sourceLayer:'buildings',layers:['us-houses','us-house-footprints']}];
export function setBuildingFeatureState(map,id,value){map.setFeatureState({source:'buildings',id},value);for(const d of definitions)if(map.getSource(d.source)&&(map.__tiledBuildingPaint?.has(String(id),d.source)||value.captureColor===null&&map.__tiledBuildingPaint?.hasCapture(String(id),d.source))){map.setFeatureState({source:d.source,sourceLayer:d.sourceLayer,id:String(id)},value);if(Object.hasOwn(value,'captureColor'))map.__tiledBuildingPaint?.trackCapture(String(id),d.source,value.captureColor!==null);}}
// Same authoritative IDs across zoom levels; rebuild GPU state after tile loads.
export function installTiledBuildingOwnership(map,getState){
 const records=definitions.map(d=>({...d,visible:new Set(),colors:new Map(),captures:new Set(),dirty:true,needsIdle:true,needsRender:true,previous:null,palette:''}));let timer,closed=false;
 const update=()=>{if(closed)return;const state=getState();if(!state)return;const palette=JSON.stringify(state.players.map(p=>[p.id,p.color])),owners=new Map(state.players.map(p=>[p.id,territoryColor(p.color)]));
  for(const r of records){if(!map.getSource(r.source))continue;const refreshed=r.dirty;if(refreshed){r.dirty=false;const layers=r.layers.filter(id=>map.getLayer(id)),next=new Set(map.queryRenderedFeatures({layers}).filter(f=>f.properties.id!==undefined).map(f=>String(f.properties.id)));r.visible=next;r.previous=null;}
   if(r.previous===state.owned&&r.palette===palette)continue;r.previous=state.owned;r.palette=palette;// Keep a bounded ownership paint cache across zoom/tile handoffs. A transient
   // empty rendered-feature query must not turn a still-cached parent tile grey.
   for(const [id,old]of r.colors){const color=owners.get(state.owned[id]?.owner)||null;if(color!==old){map.setFeatureState({source:r.source,sourceLayer:r.sourceLayer,id},{color});if(color)r.colors.set(id,color);else r.colors.delete(id);}}
   for(const id of r.visible){const color=owners.get(state.owned[id]?.owner)||null;if(refreshed&&color||(r.colors.get(id)||null)!==color)map.setFeatureState({source:r.source,sourceLayer:r.sourceLayer,id},{color});if(color)r.colors.set(id,color);}
   if(r.colors.size>16000)for(const id of r.colors.keys()){if(r.visible.has(id))continue;map.removeFeatureState({source:r.source,sourceLayer:r.sourceLayer,id},'color');r.colors.delete(id);if(r.colors.size<=16000)break;}
  }
 };
 const schedule=source=>{for(const r of records)if(!source||r.source===source){r.dirty=true;r.needsIdle=true;r.needsRender=true;}if(!timer)timer=setTimeout(()=>{timer=null;update();},120);};
 map.on('render',()=>{let pending=false;for(const r of records)if(r.needsRender){r.needsRender=false;r.dirty=true;pending=true;}if(pending)update();});
 map.on('idle',()=>{let pending=false;for(const r of records)if(r.needsIdle){r.needsIdle=false;r.dirty=true;pending=true;}if(pending)update();});
 map.on('sourcedata',e=>{if(definitions.some(d=>d.source===e.sourceId)&&e.sourceDataType==='content')schedule(e.sourceId);});map.on('moveend',()=>schedule());map.on('remove',()=>{closed=true;clearTimeout(timer);for(const r of records){r.visible.clear();r.colors.clear();r.captures.clear();}});
 map.__tiledBuildingPaint={update,hasCapture:(id,source)=>records.some(r=>r.source===source&&r.captures.has(id)),trackCapture:(id,source,active)=>{const r=records.find(r=>r.source===source);if(r){if(active)r.captures.add(id);else r.captures.delete(id);}},count:source=>records.find(r=>r.source===source)?.visible.size||0,has:(id,source)=>records.some(r=>(!source||source===r.source)&&r.visible.has(id)),get size(){return records.reduce((n,r)=>n+r.visible.size,0);},get colored(){return records.reduce((n,r)=>n+r.colors.size,0);}};return map.__tiledBuildingPaint;
}
