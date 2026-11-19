import {foodPurchaseRadius} from './gear-rules.js';
import {distance} from './navigation.js';
// Keep OSM coordinates for the service, and existing building IDs for ownership.
export function attachFoodLocations(points,locations){
 const cells=new Map(),key=p=>Math.floor(p[0]*100)+','+Math.floor(p[1]*100);
 for(const p of points){const k=key(p.center);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(p);}
 const accepted=[];
 for(const place of locations){
  if(!Array.isArray(place.center)||!place.center.every(Number.isFinite))continue;
  if(accepted.some(p=>distance(p.center,place.center)<15))continue;
  accepted.push(place);
  const [x,y]=place.center.map(n=>Math.floor(n*100));let nearest=null,best=80;
  for(let a=x-1;a<=x+1;a++)for(let b=y-1;b<=y+1;b++)for(const q of cells.get(a+','+b)||[]){const d=distance(q.center,place.center);if(!q.food&&d<best){nearest=q;best=d;}}
  if(!nearest){nearest={id:'food-osm-'+place.osmType+'-'+place.osmId,center:[...place.center]};points.push(nearest);}
  nearest.food=true;nearest.foodCenter=[...place.center];nearest.foodBrand="McDonald's";nearest.foodOsm=place.osmType+'/'+place.osmId;nearest.foodName=place.name||"McDonald's";
 }
 return accepted.length;
}

export const foodPosition=q=>q.foodCenter||q.center;
export function foodServicePoints(g){const prior=g._foodServices;if(prior?.points===g.foodPoints&&prior.length===g.foodPoints.length)return prior.value;const value=g.foodPoints.map(q=>({id:q.id,name:q.foodName||'Фастфуд',brand:q.foodBrand||null,center:foodPosition(q),pointCenter:q.center}));g._foodServices={points:g.foodPoints,length:g.foodPoints.length,value};return value;}
export function nearestFoodPoint(g,pos){let nearest=null,best=Infinity;for(const q of g.foodPoints){const d=distance(pos,foodPosition(q));if(d<best){best=d;nearest=q;}}return nearest?{id:nearest.id,name:nearest.foodName||'Фастфуд',distance:best,inRange:best<=foodPurchaseRadius,center:foodPosition(nearest),pointCenter:nearest.center}:null;}
