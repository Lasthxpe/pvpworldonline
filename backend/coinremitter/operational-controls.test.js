import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {PrivatePaymentFiles} from './private-files.js';
import {loadOperationalPolicy} from './operational-policy.js';
import {PaymentStopLatch} from './stop-latch.js';

const id='12345678-1234-1234-1234-123456789abc';
function memoryFiles(){
 const directory=path.resolve('/synthetic-private'),events=[],files=new Map();let fault=null,reads=0;
 const root={uid:42,mode:0o700,isDirectory:()=>true};
 const stat={uid:42,mode:0o600,nlink:1,ino:7,dev:1,mtimeMs:1,isFile:()=>true};
 function entry(name,text){const item={text,stat:{...stat,size:Buffer.byteLength(text)}};files.set(path.join(directory,name),item);return item;}
 entry('control.json',JSON.stringify({version:'1',stopped:false,generation:id}));
 const fail=stage=>{events.push(stage);if(fault===stage)throw Error('PRIVATE PATH /synthetic-private');};
 const io={
  async lstat(file){fail('lstat');if(file===directory)return root;const item=files.get(file);if(!item)throw Error('missing');return {...item.stat};},
  async realpath(){fail('realpath');return directory;},
  async open(file,flags,mode){
   fail('open');if(file===directory)return {sync:async()=>fail('directory-sync'),close:async()=>fail('directory-close')};
   if(mode!==undefined)files.set(file,{text:'',stat:{...stat,size:0,mode}});
   const item=files.get(file);if(!item)throw Error('missing');
   return {
    async stat(){fail('stat');reads++;return {...item.stat};},
    async read(buffer){fail('read');buffer.write(item.text);return {bytesRead:Buffer.byteLength(item.text)};},
    async writeFile(text){fail('write');item.text=text;item.stat.size=Buffer.byteLength(text);},
    async sync(){fail('file-sync');},async close(){fail('file-close');}
   };
  },
  async rename(from,to){fail('rename');files.set(to,files.get(from));files.delete(from);},
  async unlink(file){fail('unlink');files.delete(file);}
 };
 return {directory,root,stat,io,events,entry,files,reads:()=>reads,setFault:value=>{fault=value;},
  api:()=>new PrivatePaymentFiles(directory,{io,platform:'linux',uid:42})};
}

test('private Linux reader validates descriptors, names, owner, modes, symlinks and bounded strict JSON',async()=>{
 const f=memoryFiles();assert.equal((await f.api().read('control.json')).generation,id);
 assert.equal(f.events.at(-1),'file-close');assert.equal(f.reads(),2);
 assert.throws(()=>new PrivatePaymentFiles(f.directory,{platform:'win32',uid:42}));
 assert.throws(()=>new PrivatePaymentFiles('relative',{platform:'linux',uid:42}));
 assert.throws(()=>new PrivatePaymentFiles(path.resolve(import.meta.dirname,'../..'),{platform:'linux',uid:42}));
 await assert.rejects(f.api().read('../wallet-secrets.json'),/private_read/);
 const failures=[
  x=>{x.root.uid=1001;},x=>{x.root.mode=0o755;},x=>{x.root.isDirectory=()=>false;},
  x=>{x.io.realpath=async()=>path.resolve('/other');},
  x=>{x.entry('control.json','{}').stat.uid=1001;},
  x=>{x.entry('control.json','{}').stat.mode=0o644;},
  x=>{x.entry('control.json','{}').stat.mode=0o200;},
  x=>{x.entry('control.json','{}').stat.isFile=()=>false;},
  x=>{x.entry('control.json','{}').stat.nlink=2;},
  x=>{x.entry('control.json','x'.repeat(16385));},
  x=>{x.entry('control.json','{"a":1,"a":2}');},x=>{x.entry('control.json','invalid');}
 ];
 for(const mutate of failures){const x=memoryFiles();mutate(x);await assert.rejects(x.api().read('control.json'),error=>error.code==='coinremitter_private_read'&&!error.message.includes('synthetic-private'));}
 for(const stage of ['lstat','realpath','open','stat','read','file-close']){const x=memoryFiles();x.setFault(stage);await assert.rejects(x.api().read('control.json'),/private_read/);}
});

test('descriptor replacement and changes during private read fail closed',async()=>{
 for(const field of ['ino','dev','size','mtimeMs']){
  const f=memoryFiles(),open=f.io.open;let statCount=0;
  f.io.open=async(...args)=>{const handle=await open(...args),stat=handle.stat;handle.stat=async()=>{const result=await stat();statCount++;if(field==='ino'||field==='dev'||statCount===2)result[field]++;return result;};return handle;};
  await assert.rejects(f.api().read('control.json'),/private_read/);
 }
 const f=memoryFiles(),open=f.io.open;
 f.io.open=async(...args)=>{const h=await open(...args);h.read=async()=>({bytesRead:16385});return h;};
 await assert.rejects(f.api().read('control.json'),/private_read/);
});

test('stop persistence orders file fsync, rename and directory fsync and retains no temporary file',async()=>{
 const f=memoryFiles(),record={version:'1',stopped:true,generation:id};
 await f.api().persistStop(record);
 assert.deepEqual(JSON.parse(f.files.get(path.join(f.directory,'control.json')).text),record);
 assert.ok(f.events.indexOf('file-sync')<f.events.indexOf('rename'));
 assert.ok(f.events.indexOf('rename')<f.events.indexOf('directory-sync'));
 assert.equal(f.files.size,1);
 for(const record of [{version:'1',stopped:false,generation:id},{version:'1',stopped:true,generation:id,extra:true},{version:'1',stopped:true,generation:'invalid'}])await assert.rejects(f.api().persistStop(record),/stop_persistence/);
 for(const stage of ['lstat','open','write','file-sync','file-close','rename','directory-sync','directory-close']){
  const x=memoryFiles();x.setFault(stage);
  await assert.rejects(x.api().persistStop(record),error=>error.code==='coinremitter_stop_persistence'&&!error.message.includes('PRIVATE'));
 }
});

function policies(){return {
 'wallet-policy.json':{version:'1',environment:'qualification',checkout:true,settlement:true,maxFeePercent:10,
  wallets:{BTC:{wallet:'synthetic_wallet',network:'Bitcoin Main Net',minimumDeposit:'0.001',minimumConfirmations:'2'}}},
 'wallet-secrets.json':{version:'1',wallets:{BTC:{key:'synthetic-api-key',password:'synthetic-password'}}}
};}
test('operational configuration is qualification-only, bounded and rejects extra/missing/unsafe fields',async()=>{
 const data=policies(),config=await loadOperationalPolicy({read:async name=>data[name]});
 assert.equal(config.wallets.BTC.minimumConfirmations,2);assert.equal(config.wallets.BTC.key,'synthetic-api-key');
 const mutations=[
  d=>{d['wallet-policy.json'].version='2';},d=>{d['wallet-policy.json'].environment='production';},
  d=>{d['wallet-policy.json'].checkout='1';},d=>{d['wallet-policy.json'].settlement=false;},
  d=>{d['wallet-policy.json'].maxFeePercent=11;},d=>{d['wallet-policy.json'].unknown=true;},
  d=>{d['wallet-policy.json'].wallets={};},d=>{d['wallet-policy.json'].wallets.TCN=d['wallet-policy.json'].wallets.BTC;},
  d=>{d['wallet-secrets.json'].wallets.DOGE={};},d=>{delete d['wallet-secrets.json'].wallets.BTC;},
  d=>{d['wallet-secrets.json'].wallets.BTC.key='secret\nvalue';},d=>{d['wallet-secrets.json'].wallets.BTC.password='short';},
  d=>{d['wallet-policy.json'].wallets.BTC.network='TestNet';},d=>{d['wallet-policy.json'].wallets.BTC.wallet='../bad';},
  d=>{d['wallet-policy.json'].wallets.BTC.minimumDeposit='0';},d=>{d['wallet-policy.json'].wallets.BTC.minimumConfirmations='1.5';},
  d=>{d['wallet-policy.json'].wallets.BTC.minimumConfirmations='0';},d=>{d['wallet-policy.json'].wallets.BTC.minimumConfirmations='1001';},
  d=>{d['wallet-policy.json']=null;},d=>{d['wallet-secrets.json']=[];}
 ];
 for(const mutate of mutations){const d=policies();mutate(d);await assert.rejects(loadOperationalPolicy({read:async name=>d[name]}),error=>error.code==='coinremitter_operational_configuration'&&!error.message.includes('synthetic-api'));}
 await assert.rejects(loadOperationalPolicy({read:async()=>{throw Error('private path and key');}}),/operational_configuration/);
});

test('latch defaults closed, needs explicit startup generation and remains stopped across restarts',async()=>{
 const f=memoryFiles();assert.equal((await PaymentStopLatch.open(f.api())).stopped,true);
 const latch=await PaymentStopLatch.open(f.api(),{permitGeneration:id}),token=latch.token();latch.assert(token);
 const stopping=latch.stop();assert.equal(latch.stopped,true);assert.throws(()=>latch.assert(token));assert.equal(latch.stop(),stopping);
 assert.equal((await stopping).persisted,true);
 const reopened=await PaymentStopLatch.open(f.api(),{permitGeneration:id});assert.equal(reopened.stopped,true);assert.equal(reopened.snapshot().persisted,true);
 assert.throws(()=>reopened.token());
 const closed=await PaymentStopLatch.open({read:async()=>({version:'1',stopped:false,generation:'invalid'})});
 assert.equal(closed.snapshot().error,'stop_control_unavailable');
 const unavailable=await PaymentStopLatch.open({read:async()=>{throw Error('private');}});assert.equal(unavailable.stopped,true);
});

test('disk/write/rename/fsync failures never reopen a latch or report durable success',async()=>{
 for(const stage of ['write','file-sync','rename','directory-sync']){
  const f=memoryFiles(),latch=await PaymentStopLatch.open(f.api(),{permitGeneration:id});f.setFault(stage);
  await assert.rejects(latch.stop(),/stop_persistence/);assert.deepEqual(latch.snapshot(),{stopped:true,persisted:false,error:'stop_persistence_failed'});
  f.setFault(null);assert.equal((await PaymentStopLatch.open(f.api())).stopped,true);
  await latch.stop();assert.equal(latch.snapshot().persisted,true);
 }
});

test('fresh startup permissions require a stopped expected generation and are consumed before opening',async()=>{
 const f=memoryFiles();await assert.rejects(f.api().preparePermission(id));
 await f.api().persistStop({version:'1',stopped:true,generation:id});
 await assert.rejects(f.api().preparePermission('wrong'));
 const {generation}=await f.api().preparePermission(id);assert.notEqual(generation,id);
 assert.equal((await PaymentStopLatch.claim(f.api(),{permitGeneration:id})).stopped,true);
 const latch=await PaymentStopLatch.claim(f.api(),{permitGeneration:generation});assert.equal(latch.stopped,false);
 assert.equal((await PaymentStopLatch.claim(f.api(),{permitGeneration:generation})).stopped,true);
 const bad=memoryFiles();bad.entry('control.json','{"version":"1","stopped":true,"generation":"'+id+'","extra":true}');await assert.rejects(bad.api().preparePermission(id));
 const failing=memoryFiles();await failing.api().persistStop({version:'1',stopped:true,generation:id});failing.setFault('write');await assert.rejects(failing.api().preparePermission(id));
});
