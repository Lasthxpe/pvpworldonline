import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PostgresStore} from '../store.js';
import {paymentFixture} from '../fixtures/payment-infrastructure.js';
import {Payments} from '../payments.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
const enabled=process.env.COINREMITTER_ISOLATED==='1';

test('PG17 malformed legacy evidence survives startup, checkpoint and restart with payments disabled or settlement configured',
 {skip:!enabled},async()=>{
 const options={databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-','')};
 let store=await new PostgresStore(options).open();
 try{
  const f=paymentFixture({store});await store.commit(f.game.state,{reason:'synthetic.initial'});
  const cases=[];for(const field of ['attempts','reviews','reconciliation'])for(const value of [null,42,[],{entry:null},{entry:42},{entry:[]}])cases.push({field,value});
  for(const [index,{field,value}]of cases.entries()){
   const row={id:'malformed-'+index,player:'synthetic-0',mode:'live',createdAt:f.now(),status:'waiting',checks:[],[field]:value};
   await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders',$2,$3)",[store.world,row.id,row]);
  }
  // Malformed credited summaries are outside active-age selection, but still
  // must retain an explicit diagnostic warning after cold aggregate loading.
  await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders','credited-malformed',$2)",[store.world,{id:'credited-malformed',player:'synthetic-0',mode:'live',createdAt:f.now(),creditedAt:f.now(),reviews:{entry:null},reconciliation:[]}]);
  const evidence=await store.pool.query("SELECT id,md5(data::text) AS hash FROM world_records WHERE world_id=$1 AND kind='paymentOrders' ORDER BY id",[store.world]);
  const receipts=Number((await store.pool.query('SELECT count(*) AS n FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].n);
  await store.close();store=await new PostgresStore(options).open();
  for(const settlementEnabled of [false,true]){
   const state=await store.load();assert.equal(await store.health(),true);const reopened=paymentFixture({store,state});let calls=0;
   const payments=new Payments(reopened.runtime,{enabled:false,settlementEnabled,mode:'live'},()=>{calls++;throw Error('External calls forbidden');},{now:reopened.now});
   await store.paymentRecords.refreshLegacyHealth(reopened.now());const result=payments.diagnostics();assert.equal(result.diagnosticsIncomplete,true);assert.ok(result.unclassifiedRecords>0);assert.equal(calls,0);
   await reopened.runtime.run(()=>{},{reason:'synthetic.startup-checkpoint'});
   assert.deepEqual((await store.pool.query("SELECT id,md5(data::text) AS hash FROM world_records WHERE world_id=$1 AND kind='paymentOrders' ORDER BY id",[store.world])).rows,evidence.rows);
   assert.equal(reopened.game.state.players['synthetic-0'].commerce.balanceCents,0);assert.equal(Number((await store.pool.query('SELECT count(*) AS n FROM command_receipts WHERE world_id=$1',[store.world])).rows[0].n),receipts);reopened.service.stop();
  }
  await store.close();store=await new PostgresStore(options).open();await store.load();assert.equal(store.paymentRecords.legacyDiagnostics('live').diagnosticsIncomplete,true);
 }finally{await store.close();}
});

test('actual isolated application becomes ready with malformed legacy evidence and payments disabled',
 {skip:!enabled,timeout:60000},async()=>{
 const options={databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'coinremitter-test-'+crypto.randomUUID().replaceAll('-','')};
 const store=await new PostgresStore(options).open();let before;
 try{
  const f=paymentFixture({store});delete f.game.state.coinremitterExperiment;
  await store.commit(f.game.state,{reason:'synthetic.startup-fixture'});
  await store.pool.query("INSERT INTO world_records(world_id,kind,id,data) VALUES($1,'paymentOrders','malformed-startup',$2)",[store.world,{id:'malformed-startup',player:'synthetic-0',mode:'live',createdAt:Date.now(),checks:['12345'],attempts:{'12345':null}}]);
  before=(await store.pool.query("SELECT md5(data::text) AS hash FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND id='malformed-startup'",[store.world])).rows[0].hash;
 }finally{await store.close();}
 const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-legacy-startup-')),socket=net.createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 const env={};for(const key of ['PATH','Path','SystemRoot','WINDIR','COMSPEC','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'])if(process.env[key])env[key]=process.env[key];
 const metrics=crypto.randomUUID()+crypto.randomUUID();Object.assign(env,{NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),PUBLIC_ORIGIN:'http://127.0.0.1:'+port,DATABASE_URL:options.databaseURL,WORLD_ID:options.world,SAVE_FILE:path.join(temporary,'synthetic.json'),WORLD_CACHE_DIR:path.join(temporary,'cache'),AI_PLAYERS:'0',COINREMITTER_MODE:'disabled',NOWPAYMENTS_ENABLED:'0',NOWPAYMENTS_SETTLEMENT_ENABLED:'0',METRICS_TOKEN:metrics});
 const child=spawn(process.execPath,['--import','./scripts/payment-test-network.mjs','server.js'],{cwd:process.cwd(),env,stdio:['ignore','ignore','pipe']});child.stderr.resume();
 let exited=false;const exit=new Promise(resolve=>child.once('exit',code=>{exited=true;resolve(code);}));
 try{
  const deadline=Date.now()+45000;let ready=false;
  while(Date.now()<deadline&&!exited){try{ready=(await fetch('http://127.0.0.1:'+port+'/api/ready',{signal:AbortSignal.timeout(1000)})).ok;if(ready)break;}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
  assert.equal(ready,true,'Isolated application readiness');
  const response=await fetch('http://127.0.0.1:'+port+'/api/metrics',{headers:{authorization:'Bearer '+metrics},signal:AbortSignal.timeout(3000)});assert.equal(response.status,200);
  const status=await response.json();assert.equal(status.payments.diagnosticsIncomplete,true);assert.equal(status.payments.settlementEnabled,false);assert.equal(status.coinremitter.checkoutEnabled,false);
 }finally{if(!exited)child.kill('SIGTERM');await exit;}
 const reopened=await new PostgresStore(options).open();
 try{
  assert.equal((await reopened.pool.query("SELECT md5(data::text) AS hash FROM world_records WHERE world_id=$1 AND kind='paymentOrders' AND id='malformed-startup'",[reopened.world])).rows[0].hash,before);
  assert.equal(Number((await reopened.pool.query('SELECT count(*) AS n FROM command_receipts WHERE world_id=$1',[reopened.world])).rows[0].n),0);
 }finally{await reopened.close();}
});
