import {CoinremitterAdapter} from './adapter.js';
import {failure} from './values.js';

// Actual transports retain their own abort/deadline/response validation.
// Injected controlled transports use the same shared request admission boundary.
export function scheduledProvider(adapter,scheduler,lane,guard,{timeoutMs=12000}={}){
 if(adapter instanceof CoinremitterAdapter)return adapter.useScheduler(scheduler,lane,guard);
 const call=(method,args,kind)=>scheduler.run(kind,lane,async signal=>{
  let timer,abort;
  try{return await Promise.race([Promise.resolve().then(()=>adapter[method](...args)),new Promise((_,reject)=>{
   abort=()=>reject(failure('operation_cancelled',503));signal.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>reject(failure('provider_timeout',503)),timeoutMs);
  })]);}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
 },{guard});
 return {wallet:(options={})=>call('wallet',[options],options.priority??'verification'),
  get:(invoice,options={})=>call('get',[invoice],options.priority??'verification'),create:fields=>call('create',[fields],'creation'),
  rate:asset=>call('rate',[asset],'quote'),metadata:(options={})=>call('metadata',[options],options.priority??'quote')};
}
