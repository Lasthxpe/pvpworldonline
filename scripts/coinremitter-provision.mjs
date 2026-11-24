import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {validateBundle} from './coinremitter-provision-files.mjs';

async function run(command,args,input){
 return new Promise((resolve,reject)=>{
  const env={...process.env};delete env.COINREMITTER_LIVE_PROBE_KEY;delete env.COINREMITTER_LIVE_PROBE_PASSWORD;
  const child=spawn(command,args,{windowsHide:true,env,stdio:['pipe','pipe','pipe']});const chunks=[];let bytes=0;
  child.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes>65536){child.kill();reject(Error('output limit'));}else chunks.push(chunk);});
  // Error output deliberately never forwarded: private tools must not echo a payload.
  child.stderr.resume();child.on('error',()=>reject(Error('private subprocess unavailable')));
  child.on('close',code=>code===0?resolve(Buffer.concat(chunks)):reject(Error('private subprocess refused')));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
const sha=value=>createHash('sha256').update(value).digest('hex');
const shell=value=>"'"+value.replaceAll("'","'\\''")+"'";
const ssh=(command,input)=>run('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=10','pvp-deploy',command],input);

try{
 const [age,identity,directory]=process.argv.slice(2);
 if(![age,identity,directory].every(value=>value&&path.isAbsolute(value)))throw Error('absolute private paths required');
 const bundle=validateBundle({policy:{version:'1',environment:'production',checkout:false,settlement:false,maxFeePercent:10,
  wallets:{LTC:{wallet:process.env.COINREMITTER_OBSERVE_WALLET,network:'Mainnet',minimumDeposit:process.env.COINREMITTER_MINIMUM_DEPOSIT,minimumConfirmations:3}}},
  secrets:{version:'1',wallets:{LTC:{key:process.env.COINREMITTER_LIVE_PROBE_KEY,password:process.env.COINREMITTER_LIVE_PROBE_PASSWORD}}},
  control:{version:'1',stopped:true,generation:randomUUID()}});
 const data=Buffer.from(JSON.stringify(bundle));
 const recipient=(await ssh('bash -c '+shell('set -eu; source /srv/pvpworld/config/runtime.env; printf "%s" "$AGE_RECIPIENT"'))).toString();
 if(!/^age1[0-9a-z]{58}$/.test(recipient))throw Error('backup recipient refused');
 const encrypted=await run(age,['-r',recipient],data);
 const recovered=await run(age,['-d','-i',identity],encrypted);
 if(!recovered.equals(data))throw Error('recovery mismatch');recovered.fill(0);
 const filename=path.join(directory,'ltc-closed-provision-'+randomUUID()+'.json.age');
 await fs.writeFile(filename,encrypted,{flag:'wx'});
 if(sha(await fs.readFile(filename))!==sha(encrypted))throw Error('offsite copy mismatch');
 console.log('Encrypted credential recovery copy saved and decrypted/verified on PC 1. No plaintext file written.');
 const installer=(await fs.readFile(new URL('./coinremitter-provision-files.mjs',import.meta.url),'utf8'))+'\nawait runInstaller();\n';
 const python=`import sys,subprocess,json,os,fcntl\ntry:\n lock=os.open('/srv/pvpworld/state/deploy.lock',os.O_WRONLY|os.O_NOFOLLOW)\n fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)\n image=subprocess.check_output(['docker','inspect','pvpworld-game-1','--format','{{.Image}}'],text=True).strip()\n revision=subprocess.check_output(['docker','exec','pvpworld-game-1','cat','/app/REVISION'],text=True).strip()\n if revision!='7a35eea97a20cfb039722211583b2992c506b20a': raise ValueError()\n if not image.startswith('sha256:') or len(image)!=71: raise ValueError()\n args=['docker','run','--rm','-i','--network','none','--read-only','--memory','128m','--cpus','0.25','--pids-limit','32','--cap-drop','ALL','--cap-add','CHOWN','--cap-add','DAC_OVERRIDE','--security-opt','no-new-privileges','--user','0:0','-e','NODE_OPTIONS=','--mount','type=bind,src=/srv/pvpworld/config,dst=/target-config','--mount','type=bind,src=/srv/pvpworld/state,dst=/target-state','--entrypoint','node',image,'--input-type=module','-e',${JSON.stringify(installer)}]\n result=subprocess.run(args,input=sys.stdin.buffer.read(16385),stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)\n if result.returncode: raise ValueError()\n sys.stdout.buffer.write(result.stdout)\nexcept Exception:\n print('Private installation refused; inspect targets; no retry',file=sys.stderr);sys.exit(1)\n`;
 const encoded=Buffer.from(python).toString('base64');
 const output=JSON.parse((await ssh('python3 -c '+shell(`import base64;exec(base64.b64decode('${encoded}'))`),data)).toString());data.fill(0);
 if(output.provisioned!==true||output.stopped!==true||output.checkout!==false||output.settlement!==false)throw Error('installer result');
 await fs.writeFile(path.join(directory,'provision-result-'+randomUUID()+'.json'),JSON.stringify({...output,encryptedRecoverySHA256:sha(encrypted),recoveryDecryptionVerified:true,productionRestarted:false,productionFlagsChanged:false}));
 console.log(JSON.stringify(output));
}catch{
 console.error('Provisioning stopped safely. No automatic retry. No game start, invoice or payment operation.');process.exitCode=1;
}
