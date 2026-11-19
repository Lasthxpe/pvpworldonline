import {worldTile,tileCenter,longitudeMetres} from '../assets/world-stream.js';
import {distance} from '../navigation.js';
// Scale road detail to the trip, not a distance gate or an unbounded rectangle
// of building tiles. Endpoint streets always retain their original detail.
export function roadRoutePlan(from,to,maxZoom=14,paddingScale=1){
 const padding=Math.max(350,Math.min(1200,distance(from,to)*.3))*paddingScale;
 const dx=padding/longitudeMetres((from[1]+to[1])/2),dy=padding/111320;
 let z=maxZoom,lo,hi;
 for(;;z--){lo=worldTile([Math.min(from[0],to[0])-dx,Math.max(from[1],to[1])+dy],z);hi=worldTile([Math.max(from[0],to[0])+dx,Math.min(from[1],to[1])-dy],z);if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)<=25||z<=4)break;}
 if(z===14&&distance(from,to)<1200){const [x,y]=worldTile(from);lo[0]=Math.min(lo[0],x-1);lo[1]=Math.min(lo[1],y-1);hi[0]=Math.max(hi[0],x+1);hi[1]=Math.max(hi[1],y+1);}
 const tiles=[];for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)tiles.push({x,y,z});
 if(z<14)for(const p of [from,to]){const a=worldTile([p[0]-550/longitudeMetres(p[1]),p[1]+550/111320]),b=worldTile([p[0]+550/longitudeMetres(p[1]),p[1]-550/111320]);for(let x=a[0];x<=b[0];x++)for(let y=a[1];y<=b[1];y++)tiles.push({x,y,z:14});}
 const unique=[...new Map(tiles.map(t=>[`${t.z}:${t.x},${t.y}`,t])).values()],nw=tileCenter(lo[0]-.5,lo[1]-.5,z),se=tileCenter(hi[0]+.5,hi[1]+.5,z);
 return {z,tiles:unique,key:`${z}:${lo}:${hi}:${z<14?unique.filter(t=>t.z===14).map(t=>`${t.x},${t.y}`).join(';'):''}`,origin:tileCenter((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,z),bounds:[nw[0],se[1],se[0],nw[1]]};
}
