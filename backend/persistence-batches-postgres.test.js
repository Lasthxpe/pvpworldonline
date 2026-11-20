import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PostgresStore} from './store.js';
import {JSONB_BATCH_BYTES,JSONB_BATCH_ROWS} from './jsonb-batches.js';
import {Engine} from '../engine.js';
import {migrateSessions} from './security.js';
import {authState} from './account-service.js';
import {migrateRealDistricts} from '../contested-migration.js';
import {repairUSBuildingOwnership} from './us-building-repair.js';

// Opt-in ONLY. Never read DATABASE_URL or any existing production test setting.
const url=process.env.PERSISTENCE_BATCH_TEST_DATABASE_URL;
if(url){const target=new URL(url);if(!['127.0.0.1','localhost'].includes(target.hostname)||!/^\/pvp_persistence_test_[a-z0-9_]+$/.test(target.pathname))throw Error('Use a dedicated local synthetic persistence-test database');}
const point={id:'home',center:[35,32]},router={nearest:p=>({point:p}),route:(a,b)=>({points:[a,b]})};
const fixture=()=>{const g=new Engine([point],router),p=g.join('synthetic-player','Synthetic');p.firstCollect=true;g.state.realDistrictsVersion=1;g.state.usBuildingGeometryVersion=2;return {g,p};};
async function open(t){const s=await new PostgresStore({databaseURL:url,world:'synthetic-'+randomUUID()}).open();t.after(()=>s.close());assert.match((await s.pool.query('SHOW server_version')).rows[0].server_version,/^17\./);return s;}
function observe(s){const real=s.writer.query.bind(s.writer),stats={batches:0,maxBytes:0,maxRows:0,ownershipBatches:0};s.writer.query=async(sql,args)=>{if(sql.includes('jsonb_to_recordset(')){const bytes=Buffer.byteLength(args[1]),rows=JSON.parse(args[1]).length;assert.ok(bytes<=JSONB_BATCH_BYTES);assert.ok(rows<=JSONB_BATCH_ROWS);stats.batches++;stats.maxBytes=Math.max(stats.maxBytes,bytes);stats.maxRows=Math.max(stats.maxRows,rows);if(sql.startsWith('INSERT INTO building_ownership'))stats.ownershipBatches++;}return real(sql,args);};return stats;}

test('startup migration changes only eligible ownership rows, preserves cash and revisions on restart',{skip:!url,timeout:120000},async t=>{
 const s=await open(t),{g,p}=fixture(),now=Date.now()-3600000;
 for(let i=0;i<6001;i++)g.state.owned['synthetic-'+i]={owner:i<3001?p.id:null,stars:1,cash:0,...(i<3001?{incomeAt:now,incomeFactor:1,incomeCap:2}:{})};
 g.state.time=now;await s.commit(g.state);let state=await s.load();
 migrateSessions(state);authState(state);repairUSBuildingOwnership(state);migrateRealDistricts(state,new Map(),new Map());
 const restored=new Engine([point],router,state),stats=observe(s);
 await s.commit(restored.state,{reason:'startup-migration'});
 assert.equal(s.commitPlan.ownership.changed,3001,'ownerless cooldown rows need neither income timestamps nor accrual writes');
 assert.equal(stats.ownershipBatches,2);assert.ok(restored.state.players[p.id].box>0);
 const counts=await s.pool.query('SELECT revision,count(*)::int AS n FROM building_ownership WHERE world_id=$1 GROUP BY revision ORDER BY revision',[s.world]);
 assert.deepEqual(counts.rows.map(x=>[Number(x.revision),x.n]),[[1,3000],[2,3001]]);
 const rev=s.revision;await s.commit(restored.state,{reason:'startup-migration'});assert.equal(s.commitPlan.ownership.changed,0);assert.equal(s.revision,rev+1);
 console.log(JSON.stringify({startupChanged:3001,startupUnchanged:3000,ownershipBatches:2}));
});

test('later batch SQL failure and oversized record roll back world, ownership, ledger, events, receipts and baselines',{skip:!url,timeout:120000},async t=>{
 const s=await open(t),{g,p}=fixture();await s.commit(g.state);
 const baseline=s.baseline.ownership,revision=s.revision,ledgerSeen=s.ledgerSeen.get(p.id),financeSeen=s.financeSeen;
 const counts=async()=>{const r=await s.pool.query('SELECT (SELECT revision FROM worlds WHERE id=$1) AS revision,(SELECT count(*) FROM building_ownership WHERE world_id=$1) AS ownership,(SELECT count(*) FROM game_events WHERE world_id=$1) AS events,(SELECT count(*) FROM currency_ledger WHERE world_id=$1) AS ledger,(SELECT count(*) FROM player_ledger WHERE world_id=$1) AS journal,(SELECT count(*) FROM command_receipts WHERE world_id=$1) AS receipts',[s.world]);return r.rows[0];};
 const before=await counts();p.cash=10;p.ledger=[{at:Date.now(),type:'synthetic',delta:10,balance:10}];
 for(let i=0;i<4500;i++)g.state.owned['house-'+i]={owner:p.id,cash:i===2001?-1:0};
 const context={reason:'startup-migration',receipt:{player:p.id,id:'synthetic-once',signature:'test',result:{ok:true}}};
 await assert.rejects(s.commit(g.state,context),e=>e.code==='23514');
 assert.deepEqual(await counts(),before);assert.equal(s.revision,revision);assert.equal(s.baseline.ownership,baseline);assert.equal(baseline.size,0);assert.equal(s.ledgerSeen.get(p.id),ledgerSeen);assert.equal(s.financeSeen,financeSeen);
 g.state.owned['house-2001'].cash=0;g.state.owned['house-4000'].large='x'.repeat(JSONB_BATCH_BYTES);
 await assert.rejects(s.commit(g.state,context),e=>e.code==='JSONB_RECORD_TOO_LARGE');assert.deepEqual(await counts(),before);assert.equal(s.revision,revision);
 delete g.state.owned['house-4000'].large;await s.commit(g.state,context);
 const success=await counts();assert.equal(Number(success.ownership),4500);assert.equal(Number(success.receipts),1);assert.equal(Number(success.journal),1);
 const captureEvents=await s.pool.query("SELECT entity_id FROM game_events WHERE world_id=$1 AND event_type='building.captured' ORDER BY id",[s.world]);
 assert.deepEqual(captureEvents.rows.map(x=>x.entity_id),Array.from({length:4500},(_,i)=>'house-'+i));
 const committed=s.revision;await assert.rejects(s.commit(g.state,context),e=>e.code==='23505');assert.equal(s.revision,committed);assert.deepEqual(await counts(),success);
 const fetched=await s.receipts(g.state,[{player:p.id,id:'synthetic-once'}]);assert.equal(fetched.size,1);
 delete g.state.owned['house-0'];await s.commit(g.state);assert.equal(s.baseline.ownership.has('house-0'),false);assert.equal(Number((await counts()).ownership),4499);
});

test('duplicate receipts across batch boundaries roll back, then unique retry and batched reads retain one revision',{skip:!url,timeout:120000},async t=>{
 const s=await open(t),{g,p}=fixture();await s.commit(g.state);const revision=s.revision;p.cash=10;
 const receipts=Array.from({length:2001},(_,i)=>({player:p.id,id:'receipt-'+(i===2000?0:i),signature:'test',result:{ok:true}}));
 await assert.rejects(s.commit(g.state,{reason:'startup-migration',receipts}),e=>e.code==='23505');assert.equal(s.revision,revision);
 assert.equal(Number((await s.pool.query('SELECT revision FROM worlds WHERE id=$1',[s.world])).rows[0].revision),revision);
 assert.equal(Number((await s.pool.query('SELECT count(*) FROM command_receipts WHERE world_id=$1',[s.world])).rows[0].count),0);
 receipts[2000].id='receipt-2000';await s.commit(g.state,{reason:'startup-migration',receipts});
 assert.equal((await s.receipts(g.state,receipts)).size,2001);
 const revisions=await s.pool.query('SELECT DISTINCT revision FROM command_receipts WHERE world_id=$1',[s.world]);assert.deepEqual(revisions.rows.map(r=>Number(r.revision)),[revision+1]);
});

test('duplicate cartel-finance in a later batch rolls back prior finance and wallet writes',{skip:!url,timeout:120000},async t=>{
 const s=await open(t),{g,p}=fixture();await s.commit(g.state);const revision=s.revision;
 await s.pool.query("INSERT INTO cartel_finance(world_id,id,clan_id,event_type,at,data) VALUES($1,'finance-2001','synthetic','test',0,'{}')",[s.world]);
 g.state.cartelFinancePending=Array.from({length:2100},(_,i)=>({id:'finance-'+i,clanId:'synthetic',type:'test',at:0}));p.cash=10;
 await assert.rejects(s.commit(g.state,{reason:'startup-migration'}),/Повторное/);assert.equal(s.revision,revision);assert.equal(s.financeSeen.size,0);assert.equal(g.state.cartelFinancePending.length,2100);
 assert.equal(Number((await s.pool.query('SELECT count(*) FROM cartel_finance WHERE world_id=$1',[s.world])).rows[0].count),1);
 assert.equal(Number((await s.pool.query("SELECT balance FROM wallets WHERE world_id=$1 AND character_id=$2 AND currency='cash'",[s.world,p.id])).rows[0].balance),0);
});

test('aggregate ownership payload beyond 268435455 bytes persists with bounded PostgreSQL 17 batches',{skip:!url||process.env.PERSISTENCE_BATCH_SCALE!=='1',timeout:240000},async t=>{
 const s=await open(t),{g,p}=fixture(),padding='synthetic-only-'.repeat(2300),n=10000;
 // Deliberately reproduce the old unbounded parameter against disposable PG17.
 // This one large test-only string is never used by application persistence.
 let unbounded='['+Array(n).fill(JSON.stringify({data:{syntheticPadding:padding}})).join(',')+']';
 await assert.rejects(s.pool.query('SELECT count(*) FROM jsonb_to_recordset($1::jsonb) AS x(data jsonb)',[unbounded]),e=>e.code==='54000');unbounded=null;
 for(let i=0;i<n;i++)g.state.owned['large-'+i]={owner:p.id,cash:0,syntheticPadding:padding};
 const stats=observe(s);await s.commit(g.state,{reason:'startup-migration'});
 const aggregate=(await s.pool.query('SELECT sum(octet_length(data::text)) AS bytes,count(*) AS n,min(revision) AS lo,max(revision) AS hi FROM building_ownership WHERE world_id=$1',[s.world])).rows[0];
 assert.ok(Number(aggregate.bytes)>268435455);assert.equal(Number(aggregate.n),n);assert.equal(Number(aggregate.lo),1);assert.equal(Number(aggregate.hi),1);assert.ok(stats.ownershipBatches>2);
 const loaded=await s.load();await s.commit(loaded,{reason:'startup-migration'});assert.equal(s.commitPlan.ownership.changed,0);
 assert.equal(Number((await s.pool.query('SELECT count(*) FROM game_events WHERE world_id=$1 AND event_type=$2',[s.world,'building.captured'])).rows[0].count),n);
 console.log(JSON.stringify({postgres:17,syntheticOwnershipRows:n,aggregateDataBytes:Number(aggregate.bytes),...stats}));
});
