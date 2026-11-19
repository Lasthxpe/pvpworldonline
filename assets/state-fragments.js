// A context represents one committed snapshot epoch, never merely its clock.
// Runtime clears the engine context after commits/rollback; camera-only views
// may safely share it. Plain snapshots deliberately get no identity memoization.
const contexts=new WeakMap(),epochs=new WeakMap(),stable=new WeakMap(),copies=new WeakMap(),stableDerived=new WeakMap(),publicRows=new Map();
const MAX_ENTRIES=8192,MAX_CHARS=4*1024*1024;
export function shareSnapshot(snapshot,context){if(context)contexts.set(snapshot,context);return snapshot;}
export function snapshotContext(snapshot){return contexts.get(snapshot);}
function epoch(context){if(!context)return null;let cache=epochs.get(context);if(!cache){cache={json:new WeakMap(),derived:new WeakMap(),entries:0,chars:0,hits:0,misses:0};epochs.set(context,cache);}return cache;}
export function fragmentJSON(context,value){
 if(value&&typeof value==='object'&&stable.has(value))return stable.get(value);
 if(!value||typeof value!=='object')return JSON.stringify(value);
 const cache=epoch(context),prior=cache?.json.get(value);if(prior!==undefined){cache.hits++;return prior;}
 const text=JSON.stringify(value);if(cache){cache.misses++;if(text!==undefined&&cache.entries<MAX_ENTRIES&&cache.chars+text.length<=MAX_CHARS){cache.json.set(value,text);cache.entries++;cache.chars+=text.length;}}
 return text;
}
export function derivedFragment(context,source,key,build){
 if(source&&stable.has(source)){let variants=stableDerived.get(source);if(variants?.has(key))return variants.get(key);const value=build();if(!variants){variants=new Map();stableDerived.set(source,variants);}if(variants.size<2)variants.set(key,value);return value;}
 const cache=epoch(context);if(!cache||!source||typeof source!=='object')return build();
 const variants=cache.derived.get(source);if(variants?.has(key)){cache.hits++;return variants.get(key);}
 const value=build();if(cache.entries<MAX_ENTRIES){const map=variants||new Map();map.set(key,value);cache.derived.set(source,map);cache.entries++;}return value;
}
// Only use for detached, recursively frozen output owned by a bounded cache.
export function stableFragment(value){
 const freeze=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const child of Object.values(v))freeze(child);Object.freeze(v);}return v;};
 freeze(value);const text=Array.isArray(value)?JSON.stringify(value):'{'+Object.entries(value).flatMap(([key,child])=>{const text=child&&typeof child==='object'&&stable.has(child)?stable.get(child):JSON.stringify(child);return text===undefined?[]:[JSON.stringify(key)+':'+text];}).join(',')+'}';stable.set(value,text);return value;
}
// The food-service catalog is already identity-cached by foodServicePoints.
// Detach before freezing so no gameplay/source object becomes immutable.
export function staticFragmentCopy(source){let value=copies.get(source);if(!value){value=stableFragment(structuredClone(source));copies.set(source,value);}return value;}
export function fragmentCacheStats(context){const c=epoch(context);return c?{entries:c.entries,chars:c.chars,hits:c.hits,misses:c.misses,maxEntries:MAX_ENTRIES,maxChars:MAX_CHARS}:null;}

// Bounded FIFO of public ownership fields only; never retains raw world rows.
export function publicOwnershipFragment(id,row){let cached=publicRows.get(id);if(cached&&cached.owner===row.owner&&cached.stars===row.stars&&cached.security===row.security)return cached.value;
 const value=stableFragment({owner:row.owner,stars:row.stars,security:row.security});if(publicRows.size>=8192&&!publicRows.has(id))publicRows.delete(publicRows.keys().next().value);publicRows.set(id,{owner:row.owner,stars:row.stars,security:row.security,value});return value;}
export function isStableFragment(value){return value&&typeof value==='object'&&stable.has(value);}
export function publicOwnershipCacheStats(){return {entries:publicRows.size,maxEntries:8192};}
