import {distance} from './navigation.js';
export const foodDistributionRules=Object.freeze({districtMeters:1200,restaurantSpacing:600,cafeSpacing:2400});
const spacing=foodDistributionRules.districtMeters,minDistance=foodDistributionRules.restaurantSpacing;
export function foodDistrict(center){
 const row=Math.floor(center[1]*111320/spacing),lat=(row+.5)*spacing/111320,scale=111320*Math.cos(lat*Math.PI/180),col=Math.floor(center[0]*scale/spacing);
 return {key:row+':'+col,center:[(col+.5)*spacing/scale,lat]};
}
// One service per neighbourhood, with rural coverage rather than a concentration
// of every restaurant POI in a city centre. Ownership/house income are untouched.
// Game cafés are explicitly labelled; real restaurant brands stay at real POIs.
export function distributeFood(points,{preserve=new Set()}={}){
 const districts=new Map(),forced=[];
 for(const q of points){
  if(!q?.center||q.contestedZone)continue;
  if(q.foodOriginal===undefined)q.foodOriginal=!!q.food&&!q.foodGameCafe;
  if(preserve.has(q.id)){q.food=true;forced.push(q);continue;}
  const cell=foodDistrict(q.center),score=distance(q.foodOriginal?(q.foodCenter||q.center):q.center,cell.center)+(q.foodOriginal?0:spacing*2),prior=districts.get(cell.key);
  if(!prior||score<prior.score||score===prior.score&&String(q.id)<String(prior.q.id))districts.set(cell.key,{q,score});
  q.food=false;
 }
 const accepted=[...forced],cells=new Map(),key=p=>p.map(n=>Math.floor(n*100)).join(',');
 const add=q=>{const k=key(q.center);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(q);};for(const q of forced)add(q);
 const nearby=q=>{const minimum=q.foodOriginal?minDistance:foodDistributionRules.cafeSpacing,dy=Math.ceil(minimum/111320*100),x=Math.floor(q.center[0]*100),y=Math.floor(q.center[1]*100),dx=Math.ceil(minimum/(111320*Math.max(.1,Math.cos(q.center[1]*Math.PI/180)))*100);for(let a=x-dx;a<=x+dx;a++)for(let b=y-dy;b<=y+dy;b++)for(const other of cells.get(a+','+b)||[])if(distance(q.foodOriginal?q.foodCenter||q.center:q.center,other.foodCenter||other.center)<minimum)return true;return false;};
 for(const {q}of [...districts.values()].sort((a,b)=>Number(b.q.foodOriginal)-Number(a.q.foodOriginal)||a.score-b.score||String(a.q.id).localeCompare(String(b.q.id)))){
  if(nearby(q))continue;q.food=true;
  if(!q.foodOriginal){q.foodGameCafe=true;q.foodCenter=[...q.center];q.foodName='Игровое кафе';delete q.foodBrand;}
  accepted.push(q);add(q);
 }
 return accepted;
}
