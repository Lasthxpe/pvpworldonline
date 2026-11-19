import {setBuildingFeatureState} from './assets/tiled-building-state.js';
import {territoryColor} from './assets/map-presentation.js';
import {makeMotion,sampleMotion,motionProgressAtPosition} from './movement.js';
import {advanceRoute,distance,metreScale} from './navigation.js';
import {resolveTheme} from './assets/theme-preference.js';
// Clip the old road route at the observed next position. Network timing controls
// playback; the authoritative endpoints control distance, never advertised speed.
export function observedPath(a,b){
 const direct={points:[[...b.pos]],length:distance(a.pos,b.pos)};
 if(!a.moving||!a.route?.length||direct.length<.001)return direct;
 let from=a.pos,prefix=[],best=null,bestError=Infinity;
 for(const to of a.route){
  const [sx,sy]=metreScale(from),dx=(to[0]-from[0])*sx,dy=(to[1]-from[1])*sy,length2=dx*dx+dy*dy;
  if(length2<1e-8){from=to;continue;}
  const t=Math.max(0,Math.min(1,(((b.pos[0]-from[0])*sx)*dx+((b.pos[1]-from[1])*sy)*dy)/length2));
  const projected=[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t],error=distance(projected,b.pos);
  if(error<bestError-.001){bestError=error;best=[...prefix,[...b.pos]];}
  if(error<.01)break;
  prefix.push([...to]);from=to;
 }
 if(!best||bestError>2)return direct; // A new destination can replace the old route.
 let length=0;from=a.pos;for(const to of best){length+=distance(from,to);from=to;}
 return {points:best,length};
}
// A reroute may arrive after the visible player has passed its first road segment.
// Trim only a nearby prefix on the same road; never drive backwards to an old packet origin.
export function routeFromVisible(origin,motion){
 const points=motion.points,prefixLimit=Math.max(50,Math.min(1000,(motion.speed||0)*8));let best=null,traveled=0;
 for(let i=1;i<points.length&&traveled<=prefixLimit;i++){const [sx,sy]=metreScale(points[i-1]),a=points[i-1],b=points[i],dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*sy,len=Math.hypot(dx,dy);if(!len)continue;
  const t=Math.max(0,Math.min(1,(((origin[0]-a[0])*sx)*dx+((origin[1]-a[1])*sy)*dy)/(len*len))),q=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],error=distance(origin,q);
  if(error<.5&&(!best||error<best.error-.001))best={i,error,q};traveled+=len;
 }
 return best?[best.q,...points.slice(best.i)]:points.slice(1);
}
export class MotionBuffer{
 constructor({delay=350}={}){this.rows=new Map();this.plans=new Map();this.last=null;this.delay=delay;this.stops=new Map();this.moves=new Map();}
 beginMove(id,requestId){this.interruptMove(id);this.moves.set(id,{requestId});}
 previewMove(id,requestId,preview,players,now,simulationTime){
  const entry=this.moves.get(id);if(!entry||entry.requestId!==requestId||entry.motion||preview.id!==id)return false;
  const shown=this.sample(players,now,simulationTime).find(p=>p.id===id);if(!shown||!preview.motion?.total)return false;
  if(preview.motion.revision<(shown.motion?.revision||0))return false;
  entry.motion=makeMotion(shown.pos,routeFromVisible(shown.pos,preview.motion),preview.motion.speed,shown.motion?.revision||0,now);entry.at=now;return true;
 }
 interruptMove(id){const entry=this.moves.get(id);if(!entry)return false;if(entry.motion)this.plans.set(id,{motion:entry.motion,at:entry.at,time:entry.at});this.moves.delete(id);this.last=null;return true;}
 finishMove(id,requestId){if(this.moves.get(id)?.requestId===requestId)this.interruptMove(id);}
 cancelMove(id,requestId){if(requestId&&this.moves.get(id)?.requestId!==requestId)return;this.moves.delete(id);this.plans.delete(id);this.rows.delete(id);this.last=null;}
 hasStop(id){return this.stops.has(id);}
 beginStop(id,players,now,simulationTime,requestId){const p=players.find(p=>p.id===id),shown=this.sample(players,now,simulationTime).find(p=>p.id===id);if(!p||!shown)return {};const near=p.motion?Math.max(0,((simulationTime||p.motion.startedAt)-p.motion.startedAt)*p.motion.speed/1000):0,cursor=p.motion&&motionProgressAtPosition(p.motion,shown.pos,near);this.stops.set(id,{requestId,p:{...shown,pos:[...shown.pos],moving:false},revision:p.motion?.revision||0,pending:true});return {motionRevision:p.motion?.revision,progress:cursor?.error<1?cursor.progress:undefined};}
 finishStop(id,requestId,p,now){const held=this.stops.get(id);if(!held||held.requestId!==requestId)return;if(p.motion?.total||p.route?.length){this.stops.delete(id);return;}held.pending=false;held.revision=p.motion?.revision||held.revision;held.p={...p,pos:distance(held.p.pos,p.pos)<.5?held.p.pos:[...p.pos],moving:false};this.plans.delete(id);this.rows.delete(id);this.last=null;}
 cancelStop(id){this.stops.delete(id);this.last=null;}
 sample(players,now,simulationTime){
  if(players!==this.last){
   this.last=players;const live=new Set(players.map(p=>p.id));
   for(const p of players){
    if(this.moves.get(p.id)?.motion)continue;
    const held=this.stops.get(p.id);if(held){if(!held.pending&&p.motion?.revision>held.revision)this.stops.delete(p.id);else continue;}
    if(p.motion){
     const plan=this.plans.get(p.id),history=this.rows.get(p.id);if(plan&&p.motion.revision<plan.motion.revision)continue;
     if(p.motion.revision!==plan?.motion.revision){
      // Hydrate an existing trip at its current position on connection. Subsequent
      // routes must begin at the visible model, even if their packet arrives after
      // the server has finished a short trip. Never fast-forward a new command.
      const origin=p.motion.teleport?null:plan?sampleMotion(plan.motion,plan.time+Math.max(0,now-plan.at)).pos:history?.at(-1)?.p.pos;
      const playback=!p.motion.total?p.motion:origin?makeMotion(origin,routeFromVisible(origin,p.motion),p.motion.speed,p.motion.revision,now):p.motion;
      this.plans.set(p.id,{motion:playback,at:now,time:origin?now:(Number.isFinite(simulationTime)?simulationTime:p.motion.startedAt)});
     }
     this.rows.delete(p.id);continue;
    }
    this.plans.delete(p.id);const history=this.rows.get(p.id)||[],previous=history.at(-1);history.push({at:now,p,path:previous?observedPath(previous.p,p):null});while(history.length>12)history.shift();this.rows.set(p.id,history);
   }
   for(const id of this.rows.keys())if(!live.has(id))this.rows.delete(id);
   for(const id of this.plans.keys())if(!live.has(id))this.plans.delete(id);for(const id of this.stops.keys())if(!live.has(id))this.stops.delete(id);
  }
  const target=now-this.delay;
  return players.map(p=>{
   const held=this.stops.get(p.id);if(held)return {...p,pos:[...held.p.pos],heading:held.p.heading,moving:false,route:[]};
   const preview=this.moves.get(p.id);if(preview?.motion){const moved=sampleMotion(preview.motion,now);return {...p,pos:moved.pos,heading:moved.heading??p.heading,moving:!moved.done,route:moved.done?[]:preview.motion.points.slice(moved.nextIndex)};}
   const plan=this.plans.get(p.id);
   if(plan){const moved=sampleMotion(plan.motion,plan.time+Math.max(0,now-plan.at));return {...p,pos:moved.pos,heading:moved.heading??p.heading,moving:!moved.done,route:moved.done?[]:plan.motion.points.slice(moved.nextIndex)};}
   const rows=this.rows.get(p.id),after=rows.findIndex(r=>r.at>=target);
   if(after===0)return {...rows[0].p,pos:[...rows[0].p.pos]};
   // During a connection gap, hold the newest confirmed position. Predicting past
   // it is what caused a repeated backwards correction at the next packet.
   if(after<0){const latest=rows.at(-1).p;return {...latest,pos:[...latest.pos]};}
   const a=rows[after-1],b=rows[after],t=Math.max(0,Math.min(1,(target-a.at)/Math.max(1,b.at-a.at))),angle=Math.atan2(Math.sin(b.p.heading-a.p.heading),Math.cos(b.p.heading-a.p.heading));
   const path=b.path||observedPath(a.p,b.p),advanced=advanceRoute(a.p.pos,path.points.map(q=>[...q]),path.length*t);
   return {...(t<1?a.p:b.p),pos:t>=1?[...b.p.pos]:advanced.pos,heading:advanced.heading??(a.p.heading+angle*t),moving:path.length>.001&&(a.p.moving||b.p.moving)};
  });
 }
}
// Presentation clocks advance every frame; only the server may finish a capture.
export class CaptureClock{
 constructor(){this.rows=new Map();}
 sample(job,now,packet){
  const key=String(job.id)+':'+job.started;let row=this.rows.get(key);
  if(!row){row={packet,at:now,elapsed:job.elapsed,shown:Math.max(0,job.elapsed)};this.rows.set(key,row);}
  // Keep one local clock per capture. Re-anchoring every packet freezes bars
  // whenever an authoritative update is slightly behind the visual prediction.
  const dt=Math.max(0,(now-(row.lastAt??row.at))/1000);row.lastAt=now;
  row.shown+=dt;
  if(row.packet!==packet){row.packet=packet;row.elapsed=job.elapsed;}
  // Catch up to a genuinely newer server anchor without a visible step.
  if(row.elapsed>row.shown)row.shown+=Math.min(row.elapsed-row.shown,dt*.5);
  return Math.min(.999,Math.max(0,row.shown/job.duration));
 }
 retain(jobs){const live=new Set(jobs.map(j=>String(j.id)+':'+j.started));for(const key of this.rows.keys())if(!live.has(key))this.rows.delete(key);}
}
export function blendColor(from,to,t){const rgb=c=>{if(/^#[0-9a-f]{6}$/i.test(c))return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16));const m=/hsl\(([\d.]+),([\d.]+)%,([\d.]+)%\)/.exec(c);if(m){const h=+m[1]/60,s=+m[2]/100,l=+m[3]/100,a=s*Math.min(l,1-l);return [0,8,4].map(n=>{const k=(n+h*2)%12;return 255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))})}return [128,128,128]};const a=rgb(from),b=rgb(to);return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*Math.max(0,Math.min(1,t))).toString(16).padStart(2,'0')).join('')}

export function streetlightPoints(roads){
 const features=[],seen=new Set();
 for(const road of roads.features||[]){const props=road.properties||{};if(props.brunnel==='tunnel'||Number(props.layer)<0||['path','track','rail','railway','ferry'].includes(props.class))continue;
 const lines=road.geometry.type==='LineString'?[road.geometry.coordinates]:road.geometry.type==='MultiLineString'?road.geometry.coordinates:[];
 for(const line of lines){let remaining=15;for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],mx=111320*Math.cos((a[1]+b[1])/2*Math.PI/180),dx=(b[0]-a[0])*mx,dy=(b[1]-a[1])*111320,len=Math.hypot(dx,dy);if(!len)continue;let d=remaining;for(;d<len;d+=38){const x=a[0]+(b[0]-a[0])*d/len-dy/len*4/mx,y=a[1]+(b[1]-a[1])*d/len+dx/len*4/111320,key=Math.round(x*mx/12)+':'+Math.round(y*111320/12);if(seen.has(key))continue;seen.add(key);features.push({type:'Feature',geometry:{type:'Point',coordinates:[x,y]},properties:{}});if(features.length>=6000)return {type:'FeatureCollection',features};}remaining=d-len;}}
 }return {type:'FeatureCollection',features};
}
function installStreetlights(map){
 fetch('/roads.json').then(r=>{if(!r.ok)throw Error('Road lighting data unavailable');return r.json()}).then(roads=>{
 map.addSource('streetlights',{type:'geojson',data:streetlightPoints(roads)});
 for(const [id,color,radius,opacity,blur]of [['streetlight-glow','#ffc66e',9,.25,1],['streetlight-halo','#ffdc90',3,.65,.5],['streetlight-core','#fff2cc',1.15,.95,.1]])map.addLayer({id,type:'circle',source:'streetlights',minzoom:13,layout:{visibility:'none'},paint:{'circle-color':color,'circle-radius':['interpolate',['linear'],['zoom'],13,radius*.3,17,radius,20,radius*1.5],'circle-opacity':['interpolate',['linear'],['zoom'],13,0,15,opacity*.65,17,opacity],'circle-blur':blur,'circle-pitch-alignment':'map','circle-pitch-scale':'map'}},'houses');
 }).catch(e=>console.warn('Streetlights:',e.message));
}

// Presentation only: capture ownership and timers remain server-authoritative.
export function installCaptureEffects(map,buildings){
 let buildingVersion=buildings;const centers=new Map((buildings?.features||[]).map(f=>{const ring=f.geometry.type==='MultiPolygon'?f.geometry.coordinates[0][0]:f.geometry.coordinates[0];return [String(f.properties.id),ring.reduce((a,p)=>[a[0]+p[0]/ring.length,a[1]+p[1]/ring.length],[0,0])]}));
 const empty={type:'FeatureCollection',features:[]};
 map.addSource('capture-effects',{type:'geojson',data:empty});
 for(const [id,blur,multiplier,opacity] of [['capture-orb-glow',1,3,.22],['capture-orb-core',.15,1,.8]])map.addLayer({id,type:'circle',source:'capture-effects',minzoom:14,paint:{'circle-color':['get','color'],'circle-radius':['*',['get','radius'],multiplier],'circle-opacity':['*',['get','alpha'],opacity],'circle-blur':blur,'circle-translate':[0,-12],'circle-translate-anchor':'viewport'}});
 let previous=new Map(),bursts=[],hadEffects=false;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 return (state,now)=>{
  if(window.RMR_BUILDINGS!==buildingVersion){buildingVersion=window.RMR_BUILDINGS;centers.clear();for(const f of buildingVersion.features){const r=f.geometry.type==='MultiPolygon'?f.geometry.coordinates[0][0]:f.geometry.coordinates[0];centers.set(String(f.properties.id),r.reduce((a,p)=>[a[0]+p[0]/r.length,a[1]+p[1]/r.length],[0,0]));}}
  const jobs=new Map(state.players.flatMap(p=>(p.jobs||[]).map(j=>[String(j.id),{...j,owner:p.id,color:p.color,previousOwner:state.owned[j.id]?.owner}])));
  for(const [id,j] of previous){if(!jobs.has(id)&&state.owned[id]?.owner===j.owner&&j.previousOwner!==j.owner&&centers.has(id))bursts.push({at:now,center:centers.get(id),color:j.color});}
  previous=jobs;bursts=bursts.filter(b=>now-b.at<650);
  const pulse=reduced.matches?0:(Math.sin(now/420)+1)/2;
  const features=[],point=(coordinates,color,radius,alpha)=>features.push({type:'Feature',geometry:{type:'Point',coordinates},properties:{color,radius,alpha}});
  for(const [id,j] of jobs){const center=centers.get(id);if(center)point(center,j.color,2.4+pulse*.5,.65+pulse*.2);}
  for(const b of bursts){const t=(now-b.at)/650;point(b.center,b.color,3+(reduced.matches?0:t*4),1-t);if(!reduced.matches){const origin=map.project(b.center);for(let i=0;i<6;i++){const angle=i*Math.PI/3,d=3+t*13,pos=map.unproject([origin.x+Math.cos(angle)*d,origin.y+Math.sin(angle)*d]);point([pos.lng,pos.lat],i%2?b.color:'#fff2ce',1.4*(1-t)+.3,(1-t)*.8);}}}
  if(features.length||hadEffects)map.getSource('capture-effects').setData({type:'FeatureCollection',features});hadEffects=features.length>0;
 };
}


export function installWorldView(map,getState,getPrefs,getMotion,getFollow){installStreetlights(map);const captureEffects=installCaptureEffects(map,window.RMR_BUILDINGS);const captureClock=new CaptureClock();let lightNight=null,lastNight=null,basePaint=null,active=new Set(),lastFrame=0,lastState=null,cachedState=null,jobs=[],myJobs=new Map(),first=null;
 const frame=now=>{requestAnimationFrame(frame);const s=getState();if(!s||!map.getLayer('houses'))return;
 if(getFollow?.()){const me=getMotion?.().find(p=>p.id===s.me.id);if(me)map.setCenter(me.pos);}
 if(cachedState!==s){cachedState=s;jobs=s.players.flatMap(p=>(p.jobs||[]).map(j=>({...j,color:territoryColor(p.color)})));captureClock.retain(jobs);myJobs=new Map(s.me.jobs.map(j=>[String(j.id),j]));first=s.me.jobs.slice().sort((a,b)=>(a.started||0)-(b.started||0)||a.slot-b.slot)[0];}
 const pct=document.querySelector('#capture-percent');
 if(first&&pct){const progress=captureClock.sample(first,now,s)*100,hud=document.querySelector('#captures');const percent=String(Math.floor(progress));if(pct.textContent!==percent+'%')pct.textContent=percent+'%';hud.style.setProperty('--capture-progress',progress+'%');hud.querySelector('[role=progressbar]')?.setAttribute('aria-valuenow',percent);for(const track of hud.querySelectorAll('[data-capture-job]')){const job=myJobs.get(track.dataset.captureJob);if(job)track.firstElementChild.style.width=captureClock.sample(job,now,s)*100+'%';}}
 for(const panel of document.querySelectorAll('[data-house-capture]')){const job=myJobs.get(panel.dataset.houseCapture);if(!job)continue;const progress=captureClock.sample(job,now,s)*100,percent=String(Math.floor(progress));panel.querySelector('strong').textContent=percent+'%';panel.querySelector('[role=progressbar]').setAttribute('aria-valuenow',percent);panel.querySelector('.house-progress i').style.width=progress+'%';}
 // Worker-backed GeoJSON effects run at 20 Hz; DOM progress remains display-rate smooth.
 if(now-lastFrame<50)return;lastFrame=now;lastState=s;
 const night=resolveTheme(getPrefs().theme)==='dark';
 if(map.getLayer('streetlight-core')&&lightNight!==night){lightNight=night;for(const id of ['streetlight-glow','streetlight-halo','streetlight-core'])map.setLayoutProperty(id,'visibility',night?'visible':'none');}
 if(night!==lastNight){lastNight=night;document.documentElement.dataset.worldTime=night?'night':'day';document.documentElement.dataset.theme=night?'dark':'light';if(!basePaint)basePaint=map.getStyle().layers.map(l=>({id:l.id,type:l.type,paint:{...l.paint}}));for(const l of basePaint){if(!map.getLayer(l.id))continue;const props=l.type==='background'?['background-color']:l.type==='fill'?['fill-color']:l.type==='line'?['line-color']:l.type==='symbol'?['text-color','text-halo-color']:[];for(const prop of props){if(l.paint[prop]===undefined||l.id.startsWith('territory-')||l.id.startsWith('empire-overview-')||['house-footprints','country-house-footprints','us-house-footprints','cartel-plantations-fill','cartel-plantations-edge','zones-fill','zones-line','route-line','territory-fill','territory-boundary','safe-hubs-fill','safe-hubs-border','safe-hubs-label'].includes(l.id))continue;const terrainNight=['match',['get','class'],'water','#172c3a','wood','#283d36','forest','#283d36','park','#2c4038','garden','#2c4038','farmland','#383e35','residential','#353f47','industrial','#3b4148','#303e3b'];const color=(l.id==='country-land'||l.id==='district-land')?terrainNight:l.id==='country-waterways'?'#345461':l.id==='country-coast'?'#3c5862':l.id==='country-roads-casing'?'#27313e':l.id==='country-roads'?'#657080':prop==='text-color'?'#b9c5d5':prop==='text-halo-color'?'#273141':l.type==='background'?'#293241':/water/.test(l.id)?'#142638':l.type==='line'?'#526174':l.id==='building'?'#647486':'#303c43';map.setPaintProperty(l.id,prop,night?color:l.paint[prop]);}}map.setPaintProperty('roads-surface','line-color',night?'#414e60':'#ffffff');map.setPaintProperty('roads-border','line-color',night?'#657083':'#c4c9c1');map.setPaintProperty('houses','fill-extrusion-color',['coalesce',['feature-state','captureColor'],['feature-state','color'],night?'#68768a':'#adb2b5']);if(map.getLayer('world-houses'))map.setPaintProperty('world-houses','fill-extrusion-color',night?'#68768a':'#adb2b5');for(const [id,key]of [['country-houses','fill-extrusion-color'],['country-house-footprints','fill-color'],['us-houses','fill-extrusion-color'],['us-house-footprints','fill-color']])if(map.getLayer(id))map.setPaintProperty(id,key,['coalesce',['feature-state','captureColor'],['feature-state','color'],night?'#68768a':'#adb2b5']);}
 captureEffects(s,now);
 const next=new Set(jobs.map(j=>j.id));for(const id of active)if(!next.has(id)){const o=s.owned[id],ownerColor=s.players.find(p=>p.id===o?.owner)?.color,color=ownerColor?territoryColor(ownerColor):null;setBuildingFeatureState(map,id,{captureColor:null})}
 const chosen=new Map();for(const j of jobs){const progress=captureClock.sample(j,now,s);if(!chosen.has(j.id)||chosen.get(j.id).progress<progress)chosen.set(j.id,{...j,progress})}for(const [id,j]of chosen){const owner=s.players.find(p=>p.id===s.owned[id]?.owner),base=(owner?.color?territoryColor(owner.color):null)||(night?'#68768a':'#adb2b5');setBuildingFeatureState(map,id,{captureColor:blendColor(base,j.color,j.progress)})}active=next;

 };requestAnimationFrame(frame);}
