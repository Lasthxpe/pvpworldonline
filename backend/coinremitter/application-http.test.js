import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {Engine} from '../../engine.js';
import {PostgresStore} from '../store.js';
import {rotateSession} from '../account-service.js';
import {legalRelease} from '../legal.js';
import {newToken} from '../security.js';

test('actual application HTTP keeps Coinremitter disabled behind auth, legal, origin and operator controls',
 {skip:process.env.COINREMITTER_ISOLATED!=='1',timeout:90000},async()=>{
  const databaseURL=process.env.COINREMITTER_TEST_DATABASE_URL,url=new URL(databaseURL);
  assert.equal(url.hostname,'127.0.0.1');assert.match(url.pathname,/^\/coinremitter_synthetic_[a-f0-9]+$/);
  const world='coinremitter-test-'+crypto.randomUUID().replaceAll('-','');
  const store=await new PostgresStore({world,databaseURL}).open();
  let accepted,unaccepted;
  try{
   const game=new Engine([],{nearest:p=>({point:p})});
   const player=game.join('http-accepted','Synthetic HTTP');
   game.join('http-unaccepted','Synthetic Legal');
   player.legalAcceptance={hash:legalRelease.hash,version:legalRelease.version,adult:true,at:Date.now(),method:'synthetic-fixture'};
   accepted=rotateSession(game.state,player.id,null,'Synthetic','guest');
   unaccepted=rotateSession(game.state,'http-unaccepted',null,'Synthetic','guest');
   await store.commit(game.state,{reason:'test.http.initialize'});
  }finally{await store.close();}
  const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'pvp-payment-http-'));
  const save=path.join(temporary,'synthetic.json');
  const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));
  const port=socket.address().port;await new Promise(r=>socket.close(r));
  const base='http://127.0.0.1:'+port,operator=newToken()+newToken();
  const env={};
  for(const key of ['PATH','Path','SystemRoot','WINDIR','COMSPEC','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'])if(process.env[key])env[key]=process.env[key];
  Object.assign(env,{NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),PUBLIC_ORIGIN:base,DATABASE_URL:databaseURL,WORLD_ID:world,
   SAVE_FILE:save,WORLD_CACHE_DIR:path.join(temporary,'cache'),AI_PLAYERS:'0',NOWPAYMENTS_ENABLED:'0',NOWPAYMENTS_SETTLEMENT_ENABLED:'0',
   PAYMENT_OPERATIONS_TOKEN:operator});
  const child=spawn(process.execPath,['--import','./scripts/payment-test-network.mjs','server.js'],{cwd:process.cwd(),env,stdio:['ignore','ignore','pipe']});
  let exited=false;const exit=new Promise(resolve=>child.once('exit',code=>{exited=true;resolve(code);}));
  // Consume diagnostics without storing SQL/provider text or generated credentials.
  child.stderr.resume();
  const call=(route,{body,token,headers={}}={})=>fetch(base+route,{method:body?'POST':'GET',
   headers:{...(token?{cookie:'empire='+token}:{}),...(body?{'content-type':'application/json',origin:base}:{}),...headers},
   ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(3000)});
  const observations=[];
  async function expect(route,options,status){const response=await call(route,options);assert.equal(response.status,status,route);observations.push({route,status});return response;}
  try{
   const deadline=Date.now()+45000;
   while(true){
    assert.equal(exited,false,'Isolated application exited before readiness');
    let ready=false;try{ready=(await call('/api/health')).status===200;}catch{}
    if(ready)break;if(Date.now()>deadline)throw Error('Isolated application readiness deadline');
    await new Promise(r=>setTimeout(r,100));
   }
   await expect('/api/payments',{},401);
   await expect('/api/payments',{token:unaccepted},428);
   const status=await(await expect('/api/payments',{token:accepted},200)).json();
   assert.equal(status.provider,'coinremitter');assert.equal(status.enabled,false);assert.deepEqual(status.coins,[]);
   await expect('/api/payments/quote?coin=btc&cents=1000',{token:accepted},503);
   await expect('/api/payments/checkout',{token:accepted,body:{cents:1000,requestId:'synthetic-http-request',coin:'btc',provider:'coinremitter'}},503);
   await expect('/api/payments/checkout',{token:accepted,body:{cents:1000},headers:{origin:'https://untrusted.invalid'}},403);
   await expect('/api/payments/coinremitter/ipn',{body:{}},503);
   const action={provider:'coinremitter',type:'report'};
   await expect('/api/payments/operations',{body:action},404);
   for(const headers of [{origin:base},{cookie:'empire='+accepted},{'x-forwarded-for':'127.0.0.1'}]){
    const blocked=await fetch(base+'/api/payments/operations',{method:'POST',headers:{authorization:'Bearer '+operator,'content-type':'application/json',...headers},body:JSON.stringify(action),signal:AbortSignal.timeout(3000)});
    assert.equal(blocked.status,404);observations.push({route:'/api/payments/operations',rejectedHeader:Object.keys(headers)[0],status:404});
   }
   // Operator requests must omit Origin entirely, including our helper's default.
   const response=await fetch(base+'/api/payments/operations',{method:'POST',headers:{authorization:'Bearer '+operator,'content-type':'application/json'},body:JSON.stringify(action),signal:AbortSignal.timeout(3000)});
   assert.equal(response.status,200);const report=await response.json();
   assert.equal(report.metrics.checkoutEnabled,false);assert.equal(report.metrics.settlementEnabled,false);assert.equal(report.orders.length,0);
   const auth=await(await expect('/api/auth/status',{token:accepted},200)).json();
   assert.equal(auth.providers.email,false);assert.equal(auth.providers.google,false);
   const control=await fs.readFile(save+'.control','utf8');
   await expect('/api/control/stop',{body:{},headers:{'x-control-token':control}},200);
   assert.equal(await exit,0);
   const reopened=await new PostgresStore({world,databaseURL}).open();
   try{const state=await reopened.load();assert.equal(Object.keys(state.paymentOrders??{}).length,0);assert.equal(state.players['http-accepted'].commerce.balanceCents,0);}finally{await reopened.close();}
   await fs.writeFile(path.join(temporary,'acceptance.json'),JSON.stringify({scope:'actual-isolated-application-http',worldSynthetic:true,checkoutEnabled:false,settlementEnabled:false,observations,applicationStopped:true,productionAccess:false,realInvoicesCreated:0},null,2));
  }finally{
   if(!exited){child.kill('SIGTERM');await exit;}
  }
 });
