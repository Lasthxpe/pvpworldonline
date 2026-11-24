// Explicit synthetic-only local qualification. Never loads runtime.env or providers.
import fs from 'node:fs';import path from 'node:path';import net from 'node:net';
import {pathToFileURL} from 'node:url';import {randomBytes} from 'node:crypto';import {spawn} from 'node:child_process';

const [pgModule,domModule,out]=process.argv.slice(2);
if(process.version!=='v24.22.3'||![pgModule,domModule,out].every(p=>p&&path.isAbsolute(p))||fs.existsSync(out))
 throw Error('Use Node 24.22.3; pass absolute PG17 module, JSDOM module and NEW evidence directory');
if(!fs.statSync(pgModule).isFile()||!fs.statSync(domModule).isFile()||/^\/srv\/pvpworld(?:\/|$)/.test(out))throw Error('Invalid isolated test locations');
process.umask(0o077);fs.mkdirSync(out,{mode:0o700});
const {default:EmbeddedPostgres}=await import(pathToFileURL(pgModule));
const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
const password=randomBytes(24).toString('hex'),database='pvp_first_session_test_'+randomBytes(8).toString('hex');
const pg=new EmbeddedPostgres({databaseDir:path.join(out,'private-pg'),port,user:'postgres',password,persistent:true,
 initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','shared_buffers=32MB'],onLog:()=>{},onError:()=>{}});
try{
 await pg.initialise();await pg.start();const {Client}=await import('pg');
 const c=new Client({host:'127.0.0.1',port,user:'postgres',password,database:'postgres'});await c.connect();let version;
 try{version=(await c.query('SHOW server_version')).rows[0].server_version;if(!version.startsWith('17.'))throw Error('PostgreSQL 17 required');await c.query('CREATE DATABASE '+database);}finally{await c.end();}
 const env={};for(const key of ['PATH','Path','SystemRoot','WINDIR','COMSPEC','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA'])if(process.env[key])env[key]=process.env[key];
 Object.assign(env,{NODE_ENV:'test',COINREMITTER_MODE:'disabled',NOWPAYMENTS_ENABLED:'0',NOWPAYMENTS_SETTLEMENT_ENABLED:'0',NOWPAYMENTS_EMERGENCY_STOP:'1',
  FIRST_SESSION_DOM_MODULE:domModule,FIRST_SESSION_TEST_DATABASE_URL:`postgresql://postgres:${password}@127.0.0.1:${port}/${database}`});
 const files=['first-session.test.js','backend/first-session-ui.test.js','backend/first-session-postgres.test.js',
  'campaign.test.js','campaign-refresh.test.js','first-vehicle.test.js','tutorial-system.test.js','onboarding-rework.test.js','guidance-flow.test.js','ftue-fixes.test.js','xp.test.js','network-client.test.js'];
 const child=spawn(process.execPath,['--import','./scripts/payment-test-network.mjs','--test','--test-concurrency=1',...files],{env,stdio:['ignore','pipe','pipe']});
 const log=fs.createWriteStream(path.join(out,'tests.txt'),{flags:'wx'});child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});await new Promise(r=>log.end(r));
 const result={exitCode:code,node:process.version,postgres:version,syntheticDatabase:true,productionAccess:false,providerCredentialsPassed:false,externalFetchBlocked:true,files};
 fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exitCode=code;
}finally{await pg.stop();console.log('Stopped disposable PostgreSQL; evidence retained.');}
