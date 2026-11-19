import {shareSnapshot,snapshotContext,derivedFragment,publicOwnershipFragment} from '../assets/state-fragments.js';
import {territoryOverview} from './territory-overview.js';
const inside=(p,b)=>p&&p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3];
export function validateMapZoom(value){if(value===undefined||value===null)return undefined;if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>24)throw Error('Invalid map zoom');return value;}
export function validateViewport(value){
 if(!Array.isArray(value)||value.length!==4||!value.every(Number.isFinite))throw Error('Invalid viewport');
 const [west,south,east,north]=value;if(west<-180||east>180||south<-85||north>85||west>=east||south>=north)throw Error('Invalid viewport');
 return value;
}
// The immutable base map stays on the CDN. Only changed gameplay state is sent.
export function interestSnapshot(snapshot,game,viewport,zoom){
 const p=snapshot.me,nearMeters=Math.max(200,(snapshot.stats?.radius||120)+80),dx=nearMeters/(111320*Math.max(.1,Math.cos(p.pos[1]*Math.PI/180))),dy=nearMeters/111200,near=[p.pos[0]-dx,p.pos[1]-dy,p.pos[0]+dx,p.pos[1]+dy],bounds=viewport||near;
 const area=(bounds[2]-bounds[0])*(bounds[3]-bounds[1]),detailed=area<=.1;
 const cells=(Math.floor(bounds[2]*100)-Math.floor(bounds[0]*100)+1)*(Math.floor(bounds[3]*100)-Math.floor(bounds[1]*100)+1),buildingView=Number.isFinite(zoom)&&zoom>=12&&cells<=16384;
 const context=snapshotContext(snapshot),owned={};let visible=0;
 const candidatesForBounds=function*(box){const indexed=game.indexOwnership&&game.ownershipIndex;if(indexed){for(let x=Math.floor(box[0]*100);x<=Math.floor(box[2]*100);x++)for(let y=Math.floor(box[1]*100);y<=Math.floor(box[3]*100);y++)for(const id of indexed.cells.get(x+','+y)||[]){const o=snapshot.owned[id],point=indexed.rows.get(id);if(o&&point?.center)yield [id,o,point];}return;}const cells=game.pointCells;if(!cells){for(const [id,o]of Object.entries(snapshot.owned)){const point=game.pointById.get(id);if(point)yield [id,o,point];}return;}for(let x=Math.floor(box[0]*100);x<=Math.floor(box[2]*100);x++)for(let y=Math.floor(box[1]*100);y<=Math.floor(box[3]*100);y++)for(const point of cells.get(x+','+y)||[]){const id=String(point.id),o=snapshot.owned[id];if(o)yield [id,o,point];}};
 const seen=new Set();for(const [index,box]of (detailed||buildingView?[near,bounds]:[near]).entries()){for(const [id,o,point]of candidatesForBounds(box)){if(index>0&&visible>=6000)break;if(seen.has(id))continue;if(index===0?inside(point.center,near):inside(point.center,bounds)){seen.add(id);owned[id]=o.owner===p.id?derivedFragment(context,o,'owner',()=>{const {mapPoint,captureOrigin,territoryFootprint,...publicData}=o;return publicData;}):publicOwnershipFragment(id,o);visible++;}}}
 const cache=game._sharedSnapshot;
 const variants=cache?(cache.visibilityVariants??=new Map()):new Map();
 const candidates=snapshot.players.filter(other=>other.id!==p.id&&(inside(other.pos,near)||detailed&&inside(other.pos,bounds)));
 candidates.sort((a,b)=>Math.hypot(a.pos[0]-p.pos[0],a.pos[1]-p.pos[1])-Math.hypot(b.pos[0]-p.pos[0],b.pos[1]-p.pos[1]));
 const livePlayers=new Set(candidates.slice(0,48).map(other=>other.id));
 const players=snapshot.players.map(other=>{
  const visible=other.id===p.id||livePlayers.has(other.id);
  const key=other.id+':'+visible;
  if(!variants.has(key))variants.set(key,visible?{...other,distant:false}:{...other,pos:other.pos?[...other.pos]:other.pos,route:[],motion:null,jobs:[],heading:0,moving:false,distant:true});
  return variants.get(key);
 });
 // Action/join responses have no camera. They must never replace a remote
 // camera's overview with the player's near area. Pre-v2 clients cannot render
 // point clusters safely; retain their ordinary detailed ownership overlay.
 const overview=viewport?(Number.isFinite(zoom)?territoryOverview(game,bounds,p.id,zoom):{version:2,mode:'areas',size:128,cells:[]}):null;
 return shareSnapshot({...snapshot,owned,players,...(overview?{territoryOverview:overview}:{}),scope:{mode:detailed?'local':'overview',visibleBuildings:visible}},context);
}
