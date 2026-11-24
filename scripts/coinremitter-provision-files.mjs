// One-shot file installer, never an application entrypoint. No provider or DB imports.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

function requireValue(condition){if(!condition)throw Error('private provisioning contract');}
function fields(value,expected){
 requireValue(value!==null&&typeof value==='object'&&!Array.isArray(value));
 requireValue(Object.keys(value).sort().join(',')===expected);
}
function closedPolicy(policy){
 fields(policy,'checkout,environment,maxFeePercent,settlement,version,wallets');
 requireValue(policy.version==='1');requireValue(policy.environment==='production');
 requireValue(policy.checkout===false);requireValue(policy.settlement===false);requireValue(policy.maxFeePercent===10);
 fields(policy.wallets,'LTC');const wallet=policy.wallets.LTC;
 fields(wallet,'minimumConfirmations,minimumDeposit,network,wallet');
 requireValue(wallet.network==='Mainnet');requireValue(wallet.minimumConfirmations===3);
 requireValue(typeof wallet.wallet==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(wallet.wallet));
 requireValue(typeof wallet.minimumDeposit==='string'&&/^\d{1,12}(?:\.\d{1,18})?$/.test(wallet.minimumDeposit)&&/[1-9]/.test(wallet.minimumDeposit));
}
function ltcCredentials(secrets){
 fields(secrets,'version,wallets');requireValue(secrets.version==='1');fields(secrets.wallets,'LTC');
 const credential=secrets.wallets.LTC;fields(credential,'key,password');
 for(const [name,minimum]of [['key',8],['password',6]]){
  requireValue(typeof credential[name]==='string');requireValue(credential[name].length>=minimum);
  requireValue(credential[name].length<=512);requireValue(!/[\x00-\x1f\x7f]/.test(credential[name]));
 }
}
function stoppedControl(control){
 fields(control,'generation,stopped,version');requireValue(control.version==='1');requireValue(control.stopped===true);
 requireValue(typeof control.generation==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(control.generation));
}
export function validateBundle(value){
 fields(value,'control,policy,secrets');closedPolicy(value.policy);ltcCredentials(value.secrets);stoppedControl(value.control);
 requireValue(Buffer.byteLength(JSON.stringify(value))<=16384);
 return value;
}

async function validateTarget(target,parentUid,io){
 const stat=await io.lstat(target.parent);
 requireValue(stat.isDirectory()&&!stat.isSymbolicLink()&&stat.uid===parentUid&&(stat.mode&0o777)===0o700);
 requireValue(await io.realpath(target.parent)===target.parent);
 target.directory=path.join(target.parent,target.name);
 try{await io.lstat(target.directory);}catch(error){if(error.code==='ENOENT')return;throw error;}
 throw Error('existing target');
}
async function writePrivateFile(io,file,value,targetUid){
 const handle=await io.open(file,'wx',0o600);
 try{await handle.writeFile(JSON.stringify(value));await handle.chown(targetUid,targetUid);await handle.sync();}finally{await handle.close();}
}

export async function installBundle(bundle,{config='/target-config',state='/target-state',parentUid=1001,targetUid=1000,io=fs}={}){
 validateBundle(bundle);
 const targets=[{parent:config,name:'coinremitter-private',files:{'wallet-policy.json':bundle.policy,'wallet-secrets.json':bundle.secrets}},
  {parent:state,name:'coinremitter-control',files:{'control.json':bundle.control}}];
 // Validate every parent and absence before the first write. Never overwrite or clean up.
 for(const target of targets)await validateTarget(target,parentUid,io);
 for(const target of targets){
  await io.mkdir(target.directory,{mode:0o700});
  for(const [name,value]of Object.entries(target.files)){
   await writePrivateFile(io,path.join(target.directory,name),value,targetUid);
  }
  await io.chown(target.directory,targetUid,targetUid);
  for(const directory of [target.directory,target.parent]){
   const handle=await io.open(directory,'r');try{await handle.sync();}finally{await handle.close();}
  }
 }
 return {provisioned:true,assets:['LTC'],checkout:false,settlement:false,stopped:true,overwritten:false};
}

export async function runInstaller(){
 try{
  let bytes=0;const chunks=[];
  for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>16384)throw Error('size');chunks.push(chunk);}
  console.log(JSON.stringify(await installBundle(JSON.parse(Buffer.concat(chunks).toString('utf8')))));
 }catch{console.error('Private provisioning refused; no automatic cleanup or retry. Inspect partial targets privately.');process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runInstaller();
