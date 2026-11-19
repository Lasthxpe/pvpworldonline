import {foodServicePoints} from '../food-core.js';
import {foodPurchaseRadius} from '../gear-rules.js';
import {distance} from '../navigation.js';
const indexes=new WeakMap();
// Exact nearest service with the existing metric. Both metreScale branches
// have a north/south scale >=111200; latitude supplies a safe rejection bound.
export function nearestSnapshotFood(game,pos){
 const services=foodServicePoints(game);let index=indexes.get(services);
 if(!index){index=services.map((point,order)=>({point,order})).sort((a,b)=>a.point.center[1]-b.point.center[1]||a.order-b.order);indexes.set(services,index);}
 let lo=0,hi=index.length;while(lo<hi){const mid=(lo+hi)>>>1;if(index[mid].point.center[1]<pos[1])lo=mid+1;else hi=mid;}
 let left=lo-1,right=lo,best=Infinity,nearest=null,order=Infinity;
 while(left>=0||right<index.length){
  const a=left>=0?Math.abs(index[left].point.center[1]-pos[1])*111200:Infinity,b=right<index.length?Math.abs(index[right].point.center[1]-pos[1])*111200:Infinity;
  if(Math.min(a,b)>best)break;
  const row=a<=b?index[left--]:index[right++],d=distance(pos,row.point.center);
  if(d<best||d===best&&row.order<order){best=d;nearest=row.point;order=row.order;}
 }
 return nearest?{id:nearest.id,name:nearest.name,distance:best,inRange:best<=foodPurchaseRadius,center:nearest.center,pointCenter:nearest.pointCenter}:null;
}
