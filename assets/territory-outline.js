import {territoryProject,territoryUnproject} from './territory-grid.js';
export const outlineCellSize=128;
// A monotone hull follows the captured coordinates; no screen-space rotation,
// proportional ownership stripes or invented square parcel is involved.
export function convexOutline(points){
 const sorted=[...new Map(points.map(p=>[p.join(','),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(sorted.length<3)return sorted;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),half=rows=>{const out=[];for(const p of rows){while(out.length>1&&cross(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p);}return out;};const lower=half(sorted),upper=half([...sorted].reverse());lower.pop();upper.pop();return [...lower,...upper];
}
export function captureOutline(row){
 const center=territoryProject(row.center),geometry=row.footprint,points=[],padding=(geometry?6:14)/Math.max(.15,Math.cos(row.center[1]*Math.PI/180));
 const directions=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
 const add=p=>{for(const [x,y]of directions)points.push([p[0]+x*padding,p[1]+y*padding]);};
 if(geometry?.coordinates){const walk=c=>{if(typeof c[0]==='number')add(territoryProject(c));else for(const p of c)walk(p);};walk(geometry.coordinates);}
 else if(row.bounds){const a=territoryProject(row.bounds.slice(0,2)),b=territoryProject(row.bounds.slice(2));for(const p of [[a[0],a[1]],[a[0],b[1]],[b[0],a[1]],[b[0],b[1]]])add(p);}
 else add(center);
 return convexOutline(points);
}
export function packOutline(points,x,y){let hull=convexOutline(points);if(hull.length>8){const extrema=[];for(let i=0;i<8;i++){const a=i*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);extrema.push(hull.reduce((a,b)=>a[0]*dx+a[1]*dy>b[0]*dx+b[1]*dy?a:b));}hull=convexOutline(extrema);}return hull.flatMap(p=>[Math.round((p[0]-x*128)*2),Math.round((p[1]-y*128)*2)]);}
export function unpackOutline(shape){const ring=[];for(let i=0;i<shape.ring.length;i+=2)ring.push([shape.x*128+shape.ring[i]/2,shape.y*128+shape.ring[i+1]/2]);if(ring.length)ring.push(ring[0]);return ring;}
export const outlineToGeographic=ring=>ring.map(territoryUnproject);
