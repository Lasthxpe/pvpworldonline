import {outerTerritoryBorders} from './territory-presentation.js';
const views=new WeakMap();
export function applyOutlineCollection(source,data,previous){
 const next=new Map(data.features.map(f=>[f.id,f]));if(!previous||typeof source.updateData!=='function'){source.setData(data);return next;}
 const remove=[...previous.keys()].filter(id=>!next.has(id)),add=[],update=[];
 for(const [id,f]of next){const old=previous.get(id);if(!old){add.push(f);continue;}const geometry=old.properties.shapeRevision!==f.properties.shapeRevision,properties=Object.entries(f.properties).filter(([key,value])=>old.properties[key]!==value).map(([key,value])=>({key,value}));if(geometry||properties.length)update.push({id,...(geometry?{newGeometry:f.geometry}:{}),...(properties.length?{addOrUpdateProperties:properties}:{})});}
 if(remove.length||add.length||update.length)source.updateData({remove,add,update});return next;
}
export function updateOutlineView(map,outline,players,self){
 let state=views.get(map);
 if(state?.running){const a=state.request.outline.range,b=outline.range,area=r=>(r[2]-r[0]+1)*(r[3]-r[1]+1);if(area(a)>area(b)*4){const features=state.features,borders=state.borders;state.dispose();updateOutlineView(map,outline,players,self);views.get(map).features=features;views.get(map).borders=borders;return;}}
 if(!state){
  // Geometry fetch/union stays off the UI thread; no extra main-thread polling.
  const worker=new Worker(new URL('./territory-outline-worker.js',import.meta.url),{type:'module'});state={worker,sequence:0,running:false,applied:'',wanted:null,closed:false,timer:null,at:0};views.set(map,state);
  const pump=()=>{if(state.closed||state.running||!state.wanted||state.wanted.signature===state.applied)return;const now=performance.now(),wait=Math.max(400-(now-state.at),(state.retryAt||0)-now);if(wait>0){clearTimeout(state.timer);state.timer=setTimeout(pump,wait);return;}state.running=true;state.at=now;const request=state.request=state.wanted,known=Object.fromEntries([...(state.features||[])].map(([id,f])=>[id,f.properties.shapeRevision]));worker.postMessage({id:++state.sequence,...request,known});};state.pump=pump;
  worker.onmessage=({data})=>{state.running=false;if(state.closed)return;
   if(data.error){state.retryAt=performance.now()+2000;state.timer=setTimeout(pump,2000);return;}state.retryAt=0;
   if(state.request.outline.view===state.wanted.outline.view){data.fill.features=data.fill.features.map(f=>f.geometry?f:{...f,geometry:state.features.get(f.id).geometry});state.features=applyOutlineCollection(map.getSource('territory-overview'),data.fill,state.features);if(map.__territoryMobile&&map.getSource('territory-overview-border'))state.borders=applyOutlineCollection(map.getSource('territory-overview-border'),outerTerritoryBorders(data.fill),state.borders);state.applied=state.request.signature;map.__territoryOutline={key:data.key,view:data.view,shapes:data.shapes,features:data.fill.features.length};}
   pump();
  };
  state.dispose=()=>{state.closed=true;clearTimeout(state.timer);worker.terminate();map.off?.('remove',state.dispose);if(views.get(map)===state)views.delete(map);};worker.onerror=state.dispose;
  map.on('remove',state.dispose);
 }
 map.__authoritativeTerritory=true;
 // Do not overlay a differently oriented, building-LOD-dependent hex grid.
 for(const id of ['territory-fill','territory-boundary','territory-boundary-glow'])if(map.getLayer(id))map.setLayoutProperty(id,'visibility','none');
 const signature=outline.key+'|'+self+'|'+players.map(p=>p.id+':'+p.color).sort().join(',');state.wanted={outline,players:players.map(p=>({id:p.id,color:p.color})),self,signature};state.pump();
}
