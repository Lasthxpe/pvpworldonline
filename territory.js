import {mobileTerritoryView} from './assets/territory-presentation.js';
import {updateOutlineView} from './assets/territory-outline-view.js';
import {territoryColor} from './assets/map-presentation.js';
import {territoryUnproject,territoryProject} from './assets/territory-grid.js';
const countLabel=count=>count.toLocaleString('ru-RU')+' '+(count%10===1&&count%100!==11?'дом':count%10>=2&&count%10<=4&&(count%100<12||count%100>14)?'дома':'домов');
export function overviewGeometry(overview,players,self){
 const colors=new Map(players.map(p=>[p.id,territoryColor(p.color)])),groups=new Map(),features=[],size=overview?.size||128;
 for(const row of overview?.cells||[]){if(!(row.count>0))continue;const key=row.x+','+row.y;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
 for(const [key,rows]of groups){
  rows.sort((a,b)=>a.owner.localeCompare(b.owner));const total=rows.reduce((n,r)=>n+r.count,0);let offset=0;
  for(const r of rows){const x=r.x*size+offset,y=r.y*size,w=size*r.count/total;offset+=w;
   const ring=[[x,y],[x+w,y],[x+w,y+size],[x,y+size],[x,y]].map(territoryUnproject),count=r.count;
   features.push({type:'Feature',id:key+':'+r.owner,properties:{owner:r.owner,self:r.owner===self?1:0,color:colors.get(r.owner)||'#7e9caf',count,label:countLabel(count)},geometry:{type:'Polygon',coordinates:[ring]}});
  }
 }return {type:'FeatureCollection',territoryZoom:overview?.zoom,features};
}
// Cancel shared intervals even at mixed-ownership T junctions. Removing only
// identical whole edges leaves spurious internal lines as cell proportions change.
export function overviewBorders(data){
 const groups=new Map(),features=[],unit=100;
 for(const f of data.features){if(f.geometry.type!=='Polygon')continue;const ring=f.geometry.coordinates[0].map(territoryProject);for(let i=0;i<ring.length-1;i++){
  const a=ring[i].map(v=>Math.round(v*unit)),b=ring[i+1].map(v=>Math.round(v*unit)),axis=a[0]===b[0]?'v':'h',fixed=axis==='v'?a[0]:a[1],lo=Math.min(a[axis==='v'?1:0],b[axis==='v'?1:0]),hi=Math.max(a[axis==='v'?1:0],b[axis==='v'?1:0]);if(lo===hi)continue;
  const key=f.properties.owner+':'+axis+':'+fixed;if(!groups.has(key))groups.set(key,{axis,fixed,properties:{owner:f.properties.owner,self:f.properties.self,color:f.properties.color},events:new Map()});const group=groups.get(key);group.events.set(lo,(group.events.get(lo)||0)+1);group.events.set(hi,(group.events.get(hi)||0)-1);
 }}
 for(const [key,g]of groups){let count=0,from=null;const events=[...g.events].sort((a,b)=>a[0]-b[0]);for(const [at,delta]of events){const previous=count;count+=delta;if(!(previous%2)&&count%2)from=at;if(previous%2&&!(count%2)&&from!==null){const pair=g.axis==='v'?[[g.fixed,from],[g.fixed,at]]:[[from,g.fixed],[at,g.fixed]];features.push({type:'Feature',id:key+':'+from+':'+at,properties:g.properties,geometry:{type:'LineString',coordinates:pair.map(p=>territoryUnproject(p.map(v=>v/unit)))}});from=null;}}}
 return {type:'FeatureCollection',features};
}
function reuseTerritoryGeometry(cache,overview){
 if((cache.overview?.size||128)!==(overview.size||128)||overview.cells.length!==cache.features?.size)return null;
 const groups=new Map();for(const r of overview.cells){const key=r.x+','+r.y;groups.set(key,(groups.get(key)||0)+1);}
 const features=[];for(const r of overview.cells){const f=cache.features.get(r.x+','+r.y+':'+r.owner);if(!f||groups.get(r.x+','+r.y)>1&&f.properties.count!==r.count)return null;features.push(f.properties.count===r.count?f:{...f,properties:{...f.properties,count:r.count,label:countLabel(r.count)}});}
 return {type:'FeatureCollection',features};
}
function featureDiff(before,data){
 const next=new Map(data.features.map(f=>[f.id,f])),remove=[],add=[],update=[];
 for(const id of before.keys())if(!next.has(id))remove.push(id);
 for(const [id,f]of next){const old=before.get(id);if(!old){add.push(f);continue;}if(old===f)continue;const newGeometry=old.geometry===f.geometry||JSON.stringify(old.geometry)===JSON.stringify(f.geometry)?null:f.geometry,addOrUpdateProperties=Object.entries(f.properties).filter(([key,value])=>old.properties[key]!==value).map(([key,value])=>({key,value}));if(newGeometry||addOrUpdateProperties.length)update.push({id,...(newGeometry?{newGeometry}:{}),...(addOrUpdateProperties.length?{addOrUpdateProperties}:{})});}
 return {next,diff:{remove,add,update},changed:remove.length+add.length+update.length};
}
const overviewSignatures=new WeakMap();
export function updateTerritoryOverview(map,overview,players,self){
 if(overview?.outline){updateOutlineView(map,overview.outline,players,self);return;}
 const source=map.getSource('territory-overview'),border=map.getSource('territory-overview-border');if(!source||!border||!overview)return;
 let cache=overviewSignatures.get(map);if(!cache){cache={timer:null,closed:false,updates:0,full:0};overviewSignatures.set(map,cache);map.on?.('remove',()=>{cache.closed=true;clearTimeout(cache.timer);});}if(cache.closed)return;
 const palette=JSON.stringify(players.map(p=>[p.id,p.color]).sort((a,b)=>a[0].localeCompare(b[0]))),sameSources=cache.source===source&&cache.border===border;
 if(sameSources&&cache.overview===overview&&cache.palette===palette&&cache.self===self)return;
 // Coalesce bursts while the GeoJSON worker is busy; never queue stale redraws.
 if(sameSources&&(source.loaded?.()===false||border.loaded?.()===false)){cache.pending=[overview,players,self];if(!cache.timer)cache.timer=setTimeout(()=>{cache.timer=null;if(!cache.closed){const args=cache.pending;cache.pending=null;updateTerritoryOverview(map,...args);}},50);return;}
 clearTimeout(cache.timer);cache.timer=null;cache.pending=null;
 const reused=sameSources&&cache.palette===palette&&cache.self===self?reuseTerritoryGeometry(cache,overview):null,data=reused||overviewGeometry(overview,players,self),edges=reused?{type:'FeatureCollection',features:[...cache.edges.values()]}:overviewBorders(data);
 const apply=(target,prior,collection)=>{const result=featureDiff(prior||new Map(),collection);if(sameSources&&!result.changed)return result.next;if(!sameSources||typeof target.updateData!=='function'||result.changed>Math.max(40,collection.features.length*.65)){target.setData(collection);cache.full++;}else if(result.changed){target.updateData(result.diff);cache.updates++;}return result.next;};
 cache.features=apply(source,cache.features,data);cache.edges=apply(border,cache.edges,edges);Object.assign(cache,{source,border,overview,palette,self});
 map.__territoryOverview={zoom:overview.zoom,level:overview.level,features:data.features.length,deltaUpdates:cache.updates,fullUpdates:cache.full};
}
// Ground ownership overlay. Hex cells describe territory, never capture eligibility.
const SIZE=32,MX=111320*Math.cos(32*Math.PI/180),MY=111320,SQRT3=Math.sqrt(3);
function cellAt(x,y){const q=(SQRT3*x/3-y/3)/SIZE,r=2*y/(3*SIZE);let a=Math.round(q),b=Math.round(r),c=Math.round(-q-r);const da=Math.abs(a-q),db=Math.abs(b-r),dc=Math.abs(c+q+r);if(da>db&&da>dc)a=-b-c;else if(db>dc)b=-a-c;return [a,b]}
export function territoryGeometry(buildings,owned,players){
 const colors=new Map(players.map(p=>[p.id,territoryColor(p.color)])),cells=new Map();
 for(const f of buildings.features||[]){const owner=owned[String(f.properties.id)]?.owner;if(!owner)continue;
 const rings=f.geometry.type==='MultiPolygon'?f.geometry.coordinates.map(p=>p[0]):[f.geometry.coordinates[0]];
 for(const ring of rings){const points=ring.slice(0,-1);if(!points.length)continue;const center=points.reduce((a,p)=>[a[0]+p[0]/points.length,a[1]+p[1]/points.length],[0,0]);const [q,r]=cellAt(center[0]*MX,center[1]*MY),key=q+','+r;let cell=cells.get(key);if(!cell){cell={q,r,votes:new Map()};cells.set(key,cell)}cell.votes.set(owner,(cell.votes.get(owner)||0)+1);}}
 const fills=[],edges=new Map();
 for(const cell of cells.values()){const owner=[...cell.votes].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0],color=colors.get(owner)||'#777777',cx=SIZE*SQRT3*(cell.q+cell.r/2),cy=SIZE*1.5*cell.r;
 const ring=Array.from({length:6},(_,i)=>{const angle=(60*i-30)*Math.PI/180;return [(cx+SIZE*Math.cos(angle))/MX,(cy+SIZE*Math.sin(angle))/MY]});ring.push(ring[0]);fills.push({type:'Feature',properties:{color,owner},geometry:{type:'Polygon',coordinates:[ring]}});
 for(let i=0;i<6;i++){const a=ring[i],b=ring[i+1],key=[a,b].map(p=>p.map(v=>v.toFixed(8)).join(',')).sort().join('|');const prior=edges.get(key);if(prior){prior.internal=prior.owner===owner;}else edges.set(key,{a,b,owner,color,internal:false});}}
 return {fill:{type:'FeatureCollection',features:fills},border:{type:'FeatureCollection',features:[...edges.values()].filter(e=>!e.internal).map(e=>({type:'Feature',properties:{color:e.color},geometry:{type:'LineString',coordinates:[e.a,e.b]}}))}};
}
export function installTerritory(map){map.__authoritativeTerritory=true;const mobile=mobileTerritoryView(map);map.__territoryMobile=mobile;
 const empty={type:'FeatureCollection',features:[]};for(const id of ['territory','territory-border'])map.addSource(id,{type:'geojson',data:empty});
 map.addSource('territory-overview',{type:'geojson',data:empty});
 map.addSource('territory-overview-border',{type:'geojson',data:empty});
 // Overview survives building LOD eviction. Cells summarize actual ownership;
 // they never participate in capture radius or protection rules.
 map.addLayer({id:'empire-overview-fill',type:'fill',source:'territory-overview',maxzoom:24,paint:{'fill-color':['get','color'],'fill-antialias':mobile,'fill-opacity':['interpolate',['linear'],['zoom'],3,mobile?.23:.18,11,mobile?.29:.24,14,mobile?.25:.18,18,mobile?.19:.14]}},'roads-border');
 map.addLayer({id:'empire-overview-glow',type:'line',source:mobile?'territory-overview-border':'territory-overview',maxzoom:24,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['case',['==',['get','self'],1],'#efd394',['get','color']],'line-width':mobile?2:5,'line-blur':mobile?1:3,'line-opacity':['interpolate',['linear'],['zoom'],3,.12,13,.22,18,.18]}},'roads-border');
 map.addLayer({id:'empire-overview-edge',type:'line',source:mobile?'territory-overview-border':'territory-overview',maxzoom:24,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['case',['==',['get','self'],1],'#eac67e',['get','color']],'line-width':['case',['==',['get','self'],1],mobile?1:1.4,mobile?.6:.8],'line-dasharray':[.5,2.2],'line-opacity':['interpolate',['linear'],['zoom'],3,.4,13,.65,18,.7]}},'roads-border');
 map.addLayer({id:'empire-overview-labels',type:'symbol',source:'territory-overview',minzoom:5,maxzoom:12.5,filter:['>=',['get','count'],5],layout:{'text-field':['get','label'],'text-size':12,'text-padding':22,'text-font':['Noto Sans Regular']},paint:{'text-color':'#f2e6cc','text-halo-color':'#10232f','text-halo-width':2,'text-opacity':['interpolate',['linear'],['zoom'],5,0,6,.95,11.5,.95,12.5,0]}});
 // Below roads and buildings: roads stay legible and houses retain their own colors.
 map.addLayer({id:'territory-fill',type:'fill',source:'territory',minzoom:14.5,layout:{visibility:'none'},paint:{'fill-color':['get','color'],'fill-opacity':['interpolate',['linear'],['zoom'],14.5,0,16,.16],'fill-antialias':false}},'roads-border');
 map.addLayer({id:'territory-boundary-glow',type:'line',source:'territory-border',minzoom:14.5,layout:{visibility:'none'},paint:{'line-color':'#d9b15d','line-opacity':['interpolate',['linear'],['zoom'],14.5,0,15.5,.2],'line-width':['interpolate',['linear'],['zoom'],12,2,17,5],'line-blur':2}},'roads-border');
 map.addLayer({id:'territory-boundary',type:'line',source:'territory-border',minzoom:14.5,layout:{visibility:'none','line-cap':'round'},paint:{'line-color':'#e5bb64','line-opacity':['interpolate',['linear'],['zoom'],14.5,0,15.5,.8],'line-width':['interpolate',['linear'],['zoom'],12,1,17,1.8],'line-dasharray':[.5,2.2]}},'roads-border');
}
export function updateTerritory(map,buildings,owned,players){if(map.__authoritativeTerritory)return;const data=territoryGeometry(buildings,owned,players);map.getSource('territory').setData(data.fill);map.getSource('territory-border').setData(data.border)}
// Track ownership colors independently of cash/progress packets. Local geometry
// is indexed once; a burst of captures updates only the buildings that changed.
export class OwnershipPaint{
 constructor(){this.buildings=null;this.index=new Map();this.colors=new Map();}
 update(buildings,owned,players){
  const rebuilt=this.buildings!==buildings;if(rebuilt){this.buildings=buildings;this.index.clear();
   for(const f of buildings.features||[]){
    if(f.properties.id==null)continue;
    const id=String(f.properties.id);
    if(!f.properties.part||!this.index.has(id))this.index.set(id,f);
   }}
  const owners=new Map(players.map(p=>[p.id,territoryColor(p.color)])),next=new Map(),changes=[];
  for(const [id,claim]of Object.entries(owned)){if(claim?.owner&&this.index.has(id))next.set(id,owners.get(claim.owner)||null);}
  for(const [id,color]of next)if(rebuilt||!this.colors.has(id)||this.colors.get(id)!==color)changes.push({id,color});
  for(const id of this.colors.keys())if(!next.has(id)&&this.index.has(id))changes.push({id,color:null});
  this.colors=next;return {changes,rebuilt,dirty:rebuilt||changes.length>0,buildings:{type:'FeatureCollection',features:[...next.keys()].map(id=>this.index.get(id))}};
 }
}
