// Ownership arrives both in streamed deltas and in action replies. A newer
// wallet/movement reply must not discard an otherwise new capture delta.
const rowTimes=new WeakMap(),removedByState=new WeakMap();
export function mergeOwnership(previous,next,result){
 const rows=next.owned||next.ownedChanges,removed=next.ownedRemoved||[],at=Number.isFinite(next.now)?next.now:previous?.now||0;
 let tombstones=removedByState.get(previous)||new Map(),copied=false;
 const remember=id=>{if(!copied){tombstones=new Map(tombstones);copied=true;}tombstones.delete(id);tombstones.set(id,at);if(tombstones.size>2048)tombstones.delete(tombstones.keys().next().value);};
 if(previous&&at<previous.now){
  let owned=previous.owned||{},changed=false;
  const write=()=>{if(!changed){owned={...owned};changed=true;}};
  for(const [id,row]of Object.entries(rows||{})){
   const before=owned[id],last=before?(rowTimes.get(before)??previous.now):(tombstones.get(id)??-Infinity);
   if(row&&typeof row==='object'&&at>=last){write();owned[id]=row;rowTimes.set(row,at);}
  }
  for(const id of removed){const before=owned[id],last=before?(rowTimes.get(before)??previous.now):(tombstones.get(id)??-Infinity);if(at>=last){if(before){write();delete owned[id];}remember(id);}}
  if(changed)result={...result,owned};
 }else{
  for(const row of Object.values(rows||{}))if(row&&typeof row==='object')rowTimes.set(row,at);
  for(const id of removed)remember(id);
  if(next.owned&&!next.scope&&previous)for(const id of Object.keys(previous.owned||{}))if(!Object.hasOwn(next.owned,id))remember(id);
 }
 removedByState.set(result,tombstones);return result;
}
