// Local, deterministic routing on the downloaded real-road graph.
export const VEHICLES = [
  {name:'Пешком',model:'foot',radius:40,speed:5,price:0},
  {name:'Toyota Camry',model:'camry',radius:90,speed:14,price:12000},
  {name:'Camry Sport',model:'camry',radius:125,speed:22,price:35000},
  {name:'Самолёт',model:'jet',radius:180,speed:45,price:75000},
];
// Preserve the established Israeli graph's metric; streamed regions use a local
// latitude-aware metric, shared by routing, simulation and client interpolation.
export const metreScale=p=>p[0]>=34.15&&p[0]<=35.95&&p[1]>=29.4&&p[1]<=33.5?[94400,111200]:[111320*Math.cos(p[1]*Math.PI/180),111320];
export const distance=(a,b)=>{const [sx,sy]=metreScale([(a[0]+b[0])/2,(a[1]+b[1])/2]);return Math.hypot((a[0]-b[0])*sx,(a[1]-b[1])*sy);};
export const toXY=p=>[(p[0]-34.763)*94400,(p[1]-32.055)*111200];
export const toLL=p=>[34.763+p[0]/94400,32.055+p[1]/111200];
const globalToXY=toXY;
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function projectXY(p,ax,ay,bx,by){const dx=bx-ax,dy=by-ay;const t=Math.max(0,Math.min(1,((p[0]-ax)*dx+(p[1]-ay)*dy)/(dx*dx+dy*dy||1)));const q=[ax+dx*t,ay+dy*t];return {t,q,d:Math.hypot(p[0]-q[0],p[1]-q[1])}}
function project(p,a,b){return projectXY(p,a[0],a[1],b[0],b[1]);}
export function buildNetwork(roads,bounds,projection=null){
  const toXY=projection?p=>[(p[0]-projection.origin[0])*projection.scaleX,(p[1]-projection.origin[1])*projection.scaleY]:globalToXY;
  const min=toXY(bounds.slice(0,2)),max=toXY(bounds.slice(2));const segments=[];
  function clip(a,b){let lo=0,hi=1;for(let k=0;k<2;k++){const d=b[k]-a[k];if(!d){if(a[k]<min[k]||a[k]>max[k])return null;continue}let t0=(min[k]-a[k])/d,t1=(max[k]-a[k])/d;if(t0>t1)[t0,t1]=[t1,t0];lo=Math.max(lo,t0);hi=Math.min(hi,t1);if(lo>hi)return null}return [lerp(a,b,lo),lerp(a,b,hi)]}
  for(const f of roads.features){const p=f.properties;const foot=true,car=true;
    for(const line of f.geometry.coordinates)for(let i=1;i<line.length;i++){const pair=clip(toXY(line[i-1]),toXY(line[i]));if(!pair||Math.hypot(pair[1][0]-pair[0][0],pair[1][1]-pair[0][1])<.2)continue;segments.push({a:pair[0],b:pair[1],foot,car,layer:p.layer||0,split:[0,1]})}}
  const buckets=new Map(),pairs=new Set(),bucketSize=projection?.bucketSize||40;
  for(let i=0;i<segments.length;i++){const s=segments[i];for(let x=Math.floor(Math.min(s.a[0],s.b[0])/bucketSize);x<=Math.floor(Math.max(s.a[0],s.b[0])/bucketSize);x++)for(let y=Math.floor(Math.min(s.a[1],s.b[1])/bucketSize);y<=Math.floor(Math.max(s.a[1],s.b[1])/bucketSize);y++){const key=x+','+y,others=buckets.get(key)||[];for(const j of others){const t=segments[j];if(s.layer!==t.layer||Math.max(s.a[0],s.b[0])+.3<Math.min(t.a[0],t.b[0])||Math.max(t.a[0],t.b[0])+.3<Math.min(s.a[0],s.b[0])||Math.max(s.a[1],s.b[1])+.3<Math.min(t.a[1],t.b[1])||Math.max(t.a[1],t.b[1])+.3<Math.min(s.a[1],s.b[1]))continue;const pk=j+':'+i;if(pairs.has(pk))continue;if(projection&&pairs.size>=800000)throw Error('Участок дорог слишком сложный. Используй «Переместиться»');pairs.add(pk);if(s.layer!==t.layer)continue;const rx=s.b[0]-s.a[0],ry=s.b[1]-s.a[1],sx=t.b[0]-t.a[0],sy=t.b[1]-t.a[1],den=rx*sy-ry*sx; if(Math.abs(den)>.00001){const qx=t.a[0]-s.a[0],qy=t.a[1]-s.a[1],u=(qx*sy-qy*sx)/den,v=(qx*ry-qy*rx)/den;if(u>=0&&u<=1&&v>=0&&v<=1){s.split.push(u);t.split.push(v)}}else{for(const point of [t.a,t.b]){const p=project(point,s.a,s.b);if(p.d<.3)s.split.push(p.t)}for(const point of [s.a,s.b]){const p=project(point,t.a,t.b);if(p.d<.3)t.split.push(p.t)}}}others.push(i);buckets.set(key,others)}}
  const nodes=[],edges=[],nodeKeys=new Map(),edgeKeys=new Set();
  const node=(p,layer)=>{const q=p.map(n=>Math.round(n*4)/4),k=q.join(',')+':'+(projection?.joinLayersAtEndpoints?'':layer);if(!nodeKeys.has(k)){nodeKeys.set(k,nodes.length);nodes.push(q)}return nodeKeys.get(k)};
  for(const s of segments){s.split.sort((a,b)=>a-b);for(let i=1;i<s.split.length;i++){const a=node(lerp(s.a,s.b,s.split[i-1]),s.layer),b=node(lerp(s.a,s.b,s.split[i]),s.layer);if(a===b)continue;const key=Math.min(a,b)+':'+Math.max(a,b)+':'+Number(s.foot)+Number(s.car);if(edgeKeys.has(key))continue;edgeKeys.add(key);edges.push([a,b,s.foot?1:0,s.car?1:0])}}
  return {nodes,edges,...(projection?{projection}:{})};
}
class Heap {constructor(){this.a=[]}push(v){let i=this.a.length;this.a.push(v);while(i){let p=(i-1)>>1;if(this.a[p][0]<=v[0])break;this.a[i]=this.a[p];i=p}this.a[i]=v}pop(){const first=this.a[0],v=this.a.pop();if(this.a.length){let i=0;while(i*2+1<this.a.length){let c=i*2+1;if(c+1<this.a.length&&this.a[c+1][0]<this.a[c][0])c++;if(this.a[c][0]>=v[0])break;this.a[i]=this.a[c];i=c}this.a[i]=v}return first}get length(){return this.a.length}}
export class RoadRouter {
  constructor(graph,{compact=false}={}){const p=graph.projection;this.project=p?q=>[(q[0]-p.origin[0])*p.scaleX,(q[1]-p.origin[1])*p.scaleY]:toXY;this.unproject=p?q=>[p.origin[0]+q[0]/p.scaleX,p.origin[1]+q[1]/p.scaleY]:toLL;this.nodes=graph.nodes;this.edges=graph.edges;this.allowed={};
    // Compact adjacency avoids millions of nested arrays on a country-sized graph.
    this.offset=new Uint32Array(this.nodes.length+1);for(const e of this.edges){this.offset[e[0]+1]++;this.offset[e[1]+1]++;}for(let i=1;i<this.offset.length;i++)this.offset[i]+=this.offset[i-1];
    const cursor=this.offset.slice(),size=this.edges.length*2;this.next=new Uint32Array(size);this.lengths=new Float32Array(size);this.edgeIds=new Uint32Array(size);
    for(let i=0;i<this.edges.length;i++){const e=this.edges[i],a=this.nodes[e[0]],b=this.nodes[e[1]],d=Math.hypot(a[0]-b[0],a[1]-b[1]);for(const [from,to]of [[e[0],e[1]],[e[1],e[0]]]){const j=cursor[from]++;this.next[j]=to;this.lengths[j]=d;this.edgeIds[j]=i;}}
    for(const mode of [0,1]){const seen=new Uint8Array(this.nodes.length),queue=new Uint32Array(this.nodes.length);let largest=[];for(let n=0;n<this.nodes.length;n++){if(seen[n])continue;let count=1;queue[0]=n;seen[n]=1;for(let i=0;i<count;i++){const current=queue[i];for(let k=this.offset[current];k<this.offset[current+1];k++){const next=this.next[k];if((this.edges[this.edgeIds[k]][2]||this.edges[this.edgeIds[k]][3])&&!seen[next]){seen[next]=1;queue[count++]=next;}}}if(count>largest.length)largest=queue.slice(0,count);}const keep=new Uint8Array(this.nodes.length);for(const n of largest)keep[n]=1;this.allowed[mode]=[];this.kept??={};this.kept[mode]=keep;for(let i=0;i<this.edges.length;i++){const e=this.edges[i];if((e[2]||e[3])&&keep[e[0]])this.allowed[mode].push(i);}}
    // Segment buckets replace a full-country edge scan for every route endpoint.
    this.edgeCells=new Map();this.cellSize=250;
    for(let id=0;id<this.edges.length;id++){const e=this.edges[id],a=this.nodes[e[0]],b=this.nodes[e[1]];for(let x=Math.floor(Math.min(a[0],b[0])/250);x<=Math.floor(Math.max(a[0],b[0])/250);x++)for(let y=Math.floor(Math.min(a[1],b[1])/250);y<=Math.floor(Math.max(a[1],b[1])/250);y++){const key=x+','+y;let cell=this.edgeCells.get(key);if(!cell)this.edgeCells.set(key,cell=[]);cell.push(id);}}

    // Float64 coordinates preserve the original geometry exactly. The server
    // releases parsed nested arrays; public construction retains them for callers.
    this.nodeX=Float64Array.from(graph.nodes,n=>n[0]);this.nodeY=Float64Array.from(graph.nodes,n=>n[1]);
    this.edgeFrom=Uint32Array.from(graph.edges,e=>e[0]);this.edgeTo=Uint32Array.from(graph.edges,e=>e[1]);
    this.permissions=Uint8Array.from(graph.edges,e=>e[2]||e[3]?3:0);
    if(compact){this.nodes=null;this.edges=null;for(const mode of [0,1])this.allowed[mode]=Uint32Array.from(this.allowed[mode]);for(const [key,ids]of this.edgeCells)this.edgeCells.set(key,Uint32Array.from(ids));}
  }
  *neighbors(n){for(let i=this.offset[n];i<this.offset[n+1];i++)yield [this.next[i],this.lengths[i],this.edgeIds[i]];}
  nearest(point,mode=0){
    const p=this.project(point),m=mode===0?0:1,cx=Math.floor(p[0]/250),cy=Math.floor(p[1]/250),seen=new Set();let best=null;
    const inspect=eid=>{if(seen.has(eid))return;seen.add(eid);const from=this.edgeFrom[eid],to=this.edgeTo[eid];if(!(this.permissions[eid]&(1<<m))||!this.kept[m][from])return;const hit=projectXY(p,this.nodeX[from],this.nodeY[from],this.nodeX[to],this.nodeY[to]);if(!best||hit.d<best.d)best={...hit,eid,point:this.unproject(hit.q)};};
    for(let ring=0;ring<24;ring++){
      for(let x=cx-ring;x<=cx+ring;x++)for(let y=cy-ring;y<=cy+ring;y++){if(ring&&Math.abs(x-cx)!==ring&&Math.abs(y-cy)!==ring)continue;for(const eid of this.edgeCells.get(x+','+y)||[])inspect(eid);}
      const outside=Math.min(p[0]-(cx-ring)*250,(cx+ring+1)*250-p[0],p[1]-(cy-ring)*250,(cy+ring+1)*250-p[1]);
      if(best&&best.d<=outside)return best; // Certified nearest segment, not an approximation.
    }
    // Rare endpoints far from the playable road graph retain the exact fallback.
    for(const eid of this.allowed[m])inspect(eid);return best;
  }
  route(from,to,mode=0){if(mode===3)return {points:[from,to],distance:distance(from,to),snapped:false};const m=mode===0?0:1,start=this.nearest(from,m),end=this.nearest(to,m);if(!start||!end)return null;
    const se=[this.edgeFrom[start.eid],this.edgeTo[start.eid]],ee=[this.edgeFrom[end.eid],this.edgeTo[end.eid]];if(start.eid===end.eid)return {points:[start.point,end.point],distance:distance(start.point,end.point),snapped:distance(to,end.point)>3};
    // Balanced bidirectional A*: both searches share an admissible potential.
    // This preserves the shortest path while avoiding a country-wide sweep on reroutes.
    const potential=n=>(Math.hypot(this.nodeX[n]-end.q[0],this.nodeY[n]-end.q[1])-Math.hypot(this.nodeX[n]-start.q[0],this.nodeY[n]-start.q[1]))/2;
    const distances=[new Map(),new Map()],previous=[new Map(),new Map()],heaps=[new Heap(),new Heap()];let best=Infinity,meeting=-1;
    for(let side=0;side<2;side++){const endpoint=side?end:start,edge=side?ee:se;for(const n of edge.slice(0,2)){const d=Math.hypot(this.nodeX[n]-endpoint.q[0],this.nodeY[n]-endpoint.q[1]);distances[side].set(n,d);heaps[side].push([d+(side?-1:1)*potential(n),d,n]);}}
    const consider=n=>{const a=distances[0].get(n),b=distances[1].get(n);if(a!==undefined&&b!==undefined&&a+b<best){best=a+b;meeting=n;}};for(const n of se.slice(0,2))consider(n);
    const clean=side=>{const heap=heaps[side];while(heap.length&&heap.a[0][1]>(distances[side].get(heap.a[0][2])??Infinity))heap.pop();};
    while(heaps[0].length&&heaps[1].length){clean(0);clean(1);if(!heaps[0].length||!heaps[1].length||heaps[0].a[0][0]+heaps[1].a[0][0]>=best)break;
      const side=heaps[0].a[0][0]<=heaps[1].a[0][0]?0:1,[estimate,d,n]=heaps[side].pop();consider(n);
      for(let k=this.offset[n];k<this.offset[n+1];k++){if(!(this.permissions[this.edgeIds[k]]&(1<<m)))continue;const next=this.next[k],nd=d+this.lengths[k];if(nd<(distances[side].get(next)??Infinity)){distances[side].set(next,nd);previous[side].set(next,n);heaps[side].push([nd+(side?-1:1)*potential(next),nd,next]);consider(next);}}
    }
    if(meeting<0)return null;const left=[],right=[];for(let n=meeting;n!==undefined;n=previous[0].get(n))left.push(this.unproject([this.nodeX[n],this.nodeY[n]]));left.reverse();for(let n=previous[1].get(meeting);n!==undefined;n=previous[1].get(n))right.push(this.unproject([this.nodeX[n],this.nodeY[n]]));return {points:[start.point,...left,...right,end.point],distance:best,snapped:distance(to,end.point)>3};
  }
}
export function advanceRoute(pos,route,metres){let next=[...pos],heading=null;while(route.length&&metres>0){const dest=route[0],d=distance(next,dest);if(d<.02){next=[...dest];route.shift();continue}heading=Math.atan2((dest[0]-next[0])*metreScale(next)[0],(dest[1]-next[1])*metreScale(next)[1]);if(d<=metres){next=[...dest];metres-=d;route.shift()}else{next=lerp(next,dest,metres/d);metres=0}}return {pos:next,heading,done:!route.length}}
export function canCapture(building,character,owner){return !owner&&distance(building.center,character.pos)<=(character.radius??VEHICLES[character.mode].radius)}
