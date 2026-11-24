import {randomUUID} from 'node:crypto';
import {requireValue,failure} from './values.js';

const generation=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
function validate(record){
 requireValue(record&&Object.keys(record).sort().join(',')==='generation,stopped,version','stop_record');
 requireValue(record.version==='1'&&typeof record.stopped==='boolean'&&generation(record.generation),'stop_record');
 return record;
}
export class PaymentStopLatch {
 constructor(files){this.files=files;this.stopped=true;this.generation=randomUUID();this.persisted=false;this.error=null;this.pending=null;}
 static async open(files,{permitGeneration=null}={}){
  const latch=new PaymentStopLatch(files);
  try{
   const record=validate(await files.read('control.json'));latch.generation=record.generation;
   // No automatic restart enablement: an explicit matching generation is required.
   latch.stopped=record.stopped||permitGeneration!==record.generation;latch.persisted=record.stopped;
  }catch{latch.error='stop_control_unavailable';}
  return latch;
 }
 static async claim(files,options){
  const latch=await PaymentStopLatch.open(files,options);
  if(latch.stopped)return latch;
  // Consume the one-start permission durably BEFORE allowing any provider work.
  await latch.stop();latch.stopped=false;
  return latch;
 }
 snapshot(){return {stopped:this.stopped,persisted:this.persisted,error:this.error};}
 token(){requireValue(!this.stopped,'emergency_stop',503);return this.generation;}
 assert(token){requireValue(!this.stopped&&token===this.generation,'emergency_stop',503);}
 stop(){
  this.stopped=true;
  if(this.pending)return this.pending;
  this.generation=randomUUID();this.persisted=false;
  this.pending=Promise.resolve().then(()=>this.files.persistStop({version:'1',stopped:true,generation:this.generation}))
   .then(()=>{this.persisted=true;this.error=null;return this.snapshot();})
   .catch(()=>{this.error='stop_persistence_failed';throw failure('stop_persistence',503);})
   .finally(()=>{this.pending=null;});
  return this.pending;
 }
}
