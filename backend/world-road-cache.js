import {longitudeMetres} from '../assets/world-stream.js';
import {distance} from '../navigation.js';
// Nearby clicks share a prepared road network, not a newly built graph per target.
// Require real endpoint snaps well inside it; otherwise expand the graph normally.
export function cachedRoadRoute(graphs,from,to,mode){
 const dx=80/longitudeMetres((from[1]+to[1])/2),dy=80/111320;
 for(const [key,{value}]of [...graphs.rows].reverse()){
  if(value.detailZoom!==undefined&&value.detailZoom<14)continue;
  const b=value.bounds;if(!b||![from,to].every(p=>p[0]-dx>=b[0]&&p[0]+dx<=b[2]&&p[1]-dy>=b[1]&&p[1]+dy<=b[3]))continue;
  const route=value.router.route(from,to,mode);if(!route?.points?.length)continue;
  if(distance(route.points[0],from)>80||distance(route.points.at(-1),to)>80)continue;
  if(routeTouchesBoundary(route,b))continue;
  graphs.get(key);return route;
 }return null;
}

export function routeTouchesBoundary(route,b,margin=80){
 const dx=margin/longitudeMetres((b[1]+b[3])/2),dy=margin/111320;
 return route.points.some(p=>p[0]<b[0]+dx||p[0]>b[2]-dx||p[1]<b[1]+dy||p[1]>b[3]-dy);
}
