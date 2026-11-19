import {buildingTileBounds} from './building-vector-tile.js';
import {geometryBounds,intersects} from '../assets/map-detail-selection.js';
import {visualBuildingTiles} from './visual-building-tiles.js';
import {distributeFood} from '../food-distribution.js';
import {roadRoutePlan} from './road-route-plan.js';
import {cachedRoadRoute,routeTouchesBoundary} from './world-road-cache.js';
import {buildingPolygons,individualBuilding} from './us-building-geometry.js';
import {parentPort,workerData,threadId} from 'node:worker_threads';
import fs from 'node:fs/promises';
import path from 'node:path';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {ByteLRU,worldSource,worldTile,tileCenter,longitudeMetres,inUSABox,inMoscow,inStreamedRegion,sameStreamedRegion,moscowRegion} from '../assets/world-stream.js';
import {contestedZoneAt,contestedZones} from '../assets/contested-world.js';
import {buildNetwork,RoadRouter,distance} from '../navigation.js';

// Parsing, geometry preparation and pathfinding never run on the simulation loop.
const root=workerData.root,dir=workerData.cacheDir;
const cities=JSON.parse(await fs.readFile(path.join(root,'assets/world/us-cities.json'),'utf8'));
const boundary=JSON.parse(await fs.readFile(path.join(root,'assets/world/us-boundary.json'),'utf8'));
const geometry=boundary.geometry||boundary;
const polygons=(geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates).map(rings=>rings.map(ring=>{
 const bins=new Map(),xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];if(a[1]===b[1])continue;
  for(let y=Math.floor(Math.min(a[1],b[1])*10);y<=Math.floor(Math.max(a[1],b[1])*10);y++){if(!bins.has(y))bins.set(y,[]);bins.get(y).push([a,b]);}
 }
 return {bins,bounds:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]};
}));
function ringContains(p,ring){const b=ring.bounds;if(p[0]<b[0]||p[0]>b[2]||p[1]<b[1]||p[1]>b[3])return false;let inside=false;for(const [a,b]of ring.bins.get(Math.floor(p[1]*10))||[])if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;return inside;}
const inUSA=p=>inMoscow(p)||(inUSABox(p)&&polygons.some(r=>ringContains(p,r[0])&&!r.slice(1).some(h=>ringContains(p,h))));
const decoded=new ByteLRU(32*1024*1024,64),graphs=new ByteLRU(24*1024*1024,3),pending=new Map();
const roadDecoded=new ByteLRU(8*1024*1024,32),pendingRoads=new Map(),rawPending=new Map(),routing={requests:0,hits:0,builds:0};let activeRoutes=0;
const disk=new Map();let diskBytes=0,fetching=0;const waiters=[];
await fs.mkdir(dir,{recursive:true});
for(const name of await fs.readdir(dir)){if(!/^(?:z\d+-)?\d+,\d+\.pbf$/.test(name))continue;try{const stat=await fs.stat(path.join(dir,name));disk.set(name,{bytes:stat.size,at:stat.mtimeMs});diskBytes+=stat.size;}catch{}}
async function trimDisk(){while(diskBytes>40*1024*1024||disk.size>2048){const key=[...disk].sort((a,b)=>a[1].at-b[1].at)[0]?.[0];if(!key)break;diskBytes-=disk.get(key).bytes;disk.delete(key);await fs.unlink(path.join(dir,key)).catch(()=>{});}}
await trimDisk();
async function rawTile(x,y,priority=false,z=14){
 const key=z+':'+x+','+y;if(rawPending.has(key)){if(priority){const i=waiters.findIndex(w=>w.tileKey===key);if(i>0)waiters.unshift(waiters.splice(i,1)[0]);}return rawPending.get(key);}
 const task=readRawTile(x,y,priority,z);rawPending.set(key,task);try{return await task;}finally{rawPending.delete(key);}
}
async function readRawTile(x,y,priority=false,z=14){
 const name=(z===14?'':'z'+z+'-')+x+','+y+'.pbf';if(disk.has(name)){disk.get(name).at=Date.now();try{return await fs.readFile(path.join(dir,name));}catch{diskBytes-=disk.get(name)?.bytes||0;disk.delete(name);}}
 if(fetching>=4)await new Promise(resolve=>{resolve.tileKey=x+','+y;priority?waiters.unshift(resolve):waiters.push(resolve);});fetching++;
 try{const r=await fetch(`${worldSource}/${z}/${x}/${y}.pbf`,{headers:{'User-Agent':'PvPWorldOnline/1.0 (+https://pvpworld.online)'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Карты временно недоступны. Попробуй ещё раз');const length=Number(r.headers.get('content-length'));if(length>8*1024*1024)throw Error('Слишком большой участок карты');const chunks=[];let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>8*1024*1024)throw Error('Слишком большой участок карты');chunks.push(chunk);}const data=Buffer.concat(chunks);const temp=path.join(dir,name+'.'+threadId+'.tmp');await fs.writeFile(temp,data);try{await fs.rename(temp,path.join(dir,name));}catch{await fs.unlink(temp).catch(()=>{});}diskBytes-=disk.get(name)?.bytes||0;disk.set(name,{bytes:data.length,at:Date.now()});diskBytes+=data.length;await trimDisk();return data;
 }finally{fetching--;waiters.shift()?.();}
}
const cityCells=new Map();for(const city of cities){const key=city.center.map(n=>Math.floor(n*4)).join(',');if(!cityCells.has(key))cityCells.set(key,[]);cityCells.get(key).push(city);}
function nearestCity(p){let best=null,score=Infinity;const sx=longitudeMetres(p[1]),cx=Math.floor(p[0]*4),cy=Math.floor(p[1]*4);const inspect=c=>{const d=Math.hypot((c.center[0]-p[0])*sx,(c.center[1]-p[1])*111320);if(d<score){best=c;score=d;}};
 for(let ring=0;ring<5;ring++){for(let x=cx-ring;x<=cx+ring;x++)for(let y=cy-ring;y<=cy+ring;y++){if(ring&&Math.abs(x-cx)!==ring&&Math.abs(y-cy)!==ring)continue;for(const c of cityCells.get(x+','+y)||[])inspect(c);}const outside=Math.min((p[0]-(cx-ring)/4)*sx,((cx+ring+1)/4-p[0])*sx,(p[1]-(cy-ring)/4)*111320,((cy+ring+1)/4-p[1])*111320);if(best&&score<=outside)return best;}
 for(const c of cities)inspect(c);return best;
}

function readRoads(vector,x,y,z=14){const roads=[];
 const road=vector.layers.transportation;
  for(let i=0;i<(road?.length||0);i++){const f=road.feature(i);if(['rail','aerialway','ferry','construction'].includes(f.properties.class))continue;const feature=f.toGeoJSON(x,y,z);if(!['LineString','MultiLineString'].includes(feature.geometry.type))continue;if(feature.geometry.type==='LineString')feature.geometry={type:'MultiLineString',coordinates:[feature.geometry.coordinates]};feature.properties={class:f.properties.class||'minor',layer:Number(f.properties.layer)||0};roads.push(feature);}
 return roads;
}
async function roadTile(x,y,z=14){
 const key=(z===14?'':z+':')+x+','+y,full=z===14?decoded.get(key):null,hit=roadDecoded.get(key);if(full)return full.roads;if(hit)return hit;if(pendingRoads.has(key))return pendingRoads.get(key);
 const task=(async()=>{const roads=readRoads(new VectorTile(new Pbf(new Uint8Array(await rawTile(x,y,true,z)))),x,y,z);roadDecoded.set(key,roads,JSON.stringify(roads).length*2);return roads;})();pendingRoads.set(key,task);try{return await task;}finally{pendingRoads.delete(key);}
}
function regionalBuilding(geometry){const q=individualBuilding(geometry);return inMoscow(q.center)?individualBuilding(geometry,'RU'):q;}
async function tile(x,y){const key=x+','+y,hit=decoded.get(key);if(hit)return hit;if(pending.has(key))return pending.get(key);if(pending.size>=32)throw Error('Карты загружаются. Попробуй ещё раз');
 const task=(async()=>{const raw=await rawTile(x,y);if(activeRoutes>0)await new Promise(resolve=>setImmediate(resolve));const vector=new VectorTile(new Pbf(new Uint8Array(raw))),buildings=[],points=[],roads=[],banks=[];
  const layer=vector.layers.building,seenBuildings=new Map();
  for(let i=0;i<(layer?.length||0);i++){if(i&&i%128===0)await new Promise(resolve=>setImmediate(resolve));const source=layer.feature(i),feature=source.toGeoJSON(x,y,14),props=source.properties;
   for(const geometry of buildingPolygons(feature.geometry)){const q=regionalBuilding(geometry),center=q.center,ownerTile=worldTile(center);if(ownerTile[0]!==x||ownerTile[1]!==y||!inUSA(center)||contestedZoneAt(center))continue;
    const prior=seenBuildings.get(q.id),height=Math.max(.5,Math.min(400,Number(props.render_height)||6));if(prior){prior.properties.h=Math.max(prior.properties.h,height);prior.properties.min_height=Math.min(prior.properties.min_height||0,Math.max(0,Number(props.render_min_height)||0));continue;}
    const city=inMoscow(center)?moscowRegion:nearestCity(center);q.city=city.id;q.cityName=city.country==='RU'?city.name:city.name+' · '+city.state;q.sourceFeature=String(source.id??'');
    const house={type:'Feature',id:q.id,properties:{id:q.id,h:height,min_height:Math.max(0,Number(props.render_min_height)||0)},geometry};seenBuildings.set(q.id,house);buildings.push(house);points.push(q);
   }
  }
  roads.push(...readRoads(vector,x,y));
  // Real fast-food POIs are attached to the nearest real building, never invented.
  const poi=vector.layers.poi;for(let i=0;i<(poi?.length||0);i++){if(i&&i%256===0)await new Promise(resolve=>setImmediate(resolve));const f=poi.feature(i);if(!['fast_food','restaurant','cafe','bank','atm'].includes(f.properties.subclass))continue;const place=f.toGeoJSON(x,y,14);if(place.geometry.type!=='Point'||!inUSA(place.geometry.coordinates))continue;if(['bank','atm'].includes(f.properties.subclass)){banks.push({center:place.geometry.coordinates,name:f.properties.name||'Банк'});continue;}let nearest,best=80;for(const q of points){const d=distance(q.center,place.geometry.coordinates);if(d<best){nearest=q;best=d;}}if(nearest){nearest.food=true;nearest.foodCenter=place.geometry.coordinates;nearest.foodName=f.properties.name||'Фастфуд';}}
  distributeFood(points);
  const result={buildings,roads,banks,land:[],points,source:worldSource};const bytes=Buffer.byteLength(JSON.stringify(result));result.cacheBytes=bytes*2;decoded.set(key,result,result.cacheBytes);return result;
 })();pending.set(key,task);try{return await task;}finally{pending.delete(key);}
}
async function route(from,to,mode){
 if(!inUSA(from)||!inUSA(to)||!sameStreamedRegion(from,to))throw Error('Выбери дорогу в том же регионе. Между регионами используй «Переместиться»');
 if(mode===3)return {points:[from,to],distance:distance(from,to),snapped:false};
 routing.requests++;const reuse=cachedRoadRoute(graphs,from,to,mode);if(reuse){routing.hits++;return reuse;}
 let lastError,paddingScale=1;
 for(let maxZoom=14;maxZoom>=4;){
  const plan=roadRoutePlan(from,to,maxZoom,paddingScale),{key,origin,bounds}=plan;let router=graphs.get(key)?.router;
  try{
   if(!router){const roads=(await Promise.all(plan.tiles.map(({x,y,z})=>roadTile(x,y,z)))).flat();let vertices=0;for(const r of roads)for(const line of r.geometry.coordinates)vertices+=line.length;
    if(vertices>90000){maxZoom=plan.z-1;continue;}
    const projection={origin,joinLayersAtEndpoints:true,scaleX:longitudeMetres(origin[1]),scaleY:111320,bucketSize:plan.z<14?250:40};
    const graph=buildNetwork({features:roads},bounds,projection);router=new RoadRouter(graph,{compact:true});graphs.set(key,{router,bounds,detailZoom:plan.z},graph.nodes.length*100+graph.edges.length*100);routing.builds++;
   }
   const result=router.route(from,to,mode);
   if(result&&distance(result.points[0],from)<=150&&distance(result.points.at(-1),to)<=150){if(plan.z===14&&paddingScale<4&&routeTouchesBoundary(result,bounds)){paddingScale*=2;continue;}return result;}
   lastError=Error('Между этими местами нет связанной дороги. Выбери точку на доступной дороге');
  }catch(e){lastError=e;if(!e.message.includes('сложный'))throw e;}
  if(plan.z===14&&!lastError?.message.includes('сложный'))throw lastError;maxZoom=plan.z-1;
 }
 throw lastError||Error('Не удалось построить дорожный маршрут. Попробуй ещё раз');
}
async function visualBuildings(x,y){
 const hit=decoded.get(x+','+y);if(hit)return hit.buildings;
 // Display generation never creates city/food/capture records or fills the
 // gameplay decoded cache. Only canonical footprint geometry is required.
 const vector=new VectorTile(new Pbf(new Uint8Array(await rawTile(x,y)))),layer=vector.layers.building,found=new Map();
 for(let i=0;i<(layer?.length||0);i++){if(i&&i%128===0)await new Promise(resolve=>setImmediate(resolve));const f=layer.feature(i),props=f.properties;
  for(const geometry of buildingPolygons(f.toGeoJSON(x,y,14).geometry)){const q=regionalBuilding(geometry),ownerTile=worldTile(q.center);if(ownerTile[0]!==x||ownerTile[1]!==y||!inUSA(q.center)||contestedZoneAt(q.center))continue;const height=Math.max(.5,Math.min(400,Number(props.render_height)||6)),prior=found.get(q.id);if(prior){prior.properties.h=Math.max(prior.properties.h,height);prior.properties.min_height=Math.min(prior.properties.min_height||0,Math.max(0,Number(props.render_min_height)||0));continue;}found.set(q.id,{type:'Feature',properties:{id:q.id,h:height,min_height:Math.max(0,Number(props.render_min_height)||0)},geometry});}
 }return [...found.values()];
}
const visualDistrictCache=new ByteLRU(4*1024*1024,4);
async function visualDistrictBuildings(z,x,y){const bounds=buildingTileBounds(z,x,y),features=[];for(const zone of contestedZones){if(!inStreamedRegion(zone.center)||!intersects(zone.bounds,bounds))continue;let houses=visualDistrictCache.get(zone.id);if(!houses){const raw=JSON.parse(await fs.readFile(path.join(root,zone.dataUrl),'utf8'));houses=raw.buildings.map(f=>({type:'Feature',properties:{id:String(f.properties.id),h:Number(f.properties.h)||6,min_height:Number(f.properties.min_height)||0},geometry:f.geometry}));visualDistrictCache.set(zone.id,houses,JSON.stringify(houses).length*2);}features.push(...houses.filter(f=>intersects(geometryBounds(f).bounds,bounds)));}return features;}
const buildingTiles=visualBuildingTiles(dir,visualBuildings,visualDistrictBuildings);
parentPort.on('message',async({id,type,...a})=>{try{let result;if(type==='tile')result=await tile(a.x,a.y);else if(type==='buildingTile')result=await buildingTiles(a.z,a.x,a.y,a.compressed);else if(type==='route'){activeRoutes++;try{result=await route(a.from,a.to,a.mode);}finally{activeRoutes--;}}else if(type==='landing'){if(!inUSA(a.to))throw Error('Выбери место в доступном регионе');activeRoutes++;try{const resultRoute=await route(a.to,a.to,a.mode);result=resultRoute.points.at(-1);}finally{activeRoutes--;}}else if(type==='coverage')result=inUSA(a.pos);else if(type==='metrics')result={routing:{...routing},roadBytes:roadDecoded.bytes,decodedBytes:decoded.bytes,decodedTiles:decoded.size,graphBytes:graphs.bytes,diskBytes,diskTiles:disk.size,pending:pending.size};else throw Error('Unknown map operation');parentPort.postMessage({id,result});}catch(e){parentPort.postMessage({id,error:e.message});}});
