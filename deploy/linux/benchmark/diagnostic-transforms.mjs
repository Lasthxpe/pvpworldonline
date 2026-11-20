// Exact, fail-closed observational source hooks; no transaction/frequency changes.
const once=(source,needle,replacement,label)=>{if(source.split(needle).length!==2)throw Error('Diagnostic hook mismatch: '+label);return source.replace(needle,replacement);};
export function diagnosticTransform(url,raw){let s=raw.replaceAll('\r\n','\n');
 if(url.endsWith('/server.js')){
  const line=s.split('\n').find(x=>x.startsWith('function snapshot(id,viewport,scoped=false,zoom){'));if(!line)throw Error('Diagnostic snapshot hook mismatch');
  s=once(s,line,line.replace('function snapshot(','function diagnosticSnapshot(')+"\nfunction snapshot(...args){return globalThis.__benchDiag?.inBroadcast?globalThis.__benchDiag.sync('broadcast.prepare',()=>diagnosticSnapshot(...args)):diagnosticSnapshot(...args);}",'snapshot');
  s=once(s,'function sendBroadcast({connection,s,type}){',"function sendBroadcast(value){return globalThis.__benchDiag?globalThis.__benchDiag.broadcastSend(()=>diagnosticSendBroadcast(value)):diagnosticSendBroadcast(value);}\nfunction diagnosticSendBroadcast({connection,s,type}){",'broadcast');
  for(const call of ['res.write(text)','ws.send(text)'])s=once(s,'stats.frame(Buffer.byteLength(text));'+call+';',"stats.frame(globalThis.__benchDiag?.frame(text)??Buffer.byteLength(text));if(globalThis.__benchDiag)globalThis.__benchDiag.transport(()=>"+call+');else '+call+';','transport');
  s=once(s,'const tickTimer=setInterval(()=>{',"globalThis.__benchDiag?.armTimer(cfg.tickMs);\nconst tickTimer=setInterval(()=>{\n globalThis.__benchDiag?.timer(pendingTick,stopping,runtime.failed);",'timer');
  s=once(s,'return;pendingTick=true;','return;pendingTick=true;globalThis.__benchDiag?.tickAccepted();','accepted');
  s=once(s,'const simulationStart=performance.now();game.tick(dt);',"globalThis.__benchDiag?.phase('simulation');globalThis.__benchDiag?.count('tick.executed');const __diagSimulation=globalThis.__benchDiag?.begin('simulation.synchronous');const simulationStart=performance.now();game.tick(dt);",'simulation');
  s=once(s,'stats.phase(\'simulationMs\',performance.now()-simulationStart);',"stats.phase('simulationMs',performance.now()-simulationStart);globalThis.__benchDiag?.end(__diagSimulation);globalThis.__benchDiag?.phase('persistencePreparation');",'simulation end');
  s=once(s,'.then(async()=>{stats.tick(',".then(async()=>{globalThis.__benchDiag?.phase('postCommit');stats.tick(",'committed');
  s=once(s,'lastBroadcast=now;await broadcast();',"lastBroadcast=now;globalThis.__benchDiag?.phase('publicationCompletion');await broadcast();",'await publication');
  s=once(s,'.finally(()=>pendingTick=false);',".finally(()=>{globalThis.__benchDiag?.tickEnd();pendingTick=false;});",'tick finally');
 }else if(url.endsWith('/backend/store.js')){
  s=once(s,'const encode=x=>JSON.stringify(x)',"const encode=x=>globalThis.__benchDiag?globalThis.__benchDiag.storeEncode(x):JSON.stringify(x)",'store encode');
  const head=' async commit(state,context={}){',tail='\n async health(){';let a=s.indexOf(head,s.indexOf('export class PostgresStore')),b=s.indexOf(tail,a);if(a<0||b<0||s.slice(a,b).trimEnd().slice(-1)!=='}')throw Error('Diagnostic store body mismatch');
  let body=s.slice(a+head.length,b).trimEnd().slice(0,-1);
  body=once(body,"  await c.query('BEGIN');", "  globalThis.__benchDiag?.end(__diagPrep);c.__benchDiagnosticWriter=true;const __diagSql=globalThis.__benchDiag?.begin('store.sqlTransaction',true);__diagSQL=__diagSql;if(context.reason==='simulation')globalThis.__benchDiag?.phase('persistenceSql');\n  await c.query('BEGIN');",'store begin');
  body=once(body,"await c.query('COMMIT');", "await c.query('COMMIT');globalThis.__benchDiag?.end(__diagSQL);__diagPost=globalThis.__benchDiag?.begin('store.postCommit');if(context.reason==='simulation')globalThis.__benchDiag?.phase('persistencePostCommit');",'store commit');
  s=s.slice(0,a)+head+"\n const __diagTotal=globalThis.__benchDiag?.begin('store.total',true),__diagPrep=globalThis.__benchDiag?.begin('store.prepare');let __diagSQL,__diagPost;try{\n"+body+"\n }finally{for(const token of [__diagPrep,__diagSQL,__diagPost,__diagTotal])globalThis.__benchDiag?.end(token);}\n }"+s.slice(b);
 }else if(url.endsWith('/backend/broadcast.js')){
  s=once(s,'await this.runtime.enqueue(async()=>{await new Promise(resolve=>setImmediate(resolve));',"const __diagQueue=globalThis.__benchDiag?.begin('broadcast.fifoWait',true);await this.runtime.enqueue(async()=>{globalThis.__benchDiag?.end(__diagQueue);const __diagYield=globalThis.__benchDiag?.begin('broadcast.immediateYield',true);await new Promise(resolve=>setImmediate(resolve));globalThis.__benchDiag?.end(__diagYield);",'broadcast queue');
 }else if(url.endsWith('/backend/interest.js')){
  s=once(s,'export function interestSnapshot(','function diagnosticInterestSnapshot(','interest');
  s+="\nexport function interestSnapshot(...args){return globalThis.__benchDiag?.inBroadcast?globalThis.__benchDiag.sync('broadcast.interest',()=>diagnosticInterestSnapshot(...args)):diagnosticInterestSnapshot(...args);}\n";
 }else if(url.endsWith('/sync-protocol.js')){
  s=once(s,'const text=objectJSON(frame,(value,key)=>{',"const __diagAssembly=globalThis.__benchDiag?.inBroadcast?globalThis.__benchDiag.begin('broadcast.finalAssembly'):null;try{\n  const text=objectJSON(frame,(value,key)=>{",'assembly');
  s=once(s,'return envelope?objectJSON({...envelope,frame:null},(v,k)=>k===\'frame\'?text:JSON.stringify(v)):text;',"return envelope?objectJSON({...envelope,frame:null},(v,k)=>k==='frame'?text:JSON.stringify(v)):text;\n  }finally{globalThis.__benchDiag?.end(__diagAssembly);}",'assembly return');
 }else if(url.endsWith('/backend/world-stream.js')){
  s=once(s,'workerData:{root,cacheDir,role}', 'workerData:{root,cacheDir,role,__benchDiagnostic:globalThis.__benchDiagControl}','worker shared control');
 }
 return s;
}
export const diagnosticTargets=['/server.js','/backend/store.js','/backend/broadcast.js','/backend/interest.js','/sync-protocol.js','/backend/world-stream.js'];
