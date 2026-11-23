import {distance} from '../navigation.js';
import {longitudeMetres} from '../assets/world-stream.js';

// Same 250 m reuse envelope and 0.5 m projection tolerance as cachedRoute.
// This is a worker-validated road approach, never a direct position connector.
export const APPROACH_BYTES=32768;
export function approachTarget(player){
 if(!player.route?.length)return null;
 let from=player.pos,left=250,at=[...from];
 for(const to of player.route.slice(0,256)){
  const length=distance(at,to);if(length>=left){const t=left/(length||1);return at.map((v,i)=>v+(to[i]-v)*t);}
  left-=length;at=[...to];
 }
 return distance(from,at)>.5?at:null;
}
export function trimPreparedRoad(from,route){
 const points=route.points,sx=longitudeMetres(from[1]);let best=null;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],ax=(a[0]-from[0])*sx,ay=(a[1]-from[1])*111320,dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*111320;
  const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(ax+dx*t,ay+dy*t);
  if(!best||d<best.d)best={d,i,point:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]};
 }
 if(!best||best.d>.5)return null;
 const rest=[best.point,...points.slice(best.i)];
 return {...route,points:rest,distance:rest.slice(1).reduce((n,p,i)=>n+distance(rest[i],p),0)};
}
export function joinPreparedApproach(from,route,approach){
 if(distance(approach.points.at(-1),route.points[0])>.5)return null;
 const prefix=trimPreparedRoad(from,approach);if(!prefix)return null;
 const points=[...prefix.points,...route.points.slice(1)];
 return {...route,points,distance:points.slice(1).reduce((n,p,i)=>n+distance(points[i],p),0)};
}
