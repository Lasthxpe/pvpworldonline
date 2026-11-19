import {captureOutline,packOutline} from './territory-outline.js';
const R=6378137,rad=Math.PI/180;
export const territoryScales=Object.freeze([128,256,512,1024,2048,8192,32768,131072,524288,2097152,8388608]);
export const territoryProject=p=>[R*p[0]*rad,R*Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,p[1]))*rad/2))];
export const territoryUnproject=p=>[p[0]/R/rad,(2*Math.atan(Math.exp(p[1]/R))-Math.PI/2)/rad];
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85;
function entry(row){
 if(!row?.owner||!valid(row.center))return null;
 const pos=territoryProject(row.center),b=row.bounds;
 let box=[pos[0]-14,pos[1]-14,pos[0]+14,pos[1]+14];
 if(Array.isArray(b)&&b.length===4&&valid(b.slice(0,2))&&valid(b.slice(2))&&b[0]<=b[2]&&b[1]<=b[3]){
  const a=territoryProject(b.slice(0,2)),c=territoryProject(b.slice(2));box=[a[0]-6,a[1]-6,c[0]+6,c[1]+6];
 }
 return {pos,box,outline:captureOutline(row),key:JSON.stringify([row.center,box])};
}
// Derived ownership only. Money updates do not invalidate it. Exact local extents
// are retained at the leaf; coarse levels store counts and real spatial centroids.
export class TerritoryIndex{
 constructor(){this.levels=territoryScales.map(()=>new Map());this.revision=0;this.outlineEpoch=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);this.outlineViews=new Map();this.deletedOutlines=new Map();this.outlineHistoryFloor=0;}
 change(before,after){
  if(before?.owner===after?.owner&&String(before?.center)===String(after?.center)&&String(before?.bounds)===String(after?.bounds)&&before?.footprint===after?.footprint)return;
  for(const [row,delta]of [[before,-1],[after,1]]){
   const e=entry(row);if(!e)continue;const [mx,my]=e.pos;
   territoryScales.forEach((size,i)=>{
    const x=Math.floor(mx/size),y=Math.floor(my/size),key=x+','+y,cells=this.levels[i];let cell=cells.get(key);
    if(!cell&&delta>0){cell={x,y,votes:new Map()};cells.set(key,cell);}if(!cell)return;
    let vote=cell.votes.get(row.owner);if(!vote&&delta>0){vote={count:0,sx:0,sy:0,...(i===0?{boxes:new Map()}:{})};cell.votes.set(row.owner,vote);}if(!vote)return;
    vote.count+=delta;vote.sx+=mx*delta;vote.sy+=my*delta;
    if(vote.boxes){const prior=vote.boxes.get(e.key),count=(prior?.count||0)+delta;if(count>0)vote.boxes.set(e.key,{box:e.box,outline:e.outline,count});else vote.boxes.delete(e.key);vote.outlineRevision=this.revision+1;vote.packedOutline=null;}
    if(vote.count<=0){cell.votes.delete(row.owner);if(i===0){this.deletedOutlines.set(x+','+y+':'+row.owner,{x,y,at:this.revision+1});while(this.deletedOutlines.size>50000){const key=this.deletedOutlines.keys().next().value;this.outlineHistoryFloor=Math.max(this.outlineHistoryFloor,this.deletedOutlines.get(key).at);this.deletedOutlines.delete(key);}}}if(!cell.votes.size)cells.delete(key);
   });
  }this.revision++;this.outlineViews.clear();
 }
 view(bounds,self,limit=1200,zoom){
  const a=territoryProject(bounds.slice(0,2)),b=territoryProject(bounds.slice(2)),width=Math.abs(b[0]-a[0]),height=Math.abs(b[1]-a[1]);
  // Fixed zoom tiers prevent density and ordinary panning from reshaping empires.
  // A cell margin keeps areas stable when barely outside the visible viewport.
  const estimated=Number.isFinite(zoom)?zoom:Math.log2(40075016.7/Math.max(width,height,1))+1;
  const desired=128*2**Math.max(0,13-Math.floor(estimated));
  let level=territoryScales.findIndex(s=>s>=desired&&(width/s+4)*(height/s+4)<=20000);if(level<0)level=territoryScales.length-1;
  let size,rows;
  for(;level<territoryScales.length;level++){
   size=territoryScales[level];rows=[];
   for(let x=Math.floor(a[0]/size)-1;x<=Math.floor(b[0]/size)+1;x++)for(let y=Math.floor(a[1]/size)-1;y<=Math.floor(b[1]/size)+1;y++){
    const cell=this.levels[level].get(x+','+y);if(!cell)continue;
    for(const [owner,vote]of cell.votes){
     const row={x,y,owner,count:vote.count,cx:vote.sx/vote.count,cy:vote.sy/vote.count};
     if(level===0){let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;for(const {box}of vote.boxes.values()){west=Math.min(west,box[0]);south=Math.min(south,box[1]);east=Math.max(east,box[2]);north=Math.max(north,box[3]);}row.bounds=[west,south,east,north];}
     rows.push(row);
    }
   }
   if(rows.length<=limit||level===territoryScales.length-1)break;
  }
  rows.sort((a,b)=>a.x-b.x||a.y-b.y||a.owner.localeCompare(b.owner));
  return {version:2,zoom:Math.floor(estimated),level,size,mode:'areas',cells:rows.slice(0,limit)};
 }
 outlineView(range,self,limit=32768){
  const key=range.join(',')+':'+self;const cached=this.outlineViews.get(key);if(cached)return cached;
  const [west,south,east,north]=range,rows=[],leaves=this.levels[0],add=cell=>{if(!cell||cell.x<west||cell.x>east||cell.y<south||cell.y>north)return;for(const [owner,vote]of cell.votes)rows.push({cell,owner,vote});};
  if((east-west+1)*(north-south+1)<leaves.size*2){for(let x=west;x<=east;x++)for(let y=south;y<=north;y++)add(leaves.get(x+','+y));}else for(const cell of leaves.values())add(cell);
  if(rows.length>limit)rows.sort((a,b)=>Number(b.owner===self)-Number(a.owner===self)||b.vote.count-a.vote.count||a.cell.x-b.cell.x||a.cell.y-b.cell.y);rows.length=Math.min(rows.length,limit);
  // Cache the immutable identity once. Rehashing thousands of owner UUIDs on
  // each capture made continent subscriptions needlessly expensive.
  let hash=0,hash2=0;for(const {cell,owner,vote}of rows){if(!vote.outlineIdentity){let a=2166136261,b=5381;const text=cell.x+','+cell.y+':'+owner;for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b,33)^text.charCodeAt(i);}vote.outlineIdentity=[a,b];}hash=(hash+Math.imul(vote.outlineIdentity[0]^vote.outlineRevision,16777619))|0;hash2=(hash2+Math.imul(vote.outlineIdentity[1]^Math.imul(vote.outlineRevision,19349663),2246822519))|0;}
  const view=this.outlineEpoch+':'+key,result={range,view,key:view+':'+(hash>>>0)+':'+(hash2>>>0),rows};this.outlineViews.set(key,result);while(this.outlineViews.size>8)this.outlineViews.delete(this.outlineViews.keys().next().value);return result;
 }
 outlineManifest(bounds,self){const a=territoryProject(bounds.slice(0,2)),b=territoryProject(bounds.slice(2)),range=[Math.floor(a[0]/128)-1,Math.floor(a[1]/128)-1,Math.floor(b[0]/128)+1,Math.floor(b[1]/128)+1],view=this.outlineView(range,self);return {version:1,key:view.key,view:view.view,range};}
 prepareOutlines(){for(const cell of this.levels[0].values())for(const vote of cell.votes.values())if(!vote.packedOutline)vote.packedOutline=packOutline([...vote.boxes.values()].flatMap(row=>row.outline),cell.x,cell.y);}
 outlineData(range,self,since=0,previousView=''){
  const view=this.outlineView(range,self),reset=previousView!==view.view||since<this.outlineHistoryFloor||since>this.revision,shapes=[];
  for(const {cell,owner,vote}of view.rows){if(!reset&&vote.outlineRevision<=since)continue;if(!vote.packedOutline)vote.packedOutline=packOutline([...vote.boxes.values()].flatMap(row=>row.outline),cell.x,cell.y);shapes.push({id:cell.x+','+cell.y+':'+owner,x:cell.x,y:cell.y,owner,count:vote.count,ring:vote.packedOutline});}
  const removed=[];if(!reset)for(const [id,row]of this.deletedOutlines)if(row.at>since&&row.x>=range[0]&&row.x<=range[2]&&row.y>=range[1]&&row.y<=range[3]){const cell=this.levels[0].get(row.x+','+row.y),owner=id.slice(id.indexOf(':')+1);if(!cell?.votes.has(owner))removed.push(id);}
  return {revision:this.revision,key:view.key,view:view.view,reset,shapes,removed};
 }
}
