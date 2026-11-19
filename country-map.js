import {contestedZoneAt,contestedZones} from './assets/contested-world.js';
import {ByteLRU,inStreamedRegion as inUSABox,worldTile} from './assets/world-stream.js';
import {selectMapDetail,sliceMapDetail} from './assets/map-detail-selection.js';
import {createBuildingOutlines} from './visuals.js';
import {streetlightPoints} from './world-view.js';
import {DETAIL_ZOOM,OUTLINE_ZOOM,viewportBounds,applyBuildingLOD} from './assets/building-lod.js';

// Requests belong to map areas, not animation frames. Camera following must never
// abort a request for an area that is still visible.
export function installCountryMap(map,getState,onLoaded){
 const mobile=matchMedia('(pointer: coarse)').matches,cache=new ByteLRU((mobile?12:24)*1024*1024,48),controllers=new Map(),fulfilled=new Map(),coverage=new Map();
 let manifest=new Set(),wanted=new Map(),timer,paintTimer,removed=false,active=0,failures=0,serial=0,lastView='',painted=null,selectedBounds=null,lastLOD=null,working={buildings:[],roads:[],land:[]};
 const fc=features=>({type:'FeatureCollection',features});
 map.addSource('district-land',{type:'geojson',data:fc([]),attribution:'© OpenStreetMap contributors · ODbL'});
 map.addLayer({id:'district-land',type:'fill',source:'district-land',paint:{'fill-color':['match',['get','class'],'water','#b3c9cf','wood','#c5d2bc','forest','#c5d2bc','park','#ccd9bf','#dce2d1'],'fill-opacity':.8}},'roads-border');
 // Ownership stays above streamed terrain and below roads and houses.
 for(const id of ['empire-overview-fill','empire-overview-glow','empire-overview-edge','territory-fill','territory-boundary-glow','territory-boundary'])if(map.getLayer(id))map.moveLayer(id,'roads-border');
 const debug={get cacheBytes(){return cache.bytes;},get cacheLimit(){return cache.maxBytes;},get cachedChunks(){return cache.size;},get requests(){return active;},get failures(){return failures;},visibleBuildings:0,visibleRoads:0,generation:0,detailReady:false,detailReason:'loading',plannedAreas:0};map.__worldStreaming=debug;
 const contains=(a,b)=>a&&a[0]<=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]>=b[3];
 const view=padding=>viewportBounds(map,padding);
 function targets(){const keys=new Map(),c=map.getCenter(),pos=[c.lng,c.lat],b=view(.04);debug.detailReason='loading';
  if(map.getZoom()<DETAIL_ZOOM){debug.detailReason='zoom';return keys;}
  if(inUSABox(pos)&&!contestedZoneAt(pos)){const lo=worldTile([b[0],b[3]]),hi=worldTile([b[2],b[1]]),primary=worldTile(pos).join(','),tiles=[];if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)>(mobile?16:32)){debug.detailReason='viewport';return keys;}for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)tiles.push([x,y]);const [cx,cy]=worldTile(pos);tiles.sort((a,b)=>(a.join(',')===primary?-1:b.join(',')===primary?1:Math.hypot(a[0]-cx,a[1]-cy)-Math.hypot(b[0]-cx,b[1]-cy)));for(const [x,y]of tiles)keys.set('us:'+x+','+y,'/api/world/tile?x='+x+'&y='+y);}
  else {if((Math.floor(b[2]*50)-Math.floor(b[0]*50)+1)*(Math.floor(b[3]*50)-Math.floor(b[1]*50)+1)>4096){debug.detailReason='viewport';return keys;}const chunks=[],primary=Math.floor(c.lng*50)+','+Math.floor(c.lat*50);for(let x=Math.floor(b[0]*50);x<=Math.floor(b[2]*50);x++)for(let y=Math.floor(b[1]*50);y<=Math.floor(b[3]*50);y++)if(manifest.has(x+','+y))chunks.push([x,y]);chunks.sort((a,b)=>a.join(',')===primary?-1:b.join(',')===primary?1:Math.hypot((a[0]+.5)/50-c.lng,(a[1]+.5)/50-c.lat)-Math.hypot((b[0]+.5)/50-c.lng,(b[1]+.5)/50-c.lat));if(chunks.length>(mobile?16:32)){debug.detailReason='viewport';return keys;}for(const [x,y]of chunks)keys.set('il:'+x+','+y,'/assets/country/'+x+','+y+'.json');}
  for(const district of contestedZones)if(district.bounds[0]<=b[2]&&district.bounds[2]>=b[0]&&district.bounds[1]<=b[3]&&district.bounds[3]>=b[1])keys.set('district:'+district.id,district.dataUrl);
  return keys;
 }
 function select(extra=[]){const c=map.getCenter(),data=[working,...extra];for(const key of wanted.keys()){const hit=cache.get(key);if(hit)data.push(hit);}selectedBounds=view(.04);working=selectMapDetail(data,selectedBounds,[c.lng,c.lat]);refreshLOD();}
 function refreshLOD(){
  // US base tiles contain the full building layer. Local country data is
  // richer than those tiles: retain its spatially distributed, bounded LOD
  // rather than replacing a dense Israeli city with an empty tiled layer.
  const c=map.getCenter();map.__countryBuildingTiles=!!map.getSource?.('country-buildings')&&c.lng>=34.15&&c.lng<=35.95&&c.lat>=29.4&&c.lat<=33.5&&!contestedZoneAt([c.lng,c.lat]);const tiledBuildings=inUSABox([c.lng,c.lat])&&!contestedZoneAt([c.lng,c.lat]);map.__usBuildingTiles=!!map.getSource?.('us-buildings')&&inUSABox([c.lng,c.lat]);map.__nativeBuildingTiles=map.__countryBuildingTiles||map.__usBuildingTiles&&!!map.isSourceLoaded?.('us-buildings')&&(!map.__tiledBuildingPaint?.count||map.__tiledBuildingPaint.count('us-buildings')>0);
  const ready=wanted.size>0&&contains(selectedBounds,view())&&(!working.truncated||!tiledBuildings)&&[...wanted.keys()].every(key=>Boolean(cache.get(key))&&(!coverage.has(key)||contains(coverage.get(key),view(.04)))||!tiledBuildings&&contains(fulfilled.get(key)?.bounds,view(.04)));
  debug.detailReady=ready;debug.plannedAreas=wanted.size;
  if(wanted.size)debug.detailReason=working.truncated?'density':ready?'ready':'loading';
  const lodKey=ready+':'+map.__nativeBuildingTiles+':'+map.__usBuildingTiles;if(lastLOD!==lodKey){lastLOD=lodKey;applyBuildingLOD(map,ready);}
 }
 function paint(){paintTimer=null;if(removed)return;
  const same=(a,b)=>{if(a.length!==b.length)return false;const set=new Set(b);return a.every(f=>set.has(f));};
  const outlineReady=debug.detailReady&&map.getZoom()>OUTLINE_ZOOM;
  const geometryChanged=!painted||!['buildings','roads','land'].every(k=>same(painted[k],working[k]));
  if(!geometryChanged&&painted.detailReady===debug.detailReady&&painted.outlineReady===outlineReady&&painted.tiled===map.__nativeBuildingTiles)return;
  const modeChanged=painted?.tiled!==map.__nativeBuildingTiles;painted={...working,detailReady:debug.detailReady,outlineReady,tiled:map.__nativeBuildingTiles};

  if(geometryChanged){window.RMR_BUILDINGS=fc(working.buildings);map.getSource('district-land')?.setData(fc(working.land));if(!map.__nativeBuildingTiles||modeChanged)map.getSource('buildings')?.setData(map.__nativeBuildingTiles?fc([]):window.RMR_BUILDINGS);const roadData=fc(working.roads);map.getSource('real-roads')?.setData(roadData);map.getSource('streetlights')?.setData(streetlightPoints(roadData));}
  if(!geometryChanged&&modeChanged)map.getSource('buildings')?.setData(map.__nativeBuildingTiles?fc([]):window.RMR_BUILDINGS);
  if(map.getLayer('thick-building-outlines'))map.removeLayer('thick-building-outlines');if(outlineReady){createBuildingOutlines(map,window.RMR_BUILDINGS);if(map.getLayer('players-3d'))map.moveLayer('thick-building-outlines','players-3d');}debug.visibleBuildings=working.buildings.length;debug.visibleRoads=working.roads.length;onLoaded();
 }
 const schedulePaint=()=>{if(!paintTimer)paintTimer=setTimeout(paint,120);};
 async function load(key,url,control){
  try{const timeout=setTimeout(()=>{control.timedOut=true;control.abort();},45000);let data;
   try{const response=await fetch(url,{signal:control.signal});if(!response.ok)throw Error('Map area unavailable');const reader=response.body.getReader(),decoder=new TextDecoder(),parts=[];let bytes=0;for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>8*1024*1024){control.abort();throw Error('Map area too large');}parts.push(decoder.decode(value,{stream:true}));}parts.push(decoder.decode());if(control.signal.aborted)return;const text=parts.join('');const raw=JSON.parse(text),bounds=view(.25);
    // Keep only drawable geometry around this view, not the server's capture
    // records or an entire dense tile. Cached slices carry explicit coverage.
    data=sliceMapDetail(raw,bounds);
    coverage.delete(key);if(cache.set(key,data,JSON.stringify(data).length*3))coverage.set(key,bounds);
    else {const c=map.getCenter(),tight=view(.04),trimmed=selectMapDetail([data],tight,[c.lng,c.lat]);if(!trimmed.truncated&&cache.set(key,trimmed,JSON.stringify(trimmed).length*3))coverage.set(key,tight);}

   }finally{clearTimeout(timeout);}
   if(removed||control.signal.aborted||!wanted.has(key))return;fulfilled.set(key,{bounds:view(.04),zoom:map.getZoom()});select([data]);schedulePaint();
  }catch(e){if(e.name!=='AbortError'||control.timedOut){failures++;fulfilled.set(key,{retryAt:Date.now()+3000});}}
  finally{controllers.delete(key);active--;if(!removed)pump();}
 }
 function pump(){if(removed)return;const b=view();for(const [key,url]of wanted){if(active>=3)break;if(controllers.has(key)||(cache.get(key)&&(!coverage.has(key)||contains(coverage.get(key),view(.04)))))continue;const done=fulfilled.get(key);if((contains(done?.bounds,b)&&map.getZoom()<=done.zoom+.5)||(done?.retryAt||0)>Date.now())continue;const control=new AbortController();controllers.set(key,control);active++;void load(key,url,control);}}
 function update(){timer=null;if(removed||!getState()?.me)return;const next=targets(),c=map.getCenter(),signature=[...next.keys()].join(';')+'|'+c.lng.toFixed(4)+','+c.lat.toFixed(4)+'|'+map.getZoom().toFixed(2)+'|'+view().map(n=>n.toFixed(5)).join(',');
  wanted=next;for(const key of coverage.keys())if(!cache.get(key))coverage.delete(key);for(const [key,control]of controllers)if(!wanted.has(key))control.abort();for(const key of fulfilled.keys())if(!wanted.has(key))fulfilled.delete(key);
  if(signature!==lastView){lastView=signature;debug.generation=++serial;if(!wanted.size){/* Keep the last bounded flat footprints while base tiles arrive. */refreshLOD();schedulePaint();}else{select();schedulePaint();}}else {refreshLOD();schedulePaint();}
  pump();
 }
 const scheduleUpdate=()=>{if(!timer)timer=setTimeout(update,120);};
 refreshLOD();
 fetch('/assets/country/manifest.json').then(r=>{if(!r.ok)throw Error('Map manifest unavailable');return r.json();}).then(m=>{manifest=new Set(m.chunks);lastView='';update();}).catch(()=>update());
 map.on('idle',()=>{if(!removed){refreshLOD();schedulePaint();}});
 map.on('sourcedata',e=>{if(['us-buildings','country-buildings'].includes(e.sourceId)&&e.sourceDataType==='content'){refreshLOD();schedulePaint();}});
 map.on('move',scheduleUpdate);map.on('moveend',scheduleUpdate);const poll=setInterval(update,1800);
 map.on('remove',()=>{removed=true;for(const c of controllers.values())c.abort();controllers.clear();clearInterval(poll);clearTimeout(timer);clearTimeout(paintTimer);cache.clear();});
 return {update,debug};
}
