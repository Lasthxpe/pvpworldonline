import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {PrivatePaymentFiles} from './private-files.js';
import {PaymentStopLatch} from './stop-latch.js';
import {loadOperationalPolicy} from './operational-policy.js';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('native Linux private permissions, symlink/hardlink refusal, durable stop and restart',
 {skip:process.platform!=='linux'},async()=>{
  const directory=await fs.mkdtemp('/tmp/pvp-payment-permissions-');
  await fs.chmod(directory,0o700);
  const file=path.join(directory,'control.json'),generation=crypto.randomUUID();
  await fs.writeFile(file,JSON.stringify({version:'1',stopped:false,generation}),{mode:0o600});
  const files=new PrivatePaymentFiles(directory);
  assert.equal((await files.read('control.json')).generation,generation);
  await fs.chmod(file,0o644);await assert.rejects(files.read('control.json'));await fs.chmod(file,0o600);
  await fs.link(file,path.join(directory,'hardlink'));await assert.rejects(files.read('control.json'));await fs.unlink(path.join(directory,'hardlink'));
  await fs.rename(file,path.join(directory,'original'));
  await fs.symlink('original',file);await assert.rejects(files.read('control.json'));
  await fs.unlink(file);await fs.rename(path.join(directory,'original'),file);
  const wrongOwner=new PrivatePaymentFiles(directory,{uid:process.getuid()+1});await assert.rejects(wrongOwner.read('control.json'));
  const latch=await PaymentStopLatch.open(files,{permitGeneration:generation});assert.equal(latch.stopped,false);
  assert.equal((await latch.stop()).persisted,true);assert.equal((await PaymentStopLatch.open(files,{permitGeneration:generation})).stopped,true);
  await assert.rejects(files.persistStop({version:'1',stopped:false,generation}));
  await fs.chmod(directory,0o755);await assert.rejects(files.read('control.json'));await fs.chmod(directory,0o700);
  // Retain only synthetic evidence. No cleanup traverses an operator path.
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({nativeLinux:true,passed:true,productionAccess:false}),{mode:0o600});
 });

test('native Linux mounted-file preflight is read-only and startup consumes its single permission',
 {skip:process.platform!=='linux'},async()=>{
  const directory=await fs.mkdtemp('/tmp/pvp-payment-bootstrap-'),credentials=path.join(directory,'credentials'),control=path.join(directory,'control');
  await fs.mkdir(credentials,{mode:0o700});await fs.mkdir(control,{mode:0o700});
  const generation=crypto.randomUUID();
  const policy={version:'1',environment:'production',checkout:false,settlement:true,maxFeePercent:10,wallets:{BTC:{wallet:'synthetic-wallet',network:'Bitcoin Main Net',minimumDeposit:'0.001',minimumConfirmations:2}}};
  await fs.writeFile(path.join(credentials,'wallet-policy.json'),JSON.stringify(policy),{mode:0o600});
  await fs.writeFile(path.join(credentials,'wallet-secrets.json'),JSON.stringify({version:'1',wallets:{BTC:{key:'synthetic-native-key',password:'synthetic-native-password'}}}),{mode:0o600});
  await fs.writeFile(path.join(control,'control.json'),JSON.stringify({version:'1',stopped:false,generation}),{mode:0o600});
  const config=await loadOperationalPolicy(new PrivatePaymentFiles(credentials),{profile:'production'});assert.equal(config.enabled,false);assert.equal(config.settlement,true);
  const preflight=()=>new Promise(resolve=>{
   const child=spawn(process.execPath,[fileURLToPath(new URL('../../deploy/linux/payment-preflight.mjs',import.meta.url))],{env:{COINREMITTER_MODE:'production',COINREMITTER_PRIVATE_DIR:credentials,COINREMITTER_CONTROL_DIR:control,COINREMITTER_START_GENERATION:generation},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',b=>{output+=b;});child.stderr.resume();child.once('exit',code=>resolve({code,output}));
  });
  const before=await preflight();assert.equal(before.code,0);assert.equal(JSON.parse(before.output).permissionConsumed,false);
  const latch=await PaymentStopLatch.claim(new PrivatePaymentFiles(control),{permitGeneration:generation});assert.equal(latch.stopped,false);
  assert.equal((await new PrivatePaymentFiles(control).read('control.json')).stopped,true);
  assert.equal((await preflight()).code,1);assert.equal((await PaymentStopLatch.claim(new PrivatePaymentFiles(control),{permitGeneration:generation})).stopped,true);
  const stopped=await new PrivatePaymentFiles(control).read('control.json');
  const issued=await new Promise(resolve=>{
   const child=spawn(process.execPath,[fileURLToPath(new URL('../../deploy/linux/payment-start-permission.mjs',import.meta.url)),control,stopped.generation,'--prepare-one-start'],{env:{},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',b=>{output+=b;});child.stderr.resume();child.once('exit',code=>resolve({code,output}));
  });
  assert.equal(issued.code,0);const permission=JSON.parse(issued.output);assert.equal(permission.checkoutEnabled,false);
  assert.notEqual(permission.oneStartGeneration,generation);
  assert.equal((await PaymentStopLatch.claim(new PrivatePaymentFiles(control),{permitGeneration:permission.oneStartGeneration})).stopped,false);
 });
