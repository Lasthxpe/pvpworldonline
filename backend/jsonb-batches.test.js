import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {jsonbBatches,jsonbBulk,JSONB_BATCH_BYTES,JSONB_BATCH_ROWS} from './jsonb-batches.js';
import {PostgresStore,diff,diffOwned} from './store.js';

test('batch boundaries use final UTF-8 encoding including escapes, commas and brackets',()=>{
 const rows=Array.from({length:37},(_,id)=>({id,text:'Я😀\n"\\\u0000'.repeat(4)}));
 const maxBytes=Buffer.byteLength(JSON.stringify(rows.slice(0,3))),batches=[...jsonbBatches(rows,{maxBytes,maxRows:4})];
 assert.deepEqual(batches.flatMap(JSON.parse),rows);assert.ok(batches.length>10);
 for(const b of batches){assert.ok(Buffer.byteLength(b)<=maxBytes);assert.ok(JSON.parse(b).length<=4);}
 assert.deepEqual([...jsonbBatches([])],[]);
 const one={text:'😀'.repeat(50)},exact=Buffer.byteLength(JSON.stringify([one]));
 assert.equal([...jsonbBatches([one],{maxBytes:exact})][0],JSON.stringify([one]));
 assert.throws(()=>[...jsonbBatches([one],{maxBytes:exact-1})],{code:'JSONB_RECORD_TOO_LARGE'});
});
test('row limits, oversize records, invalid limits and non-encodable records fail safely',()=>{
 assert.deepEqual([...jsonbBatches(Array.from({length:4001},(_,i)=>({i})))].map(x=>JSON.parse(x).length),[2000,2000,1]);
 assert.throws(()=>[...jsonbBatches([{text:'x'.repeat(JSONB_BATCH_BYTES)}])],{code:'JSONB_RECORD_TOO_LARGE'});
 for(const limits of [{maxBytes:0},{maxBytes:JSONB_BATCH_BYTES+1},{maxRows:0},{maxRows:JSONB_BATCH_ROWS+1},{maxRows:1.5}])assert.throws(()=>[...jsonbBatches([],limits)]);
 assert.throws(()=>[...jsonbBatches([undefined])],/not encodable/);
});
test('queries remain sequential and extra placeholders and aggregated row counts survive batching',async()=>{
 const calls=[],client={async query(sql,args){calls.push(args);return {rowCount:JSON.parse(args[1]).length};}};
 assert.deepEqual(await jsonbBulk(client,'synthetic SQL','synthetic-world',[{i:1},{i:2},{i:3}],['reason',7],{maxRows:1}),{rowCount:3});
 assert.equal(calls.length,3);for(const args of calls)assert.deepEqual([args[0],...args.slice(2)],['synthetic-world','reason',7]);
 let visited=0;function* rows(){for(let i=0;i<100;i++){visited++;yield {i};}}
 await assert.rejects(jsonbBulk({query:async()=>{throw Error('synthetic SQL failure');}},'sql','test',rows(),[],{maxRows:2}),/synthetic SQL failure/);
 assert.equal(visited,3,'only current batch plus next boundary record are retained');
});
test('JSONB object reordering is a no-op, but array order and real fields still change',()=>{
 const original={id:'a',data:{cash:5,owner:'p',nested:{b:2,a:1},list:[1,2]}};
 const old=new Map([['a',JSON.stringify(original)]]),reordered={data:{list:[1,2],nested:{a:1,b:2},owner:'p',cash:5},id:'a'};
 assert.equal(diff(old,[reordered],x=>x.id).changed.length,0);
 reordered.data.list.reverse();assert.equal(diff(old,[reordered],x=>x.id).changed.length,1);
 const owned={a:{owner:'p',cash:5}},base=new Map([['a',JSON.stringify({data:{cash:5,owner:'p'},cash:5,owner_id:'p',building_id:'a'})]]);
 assert.equal(diffOwned(base,owned,['a']).changed.length,0);owned.a.cash++;assert.equal(diffOwned(base,owned,['a']).changed.length,1);
 assert.throws(()=>diff(new Map(),[{id:'duplicate'},{id:'duplicate'}],x=>x.id),/Duplicate persistence/);
});
test('later ownership-batch failure rolls back and leaves all persistence baselines/revisions unchanged',async()=>{
 const store=new PostgresStore({databaseURL:'unused',world:'synthetic'}),state={players:{},owned:{}};
 for(let i=0;i<4500;i++)state.owned['house-'+i]={owner:null,cash:i};
 const calls=[];let ownershipBatches=0;
 store.writer={async query(sql,args){calls.push(sql);if(sql.startsWith('INSERT INTO building_ownership')&&++ownershipBatches===2)throw Error('injected second batch failure');return {rowCount:args?.[1]&&typeof args[1]==='string'&&args[1][0]==='['?JSON.parse(args[1]).length:1};}};
 const baseline=store.baseline.ownership;
 await assert.rejects(store.commit(state,{reason:'startup-migration'}),/injected second batch/);
 assert.equal(calls.at(-1),'ROLLBACK');assert.equal(calls.includes('COMMIT'),false);
 assert.equal(store.revision,0);assert.equal(store.baseline.ownership,baseline);assert.equal(baseline.size,0);assert.equal(store.ledgerSeen.size,0);assert.equal(store.financeSeen.size,0);
 assert.equal(store.commitPlan.ownership.changed,4500);
 assert.equal(store.commitPlan.writes.building_ownership.rows,4500);assert.equal(store.commitPlan.writes.building_ownership.attemptedBatches,2);assert.ok(store.commitPlan.writes.building_ownership.maxPayloadBytes<=JSONB_BATCH_BYTES);
 ownershipBatches=-10;await store.commit(state,{reason:'startup-migration'});assert.equal(store.revision,1);assert.equal(store.baseline.ownership.size,4500);
 await store.commit(state,{reason:'startup-migration'});assert.equal(store.commitPlan.ownership.changed,0);
});
test('all store recordset operations use the bounded executor, including receipts, ledger, events and finance',()=>{
 const source=fs.readFileSync(new URL('./store.js',import.meta.url),'utf8');
 for(const line of source.split('\n').filter(line=>line.includes('jsonb_to_recordset(')))assert.ok(!line.includes('await c.query(')&&!line.includes('await this.pool.query('),line.slice(0,100));
});
test('11.6 million synthetic rows stream through bounded batches without a full-world array',{skip:process.env.PERSISTENCE_BATCH_SCALE!=='1',timeout:120000},()=>{
 const count=11600000;let total=0,max=0,batches=0;
 function* rows(){for(let i=0;i<count;i++)yield {building_id:'synthetic-'+i,owner_id:null,cash:0,data:{owner:null}};}
 for(const payload of jsonbBatches(rows())){const size=Buffer.byteLength(payload);max=Math.max(max,size);total+=JSON.parse(payload).length;batches++;assert.ok(size<=JSONB_BATCH_BYTES);}
 assert.equal(total,count);assert.equal(batches,Math.ceil(count/JSONB_BATCH_ROWS));console.log(JSON.stringify({syntheticRows:total,batches,maxPayloadBytes:max}));
});
