import {characterLevel} from './xp-rules.js';
import {firstVehicleRules as rules} from './assets/first-vehicle-rules.js';
export function initFirstVehicle(p){
 if(p.firstVehicle?.version===rules.version)return p.firstVehicle;
 // A new level crossing is eligible. Deployment does not pay existing high-level accounts.
 return p.firstVehicle={version:rules.version,eligible:!p.ai&&characterLevel(p)<rules.level,status:characterLevel(p)<rules.level?'locked':'legacy',step:'intro'};
}
export function syncFirstVehicle(g,p,now=Date.now()){
 const intro=initFirstVehicle(p),receipt=g.state.firstVehicleGrants?.[p.id];
 if(receipt){intro.grantedAt??=receipt.at;intro.cash=receipt.cash;}
 if(!receipt&&intro.grantedAt)(g.state.firstVehicleGrants??={})[p.id]={version:rules.version,at:intro.grantedAt,cash:intro.cash??rules.cash};
 if(!receipt&&!intro.grantedAt&&intro.eligible&&intro.reachedAt&&!p.ai){
  const grant={version:rules.version,at:now,cash:rules.cash};(g.state.firstVehicleGrants??={})[p.id]=grant;
  g.earn(p,grant.cash);intro.grantedAt=now;intro.cash=grant.cash;intro.status='available';
  p.ledger=[...(p.ledger||[]).filter(x=>x.at>=now-14*86400000),{at:now,type:'firstVehicleGrant',delta:grant.cash,balance:p.cash}];
 }
 if(!intro.grantedAt)return;
 if(intro.status==='locked'||intro.status==='legacy')intro.status='available';
 if(p.vehicle!=='foot'&&p.garage?.includes(p.vehicle)){intro.status='completed';intro.completedAt??=now;}
}
export function firstVehicleCommand(g,p,a){
 if(a.type!=='firstVehicleGuide')return false;
 if(!['start','garage','later'].includes(a.step))throw Error('Неизвестный этап обучения');
 syncFirstVehicle(g,p);const intro=p.firstVehicle;
 if(!intro.grantedAt)throw Error('Обучение откроется после достижения уровня 2');
 if(intro.status==='completed')return true;
 if(a.step==='later'){intro.status='deferred';return true;}
 intro.status='active';intro.startedAt??=Date.now();intro.step=a.step==='garage'?'select':'menu';return true;
}
