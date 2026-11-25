import {threadId} from 'node:worker_threads';
import fs from 'node:fs/promises';import path from 'node:path';import {gzipSync,gunzipSync} from 'node:zlib';import {buildingVectorTile,validBuildingTile,buildingTileInUSA} from './building-vector-tile.js';
// One generation at a time, byte/count limited disk storage; no captured state.
export function visualBuildingTiles(dir,readBuildings,readExtras=async()=>[]){
 dir=path.join(dir,'visual-buildings-v6');let tail=Promise.resolve(),opened=false,bytes=0;const rows=new Map(),pending=new Map();
 const initialize=async()=>{if(opened)return;opened=true;await fs.mkdir(dir,{recursive:true});for(const name of await fs.readdir(dir)){if(!/^1[234]-\d+-\d+\.pbf\.gz$/.test(name))continue;const stat=await fs.stat(path.join(dir,name));rows.set(name,{bytes:stat.size,at:stat.mtimeMs});bytes+=stat.size;}await trim();};
 const trim=async()=>{while(bytes>40*1024*1024||rows.size>512){const name=[...rows].sort((a,b)=>a[1].at-b[1].at)[0][0];bytes-=rows.get(name).bytes;rows.delete(name);await fs.unlink(path.join(dir,name)).catch(()=>{});}};
 const generate=async(z,x,y)=>{await initialize();const name=`${z}-${x}-${y}.pbf.gz`;if(rows.has(name)){rows.get(name).at=Date.now();try{return await fs.readFile(path.join(dir,name));}catch{bytes-=rows.get(name).bytes;rows.delete(name);}}
  const features=new Map(),factor=2**(14-z);if(buildingTileInUSA(z,x,y))for(let dx=0;dx<factor;dx++)for(let dy=0;dy<factor;dy++)for(const f of await readBuildings(x*factor+dx,y*factor+dy))features.set(f.id??String(f.properties.id),f);
  for(const f of await readExtras(z,x,y))features.set(String(f.properties.id),f);
  const body=gzipSync(buildingVectorTile([...features.values()],z,x,y)),file=path.join(dir,name),temp=file+'.'+process.pid+'.'+threadId+'.tmp';await fs.writeFile(temp,body);await fs.rename(temp,file);rows.set(name,{bytes:body.length,at:Date.now()});bytes+=body.length;await trim();return body;
 };
 return async(z,x,y,compressed=true)=>{if(!validBuildingTile(z,x,y))throw Error('Invalid building tile');const name=`${z}-${x}-${y}.pbf.gz`;try{const hit=await fs.readFile(path.join(dir,name));if(rows.has(name))rows.get(name).at=Date.now();return compressed?hit:gunzipSync(hit);}catch(e){if(e.code!=='ENOENT')throw e;}const key=`${z}/${x}/${y}`;if(!pending.has(key)){const result=tail.then(()=>generate(z,x,y));tail=result.catch(()=>{});pending.set(key,result.finally(()=>pending.delete(key)));}const body=await pending.get(key);return compressed?body:gunzipSync(body);};
}
