// Ground-footprint distance uses the same physical metres as the map circle.
const metres=(a,b)=>Math.hypot((a[0]-b[0])*111320*Math.cos((a[1]+b[1])*Math.PI/360),(a[1]-b[1])*111320);
function ringContains(p,ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
export function footprintDistance(pos,geometry,center){
 if(!geometry||!['Polygon','MultiPolygon'].includes(geometry.type))return metres(pos,center);
 const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates,sx=111320*Math.cos(pos[1]*Math.PI/180);let best=Infinity;
 for(const rings of polygons){if(ringContains(pos,rings[0])&&!rings.slice(1).some(r=>ringContains(pos,r)))return 0;
  for(const ring of rings)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],ax=(a[0]-pos[0])*sx,ay=(a[1]-pos[1])*111320,dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*111320,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));}}
 return Number.isFinite(best)?best:metres(pos,center);
}
export const buildingCaptureDistance=(game,point,pos)=>footprintDistance(pos,game.captureIndex?.geometry(point)||point.geometry,point.center);
export const isCaptureFootprint=(game,point)=>!!point&&(!['US','RU'].includes(point.country)||
 point.mapVersion===2&&point.geometry?.type==='Polygon'&&game.world?.allowsCapture?.(point)!==false);
