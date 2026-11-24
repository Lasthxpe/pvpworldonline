import {CoinremitterPurchases} from './purchase-service.js';
import {PrivatePaymentFiles} from './private-files.js';
import {loadOperationalPolicy} from './operational-policy.js';
import {PaymentStopLatch} from './stop-latch.js';
import {approvePaymentRuntime} from './runtime-authority.js';
import {requireValue} from './values.js';
import {infrastructureConfig} from './infrastructure-config.js';

function context(application){
 requireValue(application.production===true,'production_context');
 const origin=new URL(application.origin);
 requireValue(origin.protocol==='https:'&&!origin.username&&!origin.password,'production_origin');
 return origin.origin+'/api/payments/coinremitter/ipn';
}
export async function startCoinremitter(runtime,application,{env=process.env,files=dir=>new PrivatePaymentFiles(dir),adapters={},now=Date.now,observe=()=>{}}={}){
 const disabled=()=>new CoinremitterPurchases(runtime,{}, {},now,null,observe);
 if((env.COINREMITTER_MODE??'disabled')==='disabled')return disabled();
 let latch;
 try{
  requireValue(env.COINREMITTER_MODE==='production','production_mode');
  const notifyURL=context(application);
  requireValue(env.COINREMITTER_PRIVATE_DIR!==env.COINREMITTER_CONTROL_DIR,'separate_control_mount');
  const credentials=files(env.COINREMITTER_PRIVATE_DIR),control=files(env.COINREMITTER_CONTROL_DIR);
  // No arming/permission is issued by the server. Missing permission stays closed.
  latch=await PaymentStopLatch.claim(control,{permitGeneration:env.COINREMITTER_START_GENERATION});
  requireValue(!latch.stopped,'startup_permission');
  const config=await loadOperationalPolicy(credentials,{profile:'production'});
  Object.values(config.wallets).forEach(Object.freeze);Object.freeze(config.wallets);
  Object.assign(config,{notifyURL,fiatParameter:'fiat_currency',invoiceName:'PvP World Online',infrastructure:infrastructureConfig(env)});
  approvePaymentRuntime(runtime,config,application,latch);
  const service=new CoinremitterPurchases(runtime,config,adapters,now,latch,observe);
  service.bootstrapStatus={mode:'production',ready:true,error:null};return service;
 }catch{
  if(latch&&!latch.stopped)await latch.stop().catch(()=>{});
  const service=disabled();service.bootstrapStatus={mode:'production',ready:false,error:'payment_bootstrap_refused'};
  return service;
 }
}
