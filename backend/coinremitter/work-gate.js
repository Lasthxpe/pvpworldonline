import {failure,requireValue,requireRange} from './values.js';

export class WorkGate{
 constructor({concurrency=2,maxQueue=64,perKeyQueue=4,waitMs=5000,reserveFinancial=false}={}){
  requireRange(concurrency,1,3,'work_configuration');
  requireRange(maxQueue,1,128,'work_configuration');
  requireRange(perKeyQueue,1,8,'work_configuration');
  requireRange(waitMs,1,15000,'work_configuration');
  requireValue(!reserveFinancial||concurrency>=2&&maxQueue>=2,'work_configuration');
  Object.assign(this,{concurrency,maxQueue,perKeyQueue,waitMs,reserveFinancial});this.active=0;this.creations=0;this.keys=new Set();this.queue=[];this.stopped=false;
 }
 run(key,operation,{signal,kind='financial'}={}){
  requireValue(typeof key==='string'&&key.length<=300,'work_key');
  requireValue(['financial','creation'].includes(kind),'work_kind');
  if(this.stopped||signal?.aborted)return Promise.reject(failure('emergency_stop',503));
  const full=this.reserveFinancial&&kind==='creation'?this.queue.length>=this.maxQueue-1:this.queue.length>=this.maxQueue;
  if(full||this.queue.filter(job=>job.key===key).length>=this.perKeyQueue)return Promise.reject(failure('payment_queue_full',503));
  return new Promise((resolve,reject)=>{
   const job={key,operation,resolve,reject,signal,kind};job.abort=()=>this.cancel(job,'operation_cancelled');
   job.timer=setTimeout(()=>this.cancel(job,'payment_queue_timeout'),this.waitMs);signal?.addEventListener('abort',job.abort,{once:true});this.queue.push(job);this.pump();
  });
 }
 cancel(job,code){const index=this.queue.indexOf(job);if(index<0)return;this.queue.splice(index,1);this.cleanup(job);job.reject(failure(code,503));}
 cleanup(job){clearTimeout(job.timer);job.signal?.removeEventListener('abort',job.abort);}
 pump(){
  if(this.stopped)return;
  while(this.active<this.concurrency){
   const eligible=job=>!this.keys.has(job.key)&&(!this.reserveFinancial||job.kind!=='creation'||this.creations<this.concurrency-1);
   let index=this.reserveFinancial?this.queue.findIndex(job=>job.kind==='financial'&&eligible(job)):-1;
   if(index<0)index=this.queue.findIndex(eligible);if(index<0)return;
   const job=this.queue.splice(index,1)[0];this.cleanup(job);this.active++;if(job.kind==='creation')this.creations++;this.keys.add(job.key);
   Promise.resolve().then(()=>{if(this.stopped||job.signal?.aborted)throw failure('emergency_stop',503);return job.operation();})
    .then(job.resolve,job.reject).finally(()=>{this.active--;if(job.kind==='creation')this.creations--;this.keys.delete(job.key);this.pump();});
  }
 }
 stop(){this.stopped=true;for(const job of this.queue.splice(0)){this.cleanup(job);job.reject(failure('emergency_stop',503));}}
 diagnostics(){return {active:this.active,queued:this.queue.length,keys:this.keys.size,stopped:this.stopped};}
}
