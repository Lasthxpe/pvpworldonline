// Linux-only, optional in-container diagnostics. No external port or production writes.
import {isMainThread} from 'node:worker_threads';
if(isMainThread&&process.argv[1]?.replaceAll('\\','/').endsWith('/server.js')){
 const [{Engine},{Runtime},{PostgresStore},{createServer},{performance,PerformanceObserver}]=await Promise.all([import('../../engine.js'),import('../../backend/runtime.js'),import('../../backend/store.js'),import('node:http'),import('node:perf_hooks')]);
 let tick=0,commands=0,errors=0,gcMs=0,gcCount=0;const start=performance.now(),data={};
 const record=(key,n)=>{const r=data[key]??={values:new Float64Array(1024),n:0};r.values[r.n++%1024]=n;};
 const wrap=(p,key,label)=>{const f=p[key];p[key]=async function(...args){const at=performance.now();try{return await f.apply(this,args);}catch(e){errors++;throw e;}finally{record(label,performance.now()-at);}};};
 const original=Engine.prototype.tick;Engine.prototype.tick=function(...args){tick++;return original.apply(this,args);};
 wrap(Runtime.prototype,'command','commandMs');wrap(PostgresStore.prototype,'commit','commitMs');
 const command=Runtime.prototype.command;Runtime.prototype.command=function(...args){commands++;return command.apply(this,args);};
 new PerformanceObserver(list=>{for(const e of list.getEntries()){gcMs+=e.duration;gcCount++;}}).observe({entryTypes:['gc']});
 createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404).end();return;}const seconds=(performance.now()-start)/1000;const measures={};for(const [k,r]of Object.entries(data)){const a=Array.from(r.values.slice(0,Math.min(r.n,1024))).sort((a,b)=>a-b),q=p=>a[Math.min(a.length-1,Math.ceil(p*a.length)-1)];measures[k]={total:r.n,windowSamples:a.length,p50:q(.5),p95:q(.95),p99:q(.99)};}res.setHeader('Content-Type','application/json');res.end(JSON.stringify({seconds,ticks:tick,effectiveTickHz:tick/seconds,commands,errors,gc:{count:gcCount,pauseMs:gcMs},memory:process.memoryUsage(),measures}));}).listen(8771,'127.0.0.1');
}
