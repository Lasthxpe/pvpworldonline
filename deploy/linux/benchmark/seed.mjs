import fs from 'node:fs';
import {Engine} from '/app/engine.js';import {PostgresStore} from '/app/backend/store.js';import {loadWorld} from '/app/backend/world-loader.js';import {addSession} from '/app/backend/security.js';import {acceptLegal,legalRelease} from '/app/backend/legal.js';import {xpForLevel} from '/app/xp-rules.js';import {generateGear} from '/app/gear-core.js';
if(!process.env.WORLD_ID?.startsWith('perf-')||!process.env.DATABASE_URL?.includes('@pvp-bench-db:'))throw Error('Benchmark database safety guard');
const world=loadWorld('/app'),g=new Engine(world.points,world.router),clients=[],owned=Number(process.env.BENCH_OWNED||1000),n=100,now=Date.now();
for(let i=0;i<n;i++){
 const p=g.join('bench-'+i,'Bench '+i),profile=['casual','active','high'][i%3],level=profile==='casual'?8:profile==='active'?20:40;
 p.xpVersion=1;p.xp=xpForLevel(level);p.level=level;p.cash=10000000;p.bank=10000;p.crew=profile==='casual'?2:profile==='active'?10:40;p.vehicle=profile==='casual'?'primus':profile==='active'?'camry':'gt9rs';p.garage=['foot','primus','camry','gt9rs'];p.pos=world.router.nearest([34.776+(i%10)*.001,32.067+Math.floor(i/10)*.001],0)?.point||[34.776,32.067];p.introGuideStage=2;p.firstVehicle={...p.firstVehicle,eligible:false,status:'completed',grantedAt:now};p.campaign={...p.campaign,version:3,chapter:9,completed:[0,1,2,3,4,5,6,7,8]};
 p.commerce.premiumUntil=i%10===2?now+86400000:0;p.commerce.balanceCents=10000;p.commerce.bonusCents=10000;
 p.gear.push(generateGear('weapon','rare',()=>.5),generateGear('gloves','uncommon',()=>.5));p.gearEquipped.weapon=p.gear[0].uid;
 acceptLegal(g.state,p,{hash:legalRelease.hash,adult:true,referralStorage:false,analyticsStorage:false},'synthetic-benchmark');
 clients.push({gearUid:p.gear[0].uid,id:p.id,token:addSession(g.state,p.id),profile,pos:p.pos});
}
const ordinary=world.points.filter(q=>!q.contestedZone&&Math.hypot(q.center[0]-34.78,q.center[1]-32.07)>.02);
for(let i=0;i<Math.min(owned,ordinary.length);i++){const q=ordinary[Math.floor(i*ordinary.length/Math.min(owned,ordinary.length))],owner='bench-'+i%n;g.state.owned[q.id]={owner,cash:0,stars:1,incomeAt:now,...(i%100===0?{mine:{level:1,cash:0,incomeAt:now}}:{})};g.state.players[owner].captured++;}
g.state.usBuildingGeometryVersion=2;const store=await new PostgresStore({databaseURL:process.env.DATABASE_URL,world:process.env.WORLD_ID}).open();await store.commit(g.state,{reason:'synthetic.seed'});await store.close();
fs.writeFileSync('/runbench/clients.json',JSON.stringify(clients),{mode:0o600});fs.writeFileSync('/runbench/seed-summary.json',JSON.stringify({world:process.env.WORLD_ID,players:n,owned:Object.keys(g.state.owned).length,sourcePoints:world.points.length,at:new Date().toISOString(),memory:process.memoryUsage()}));console.log(JSON.stringify({players:n,owned:Object.keys(g.state.owned).length,sourcePoints:world.points.length}));
