import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'../..');
test('normal deployment and preflight invoke the same read-only payment gate before game stop',async()=>{
 const common=await fs.readFile(path.join(root,'deploy/linux/common.sh'),'utf8');
 const deployment=await fs.readFile(path.join(root,'deploy/linux/deploy.sh'),'utf8');
 const preflight=await fs.readFile(path.join(root,'deploy/linux/preflight.sh'),'utf8');
 const overlay=await fs.readFile(path.join(root,'deploy/linux/coinremitter.compose.yaml'),'utf8');
 assert.match(common,/coinremitter\.compose\.yaml/);assert.match(common,/--entrypoint node game \/app\/deploy\/linux\/payment-preflight\.mjs/);
 assert.ok(deployment.indexOf('\npayment_preflight\n')<deployment.indexOf('\ndc stop game'));
 assert.match(preflight,/\npayment_preflight\n/);assert.match(overlay,/create_host_path: false/);assert.match(overlay,/read_only: true/);
 assert.equal(overlay.includes('API_PASSWORD'),false);assert.equal(overlay.includes('API_KEY'),false);
});
test('native normal dc path selects the overlay only explicitly; stub Docker never launches anything',
 {skip:process.platform!=='linux'},async()=>{
  const temporary=await fs.mkdtemp('/tmp/pvp-payment-deploy-'),control=path.join(temporary,'control'),config=path.join(temporary,'config');
  await fs.mkdir(control,{mode:0o700});await fs.mkdir(config,{mode:0o700});
  await fs.copyFile(path.join(root,'deploy/linux/common.sh'),path.join(control,'common.sh'));
  await fs.copyFile(path.join(root,'deploy/linux/coinremitter.compose.yaml'),path.join(control,'coinremitter.compose.yaml'));
  for(const mode of ['disabled','production','invalid']){
   await fs.writeFile(path.join(config,'runtime.env'),`POSTGRES_PASSWORD=${'a'.repeat(64)}\nWORLD_ID=synthetic\nPUBLIC_ORIGIN=https://synthetic.invalid\nCOINREMITTER_MODE=${mode}\n`,{mode:0o600});
   const script='docker(){ printf "%s\\n" "$@"; }\nsource "$PVP_ROOT/control/common.sh"\ndc config --quiet\npayment_preflight\n';
   const result=await new Promise(resolve=>{
    const child=spawn('/bin/bash',['-c',script],{env:{PVP_ROOT:temporary,PATH:'/usr/bin:/bin'},stdio:['ignore','pipe','pipe']});
    let output='';child.stdout.on('data',b=>{output+=b;});child.stderr.resume();child.once('exit',code=>resolve({code,output}));
   });
   if(mode==='invalid'){assert.notEqual(result.code,0);assert.equal(result.output,'');continue;}
   assert.equal(result.code,0);assert.equal(result.output.includes('coinremitter.compose.yaml'),mode==='production');
   assert.equal(result.output.includes('/app/deploy/linux/payment-preflight.mjs'),mode==='production');
  }
 });
