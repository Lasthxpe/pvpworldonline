import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {Pool} from 'pg';

const moduleFile=process.argv[2];if(!moduleFile||!path.isAbsolute(moduleFile))throw Error('Pass an absolute embedded PostgreSQL 17 module path; never a database URL');
const root=path.resolve(import.meta.dirname,'..'),id=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(4).toString('hex'),out=path.join(root,'reports','payments-stage1-'+id);await fs.mkdir(path.dirname(out),{recursive:true});await fs.mkdir(out,{recursive:false});
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-payment-stage1-')),socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
const {default:EmbeddedPostgres}=await import(pathToFileURL(moduleFile).href),password=randomBytes(24).toString('hex');
const pg=new EmbeddedPostgres({databaseDir:path.join(dir,'postgres'),port,user:'postgres',password,persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','shared_buffers=64MB'],onLog:()=>{},onError:()=>{}});
let child;const started=Date.now();let stopped=false;const stop=async()=>{if(stopped)return;stopped=true;child?.kill();await pg.stop();};process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
try{
 await pg.initialise();await pg.start();const db=new Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres'}),database='payment_lifecycle_'+randomBytes(8).toString('hex');let version;
 try{version=(await db.query('SHOW server_version')).rows[0].server_version;if(!version.startsWith('17.'))throw Error('PostgreSQL 17 required');await db.query('CREATE DATABASE '+database);}finally{await db.end();}
 const url=`postgresql://postgres:${password}@127.0.0.1:${port}/${database}`,env={};for(const key of ['PATH','Path','SystemRoot','WINDIR','COMSPEC','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA'])if(process.env[key])env[key]=process.env[key];Object.assign(env,{NOWPAYMENTS_ENABLED:'0',NOWPAYMENTS_SETTLEMENT_ENABLED:'0',PAYMENT_LIFECYCLE_ISOLATED:'1',PAYMENTS_TEST_DATABASE_URL:url,GIFT_TEST_DATABASE_URL:url});
 if(process.env.NODE_V8_COVERAGE)env.NODE_V8_COVERAGE=process.env.NODE_V8_COVERAGE;
 const files=['backend/payment-operations-http.test.js','backend/payment-lifecycle.test.js','backend/payment-lifecycle-postgres.test.js','backend/payments.test.js','backend/payments-postgres.test.js','backend/first-deposit.test.js','backend/gifting-postgres.test.js','monetization.test.js','gifting.test.js','backend/request-origin.test.js','backend/legal.test.js'];
 const chunks=[];const code=await new Promise((resolve,reject)=>{child=spawn(process.execPath,['--import',pathToFileURL(path.join(root,'scripts/payment-test-network.mjs')).href,'--test','--test-concurrency=1',...files],{cwd:root,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>chunks.push(b));child.stderr.on('data',b=>chunks.push(b));child.once('error',reject);child.once('exit',resolve);});child=null;
 await fs.writeFile(path.join(out,'tests.txt'),Buffer.concat(chunks));const result={postgres:version,node:process.version,exitCode:code,elapsedMs:Date.now()-started,files,productionAccess:false,providerNetworkBlocked:true,output:out};await fs.writeFile(path.join(out,'summary.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(code!==0)process.exitCode=1;
}finally{await stop();console.log('Stopped disposable PostgreSQL; synthetic temporary data retained.');}
