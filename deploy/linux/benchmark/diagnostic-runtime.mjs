import {isMainThread,workerData} from 'node:worker_threads';
import {Diagnostics,registerThread,observeGC,controlBytes} from './diagnostic-core.mjs';
if(process.env.BENCH_DIAGNOSTICS==='1'){
 if(process.env.WORLD_ID!=='perf-linux'||!process.env.DATABASE_URL?.includes('@pvp-bench-db:5432/bench')||process.env.NODE_ENV!=='development')throw Error('Diagnostics require the isolated synthetic benchmark');
 if(isMainThread){const d=new Diagnostics();registerThread(d.control,0);globalThis.__benchDiag=d;globalThis.__benchDiagControl=d.control;globalThis.__benchDiagnosticSlot=0;globalThis.__benchDiagGC=e=>observeGC(d.control,e);}
 else{const control=workerData?.__benchDiagnostic;if(!(control instanceof SharedArrayBuffer)||control.byteLength!==controlBytes)throw Error('Missing diagnostic worker control');const slot=workerData.role==='routing'?2:1;globalThis.__benchDiagnosticSlot=slot;registerThread(control,slot);globalThis.__benchDiagGC=e=>observeGC(control,e);}
}
