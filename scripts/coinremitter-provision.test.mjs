import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {validateBundle,installBundle} from './coinremitter-provision-files.mjs';
const bundle=()=>({policy:{version:'1',environment:'production',checkout:false,settlement:false,maxFeePercent:10, wallets:{LTC:{wallet:'synthetic-wallet',network:'Mainnet',minimumDeposit:'0.001',minimumConfirmations:3}}},secrets:{version:'1',wallets:{LTC:{key:'synthetic-key',password:'synthetic-password'}}},control:{version:'1',stopped:true,generation:randomUUID()}});
function memoryIO({existing=false,wrongOwner=false,link=false,failWrite=false}={}){
 const calls=[];
 const io={lstat:async name=>{if(name==='/config'||name==='/state')return {isDirectory:()=>true,isSymbolicLink:()=>link,uid:wrongOwner?0:1001,mode:0o700};if(existing)return {};throw Object.assign(Error(),{code:'ENOENT'});},realpath:async name=>name,
 mkdir:async(...args)=>calls.push(['mkdir',...args]),chown:async(...args)=>calls.push(['chown',...args]),
 open:async(name,flags,mode)=>{calls.push(['open',name,flags,mode]);return {writeFile:async()=>{if(failWrite)throw Error('disk full');calls.push(['write',name]);},chown:async()=>calls.push(['fileOwner',name]),sync:async()=>calls.push(['sync',name]),close:async()=>calls.push(['close',name])};}};
 return {calls,io};
}
test('only exact stopped LTC schema can be provisioned',()=>{
 assert.equal(validateBundle(bundle()).policy.checkout,false);
 for(const mutate of [b=>b.policy.checkout=true,b=>b.policy.settlement=true,b=>b.control.stopped=false,b=>b.policy.wallets.BTC={},b=>b.secrets.wallets.LTC.key='short',b=>b.policy.wallets.LTC.minimumDeposit='0',b=>b.policy.wallets.LTC.minimumConfirmations=1,b=>b.extra=true]){
  const b=bundle();mutate(b);assert.throws(()=>validateBundle(b));
 }
});
test('every absence/owner/link check happens before writes',async()=>{
 for(const options of [{existing:true},{wrongOwner:true},{link:true}]){
  const {calls,io}=memoryIO(options);await assert.rejects(installBundle(bundle(),{config:'/config',state:'/state',io}));assert.deepEqual(calls,[]);
 }
});
test('files are exclusive 0600, directories 0700, target UID is explicit, fsync follows chown',async()=>{
 const {calls,io}=memoryIO();const result=await installBundle(bundle(),{config:'/config',state:'/state',io});
 assert.deepEqual(result,{provisioned:true,assets:['LTC'],checkout:false,settlement:false,stopped:true,overwritten:false});
 assert.equal(calls.filter(c=>c[0]==='open'&&c[2]==='wx'&&c[3]===0o600).length,3);
 assert.equal(calls.filter(c=>c[0]==='mkdir'&&c[2].mode===0o700).length,2);
 assert.equal(calls.filter(c=>c[0]==='chown'&&c[2]===1000&&c[3]===1000).length,2);
 const owner=calls.findIndex(c=>c[0]==='fileOwner');assert.equal(calls[owner+1][0],'sync');
});
test('partial failure propagates, closes descriptors, never cleans or overwrites',async()=>{
 const {calls,io}=memoryIO({failWrite:true});await assert.rejects(installBundle(bundle(),{config:'/config',state:'/state',io}),/disk full/);
 assert.equal(calls.at(-1)[0],'close');assert.equal(calls.filter(c=>c[0]==='mkdir').length,1);
});
test('wrapper transfers only through stdin and verifies encrypted recovery before remote install',async()=>{
 const source=await fs.readFile(new URL('./coinremitter-provision.mjs',import.meta.url),'utf8');
 assert.ok(source.indexOf('recovered.equals(data)')<source.indexOf("const installer="));
 assert.ok(source.includes("'--network','none','--read-only'"));assert.ok(source.includes("'--user','0:0'"));
 assert.ok(source.includes('no-new-privileges'));assert.ok(source.includes("'--cap-drop','ALL'"));
 assert.ok(source.includes('fcntl.LOCK_EX|fcntl.LOCK_NB'));assert.ok(source.includes('delete env.COINREMITTER_LIVE_PROBE_PASSWORD'));
 assert.ok(source.includes("'--mount','type=bind,src=/srv/pvpworld/config,dst=/target-config'"));
 assert.ok(!source.includes('docker compose'));assert.ok(!source.includes('console.log(bundle)'));
});
test('native isolated filesystem refuses a second installation without changes',{skip:process.platform!=='linux'},async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-provision-synthetic-')),config=path.join(root,'config'),state=path.join(root,'state');
 await fs.mkdir(config,{mode:0o700});await fs.mkdir(state,{mode:0o700});const uid=process.getuid();
 const result=await installBundle(bundle(),{config,state,parentUid:uid,targetUid:uid});assert.equal(result.stopped,true);
 const file=path.join(config,'coinremitter-private','wallet-secrets.json'),before=await fs.readFile(file);
 await assert.rejects(installBundle(bundle(),{config,state,parentUid:uid,targetUid:uid}));assert.deepEqual(await fs.readFile(file),before);
 assert.equal((await fs.stat(file)).mode&0o777,0o600);
});
