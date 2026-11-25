import {approachTarget,joinPreparedApproach,APPROACH_BYTES} from './route-approach.js';
import {moscowSpawnPoints} from '../assets/spawn-points.js';
import {validBuildingTile} from './building-vector-tile.js';
import {Worker} from 'node:worker_threads';
import path from 'node:path';
import {ByteLRU,inStreamedRegion as inUSABox,sameStreamedRegion,worldTile,longitudeMetres} from '../assets/world-stream.js';
import {contestedZoneAt} from '../assets/contested-world.js';
import {vehicles} from '../catalog.js';
import {distance} from '../navigation.js';

const routeKey=(from,to,mode)=>from.map(n=>n.toFixed(5)).join(',')+':'+to.map(n=>n.toFixed(6)).join(',')+':'+mode;
export class WorldStream{
 constructor(root,game,{cacheDir=process.env.WORLD_CACHE_DIR||path.join(root,'data/world-tiles-v1')}={}){
  this.game=game;game.spawnPoints=moscowSpawnPoints;this.jobs=new Map();this.sequence=0;this.pendingTiles=new Map();this.pendingRoutes=new Map();this.refs=new Map();this.dynamic=new Map();this.footprints=new Map();this.capturePoints=new Set();this.legacyByParent=new Map();this.unclassifiedOwned=new Map();this.unclassifiedCells=new Map();if(game.captureIndex)game.captureIndex.world=this;this.closed=false;this.ensuredPositions=new Map();this.warmedRoutes=new Map();this.warmingRoutes=new Map();
  this.areas=new ByteLRU(24*1024*1024,48,(data,key)=>{for(const q of data.points){const refs=this.refs.get(q.id);refs?.delete(key);if(!refs?.size){this.refs.delete(q.id);this.remove(q.id);}}});
  this.routes=new ByteLRU(4*1024*1024,128);this.landings=new ByteLRU(65536,256);
  for(const id of Object.keys(game.state.owned)){const q=game.pointById.get(id);if(['US','RU'].includes(q?.country)&&!q.contestedZone){this.dynamic.set(id,q);this.indexUnclassifiedOwnership(id,q);for(const key of this.footprintKeys(q)){if(!this.footprints.has(key))this.footprints.set(key,new Map());this.footprints.get(key).set(id,q);}}}
  this.workerOptions={root,cacheDir};this.failedRoles=new Map();this.restartTimers=new Map();this.startWorker('tiles');this.startWorker('routing');
 }
 startWorker(role='tiles'){
  this.failedRoles.delete(role);const {root,cacheDir}=this.workerOptions,field=role==='routing'?'routeWorker':'worker';
  const worker=new Worker(new URL('./world-worker.js',import.meta.url),{workerData:{root,cacheDir,role},resourceLimits:{maxOldGenerationSizeMb:role==='routing'?128:256}});this[field]=worker;
  worker.on('message',({id,result,error})=>{const pending=this.jobs.get(id);if(!pending||pending.role!==role)return;clearTimeout(pending.timer);this.jobs.delete(id);error?pending.reject(Error(error)):pending.resolve(result);});
  const fail=e=>{for(const [id,job]of this.jobs){if(job.role!==role)continue;clearTimeout(job.timer);job.reject(Error('Карты временно недоступны'));this.jobs.delete(id);}this.failedRoles.set(role,e?.message||'Map worker stopped');};
  worker.on('error',fail);worker.on('exit',code=>{if(!this.closed){fail(Error('Map worker exited '+code));this.restartTimers.set(role,setTimeout(()=>{if(!this.closed)this.startWorker(role);},3000));}});
 }

 shouldRoute(from,to){return sameStreamedRegion(from,to)&&(this.isUS(from)||this.isUS(to)||contestedZoneAt(from)?.id!==contestedZoneAt(to)?.id);}
 isUS(pos){return inUSABox(pos)&&!contestedZoneAt(pos);}
 call(type,data={}){
  const role=['route','landing','routingMetrics'].includes(type)?'routing':'tiles';
  if(this.failedRoles.has(role)||this.closed)return Promise.reject(Error('Карты временно недоступны'));
  if(this.jobs.size>=(type==='tile'?24:32))return Promise.reject(Error('Карты загружаются. Попробуй ещё раз'));
  return new Promise((resolve,reject)=>{const id=++this.sequence,timer=setTimeout(()=>{this.jobs.delete(id);reject(Error('Загрузка карты заняла слишком много времени. Повтори попытку'));},30000);this.jobs.set(id,{resolve,reject,timer,role});(role==='routing'?this.routeWorker:this.worker).postMessage({id,type:type==='routingMetrics'?'metrics':type,...data});});
 }

 remove(id){if(this.game.state.owned[id]||this.critical(this.dynamic.get(id)))return;const q=this.dynamic.get(id);if(!q)return;this.dynamic.delete(id);this.capturePoints.delete(id);for(const key of this.footprintKeys(q)){const cell=this.footprints.get(key);cell?.delete(id);if(!cell?.size)this.footprints.delete(key);}this.game.pointById.delete(id);const key=q.center.map(n=>Math.floor(n*100)).join(','),cell=this.game.pointCells.get(key);if(cell){const i=cell.indexOf(q);if(i>=0)cell.splice(i,1);if(!cell.length)this.game.pointCells.delete(key);}if(q.food)this.game.foodPoints=this.game.foodPoints.filter(p=>p.id!==id);}
 critical(q){
  if(!q)return false;const now=Date.now();if(!this.criticalPlayers||now-this.criticalAt>100){this.criticalAt=now;const state=this.game._transaction?.original||this.game.state;this.criticalPlayers=Object.values(state.players).filter(p=>this.game.online?.has(p.id)||p.commerce?.autoCapture?.enabled).map(p=>({pos:[...p.pos],dx:400/longitudeMetres(p.pos[1]),jobs:new Set(p.jobs.map(j=>j.id))}));}
  const b=q.bounds||[...q.center,...q.center];return this.criticalPlayers.some(p=>{if(p.jobs.has(q.id))return true;const x=Math.max(b[0],Math.min(p.pos[0],b[2])),y=Math.max(b[1],Math.min(p.pos[1],b[3]));return Math.abs(x-p.pos[0])<p.dx&&Math.abs(y-p.pos[1])<400/111320&&distance([x,y],p.pos)<400;});
 }
 register(data,key){this.registerCaptureFootprints(data,key);for(const q of data.points){let refs=this.refs.get(q.id);if(!refs)this.refs.set(q.id,refs=new Set());refs.add(key);if(this.game.pointById.has(q.id)){const existing=this.game.pointById.get(q.id);if(q.food&&!existing.food){Object.assign(existing,{food:true,foodCenter:q.foodCenter,foodName:q.foodName,foodGameCafe:q.foodGameCafe});if(!this.game.foodPoints.some(p=>p.id===q.id))this.game.foodPoints.push(existing);}continue;}if(q.food&&!this.game.state.owned[q.id]?.foodBusiness&&this.game.foodPoints.some(other=>distance(other.foodCenter||other.center,q.foodCenter||q.center)<600))q.food=false;this.dynamic.set(q.id,q);for(const cell of this.footprintKeys(q)){if(!this.footprints.has(cell))this.footprints.set(cell,new Map());this.footprints.get(cell).set(q.id,q);}this.game.pointById.set(q.id,q);const cell=q.center.map(n=>Math.floor(n*100)).join(',');if(!this.game.pointCells.has(cell))this.game.pointCells.set(cell,[]);this.game.pointCells.get(cell).push(q);if(q.food)this.game.foodPoints.push(q);}}
 indexUnclassifiedOwnership(id,q){
  const key=worldTile(q.center).join(',');
  if(!this.unclassifiedOwned.has(key))this.unclassifiedOwned.set(key,new Map());
  this.unclassifiedOwned.get(key).set(id,q);
  for(const cell of this.footprintKeys(q)){
   if(!this.unclassifiedCells.has(cell))this.unclassifiedCells.set(cell,new Map());
   this.unclassifiedCells.get(cell).set(id,q);
  }
 }
 registerCaptureFootprints(data,key){
  for(const q of data.points)this.capturePoints.add(q.id);
  for(const [part,parent] of data.aliases||[]){
   if(!this.game.state.owned[part])continue;
   if(!this.legacyByParent.has(parent))this.legacyByParent.set(parent,new Set());
   this.legacyByParent.get(parent).add(part);
  }
  for(const [id,q] of this.unclassifiedOwned.get(key)||[]){
   for(const cell of this.footprintKeys(q)){
    const pending=this.unclassifiedCells.get(cell);
    pending?.delete(id);
    if(!pending?.size)this.unclassifiedCells.delete(cell);
   }
  }
  this.unclassifiedOwned.delete(key);
 }
 allowsCapture(q){
  if(q.contestedZone)return true;
  if(!this.capturePoints.has(q.id))return false;
  const owned=this.game.state.owned;
  if(owned[q.id])return true;
  for(const id of this.legacyByParent.get(q.id)||[])if(owned[id])return false;
  // A saved neighbor may be a part of this outline. Wait for its tile's
  // classification before offering a new capture against that structure.
  if(this.unclassifiedCells.size)for(const cell of this.footprintKeys(q)){
   for(const [id,part] of this.unclassifiedCells.get(cell)||[]){
    const a=q.bounds||[...q.center,...q.center],b=part.bounds||[...part.center,...part.center];
    if(owned[id]&&a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1])return false;
   }
  }
  return true;
 }
 *footprintKeys(q){const b=q.bounds||[...q.center,...q.center];for(let x=Math.floor(b[0]*1000);x<=Math.floor(b[2]*1000);x++)for(let y=Math.floor(b[1]*1000);y<=Math.floor(b[3]*1000);y++)yield x+','+y;}
 nearby(pos,r){const dx=r/longitudeMetres(pos[1]),dy=r/111320,out=new Map();for(let x=Math.floor((pos[0]-dx)*1000);x<=Math.floor((pos[0]+dx)*1000);x++)for(let y=Math.floor((pos[1]-dy)*1000);y<=Math.floor((pos[1]+dy)*1000);y++)for(const [id,q]of this.footprints.get(x+','+y)||[])out.set(id,q);return [...out.values()];}
 async buildingTile(z,x,y,compressed=true){if(!validBuildingTile(z,x,y))throw Error('Invalid building tile');this.buildingTileRequests??=new Map();const key=z+':'+x+','+y+':'+compressed;if(this.buildingTileRequests.has(key))return this.buildingTileRequests.get(key);const task=this.call('buildingTile',{z,x,y,compressed}).then(data=>Buffer.from(data)).finally(()=>this.buildingTileRequests.delete(key));this.buildingTileRequests.set(key,task);return task;}
 async tile(x,y){if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=16384||y>=16384)throw Error('Invalid map tile');const key=x+','+y,hit=this.areas.get(key);if(hit)return hit;if(this.pendingTiles.has(key))return this.pendingTiles.get(key);const task=this.call('tile',{x,y}).then(data=>{const bytes=data.cacheBytes||Buffer.byteLength(JSON.stringify(data))*2;if(!this.areas.set(key,data,bytes))throw Error('Участок слишком большой. Приблизь карту');this.register(data,key);return data;});this.pendingTiles.set(key,task);try{return await task;}finally{this.pendingTiles.delete(key);}}
 async ensure(pos){if(!this.isUS(pos))return;const dx=550/longitudeMetres(pos[1]),dy=550/111320,a=worldTile([pos[0]-dx,pos[1]+dy]),b=worldTile([pos[0]+dx,pos[1]-dy]),tiles=[];for(let x=a[0];x<=b[0];x++)for(let y=a[1];y<=b[1];y++)tiles.push(this.tile(x,y));await Promise.all(tiles);}
 cachedRoute(from,to,mode){const exact=this.routes.get(routeKey(from,to,mode));if(exact)return exact.route;
  for(const {value}of this.routes.rows.values()){if(value.mode!==mode||distance(value.to,to)>0.2||distance(value.from,from)>250)continue;const points=value.route.points,sx=longitudeMetres(from[1]);let best=null;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],ax=(a[0]-from[0])*sx,ay=(a[1]-from[1])*111320,dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*111320,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(ax+dx*t,ay+dy*t);if(!best||d<best.d)best={d,i,point:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]};}if(best&&best.d<=.5){const rest=[best.point,...points.slice(best.i)];return {...value.route,points:rest,distance:rest.slice(1).reduce((n,p,i)=>n+distance(rest[i],p),0)};}}
  // A queued reversal can move away from the prepared start. This additional
  // approach was itself road-routed by the worker before FIFO admission.
  for(const {value}of this.routes.rows.values()){
   if(value.mode!==mode||distance(value.to,to)>.2||distance(value.from,from)>250)continue;
   for(const approach of value.approaches||[]){const result=joinPreparedApproach(from,value.route,approach);if(result)return result;}
  }
  return null;
 }
 route(from,to,mode=0){const hit=this.cachedRoute(from,to,mode);if(hit)return hit;this.prepareRoute(from,to,mode).catch(()=>{});return null;}
 async prepareRoute(from,to,mode=0){const key=routeKey(from,to,mode),hit=this.cachedRoute(from,to,mode);if(hit)return hit;if(this.pendingRoutes.has(key))return this.pendingRoutes.get(key);const task=this.call('route',{from:[...from],to:[...to],mode}).then(result=>{this.routes.set(key,{from,to,mode,route:result},JSON.stringify(result).length*2+128);return result;});this.pendingRoutes.set(key,task);try{return await task;}finally{this.pendingRoutes.delete(key);}}
 nearest(to,mode=0){const point=this.landings.get(to.map(n=>n.toFixed(6)).join(',')+':'+mode);return point?{point}:null;}
 async landing(to,mode=0){const key=to.map(n=>n.toFixed(6)).join(',')+':'+mode;let point=this.landings.get(key);if(!point){const site=Object.values(this.game.state.plantations||{}).find(s=>distance(s.definition.center,to)<=s.definition.radius+20);if(site&&this.isUS(to)){const def=site.definition;for(let i=0;i<8;i++){const a=i*Math.PI/4,r=def.radius+180,target=[def.center[0]+Math.cos(a)*r/longitudeMetres(def.center[1]),def.center[1]+Math.sin(a)*r/111320];try{const candidate=await this.call('landing',{to:target,mode});if(distance(candidate,def.center)>=def.radius+30&&distance(candidate,def.center)<=650){point=candidate;break;}}catch{}}if(!point)throw Error('Нет безопасного места прибытия у плантации');}else point=await this.call('landing',{to,mode});this.landings.set(key,point,64);}await this.ensure(point);return point;}
 async prepare(p,a){if(!p)return;const v=vehicles.find(v=>v.id===p.vehicle),mode=v?.air?3:p.vehicle==='foot'?0:1;if(a.type==='move'&&mode!==3&&(this.isUS(p.pos)||this.isUS(a.to)||this.shouldRoute(p.pos,a.to))){if(!sameStreamedRegion(p.pos,a.to))throw Error('Между этими местами нет связанной дорожной сети');this.ensure(p.pos).catch(()=>{});const from=[...p.pos],to=[...a.to],ahead=approachTarget(p),route=await this.prepareRoute(from,to,mode);
  if(ahead){
   // One optional, bounded road preparation, never inside the authoritative FIFO.
   let approach;try{approach=await this.prepareRoute(ahead,from,mode);}catch{}
   if(approach&&Buffer.byteLength(JSON.stringify(approach))<=APPROACH_BYTES){
    const key=routeKey(from,to,mode),entry=this.routes.get(key)||{from,to,mode,route};
    if(entry?.route===route){const updated={...entry,approaches:[approach,...(entry.approaches||[])].slice(0,4)};this.routes.set(key,updated,Buffer.byteLength(JSON.stringify(updated))*2+128);}
   }
  }
 }
  if(a.type==='quickTravel'&&this.isUS(a.to))await this.landing(a.to,mode);
 }
 async warmSpawnPoints(){for(const site of moscowSpawnPoints){if(this.closed)return;await this.ensure(site.center);await this.prepareRoute(site.center,site.center,0);}}
 warmRoutes(p){
  const vehicle=vehicles.find(v=>v.id===p.vehicle);if(vehicle?.air||!this.isUS(p.pos))return;
  const mode=p.vehicle==='foot'?0:1,key=worldTile(p.pos).join(',')+':'+mode,now=Date.now();
  if(this.warmingRoutes.has(key)||(this.warmedRoutes.get(key)||0)>now-300000||this.warmingRoutes.size>=2)return;
  const task=this.prepareRoute(p.pos,p.pos,mode).then(()=>{this.warmedRoutes.set(key,Date.now());while(this.warmedRoutes.size>128)this.warmedRoutes.delete(this.warmedRoutes.keys().next().value);}).catch(()=>{}).finally(()=>this.warmingRoutes.delete(key));this.warmingRoutes.set(key,task);
 }
 refresh(){for(const id of this.ensuredPositions.keys())if(!this.game.online?.has(id)&&!this.game.state.players[id]?.commerce?.autoCapture?.enabled)this.ensuredPositions.delete(id);for(const [id,q]of this.dynamic)if(!this.game.state.owned[id]&&!this.refs.has(id)&&!this.critical(q))this.remove(id);for(const p of Object.values(this.game.state.players)){if(!(this.game.online?.has(p.id)||p.commerce?.autoCapture?.enabled)||!this.isUS(p.pos))continue;const prior=this.ensuredPositions.get(p.id),now=Date.now();if(!prior||distance(prior.pos,p.pos)>150||now-prior.at>60000){const anchor={pos:[...p.pos],at:now};this.ensuredPositions.set(p.id,anchor);this.ensure(anchor.pos).catch(()=>{if(this.ensuredPositions.get(p.id)===anchor)this.ensuredPositions.delete(p.id);});}this.warmRoutes(p);}}
 bankPosition(pos){if(!this.isUS(pos))return null;let nearest=null,best=Infinity;for(const {value:data}of this.areas.rows.values())for(const b of data.banks||[]){const d=distance(pos,b.center);if(d<best){nearest=b.center;best=d;}}return nearest;}
 async metrics(){const [tiles,roads]=await Promise.all([this.call('metrics'),this.call('routingMetrics')]);return {...tiles,routing:roads.routing,roadBytes:roads.roadBytes,graphBytes:roads.graphBytes,routingDiskBytes:roads.diskBytes,mainBytes:this.areas.bytes,mainTiles:this.areas.size,registeredPoints:this.dynamic.size,routeBytes:this.routes.bytes};}
 async close(){this.closed=true;for(const timer of this.restartTimers.values())clearTimeout(timer);for(const j of this.jobs.values()){clearTimeout(j.timer);j.reject(Error('Server stopping'));}this.jobs.clear();await Promise.all([this.worker.terminate(),this.routeWorker.terminate()]);}
}
