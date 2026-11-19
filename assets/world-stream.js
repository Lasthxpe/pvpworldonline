// Fixed source revision: changing it is a map migration, not a cache refresh.
export const worldSource='https://tiles.openfreemap.org/planet/20261101_080013_pt';
export const worldZoom=14;
export const worldBounds=[[-125,24,-66,50],[-180,51,-129,72],[-161,18,-154,23]];
export const inUSABox=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&worldBounds.some(b=>p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]);
// Supported city region, not a claim to cover the rest of Russia. Shared by client and server.
export const moscowRegion=Object.freeze({id:'moscow',country:'RU',name:'Москва',center:[37.6176,55.7558],bounds:[37.30,55.48,37.98,56.02]});
export const inMoscow=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=moscowRegion.bounds[0]&&p[0]<=moscowRegion.bounds[2]&&p[1]>=moscowRegion.bounds[1]&&p[1]<=moscowRegion.bounds[3];
export const streamedBounds=[...worldBounds,moscowRegion.bounds];
export const streamedRegion=p=>inMoscow(p)?moscowRegion.id:inUSABox(p)?'usa':null;
export const inStreamedRegion=p=>streamedRegion(p)!==null;
export const sameStreamedRegion=(a,b)=>!!streamedRegion(a)&&streamedRegion(a)===streamedRegion(b);
export function worldTile(p,z=worldZoom){const n=2**z,lat=Math.max(-85,Math.min(85,p[1]))*Math.PI/180;return [Math.max(0,Math.min(n-1,Math.floor((p[0]+180)/360*n))),Math.max(0,Math.min(n-1,Math.floor((1-Math.asinh(Math.tan(lat))/Math.PI)/2*n)))];}
export const tileCenter=(x,y,z=worldZoom)=>[(x+.5)/2**z*360-180,Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/2**z)))*180/Math.PI];
export const tileKey=p=>worldTile(p).join(',');
export const longitudeMetres=lat=>111320*Math.max(.1,Math.cos(lat*Math.PI/180));
// Values are admitted by bytes as well as count. Oversize entries never evict
// the entire cache only to exceed its budget themselves.
export class ByteLRU{
 constructor(maxBytes,maxEntries=128,onEvict=()=>{}){this.maxBytes=maxBytes;this.maxEntries=maxEntries;this.onEvict=onEvict;this.rows=new Map();this.bytes=0;}
 get(key){const row=this.rows.get(key);if(!row)return;this.rows.delete(key);this.rows.set(key,row);return row.value;}
 set(key,value,bytes){if(!Number.isFinite(bytes)||bytes<0||bytes>this.maxBytes)return false;this.delete(key);this.rows.set(key,{value,bytes});this.bytes+=bytes;while(this.bytes>this.maxBytes||this.rows.size>this.maxEntries)this.delete(this.rows.keys().next().value);return true;}
 delete(key){const row=this.rows.get(key);if(!row)return;this.rows.delete(key);this.bytes-=row.bytes;this.onEvict(row.value,key);}
 clear(){for(const key of [...this.rows.keys()])this.delete(key);}
 get size(){return this.rows.size;}
}
