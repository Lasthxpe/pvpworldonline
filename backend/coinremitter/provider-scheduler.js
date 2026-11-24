import {failure,requireValue,requireRange} from './values.js';

const classes=['verification','recovery','creation','quote'];
const wheel=['verification','verification','recovery','verification','creation','recovery','quote'];
const notSent=code=>Object.assign(failure(code,503),{providerDispatched:false});
export class ProviderScheduler{
 constructor({limit=55,reserve=20,concurrency=4,perWallet=2,maxQueue=96,quoteQueue=32,waitMs=5000,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}={}){
  requireRange(limit,4,55,'scheduler_configuration');
  requireRange(reserve,1,limit-1,'scheduler_configuration');
  requireRange(concurrency,1,8,'scheduler_configuration');
  requireRange(perWallet,1,concurrency,'scheduler_configuration');
  requireRange(maxQueue,1,512,'scheduler_configuration');
  requireRange(quoteQueue,1,maxQueue,'scheduler_configuration');
  requireRange(waitMs,1,15000,'scheduler_configuration');
  Object.assign(this,{limit,reserve,concurrency,perWallet,maxQueue,quoteQueue,waitMs,now,setTimer,clearTimer});
  this.queues=Object.fromEntries(classes.map(key=>[key,[]]));this.used=[];this.wallets=new Map();this.running=new Set();this.cursor=0;this.stopped=false;this.cooldownUntil=0;
  this.metrics={dispatched:0,rejected:0,timedOut:0,rateLimits:0,failures:0,completed:0,maxQueue:0,maxActive:0,maxQueueWaitMs:0};
 }
 recent(){this.used=this.used.filter(row=>row.at>this.now()-60000);return this.used;}
 count(){return classes.reduce((n,key)=>n+this.queues[key].length,0);}
 capacity(kind){
  const used=this.recent();if(used.length>=this.limit)return false;
  if(kind==='verification'||kind==='recovery')return true;
  return used.filter(row=>row.kind==='creation'||row.kind==='quote').length<this.limit-this.reserve;
 }
 run(kind,wallet,operation,{signal,guard=()=>{},waitMs=this.waitMs}={}){
  requireValue(classes.includes(kind)&&typeof wallet==='string'&&wallet.length<=200,'scheduler_work');
  requireRange(waitMs,1,15000,'scheduler_wait');
  if(this.stopped||signal?.aborted)return Promise.reject(notSent('emergency_stop'));
  if(this.now()<this.cooldownUntil)return Promise.reject(Object.assign(failure('provider_cooldown',503),{retryAfterMs:this.cooldownUntil-this.now(),providerDispatched:false}));
  if(this.count()>=this.maxQueue||kind==='quote'&&this.queues.quote.length>=this.quoteQueue){this.metrics.rejected++;return Promise.reject(notSent('provider_queue_full'));}
  return new Promise((resolve,reject)=>{
   const job={kind,wallet,operation,guard,resolve,reject,signal,enqueuedAt:this.now(),controller:new AbortController()};
   job.abort=()=>this.cancel(job,'operation_cancelled');
   job.timer=this.setTimer(()=>{this.metrics.timedOut++;this.cancel(job,'provider_queue_timeout');},waitMs);
   signal?.addEventListener('abort',job.abort,{once:true});this.queues[kind].push(job);this.metrics.maxQueue=Math.max(this.metrics.maxQueue,this.count());this.pump();
  });
 }
 cancel(job,code){
  const queue=this.queues[job.kind],index=queue.indexOf(job);if(index<0)return;
  queue.splice(index,1);this.releaseWaiter(job);job.reject(notSent(code));this.pump();
 }
 releaseWaiter(job){this.clearTimer(job.timer);job.signal?.removeEventListener('abort',job.abort);}
 next(){
  for(let step=0;step<wheel.length;step++){
   const kind=wheel[this.cursor++%wheel.length];if(!this.capacity(kind))continue;
   const index=this.queues[kind].findIndex(job=>(this.wallets.get(job.wallet)??0)<this.perWallet);
   if(index>=0)return this.queues[kind].splice(index,1)[0];
  }
  return null;
 }
 pump(){
  this.clearTimer(this.wake);this.wake=null;
  if(this.stopped)return;
  if(this.now()<this.cooldownUntil){this.wake=this.setTimer(()=>this.pump(),Math.min(60000,this.cooldownUntil-this.now()));this.wake?.unref?.();return;}
  while(this.running.size<this.concurrency){const job=this.next();if(!job)break;this.start(job);}
  if(this.count()&&this.used.length){const delay=Math.max(1,this.used[0].at+60000-this.now());this.wake=this.setTimer(()=>this.pump(),delay);this.wake?.unref?.();}
 }
 start(job){
  this.releaseWaiter(job);
  try{job.guard();if(job.signal?.aborted)throw failure('operation_cancelled',503);}catch(error){job.reject(Object.assign(error,{providerDispatched:false}));return;}
  this.used.push({at:this.now(),kind:job.kind});this.metrics.dispatched++;
  this.running.add(job);this.wallets.set(job.wallet,(this.wallets.get(job.wallet)??0)+1);
  this.metrics.maxActive=Math.max(this.metrics.maxActive,this.running.size);this.metrics.maxQueueWaitMs=Math.max(this.metrics.maxQueueWaitMs,this.now()-job.enqueuedAt);
  const abort=()=>job.controller.abort();job.signal?.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(()=>{job.guard();if(this.stopped)throw failure('emergency_stop',503);return job.operation(job.controller.signal);})
   .then(value=>{this.metrics.completed++;job.resolve(value);},error=>{this.metrics.failures++;this.rateLimit(error);job.reject(error);})
   .finally(()=>{
    job.signal?.removeEventListener('abort',abort);this.running.delete(job);
    const remaining=this.wallets.get(job.wallet)-1;if(remaining)this.wallets.set(job.wallet,remaining);else this.wallets.delete(job.wallet);
    this.pump();
   });
 }
 rateLimit(error){if(error?.code!=='coinremitter_provider_rate_limit')return;this.metrics.rateLimits++;this.cooldownUntil=Math.max(this.cooldownUntil,this.now()+Math.min(86400000,Math.max(1000,error.retryAfterMs??60000)));}
 stop(){
  this.stopped=true;this.clearTimer(this.wake);
  for(const kind of classes)for(const job of this.queues[kind].splice(0)){this.releaseWaiter(job);job.reject(notSent('emergency_stop'));}
  for(const job of this.running)job.controller.abort();
 }
 diagnostics(){return {...this.metrics,used:this.recent().length,limit:this.limit,reserved:this.reserve,lowPriorityLimit:this.limit-this.reserve,
  usedByClass:Object.fromEntries(classes.map(key=>[key,this.used.filter(row=>row.kind===key).length])),active:this.running.size,queue:Object.fromEntries(classes.map(key=>[key,this.queues[key].length])),cooldownMs:Math.max(0,this.cooldownUntil-this.now()),walletLanes:this.wallets.size};}
}
