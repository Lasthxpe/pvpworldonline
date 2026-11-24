import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Pool} from 'pg';
import {PostgresStore} from '../store.js';
import {tokenHash} from '../security.js';
import {activeUntil} from './admission.js';
const enabled=process.env.COINREMITTER_ISOLATED==='1';

async function legacyDatabase(ambiguous,operation){
 const url=new URL(process.env.COINREMITTER_TEST_DATABASE_URL);assert.equal(url.hostname,'127.0.0.1');
 const database='coinremitter_upgrade_'+crypto.randomUUID().replaceAll('-','');assert.match(database,/^coinremitter_upgrade_[a-f0-9]{32}$/);
 const admin=new Pool({connectionString:url.href});let pool,store;
 try{
  await admin.query('CREATE DATABASE '+database);url.pathname='/'+database;pool=new Pool({connectionString:url.href});
  await pool.query('CREATE TABLE schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  const files=(await fs.readdir(new URL('../migrations/',import.meta.url))).filter(file=>file.endsWith('.sql')&&!file.startsWith('020-')).sort();assert.equal(files.length,19);
  for(const file of files){const sql=await fs.readFile(new URL('../migrations/'+file,import.meta.url),'utf8');await pool.query(sql);await pool.query('INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)',[file,tokenHash(sql)]);}
  const world='coinremitter-test-'+crypto.randomUUID().replaceAll('-','');await pool.query('INSERT INTO worlds(id) VALUES($1)',[world]);
  for(let i=0;i<2;i++)await pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders',$2,$3)",[world,'legacy-'+i,{id:'legacy-'+i,player:'synthetic-'+i,requestId:'legacy-request-'+i,mode:'live',paymentId:ambiguous?'12345':String(12345+i),attempts:{[ambiguous?'12345':String(12345+i)]:{actuallyPaid:'0'}}}]);
  const before=await pool.query("SELECT id,md5(data::text) AS hash FROM world_records ORDER BY id");
  store=new PostgresStore({databaseURL:url.href,world});await operation({pool,store,before,world});
 }finally{
  if(store?.writer)await store.close();await pool?.end();
  // Only the exact random database allocated above; never a caller database.
  await admin.query('DROP DATABASE '+database);await admin.end();
 }
}
test('PG17 upgrades populated v19 non-destructively and preserves every original migration checksum',
 {skip:!enabled},()=>legacyDatabase(false,async({pool,store,before,world})=>{
  const checksums=(await pool.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
  await store.open();assert.deepEqual((await pool.query('SELECT version,checksum FROM schema_migrations WHERE version<>$1 ORDER BY version',['020-payment-infrastructure.sql'])).rows,checksums);
  assert.deepEqual((await pool.query('SELECT id,md5(data::text) AS hash FROM world_records ORDER BY id')).rows,before.rows);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM payment_bindings WHERE world_id=$1',[world])).rows[0].n,2);
 }));
test('PG17 ambiguous legacy binding aborts migration atomically without deleting evidence or retaining writer lock',
 {skip:!enabled},()=>legacyDatabase(true,async({pool,store,before,world})=>{
  await assert.rejects(store.open(),{code:'23505'});assert.equal(store.pool,null);assert.equal(store.writer,null);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n,19);
  assert.equal((await pool.query("SELECT to_regclass('public.payment_bindings') AS name")).rows[0].name,null);
  assert.deepEqual((await pool.query('SELECT id,md5(data::text) AS hash FROM world_records ORDER BY id')).rows,before.rows);
  const client=await pool.connect();try{assert.equal((await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired',['mapwars-world:'+world])).rows[0].acquired,true);}finally{client.release(true);}
 }));
test('PG17 active-admission projection matches JavaScript for terminal, pending, funded and malformed legacy values',
 {skip:!enabled},async()=>{
  const store=await new PostgresStore({databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-','')}).open();
  try{
   const cases=[{}, {status:'credited'}, {status:'credited',creditedAt:1},{status:'creating'}, {provider:'coinremitter',createdAt:1800000000000},
    {status:'expired'}, {status:'failed',observation:{money:{paid:'1'}}}, {observation:{money:{paid:'invalid'}}},
    {observation:{status:'Paid',money:{paid:'0'}}}, {attempts:{x:{actuallyPaid:'0'}}}, {attempts:{x:{}}},
    {status:'creation_rejected'}, {recordType:'coinremitterBinding'}, {createdAt:'bad'}, {compatibilityExpiresAt:'1800000000010'},
    {attempts:[{actuallyPaid:'1'}]}, {attempts:{x:null}}, {observation:{money:{paid:null}}},{provider:'coinremitter',createdAt:Number.MAX_SAFE_INTEGER-2000000},
    {creditedAt:'no',observation:{status:'Expired'}}, {attempts:{x:{actuallyPaid:'0.00000000000000000000000000001'}}}];
   for(const value of cases){const sql=Number((await store.pool.query('SELECT pvp_payment_active_until($1::jsonb) AS n',[JSON.stringify(value)])).rows[0].n);assert.equal(activeUntil(value),sql,JSON.stringify(value));}
   for(const value of [null,false,true,0,-1,1,'','0','legacy-invalid',[],{},'false'])assert.equal((await store.pool.query('SELECT pvp_payment_truthy($1::jsonb) AS value',[JSON.stringify(value)])).rows[0].value,!!value);
  }finally{await store.close();}
 });
