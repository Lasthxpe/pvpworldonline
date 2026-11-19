import {monitorEventLoopDelay} from 'node:perf_hooks';
export function metrics(){
 const delay=monitorEventLoopDelay({resolution:20});delay.enable();const phases={};let commands=0,errors=0,frames=0,bytes=0,lastTick=0;
 return {phase(name,ms){phases[name]=ms;},command(){commands++;},error(){errors++;},frame(n){frames++;bytes+=n;},tick(n){lastTick=n;},close(){delay.disable();},read(runtime,connections){return {uptimeSeconds:Math.floor(process.uptime()),phases,connections,commands,errors,frames,bytesSent:bytes,tickMs:lastTick,commitMs:runtime.lastCommitMs,queueDepth:runtime.depth,eventLoopP95Ms:delay.percentile(95)/1e6,rssBytes:process.memoryUsage().rss,heapUsedBytes:process.memoryUsage().heapUsed,heapTotalBytes:process.memoryUsage().heapTotal,externalBytes:process.memoryUsage().external,arrayBufferBytes:process.memoryUsage().arrayBuffers};}};
}
