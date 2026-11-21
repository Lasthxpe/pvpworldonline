import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {Payments} from './payments.js';
import {Runtime} from './runtime.js';
import {paymentOperation,paymentOperatorAllowed} from './payment-operations.js';

test('loopback CLI recovers via the running authoritative runtime; forwarded/remote credentials never bypass auth',async()=>{
 const token='a'.repeat(64),game={state:{players:{p:{id:'p'}}}},runtime=new Runtime(game,{commit:async()=>{}}),cfg={enabled:true,settlementEnabled:true,mode:'live',origin:'https://test.invalid',apiKey:'synthetic',secret:'synthetic',base:'https://provider.invalid'},p=new Payments(runtime,cfg,async()=>({ok:true,json:async()=>({id:123,invoice_url:'https://nowpayments.io/payment/?iid=123'})}));p.quote=async()=>({eligible:true});const order=await p.create('p',1000,'synthetic-request');p.cfg.enabled=false;
 let providerGets=0;p.fetch=async()=>{providerGets++;return {ok:true,json:async()=>({payment_id:456,invoice_id:123,order_id:order.id,price_currency:'usd',price_amount:10,pay_currency:'usdttrc20',pay_amount:10,actually_paid:10,payment_status:'finished'})}};
 const server=http.createServer(async(req,res)=>{if(!paymentOperatorAllowed(req,token)){res.writeHead(404);res.end('{}');return;}try{let text='';for await(const b of req){text+=b;if(Buffer.byteLength(text)>4096)throw Error('large');}const result=await paymentOperation(p,JSON.parse(text));res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));}catch{res.writeHead(409);res.end('{}');}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const port=server.address().port,url=`http://127.0.0.1:${port}/api/payments/operations`;
  for(const headers of [{Authorization:'Bearer wrong'},{Authorization:'Bearer '+token,'X-Forwarded-For':'127.0.0.1'},{Authorization:'Bearer '+token,Origin:'https://test.invalid'}])assert.equal((await fetch(url,{method:'POST',headers,body:'{}'})).status,404);
  const action={type:'recover',orderId:order.id,expectedMode:'live',expectedCents:1000,expectedInvoiceId:'123',paymentId:'456',requestId:'synthetic-recovery',reference:'ticket-123'};
  const invoke=()=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['scripts/payment-operations.mjs','--stdin'],{env:{...process.env,PAYMENT_OPERATIONS_TOKEN:token,PAYMENT_OPERATIONS_PORT:String(port)},stdio:['pipe','pipe','pipe']});let text='';child.stdout.on('data',b=>text+=b);child.stderr.on('data',b=>text+=b);child.once('error',reject);child.once('exit',code=>resolve({code,text}));child.stdin.end(JSON.stringify(action));});
  const first=await invoke(),again=await invoke();assert.equal(first.code,0);assert.equal(again.code,0);assert.equal(JSON.parse(first.text).credited,true);assert.equal(first.text.includes(token),false);assert.equal(game.state.players.p.commerce.balanceCents,1500);assert.equal(providerGets,1);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('provider checker obeys emergency stop without contacting the provider',async()=>{
 const result=await new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--import',new URL('../scripts/payment-test-network.mjs',import.meta.url).href,'scripts/check-payments.mjs'],{env:{...process.env,NOWPAYMENTS_ENABLED:'0',NOWPAYMENTS_SETTLEMENT_ENABLED:'0',NOWPAYMENTS_EMERGENCY_STOP:'1',NOWPAYMENTS_MODE:'live',NOWPAYMENTS_API_KEY:'synthetic-only',NOWPAYMENTS_IPN_SECRET:'synthetic-only'},stdio:['ignore','pipe','pipe']});let text='';child.stdout.on('data',b=>text+=b);child.stderr.on('data',b=>text+=b);child.once('error',reject);child.once('exit',code=>resolve({code,text}));});assert.equal(result.code,1);assert.match(result.text,/emergency stop/);assert.equal(result.text.includes('synthetic-only'),false);assert.equal(result.text.includes('External HTTP forbidden'),false);
});
