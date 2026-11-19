import EmbeddedPostgres from 'embedded-postgres';
import {WebSocket} from 'ws';
import {spawn as launch} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Engine} from '../engine.js';
import {loadWorld} from '../backend/world-loader.js';
import {PostgresStore} from '../backend/store.js';
import {addSession} from '../backend/security.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const count=Number(process.env.LOAD_PLAYERS||300);
const seconds=Number(process.env.LOAD_SECONDS||30);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mapwars-load-'));
const pg=new EmbeddedPostgres({databaseDir:path.join(temp,'pg'),port:55441,user:'postgres',password:'load-only',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],onLog:()=>{},onError:()=>{}});
const databaseURL='postgresql://postgres:load-only@localhost:55441/postgres';
const sockets=[],latencies=[],pending=new Map();
let child,store,frames=0,bytes=0,errors=0,serverLog='';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 await pg.initialise();await pg.start();
 console.log('Loading real map');const world=loadWorld(root),game=new Engine(world.points,world.router);console.log('Seeding players');
 const tokens=[];
 for(let i=0;i<count;i++){
  const player=game.join('load-'+i,'Load '+i);
  player.vehicle='jet';player.garage.push('jet');
  player.pos=world.points[Math.floor(i*world.points.length/count)].center;
  tokens.push(addSession(game.state,player.id));
 }
 console.log('Opening database');store=await new PostgresStore({databaseURL,world:'load-test'}).open();
 await store.commit(game.state,{reason:'load.seed'});await store.close();store=null;
 child=launch(process.execPath,['server.js'],{cwd:root,env:{...process.env,DATABASE_URL:databaseURL,WORLD_ID:'load-test',PORT:'8784',AI_PLAYERS:'0',SAVE_FILE:path.join(temp,'world.json')},stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('exit',code=>reject(Error('Server exited '+code)));child.stderr.on('data',data=>{serverLog+=data;});});
 // Connections are staggered to exercise normal admission limits.
 for(let i=0;i<count;i++){
  const ws=new WebSocket('ws://localhost:8784/api/socket',{headers:{Cookie:'empire='+tokens[i],Origin:'http://localhost:8784'}});
  sockets.push(ws);
  ws.on('message',buffer=>{
   bytes+=buffer.length;const message=JSON.parse(buffer);
   if(message.type==='state')frames++;
   if(message.type==='error')errors++;
   if(message.type==='ack'&&pending.has(message.id)){latencies.push(performance.now()-pending.get(message.id));pending.delete(message.id);}
  });
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  if(i%40===39)await sleep(1050);
 }
 const started=performance.now();let round=0;
 while(performance.now()-started<seconds*1000){
  for(let i=0;i<count;i++){
   const ws=sockets[i];if(ws.readyState!==WebSocket.OPEN)continue;
   const id='move-'+round+'-'+i,position=game.state.players['load-'+i].pos;
   pending.set(id,performance.now());
   ws.send(JSON.stringify({type:'command',id,action:{type:'move',to:[position[0]+.001*(round%2?1:-1),position[1]],requestId:id}}));
  }
  round++;await sleep(2000);
 }
 await sleep(2000);
 latencies.sort((a,b)=>a-b);
 const control=await fs.readFile(path.join(temp,'world.json.control'),'utf8');
 const metrics=await fetch('http://localhost:8784/api/control/metrics',{headers:{'x-control-token':control}}).then(r=>r.json());
 const report={players:count,seconds,openConnections:sockets.filter(ws=>ws.readyState===1).length,frames,bytes,errors,acknowledged:latencies.length,pending:pending.size,commandP50Ms:latencies[Math.floor(latencies.length*.5)],commandP95Ms:latencies[Math.floor(latencies.length*.95)],metrics,serverLog};
 await fs.writeFile(path.join(root,'foundation-load-results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(errors||pending.size||report.openConnections!==count)process.exitCode=1;
}catch(error){console.error(error);console.error(serverLog);process.exitCode=1;}finally{
 for(const ws of sockets)ws.terminate();
 if(child){child.kill();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(resolve,5000);});}
 if(store)await store.close();await pg.stop().catch(error=>console.error(error.message));
}
