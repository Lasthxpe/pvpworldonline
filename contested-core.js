import {ownedRows,ownershipIndex} from './ownership-index.js';
import {contestedRules,contestedZones,contestedZoneAt,sectorKey} from './assets/contested-world.js';
import {distance} from './navigation.js';

export function initContested(g){g.contestedCounts=new Map();for(const id in g.state.owned)if(g.pointById.get(id)?.contestedZone)g.contestedCounts.set(g.state.owned[id].owner,(g.contestedCounts.get(g.state.owned[id].owner)||0)+1);}
export const contestedCount=(g,p)=>g.contestedCounts?.get(p.id)||0;
export function capturePermit(g,p,q,now=Date.now()){
 if(!q?.contestedZone)return {allowed:true};
 if(contestedZoneAt(p.pos)?.id!==q.contestedZone)return {allowed:false,reason:'Для захвата нужно находиться внутри спорного района.'};
 if(contestedCount(g,p)>=contestedRules.limit)return {allowed:false,reason:'Лимит спорных домов: 1 000. Освободи часть владений.'};
 const owner=g.state.owned[q.id]?.owner;if(!owner||owner===p.id)return {allowed:true};
 const key=sectorKey(q),grant=g.state.contestedWindows?.[key];
 if(grant?.attacker===p.id&&grant.owner===owner&&grant.until>now)return {allowed:true,until:grant.until};
 return {allowed:false,reason:'Победи защитника сектора, чтобы открыть окно захвата.',challenge:true};
}
export function contestedStatus(g,p){
 const cache=g._sharedSnapshot,summary=cache?.contestedSummary;let counts=summary?.counts,byOwner=summary?.byOwner;if(!counts&&g.indexOwnership){const index=ownershipIndex(g);counts=index.zones;byOwner=index.zoneOwners;}if(!counts){counts=new Map();byOwner=new Map();for(const [id,o]of ownedRows(g)){const q=g.pointById.get(id);if(!q?.contestedZone)continue;counts.set(q.contestedZone,(counts.get(q.contestedZone)||0)+1);if(!byOwner.has(o.owner))byOwner.set(o.owner,new Map());const own=byOwner.get(o.owner);own.set(q.contestedZone,(own.get(q.contestedZone)||0)+1);}if(cache)cache.contestedSummary={counts,byOwner};}const own=byOwner.get(p.id)||new Map();
 return {limit:contestedRules.limit,owned:contestedCount(g,p),zones:contestedZones.map(({sectors,...z})=>({...z,occupied:counts.get(z.id)||0,owned:own.get(z.id)||0})),windows:Object.entries(g.state.contestedWindows||{}).filter(([,w])=>w.attacker===p.id&&w.until>Date.now()).map(([sector,w])=>({sector,...w}))};
}
export function challengeTarget(g,p,q,now=Date.now()){
 if(!q?.contestedZone)throw Error('Это не спорный сектор');
 const permit=capturePermit(g,p,q,now);if(!permit.challenge)throw Error(permit.reason||'Здесь не нужен бой');
 if(distance(p.pos,q.center)>150)throw Error('Подойди к выбранному дому на 150 м');
 const key=sectorKey(q),pending=Object.values(g.state.battles||{}).find(b=>b.territory?.sector===key);
 if(pending)throw Error('Этот сектор уже оспаривают. Дождись результата');
 const window=g.state.contestedWindows?.[key];if(window?.until>now)throw Error('В секторе действует окно захвата. Дождись его окончания');
 if((g.state.contestedCooldowns?.[key]||0)>now)throw Error('Сектор восстанавливается. Попробуй через минуту');
 const owner=g.state.owned[q.id]?.owner,defender=g.state.players[owner];if(!defender)throw Error('Защитник не найден');
 return {sector:key,owner,attacker:p.id,point:q.id,zone:q.contestedZone};
}

