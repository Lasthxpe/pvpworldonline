import {streamedBounds as worldBounds} from '../assets/world-stream.js';
import Pbf from 'pbf';
// Display-only MVT encoding. IDs remain those of the authoritative z14 houses,
// including in parent tiles; a rendering batch must never become an owner ID.
export function buildingVectorTile(buildings,z,x,y){
 const extent=8192,scale=2**z*extent,keys=['id','h','min_height','hide_3d','part','outline_only'],values=[],indexes=new Map(),features=[];
 const value=v=>{if(!indexes.has(v)){indexes.set(v,values.length);values.push(v);}return indexes.get(v);};
 const project=p=>[Math.round((p[0]+180)/360*scale-x*extent),Math.round((1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,p[1]))*Math.PI/180))/Math.PI)/2*scale-y*extent)];
 for(const f of buildings){const rings=f.geometry.type==='Polygon'?f.geometry.coordinates:[],commands=[];let cursor=[0,0],valid=false;
  for(let n=0;n<rings.length;n++){let points=rings[n].map(project).filter((p,i,a)=>!i||p[0]!==a[i-1][0]||p[1]!==a[i-1][1]);if(points.length>1&&points[0][0]===points.at(-1)[0]&&points[0][1]===points.at(-1)[1])points.pop();if(points.length<3){if(!n)break;continue;}valid=true;commands.push(9);for(let i=0;i<points.length;i++){if(i===1)commands.push(((points.length-1)<<3)|2);const p=points[i],dx=p[0]-cursor[0],dy=p[1]-cursor[1];commands.push(dx<0?-dx*2-1:dx*2,dy<0?-dy*2-1:dy*2);cursor=p;}commands.push(15);}
  if(!valid)continue;
  const {id,hide_3d,part,outline_only}=f.properties,h=Number(f.properties.h)||6;
  const base=Math.max(0,Math.min(h,Number(f.properties.min_height)||0));
  const tags=[1,value(h),2,value(base)];
  if(id!=null)tags.push(0,value(String(id)));
  if(hide_3d)tags.push(3,value(1));
  if(part)tags.push(4,value(1));
  if(outline_only)tags.push(5,value(1));
  features.push({commands,tags});
 }
 const pbf=new Pbf();pbf.writeMessage(3,(_,p)=>{p.writeStringField(1,'buildings');for(const f of features)p.writeMessage(2,(f,p)=>{p.writePackedVarint(2,f.tags);p.writeVarintField(3,3);p.writePackedVarint(4,f.commands);},f);for(const k of keys)p.writeStringField(3,k);for(const v of values)p.writeMessage(4,(v,p)=>{if(typeof v==='string')p.writeStringField(1,v);else p.writeDoubleField(3,v);},v);p.writeVarintField(5,extent);p.writeVarintField(15,2);},null);return Buffer.from(pbf.finish());
}
export function validBuildingTile(z,x,y){return Number.isInteger(z)&&z>=12&&z<=14&&Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<2**z&&y<2**z;}

export function buildingTileInUSA(z,x,y){const n=2**z,west=x/n*360-180,east=(x+1)/n*360-180,north=Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI,south=Math.atan(Math.sinh(Math.PI*(1-2*(y+1)/n)))*180/Math.PI;return worldBounds.some(b=>west<=b[2]&&east>=b[0]&&south<=b[3]&&north>=b[1]);}

export function buildingTileBounds(z,x,y){const n=2**z;return [x/n*360-180,Math.atan(Math.sinh(Math.PI*(1-2*(y+1)/n)))*180/Math.PI,(x+1)/n*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI];}
