// A pass visits each connection once, then coalesces requests for another pass.
// Each slice is a committed read in the same FIFO as commands. Never hold a
// snapshot across the event-loop yield or read during a database transaction.
export class BroadcastScheduler{
 constructor({runtime,recipients,send,enabled=()=>true,phase=()=>{},onError=()=>{},budgetMs=8,batchSize=4}){Object.assign(this,{runtime,recipients,send,enabled,phase,onError,budgetMs,batchSize});this.pending=false;this.running=false;this.closed=false;this.offset=0;}
 request(){if(this.closed||!this.enabled())return;this.pending=true;if(!this.running){this.running=true;this.task=this.run().finally(()=>{this.running=false;});}return this.task;}
 async run(){
  while(this.pending&&!this.closed&&this.enabled()){
   this.pending=false;const rows=this.recipients(),start=performance.now();let cpu=0;
   if(rows.length){const offset=this.offset++%rows.length;rows.push(...rows.splice(0,offset));}
   let i=0;while(i<rows.length&&!this.closed&&this.enabled()){
    // Reserve one FIFO read before yielding. Otherwise an overdue tick can
    // continually overtake the next slice, starving distant viewers while
    // commands look fast. No snapshot exists during this cooperative yield.
    try{await this.runtime.enqueue(async()=>{await new Promise(resolve=>setImmediate(resolve));if(this.closed||!this.enabled())return;const at=performance.now();let n=0;do{this.send(rows[i++]);n++;}while(i<rows.length&&n<this.batchSize&&performance.now()-at<this.budgetMs);const ms=performance.now()-at;cpu+=ms;this.phase('broadcastSliceMs',ms);});}catch(error){this.onError(error);break;}
   }
   this.phase('broadcastMs',cpu);this.phase('broadcastPassMs',performance.now()-start);
  }
 }
 async close(){this.closed=true;this.pending=false;await this.task;}
}
