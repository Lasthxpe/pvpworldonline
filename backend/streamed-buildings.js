import '../assets/vendor/polygon-clipping-0.15.7.js';
import {buildingPolygons,individualBuilding} from './us-building-geometry.js';

// Use translated coordinates for area to avoid subtracting large global
// coordinates when a footprint only spans a few metres.
function ringArea(ring){
 if(!ring.length)return 0;
 const [x,y]=ring[0];
 let area=0;
 for(let i=1;i<ring.length;i++){
  const a=ring[i-1],b=ring[i];
  area+=(a[0]-x)*(b[1]-y)-(a[1]-y)*(b[0]-x);
 }
 return Math.abs(area)/2;
}
const polygonArea=([outer,...holes])=>ringArea(outer)-holes.reduce((sum,ring)=>sum+ringArea(ring),0);
function coveredBy(parent,part,ratio=.99){
 const [a,b,c,d]=parent.point.bounds,[w,s,e,n]=part.point.bounds;
 // The bounding box gives an upper bound before the more expensive
 // intersection. Match on the part's actual area, including courtyards.
 const minimum=part.area*ratio,width=Math.min(c,e)-Math.max(a,w),height=Math.min(d,n)-Math.max(b,s);
 if(minimum<=0||width<=0||height<=0||width*height<minimum)return false;
 try{
  const overlap=globalThis.polygonClipping.intersection(parent.point.geometry.coordinates,part.point.geometry.coordinates);
  return overlap.reduce((sum,polygon)=>sum+polygonArea(polygon),0)>=minimum;
 }catch{return false;} // A malformed source polygon is not proof of a match.
}
function match(part,grounds){
 let parent=null;
 for(const ground of grounds){
  if(ground===part||!coveredBy(ground,part))continue;
  if(parent)return {ambiguous:true};
  parent=ground;
 }
 return {parent};
}

// Rendering batches are not building IDs. Decode a footprint once, but
// retain the provider's separate visible height intervals for that shape.
export async function readStreamedBuildingShapes(layer,x,y,locate){
 const footprints=new Map();
 for(let i=0;i<(layer?.length||0);i++){
  if(i&&i%128===0)await new Promise(resolve=>setImmediate(resolve));
  const feature=layer.feature(i),props=feature.properties;
  const h=Math.max(.5,Math.min(400,Number(props.render_height)||6));
  const base=Math.max(0,Math.min(h,Number(props.render_min_height)||0));
  const hidden=props.hide_3d===true||props.hide_3d===1;
  for(const geometry of buildingPolygons(feature.toGeoJSON(x,y,14).geometry)){
   const point=locate(geometry,individualBuilding(geometry),hidden);
   if(!point)continue;
   const prior=footprints.get(point.id);
   const row=prior||{point,area:polygonArea(geometry.coordinates),hidden:false,base,shapes:new Map()};
   row.base=Math.min(row.base,base);
   row.hidden||=hidden&&base===0;
   point.sourceFeature=String(feature.id??'');
   if(!hidden)row.shapes.set(base,Math.max(row.shapes.get(base)||0,h));
   if(!prior)footprints.set(point.id,row);
  }
 }
 return [...footprints.values()];
}

function heightIntervals(shapes){
 const intervals=[];
 for(const [base,h] of [...shapes].sort(([a],[b])=>a-b)){
  const last=intervals.at(-1);
  if(last&&base<=last[1])last[1]=Math.max(last[1],h);
  else intervals.push([base,h]);
 }
 return intervals;
}
function roofFootprint(row,earlierRoofs){
 const geometry=row.point.geometry.coordinates,[w,s,e,n]=row.point.bounds;
 const blockers=earlierRoofs.filter(({point:{bounds:[a,b,c,d]}})=>a<e&&c>w&&b<n&&d>s);
 if(!blockers.length)return [geometry];
 // An earlier piece with the same roof starts at a lower or equal base,
 // so it already fills the shared area throughout this vertical span.
 try{return globalThis.polygonClipping.difference(geometry,...blockers.map(other=>other.point.geometry.coordinates));}
 catch{return [geometry];} // Preserve visible geometry if the source polygon is invalid.
}
function appendVisibleShapes(buildings,shapes){
 const ordered=[...shapes].sort((a,b)=>a.min_height-b.min_height||b.h-a.h||
  b.row.area-a.row.area||a.row.point.id.localeCompare(b.row.point.id));
 const roofs=new Map(),retained=[];
 for(const {row,min_height,h,id,part,local} of ordered){
  if(retained.some(other=>other.h>h&&coveredBy(other.row,row,1-1e-8)))continue;
  if(!roofs.has(h))roofs.set(h,[]);
  const earlier=roofs.get(h),polygons=roofFootprint(row,earlier);
  if(!polygons.length)continue;
  earlier.push(row);
  retained.push({row,h});
  if(!local)continue;
  for(const [i,coordinates] of polygons.entries())buildings.push({
   type:'Feature',id:row.point.id+':'+min_height+':'+i,geometry:{type:'Polygon',coordinates},
   properties:{id,h,min_height,...(part?{part:1}:{})}
  });
 }
}

function appendShapeIntervals(shapes,row,id,isGround,local){
 for(const [min_height,h] of heightIntervals(row.shapes)){
  shapes.push({row,id,h,min_height,part:!isGround||min_height>0,local});
 }
}

export async function classifyStreamedBuildings(rows,neighbors=[]){
 const marked=[...rows.filter(row=>row.hidden),...neighbors.filter(row=>row.hidden)];
 const byOutline=new Map(),byProperty=new Map(),ordinary=[],points=[],buildings=[],outlines=[],aliases=[];
 for(const row of rows){
  if(row.hidden)continue;
  const result=match(row,marked);
  byOutline.set(row,result);
  if(row.base===0&&!result.parent&&!result.ambiguous)ordinary.push(row);
 }
 for(let i=0;i<rows.length;i++){
  if(i&&i%128===0)await new Promise(resolve=>setImmediate(resolve));
  const row=rows[i],{point}=row,result=byOutline.get(row);
  // Prefer an explicit outline. Only elevated pieces can fall back to an
  // ordinary ground polygon, and only with a single candidate.
  const parent=result?.parent||(!result?.ambiguous&&row.base>0?match(row,ordinary).parent:null);
  const isGround=row.base===0&&!parent;
  const id=isGround?point.id:parent?.point.id;
  if(isGround)points.push(point);
  if(parent)aliases.push([point.id,id]);
  if(isGround&&row.hidden)outlines.push(point);
  const key=id||point.id;
  if(!byProperty.has(key))byProperty.set(key,[]);
  appendShapeIntervals(byProperty.get(key),row,id,isGround,true);
 }
 // Nearby pieces on either side of a tile edge must agree about who
 // draws the shared roof. Only emit the pieces owned by this tile.
 for(const row of neighbors){
  if(row.hidden||!row.shapes.size)continue;
  const id=match(row,marked).parent?.point.id,shapes=byProperty.get(id);
  if(shapes)appendShapeIntervals(shapes,row,id,false,false);
 }
 for(const point of outlines)buildings.push({
  type:'Feature',id:point.id+':outline',geometry:point.geometry,
  properties:{id:point.id,hide_3d:1,...(!byProperty.get(point.id)?.length?{outline_only:1}:{})}
 });
 for(const shapes of byProperty.values())appendVisibleShapes(buildings,shapes);
 return {buildings,points,aliases};
}
