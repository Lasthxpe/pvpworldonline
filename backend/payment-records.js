import {isDeepStrictEqual} from 'node:util';
import {purchaseView} from './coinremitter/purchase-public.js';
import {legacySummary,legacyAges} from './payment-legacy-monitoring.js';
import {historyPosition,historyCursor} from './payment-history-page.js';

const prefix='paymentOrders:';
export class PaymentRecords{
 constructor(store,{maxResident=256,maxBytes=16*1024*1024}={}){
  Object.assign(this,{store,maxResident,maxBytes});this.pins=new Map();this.paidPlayers=new Set();this.policies=[];this.total=0;
  this.metrics={queries:0,hydrated:0,evicted:0,residentBytes:0};
  this.legacyCounts={};this.legacyHealth={};
  this.summary={orders:0,delivered:0,uncertain:0,halted:0,failing:0,review:0};this.health={pending:0,overdue:0,oldestUnverifiedMs:0,incomplete:false};
 }
 async query(sql,params=[]){this.metrics.queries++;return this.store.pool.query(sql,[this.store.world,...params]);}
 async initialize(){
  const {rows}=await this.query("SELECT DISTINCT r.data->>'player' AS player FROM world_records r JOIN characters c ON c.world_id=r.world_id AND c.id=r.data->>'player' WHERE r.world_id=$1 AND r.kind='paymentOrders' AND r.data->>'mode'='live' AND pvp_payment_truthy(r.data->'creditedAt')");
  this.paidPlayers=new Set(rows.map(row=>row.player));
  const result=await this.query("SELECT count(*)::text AS count FROM world_records WHERE world_id=$1 AND kind='paymentOrders'");this.total=Number(result.rows[0].count);
  const policy=await this.query("SELECT DISTINCT data->>'asset' AS asset,data->>'wallet' AS wallet,data->>'mode' AS mode,data->>'verificationProfile' AS profile FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'provider'='coinremitter' LIMIT 129");
  if(policy.rows.length>128)throw Error('Payment wallet history requires operator review');this.policies=policy.rows;
  const summary=await this.query("SELECT count(*)::int AS orders,count(*) FILTER(WHERE pvp_payment_integer(data->>'creditedAt')>0)::int AS delivered,count(*) FILTER(WHERE data->>'status' IN ('creating','creation_unknown'))::int AS uncertain,count(*) FILTER(WHERE data#>>'{reconciliation,halted}'='true')::int AS halted,count(*) FILTER(WHERE pvp_payment_integer(data#>>'{reconciliation,failures}')>0)::int AS failing,count(*) FILTER(WHERE pvp_payment_review(data))::int AS review FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'provider'='coinremitter' AND data->>'mode'='live'");this.summary=summary.rows[0];
  await this.refreshHealth(Date.now());
  const legacy=await this.query("SELECT coalesce(data->>'mode','') AS mode,coalesce(sum((SELECT count(*) FROM jsonb_each(CASE WHEN jsonb_typeof(data->'reviews')='object' THEN data->'reviews' ELSE '{}'::jsonb END) r WHERE r.value->>'state'='open')),0)::int AS reviews,coalesce(sum((SELECT count(*) FROM jsonb_each(CASE WHEN jsonb_typeof(data->'reconciliation')='object' THEN data->'reconciliation' ELSE '{}'::jsonb END) r WHERE r.value->>'halted'='true')),0)::int AS halted,bool_or((data ? 'reviews' AND (jsonb_typeof(data->'reviews')<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(data->'reviews')='object' THEN data->'reviews' ELSE '{}'::jsonb END) r WHERE jsonb_typeof(r.value)<>'object'))) OR (data ? 'reconciliation' AND (jsonb_typeof(data->'reconciliation')<>'object' OR EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(data->'reconciliation')='object' THEN data->'reconciliation' ELSE '{}'::jsonb END) r WHERE jsonb_typeof(r.value)<>'object')))) AS incomplete FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'provider','nowpayments')='nowpayments' AND coalesce(data->>'recordType','')<>'coinremitterBinding' GROUP BY coalesce(data->>'mode','')");
  for(const row of legacy.rows)this.legacyCounts[row.mode]={reviewCases:row.reviews,haltedAttempts:row.halted,diagnosticsIncomplete:!!row.incomplete};
  await this.refreshLegacyHealth(Date.now());
 }
 async read(id){const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND id=$2",[id]);return rows[0]?.data??null;}
 async request(player,request,provider='nowpayments'){
  const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'provider','nowpayments')=$2 AND data->>'player'=$3 AND data->>'requestId'=$4 LIMIT 2",[provider,player,request]);
  if(rows.length>1)throw Error('Ambiguous payment request');return rows[0]?.data??null;
 }
 async invoice(providerId,invoice){
  const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'provider'='coinremitter' AND data->>'providerId'=$2 AND data->>'invoice'=$3 LIMIT 2",[providerId,invoice]);
  return rows.map(row=>row.data);
 }
 async history(player,{provider,limit=20}={}){
  if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('Payment history bound');
  if(!provider){const pages=await Promise.all(['coinremitter','nowpayments'].map(value=>this.history(player,{provider:value,limit})));return pages.flat().sort((a,b)=>(Number(b.createdAt)||0)-(Number(a.createdAt)||0)).slice(0,limit);}
  const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'player'=$2 AND coalesce(data->>'provider','nowpayments')=$4 ORDER BY pvp_payment_integer(data->>'createdAt') DESC,id LIMIT $3",[player,limit,provider]);
  const attention=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'player'=$2 AND coalesce(data->>'provider','nowpayments')=$3 AND pvp_payment_needs_attention(data) ORDER BY pvp_payment_integer(data->>'createdAt') DESC,id LIMIT $4",[player,provider,limit]);
  return [...new Map([...rows,...attention.rows].map(row=>[row.data.id,row.data])).values()];
 }
 async historyPage(player,{provider,mode,after,limit=20}={}){
  if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('Payment history bound');
  const {params,where}=historyQuery(player,{provider,mode,after,limit});
  const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'recordType','')<>'coinremitterBinding'"+(where.length?' AND '+where.join(' AND '):'')+" ORDER BY pvp_payment_integer(data->>'createdAt') DESC,id LIMIT $2",params);
  const orders=rows.slice(0,limit).map(row=>row.data);return {orders,next:rows.length>limit?historyCursor(orders.at(-1)):null};
 }
 async recent(provider,limit=50){
  if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('Payment history bound');
  const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'provider','nowpayments')=$2 ORDER BY pvp_payment_integer(data->>'createdAt') DESC,id LIMIT $3",[provider,limit]);
  const attention=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'provider','nowpayments')=$2 AND pvp_payment_needs_attention(data) ORDER BY pvp_payment_integer(data->>'createdAt') DESC,id LIMIT $3",[provider,limit]);
  return [...new Map([...rows,...attention.rows].map(row=>[row.data.id,row.data])).values()];
 }
 async activeCount(player,now,limit){
  const filter=player===null?'':" AND data->>'player'=$4";
  const {rows}=await this.query("SELECT count(*)::int AS count FROM (SELECT 1 FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND pvp_payment_active_until(data)>$2"+filter+" LIMIT $3) limited",player===null?[now,limit+1]:[now,limit+1,player]);return rows[0].count;
 }
 async recentCount(player,now,limit=5){
  const {rows}=await this.query("SELECT count(*)::int AS count FROM (SELECT 1 FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND data->>'player'=$2 AND pvp_payment_integer(data->>'createdAt')>$3 LIMIT $4) recent",[player,now-3600000,limit+1]);return rows[0].count;
 }
 async due(now,limit=8){
  const selected=[];
  for(let priority=0;priority<4&&selected.length<limit;priority++){
   const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND pvp_payment_priority(data)=$2 AND pvp_payment_due_at(data)<=$3 ORDER BY pvp_payment_due_at(data),id LIMIT $4",[priority,now,limit-selected.length]);selected.push(...rows.map(row=>row.data));
  }
  return selected;
 }
 async legacyDue(mode,now,limit=8){
  const {rows}=await this.query("SELECT data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'mode','')=$2 AND pvp_legacy_due_at(data)<=$3 AND pvp_legacy_should_check(data,$3) ORDER BY pvp_legacy_due_at(data),id LIMIT $4",[mode,now,limit]);return rows.map(row=>row.data);
 }
 async legacyBinding(mode,paymentId){const {rows}=await this.query("SELECT order_id FROM payment_bindings WHERE world_id=$1 AND provider='nowpayments' AND mode=$2 AND payment_id=$3",[mode,paymentId]);return rows[0]?.order_id;}
 async pin(runtime,id){
  this.pins.set(id,(this.pins.get(id)??0)+1);
  try{
   await runtime.enqueue(async()=>{
    const state=runtime.game.state;if(state.paymentOrders?.[id])return;
    const row=await this.read(id);if(!row)return;
    const text=JSON.stringify({kind:'paymentOrders',id,data:row});if(Buffer.byteLength(text)>this.maxBytes)throw Error('Payment record exceeds resident budget');
    this.trim(state,{reserveEntries:1,reserveBytes:Buffer.byteLength(text)});
    if(Object.keys(state.paymentOrders??{}).length>=this.maxResident+64||this.metrics.residentBytes+Buffer.byteLength(text)>this.maxBytes)throw Error('Payment working set busy');
    state.paymentOrders??={};state.paymentOrders[id]=row;this.store.baseline.records.set(prefix+id,text);this.metrics.hydrated++;
   });
  }catch(error){this.unpin(id);throw error;}
 }
 unpin(id){const count=(this.pins.get(id)??1)-1;if(count)this.pins.set(id,count);else this.pins.delete(id);}
 async withOrder(runtime,id,operation){
  await this.pin(runtime,id);
  try{return await operation();}finally{this.unpin(id);await runtime.enqueue(()=>this.trim(runtime.game.state)).catch(()=>{});}
 }
 trim(state,{reserveEntries=0,reserveBytes=0}={}){
  const entries=Object.entries(state.paymentOrders??{});let bytes=0;
  for(const [id,row]of entries)bytes+=Buffer.byteLength(this.store.baseline.records.get(prefix+id)??JSON.stringify(row));
  let resident=entries.length;
  for(const [id,row]of entries){
   if(resident+reserveEntries<=this.maxResident&&bytes+reserveBytes<=this.maxBytes)break;if(!this.canEvict(id,row))continue;
   const baseline=this.store.baseline.records.get(prefix+id);
   delete state.paymentOrders[id];this.store.baseline.records.delete(prefix+id);bytes-=Buffer.byteLength(baseline);resident--;this.metrics.evicted++;
  }
  this.metrics.residentBytes=bytes;
 }
 canEvict(id,row){if(this.pins.has(id))return false;const baseline=this.store.baseline.records.get(prefix+id);return !!baseline&&isDeepStrictEqual(JSON.parse(baseline).data,row);}
 async refreshHealth(now){
  const {rows}=await this.query("SELECT data->>'provider' AS provider,pvp_payment_integer(data->>'createdAt') AS created,pvp_payment_integer(data#>>'{reconciliation,lastSuccess}',pvp_payment_integer(data->>'createdAt')) AS last,pvp_payment_integer(data#>>'{reconciliation,nextAt}',pvp_payment_integer(data->>'createdAt')) AS next FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND pvp_payment_active_until(data)>$2 LIMIT 1025",[now]);
  const result={pending:0,overdue:0,oldestUnverifiedMs:0,incomplete:rows.length>1024};
  for(const row of rows){if(row.provider!=='coinremitter')continue;result.pending++;result.oldestUnverifiedMs=Math.max(result.oldestUnverifiedMs,Math.max(0,now-Number(row.last)));if(now>=Number(row.next)+120000)result.overdue++;}
  this.health=result;return result;
 }
 async refreshLegacyHealth(now){
  const {rows}=await this.query("SELECT jsonb_build_object('mode',data->>'mode','status',data->>'status','createdAt',data->'createdAt','creditedAt',data->'creditedAt','checks',coalesce(data->'checks','[]'::jsonb),'attempts',coalesce(data->'attempts','{}'::jsonb),'reviews',coalesce(data->'reviews','{}'::jsonb),'reconciliation',coalesce(data->'reconciliation','{}'::jsonb)) AS data FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND coalesce(data->>'provider','nowpayments')='nowpayments' AND pvp_payment_active_until(data)>$2 LIMIT 1025",[now]);
  for(const mode of ['live','sandbox','']){const health=legacyAges(rows.filter(row=>(row.data.mode??'')===mode).map(row=>row.data),now);this.legacyHealth[mode]={...health,diagnosticsIncomplete:health.diagnosticsIncomplete||rows.length>1024};}
 }
 legacyDiagnostics(mode){const summary=this.legacyCounts[mode]??{reviewCases:0,haltedAttempts:0},health=this.legacyHealth[mode]??{diagnosticsIncomplete:true};return {...summary,...health,diagnosticsIncomplete:!!summary.diagnosticsIncomplete||health.diagnosticsIncomplete,historicalRecords:this.total};}
 noteCommitted(rows,baseline){
  for(const row of rows){
   if(row.kind!=='paymentOrders')continue;
   if(row.data.mode==='live'&&row.data.creditedAt)this.paidPlayers.add(row.data.player);
   const previous=baseline.get(prefix+row.id);
   // A diagnostics fault after durable COMMIT must never turn success into an
   // apparent rollback. Keep checkout closed and retain the committed record.
   try{const old=previous?JSON.parse(previous).data:null;this.addSummary(old,-1);this.addSummary(row.data,1);this.addLegacySummary(old,-1);this.addLegacySummary(row.data,1);}catch{this.summaryIncomplete=true;}
   if(!previous)this.total++;
  }
 }
 addLegacySummary(order,sign){const values=legacySummary(order);if(!values)return;const count=this.legacyCounts[order.mode??'']??={reviewCases:0,haltedAttempts:0};for(const key of ['reviewCases','haltedAttempts'])count[key]+=sign*values[key];if(values.diagnosticsIncomplete)count.diagnosticsIncomplete=true;}
 addSummary(order,sign){
  if(order?.provider!=='coinremitter'||order.mode!=='live')return;
  const values={orders:1,delivered:Number(!!order.creditedAt),uncertain:Number(['creating','creation_unknown'].includes(order.status)),halted:Number(!!order.reconciliation?.halted),failing:Number(order.reconciliation?.failures>0),review:Number(purchaseView(order).reviewRequired)};
  for(const key of Object.keys(values))this.summary[key]+=sign*values[key];
 }
 monitoring(){const result={...this.summary,...this.health};result.incomplete=result.incomplete||!!this.summaryIncomplete;result.blockNewCheckout=result.incomplete||result.halted>0||(result.overdue>0&&result.oldestUnverifiedMs>=300000);result.attentionRequired=result.blockNewCheckout||[result.uncertain,result.failing,result.review,result.overdue].some(value=>value>0);return result;}
 diagnostics(state){return {...this.metrics,resident:Object.keys(state.paymentOrders??{}).length,pinned:this.pins.size,historicalRecordsAtLoad:this.total};}
}

export async function withPaymentOrder(runtime,id,operation){return runtime.store.paymentRecords?runtime.store.paymentRecords.withOrder(runtime,id,operation):operation();}
function historyQuery(player,{provider,mode,after,limit}){
 const position=historyPosition(after),params=[limit+1],where=[];
 for(const [expression,value]of [["data->>'player'",player],["coalesce(data->>'provider','nowpayments')",provider],["data->>'mode'",mode]]){
  if(value===null||value===undefined)continue;params.push(value);where.push(expression+'=$'+(params.length+1));
 }
 if(position){params.push(...position);where.push('(pvp_payment_integer(data->>\'createdAt\')<$'+params.length+' OR (pvp_payment_integer(data->>\'createdAt\')=$'+params.length+' AND id>$'+(params.length+1)+'))');}
 return {params,where};
}
