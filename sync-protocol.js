import {mergeOwnership} from './assets/ownership-sync.js';
import {snapshotContext,fragmentJSON,derivedFragment,isStableFragment,stableFragment} from './assets/state-fragments.js';
// Reconnect baseline followed by the existing field/entity delta protocol.
const objectJSON=(value,text)=>'{'+Object.entries(value).flatMap(([k,v])=>{const s=text(v,k);return s===undefined?[]:[JSON.stringify(k)+':'+s];}).join(',')+'}';
export class StateEncoder{
 constructor(){this.points=new Map();this.players=new Map();this.fields=new Map();this.me=new Map();this.started=false;this.sequence=0;}
 encode(snapshot,globalOwned=null,privateTexts=null){
  const context=snapshotContext(snapshot),json=value=>fragmentJSON(context,value);
  const first=!this.started;this.started=true;const frame={sequence:++this.sequence};
  const delta=(rows,cache,key,keepMissing=null)=>{const changes={},removed=[],present=new Set();for(const row of rows){const id=key(row);present.add(id);const text=json(row);if(cache.get(id)!==text){changes[id]=row;cache.set(id,text);}}for(const id of cache.keys())if(!present.has(id)&&!keepMissing?.(id)){removed.push(id);cache.delete(id);}return {changes,removed};};
  const points=Object.entries(snapshot.owned||{}).map(([id,row])=>derivedFragment(context,row,'wire:'+id,()=>{const {incomeAt,incomeFactor,incomeCap,incomeCollectionRevision,territoryFootprint,...p}=row;const {incomeAt:mineAt,incomeCollectionRevision:mineRevision,...mine}=p.mine||{};const result={id,value:{...p,cash:Math.round((p.cash||0)*100)/100,...(p.mine?{mine:{...mine,cash:Math.round((p.mine.cash||0)*100)/100}}:{})}};if(isStableFragment(row)){stableFragment(result.value);stableFragment(result);}return result;}));
  const owned=delta(points,this.points,x=>x.id,globalOwned?id=>Object.hasOwn(globalOwned,id):null),ownedChanges=Object.fromEntries(Object.entries(owned.changes).map(([id,x])=>[id,x.value]));
  Object.assign(frame,first?{owned:ownedChanges}:{ownedChanges,ownedRemoved:owned.removed});
  const players=delta(snapshot.players||[],this.players,x=>x.id);
  Object.assign(frame,first?{players:snapshot.players||[]}:{playersChanges:players.changes,playersRemoved:players.removed});
  // Private timers can be refreshed by snapshot reads (e.g. Premium sessions).
  // Compare their current values each time; reuse text only within this call.
  const meChanges={};for(const [k,value]of Object.entries(snapshot.me||{})){const text=JSON.stringify(value);privateTexts?.set(k,text);if(first||this.me.get(k)!==text){meChanges[k]=value;this.me.set(k,text);}}
  const meRemoved=[];for(const key of this.me.keys())if(!Object.hasOwn(snapshot.me||{},key)){meRemoved.push(key);this.me.delete(key);}if(first)frame.me=meChanges;else {frame.meChanges=meChanges;if(meRemoved.length)frame.meRemoved=meRemoved;}
  for(const [k,v]of Object.entries(snapshot)){if(['owned','players','me'].includes(k))continue;const text=json(v);if(first||this.fields.get(k)!==text){frame[k]=v;this.fields.set(k,text);}}
  return frame;
 }
 // Reuse the JSON already validated for delta comparison; transport still has
 // exactly the same shape. Keys and every value come through JSON.stringify.
 encodeText(snapshot,globalOwned=null,envelope=null){
  const privateTexts=new Map(),frame=this.encode(snapshot,globalOwned,privateTexts),context=snapshotContext(snapshot),json=v=>fragmentJSON(context,v);
  const text=objectJSON(frame,(value,key)=>{
   if(key==='me'||key==='meChanges')return objectJSON(value,(_,k)=>privateTexts.get(k));
   if(['owned','ownedChanges','playersChanges'].includes(key))return objectJSON(value,json);
   if(key==='players')return '['+value.map(json).join(',')+']';
   return json(value);
  });
  return envelope?objectJSON({...envelope,frame:null},(v,k)=>k==='frame'?text:JSON.stringify(v)):text;
 }
}

// A full world frame can arrive after a newer, compact navigation acknowledgement.
// Accept unrelated fields while keeping the latest authoritative motion revision.
function mergePlayer(previous,next,full=false){
 if(!previous)return next;
 const merged=full?{...next}:{...previous,...next};
 if(previous.motion&&next.motion&&next.motion.revision<previous.motion.revision)
  for(const key of ['pos','route','motion','motionRevision','heading','moving','speed','vehicle'])
   if(key in previous)merged[key]=previous[key];
 return merged;
}
function mergeWorldState(previous,next){
 if(previous&&Number.isFinite(next.now)&&next.now<previous.now)return previous;
 if(next.owned&&next.me&&next.players){
  const oldPlayers=new Map((previous?.players||[]).map(p=>[p.id,p]));
  return {...next,me:mergePlayer(previous?.me,next.me,true),players:next.players.map(p=>mergePlayer(oldPlayers.get(p.id),p,true)),...(next.scope&&previous?{owned:{...previous.owned,...next.owned}}:{})};
 }
 const owned={...(previous?.owned||{}),...(next.ownedChanges||{})};for(const id of next.ownedRemoved||[])delete owned[id];
 const players=new Map((previous?.players||[]).map(p=>[p.id,p]));for(const [id,p]of Object.entries(next.playersChanges||{}))players.set(id,mergePlayer(players.get(id),p,true));for(const id of next.playersRemoved||[])players.delete(id);
 if(next.players)for(const p of next.players)players.set(p.id,mergePlayer(players.get(p.id),p,true));
 if(next.movement)players.set(next.movement.id,mergePlayer(players.get(next.movement.id),next.movement));
 const {ownedChanges,ownedRemoved,playersChanges,playersRemoved,meChanges,meRemoved,statsChanges,movement,...frame}=next;
 const priorMe={...previous?.me};for(const key of meRemoved||[])delete priorMe[key];let me=mergePlayer(priorMe,{...meChanges,...next.me});
 if(movement?.id===me?.id)me=mergePlayer(me,movement);
 return {...previous,...frame,...(statsChanges?{stats:{...previous?.stats,...frame.stats,...statsChanges}}:{}),me,players:[...players.values()],owned};
}

// Compact action replies do not contain plantation state. A newer reply must
// not make a delayed, otherwise new ownership delta disappear permanently.
// Track these independent fields without exposing bookkeeping in game state.
const cartelFieldTimes=new WeakMap();
export function mergeState(previous,next){
 let merged=mergeOwnership(previous,next,mergeWorldState(previous,next));
 const times={...cartelFieldTimes.get(previous)},at=Number.isFinite(next.now)?next.now:previous?.now||0;
 for(const key of ['plantations','clans','cartel','headquarters','territoryOverview','gearMarket','gearOffers']){
  const prior=times[key]??previous?.now??-Infinity;
  if(Object.hasOwn(next,key)){
   const value=at>=prior?next[key]:previous?.[key];
   if(merged[key]!==value)merged={...merged,[key]:value};
   times[key]=Math.max(prior,at);
  }else if(previous&&Object.hasOwn(previous,key)){if(merged[key]!==previous[key])merged={...merged,[key]:previous[key]};if(times[key]===undefined)times[key]=previous.now??0;}
 }
 cartelFieldTimes.set(merged,times);
 return merged;
}
