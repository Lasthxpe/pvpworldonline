import {failure,requireValue,digest} from './values.js';

export class QuoteCache{
 constructor({now=Date.now,maxEntries=32,maxWaiters=128}={}){
  requireValue(Number.isInteger(maxEntries)&&maxEntries>=1&&maxEntries<=64,'cache_configuration');
  requireValue(Number.isInteger(maxWaiters)&&maxWaiters>=1&&maxWaiters<=512,'cache_configuration');
  Object.assign(this,{now,maxEntries,maxWaiters});this.entries=new Map();this.pending=new Map();this.metrics={hits:0,misses:0,refreshes:0,rejected:0,coalesced:0};
 }
 key(policy,kind){return digest([kind,policy.asset,policy.wallet,policy.network,policy.minimumDeposit,policy.minimumConfirmations,policy.maxFeePercent,policy.environment,policy.verificationProfile??null,digest([policy.key??'',policy.password??''])]);}
 async get(key,ttl,load){
  requireValue(Number.isSafeInteger(ttl)&&ttl>0&&ttl<=900000,'cache_ttl');
  const cached=this.entries.get(key);
  if(cached&&cached.expiresAt>this.now()){this.metrics.hits++;this.entries.delete(key);this.entries.set(key,cached);return {value:structuredClone(cached.value),at:cached.at,expiresAt:cached.expiresAt,cached:true};}
  let pending=this.pending.get(key);
  if(pending){if(pending.waiters>=this.maxWaiters){this.metrics.rejected++;throw failure('quote_waiters_full',503);}pending.waiters++;this.metrics.coalesced++;}
  else{
   if(this.pending.size>=this.maxEntries){this.metrics.rejected++;throw failure('quote_refresh_full',503);}
   this.metrics.misses++;this.metrics.refreshes++;pending={waiters:1};
   pending.promise=Promise.resolve().then(load).then(value=>{
    const row={value:structuredClone(value),at:this.now(),expiresAt:this.now()+ttl};this.entries.set(key,row);
    while(this.entries.size>this.maxEntries)this.entries.delete(this.entries.keys().next().value);
    return row;
   }).finally(()=>this.pending.delete(key));this.pending.set(key,pending);
  }
  try{const row=await pending.promise;return {...row,value:structuredClone(row.value),cached:false};}finally{pending.waiters--;}
 }
 clear(){this.entries.clear();}
 diagnostics(){return {...this.metrics,hitRate:this.metrics.hits/Math.max(1,this.metrics.hits+this.metrics.misses+this.metrics.coalesced),entries:this.entries.size,pending:this.pending.size,oldestDataAgeMs:Math.max(0,...[...this.entries.values()].map(row=>this.now()-row.at))};}
}
