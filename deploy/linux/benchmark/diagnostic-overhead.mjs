// Calibrated synthetic synchronous-work overhead, NOT a native game benchmark.
import fs from 'node:fs';import {performance} from 'node:perf_hooks';import {Diagnostics} from './diagnostic-core.mjs';
const payload=Array.from({length:1500},(_,i)=>({id:i,stats:[i,2,3,4],text:'synthetic-work-only'}));let sink=0;
function work(){const text=JSON.stringify(payload);sink^=text.length;return text;}
for(let i=0;i<150;i++)work();
const names=['prepare','interest','encode','assembly','transport'],off=[],on=[],iterations=2500;
for(let round=0;round<5;round++)for(const enabled of (round%2?[true,false]:[false,true])){
 const d=new Diagnostics();if(enabled)d.start();const start=performance.now();for(let i=0;i<iterations;i++)for(const name of names){if(enabled)d.sync(name,work);else work();}const elapsed=performance.now()-start;if(enabled)d.stop();(enabled?on:off).push(elapsed);
}
const median=x=>x.toSorted((a,b)=>a-b)[Math.floor(x.length/2)],ratio=median(on)/median(off);
const result={kind:'synthetic collector microbenchmark; native paired game calibration remains required',node:process.version,iterations,offMs:off,onMs:on,medianRatio:ratio,overheadPercent:(ratio-1)*100,thresholdPercent:3,verdict:ratio<=1.03?'PASS':'REVIEW',sink};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2),{flag:'wx'});console.log(JSON.stringify(result,null,2));if(ratio>1.03)process.exitCode=1;
