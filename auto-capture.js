import {paidBonuses} from './economy-rules.js';
import {radius,vehicles} from './catalog.js';
import {distance} from './navigation.js';
import {protectedPoint} from './empire-core.js';
import {buildingCaptureDistance} from './capture-geometry.js';
import {contestedZoneAt} from './assets/contested-world.js';
export const autoCaptureRules=Object.freeze({dailySeconds:3600,maxSeconds:3600,dayMs:86400000});
export function syncAutoCapture(p,now=Date.now()){
 const e=p.commerce;if(!e)return null;let a=e.autoCapture;
 if(!a){if(!paidBonuses(p,now).premium)return null;a=e.autoCapture={version:3,seconds:3600,creditedAt:now,nextFillAt:0,enabled:false,status:'Выключен',endsAt:0};}
 if(a.version!==3){a.seconds=Math.max(0,Math.min(3600,Number(a.seconds)||0));if(a.version!==2)a.endsAt=a.enabled?now+a.seconds*1000:0;a.nextFillAt=a.endsAt?Math.max(0,a.endsAt-3600000)+autoCaptureRules.dayMs:a.seconds<3600?(a.creditedAt||now)+autoCaptureRules.dayMs:0;a.version=3;}
 if(a.endsAt){a.seconds=Math.max(0,(Math.min(a.endsAt,e.premiumUntil||0)-now)/1000);if(a.seconds<=0){a.enabled=false;a.endsAt=0;a.status='Время закончилось';}}
 if(a.nextFillAt&&now>=a.nextFillAt&&paidBonuses(p,now).premium&&!a.endsAt){a.seconds=3600;a.nextFillAt=0;a.status='Час готов к запуску';}
 a.seconds=Math.max(0,Math.min(3600,Number(a.seconds)||0));return a;
}
export function stopAutoCapture(g,p,reason='Выключен'){const a=p.commerce?.autoCapture;if(!a)return;a.enabled=false;a.status=reason;if(a.driving){g.beginMotion(p,[]);a.driving=false;}a.target=null;}
export function autoCaptureTick(g,p,dt,now=Date.now()){
 const a=syncAutoCapture(p,now);if(!a?.enabled){if(a?.driving)stopAutoCapture(g,p,a.status);return false;}
 if(!paidBonuses(p,now).premium){stopAutoCapture(g,p,'Премиум закончился');return false;}
 if(a.seconds<=0){stopAutoCapture(g,p,'Время закончилось');return false;}
 if(p.activeFight||p.territoryFight||(p.defeatedUntil||0)>now){a.status='Ожидаем завершения боя · время идёт';return false;}
 if(contestedZoneAt(p.pos)){stopAutoCapture(g,p,'Выйди из спорного района');return false;}
 const valid=q=>q&&!q.contestedZone&&!g.state.owned[q.id]&&!protectedPoint(g,q),r=radius(p);
 if(a.driving&&(!valid(g.pointById.get(a.target))||!p.route.length)){g.beginMotion(p,[]);a.driving=false;a.target=null;}
 const nearby=g.captureIndex?.nearby(p.pos,r,g.nearby(p.pos,r))||g.nearby(p.pos,r);
 const local=nearby.some(q=>valid(q)&&buildingCaptureDistance(g,q,p.pos)<=r);
 let working=local||p.jobs.some(j=>valid(g.pointById.get(j.id)))||a.driving&&p.route.length>0;
 if(!working&&now>=(a.nextPlanAt||0)&&g.clock>=(g.autoPlannerAt||0)){
  g.autoPlannerAt=g.clock+100;a.nextPlanAt=now+1000;a.failed=(a.failed||[]).filter(f=>f.until>now);const failed=new Set(a.failed.map(f=>f.id));let choices=[];
  for(const reach of [500,1800,6000,15000]){choices=g.nearby(p.pos,reach).filter(q=>valid(q)&&!failed.has(q.id)&&distance(p.pos,q.center)<=reach);if(choices.length)break;}
  choices.sort((x,y)=>distance(p.pos,x.center)-distance(p.pos,y.center));
  for(const q of choices.slice(0,3)){const v=vehicles.find(v=>v.id===p.vehicle),route=g.world?.isUS(p.pos)?g.world.route(p.pos,q.center,v.air?3:v.id==='foot'?0:1):g.router.route(p.pos,q.center,v.air?3:v.id==='foot'?0:1),end=route?.points?.at(-1);if(!end&&g.world?.isUS(p.pos))continue;if(!end||buildingCaptureDistance(g,q,end)>r||route.points.some(pos=>contestedZoneAt(pos))){a.failed.push({id:q.id,until:now+60000});continue;}g.beginMotion(p,route.points);a.driving=true;a.target=q.id;working=true;break;}
  if(!working){a.status=choices.length?'Ищем доступный маршрут':'Рядом нет свободных домов';a.nextPlanAt=now+(choices.length?1000:15000);}
 }
 if(working){a.status=a.driving?'Едем к свободному дому':'Захватываем дома';return true;}
 return false;
}
