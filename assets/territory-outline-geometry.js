import './vendor/polygon-clipping-0.15.7.js';
import {unpackOutline,outlineToGeographic} from './territory-outline.js';
import {territoryColor} from './map-presentation.js';
function unionBatches(polygons){let batches=[];for(let i=0;i<polygons.length;i+=128)batches.push(globalThis.polygonClipping.union(...polygons.slice(i,i+128)));while(batches.length>1){const next=[];for(let i=0;i<batches.length;i+=16)next.push(globalThis.polygonClipping.union(...batches.slice(i,i+16)));batches=next;}return batches[0]||[];}
export function mergeOutlineShapes(shapes,players,self,owners=new Map()){
 const palette=new Map(players.map(p=>[p.id,territoryColor(p.color)])),groups=new Map(),fill=[],border=[];
 for(const shape of shapes.values()){if(!groups.has(shape.owner))groups.set(shape.owner,[]);groups.get(shape.owner).push(shape);}
 for(const [owner,rows]of groups){let hash=2166136261,count=0;const buckets=new Map();for(const row of rows){count+=row.count;const text=row.id+':'+row.ring.join(',');for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);const key=Math.floor(row.x/8)+','+Math.floor(row.y/8);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push([unpackOutline(row)]);}
  let cache=owners.get(owner);if(cache?.hash!==hash){const parts=[];for(const polygons of buckets.values())parts.push(unionBatches(polygons));const geometry=unionBatches(parts);cache={hash,coordinates:geometry.map(p=>p.map(outlineToGeographic))};owners.set(owner,cache);}
  const properties={owner,self:owner===self?1:0,color:palette.get(owner)||'#7e9caf',count,label:count.toLocaleString('ru-RU')+' домов',shapeRevision:cache.hash};
  fill.push({type:'Feature',id:owner,properties,geometry:{type:'MultiPolygon',coordinates:cache.coordinates}});
  border.push({type:'Feature',id:owner,properties,geometry:{type:'MultiLineString',coordinates:cache.coordinates.flat()}});
 }
 for(const owner of owners.keys())if(!groups.has(owner))owners.delete(owner);
 return {fill:{type:'FeatureCollection',features:fill},border:{type:'FeatureCollection',features:border}};
}
