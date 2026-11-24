import fs from 'node:fs/promises';
import {writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {pathToFileURL} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {Pool} from 'pg';
import {PostgresStore} from '../backend/store.js';
import {paymentFixture} from '../backend/fixtures/payment-infrastructure.js';
import '../scripts/payment-test-network.mjs';

// Explicit frozen SOURCE only, fresh loopback PostgreSQL, controlled providers.
// No environment database URL, .env, saved credentials or production SSH.
const [pgModule,reference]=process.argv.slice(2);
if(!path.isAbsolute(pgModule??'')||!path.isAbsolute(reference??''))throw Error('Absolute PG17 module and frozen reference candidate required');
const root=path.resolve(import.meta.dirname,'..');if(root===path.resolve(reference))throw Error('Distinct reference required');
const manifest=JSON.parse(await fs.readFile(path.join(reference,'reports/payment-release-review-59f0c2b3-de58-44f1-a4cc-35ea85f90353/manifest.json')));
const entries=Array.isArray(manifest)?manifest:manifest.files;
for(const entry of entries){
 const relative=entry.path??entry.file;const expected=entry.sha256??entry.hash;
 if(!relative||!expected)throw Error('Unknown frozen manifest format');
 const bytes=await fs.readFile(path.join(reference,relative));if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('Frozen reference changed');
}
const {CoinremitterPurchases:Original}=await import(pathToFileURL(path.join(reference,'backend/coinremitter/purchase-service.js')));
const {PostgresStore:OriginalStore}=await import(pathToFileURL(path.join(reference,'backend/store.js')));
const output=path.join(root,'reports/payment-infrastructure-load-'+randomBytes(8).toString('hex'));await fs.mkdir(output,{recursive:true});
const result={synthetic:true,providerMocked:true,providerCallDelayMs:2,node:process.version,platform:process.platform,
 externalNetworkBlocked:true,realCredentialsUsed:false,quoteWaves:[],checkoutWaves:[],history:[],limitations:['Single workstation; no public network/browser rendering.','Checkout pressure intentionally uses 30ms provider queue / 100ms operation queue deadlines to bound overload qualification.','Cold cache has a declared 128-waiter ceiling; 500 simultaneous cold requests must be rejected predictably.','Both PostgreSQL comparisons share additive migration-020 indexes; source code differs, data matches.']};
const checkpoint=()=>writeFileSync(path.join(output,'measurements.json'),JSON.stringify(result,null,2));
process.on('uncaughtExceptionMonitor',error=>{result.completed=false;result.failureCode=String(error.code??'experiment_failed');checkpoint();});checkpoint();
const delay=()=>new Promise(resolve=>setTimeout(resolve,2));
function fixture(Service,users,infrastructure={}){
 const f=paymentFixture({Service,users,infrastructure});
 for(const adapter of Object.values(f.adapters))for(const [key,fn]of Object.entries(adapter))adapter[key]=async(...args)=>{await delay();return fn(...args);};
 return f;
}
const percentile=(values,q)=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(values.length*q)-1]:null;
async function wave(count,operation){
 const errors={},all=[],successful=[],start=performance.now();
 await Promise.all(Array.from({length:count},async(_,i)=>{const at=performance.now();try{await operation(i);successful.push(performance.now()-at);}catch(error){const code=error.code??error.paymentCode??'other';errors[code]=(errors[code]??0)+1;}finally{all.push(performance.now()-at);}}));
 return {requests:count,success:successful.length,rejected:count-successful.length,elapsedMs:performance.now()-start,p95SuccessfulMs:percentile(successful,.95),p99SuccessfulMs:percentile(successful,.99),p95AllMs:percentile(all,.95),errors};
}
for(const users of [10,50,100,500])for(const [variant,Service]of [['before',Original],['after',undefined]]){
 const f=fixture(Service,users);const cold=await wave(users,i=>f.service.quote('btc',1000+i)),coldCalls={...f.calls};
 const warm=await wave(users,i=>f.service.quote('btc',2000+i)),warmCalls=Object.fromEntries(Object.entries(f.calls).map(([key,n])=>[key,n-coldCalls[key]]));
 result.quoteWaves.push({variant,users,cold,coldCalls,warm,warmCalls,diagnostics:f.service.diagnostics(),memory:process.memoryUsage()});f.service.stop();
 const g=fixture(Service,users,{scheduler:{waitMs:30},work:{waitMs:100}});
 await g.service.quote('btc',1000);const before={...g.calls};
 const checkout=await wave(users,i=>g.service.create('synthetic-'+i,1000,'load-checkout-'+i,'btc'));
 result.checkoutWaves.push({variant,users,...checkout,calls:Object.fromEntries(Object.entries(g.calls).map(([key,n])=>[key,n-before[key]])),diagnostics:g.service.diagnostics()});g.service.stop();
 checkpoint();
}
result.defaultCapacity=[];
for(const [variant,Service]of [['before',Original],['after',undefined]]){
 const f=fixture(Service,10);await f.service.quote('btc',1000);const before={...f.calls};
 result.defaultCapacity.push({variant,users:10,...await wave(10,i=>f.service.create('synthetic-'+i,1000,'default-capacity-'+i,'btc')),calls:Object.fromEntries(Object.entries(f.calls).map(([key,n])=>[key,n-before[key]])),diagnostics:f.service.diagnostics()});f.service.stop();checkpoint();
}
{
 const f=fixture(undefined,100);await f.service.quote('btc',1000);globalThis.gc?.();const start=process.memoryUsage(),cpu=process.cpuUsage(),at=performance.now();
 for(let i=0;i<10;i++)await wave(500,n=>f.service.quote('btc',1000+n));globalThis.gc?.();
 const usage=process.cpuUsage(cpu);result.sustainedWarmQuotes={requests:5000,elapsedMs:performance.now()-at,cpuMs:(usage.user+usage.system)/1000,before:start,after:process.memoryUsage(),calls:f.calls,diagnostics:f.service.diagnostics()};f.service.stop();checkpoint();
}
// Sustained (virtual provider-window) reserve test through actual fresh checks.
{
 const f=fixture(undefined,4,{scheduler:{waitMs:30}}),orders=await Promise.all([0,1,2,3].map(i=>f.service.create('synthetic-'+i,1000,'reserve-check-'+i,'btc')));
 const remaining=35-f.service.scheduler.used.filter(row=>['quote','creation'].includes(row.kind)).length;
 for(let i=0;i<remaining;i++)await f.service.scheduler.run('quote','synthetic-no-http',async()=>null);
 const before=f.calls.get,at=performance.now();
 await Promise.all(orders.map(order=>f.service.check(order.id)));f.advance(1001);await Promise.all(orders.map(order=>f.service.check(order.id)));
 result.settlementReserve={virtualClock:true,totalBudget:55,reserved:20,used:f.service.scheduler.diagnostics().used,lowPriorityUsed:f.service.scheduler.used.filter(row=>['quote','creation'].includes(row.kind)).length,
  freshGets:f.calls.get-before,delivered:orders.filter(order=>f.game.state.paymentOrders[order.id].creditedAt).length,elapsedMs:performance.now()-at,diagnostics:f.service.diagnostics()};f.service.stop();
}
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-payment-load-')),password=randomBytes(24).toString('hex');
const {default:PG}=await import(pathToFileURL(pgModule));const pg=new PG({databaseDir:path.join(directory,'postgres'),port,user:'postgres',password,persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','shared_buffers=64MB'],onLog(){},onError(){}});
try{
 await pg.initialise();await pg.start();const admin=new Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres'}),database='synthetic_'+randomBytes(8).toString('hex');
 try{result.postgres=(await admin.query('SHOW server_version')).rows[0].server_version;if(!result.postgres.startsWith('17.'))throw Error('PG17 required');await admin.query('CREATE DATABASE '+database);}finally{await admin.end();}
 const options={databaseURL:`postgresql://postgres:${password}@127.0.0.1:${port}/${database}`,world:'coinremitter-test-'+randomBytes(16).toString('hex')};
 let seed=await new PostgresStore(options).open();const f=paymentFixture({store:seed});await seed.commit(f.game.state,{reason:'synthetic.initial'});
 await seed.pool.query(`INSERT INTO world_records(world_id,kind,id,data) SELECT $1,'paymentOrders','history-'||n,jsonb_build_object('id','history-'||n,'player','synthetic-0','requestId','history-request-'||n,'provider','coinremitter','mode','live','recordType','coinremitterOrder','asset','BTC','wallet','synthetic-btc','network','Bitcoin Main Net','verificationProfile','coinremitter-wallet-live-v1','cents',100,'createdAt',1700000000000+n,'creditedAt',1700000001000+n,'status','credited','reviews','{}'::jsonb,'notifications','[]'::jsonb,'reconciliation',jsonb_build_object('failures',0,'nextAt',1800000000000,'checkedGeneration',0),'generation',0) FROM generate_series(1,100000) n`,[options.world]);
 await seed.pool.query('ANALYZE world_records');result.databaseBytes=Number((await seed.pool.query("SELECT pg_total_relation_size('world_records') AS bytes")).rows[0].bytes);await seed.close();seed=null;
 for(const [variant,Store]of [['before',OriginalStore],['after',PostgresStore]]){
  globalThis.gc?.();let store=await new Store(options).open();let state;const load=performance.now();state=await store.load();const loadMs=performance.now()-load,commits=[];
  for(let run=0;run<5;run++){const cpu=process.cpuUsage(),at=performance.now();await store.commit(state,{reason:'synthetic.quiet-commit'});const usage=process.cpuUsage(cpu);commits.push({wallMs:performance.now()-at,cpuMs:(usage.user+usage.system)/1000});}
  result.history.push({variant,records:100000,loadMs,commits,medianCommitMs:percentile(commits.map(row=>row.wallMs),.5),resident:Object.keys(state.paymentOrders).length,baselinePaymentBytes:[...store.baseline.records].filter(([key])=>key.startsWith('paymentOrders:')).reduce((n,[,value])=>n+Buffer.byteLength(value),0),memory:process.memoryUsage()});
  await store.close();store=null;state=null;globalThis.gc?.();
 }
}finally{await pg.stop();}
result.completed=true;checkpoint();console.log(JSON.stringify({output,providerMocked:true,productionAccess:false}));
