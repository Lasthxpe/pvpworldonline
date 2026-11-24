import {newTransferReceipt} from './backend/transfer-chat.js';
import {activeWishes} from './assets/gift-rules.js';
import {premiumNameEffect,nicknameColor} from './assets/player-name.js';
import {randomUUID} from 'node:crypto';
import {characterLevel} from './xp-rules.js';
import {transferQuote,transferUnlockLevel} from './assets/money-transfer.js';
import {effectiveCrew,gearScore,gearStats,combatStats,equippedGear,gearName} from './gear-rules.js';
import {strength,equippedWeapon,items} from './content.js';
import {weapons,vehicles,collections} from './catalog.js';
export function publicProfile(g,p,income=g.rate(p),owned=Object.values(g.state.owned).filter(o=>o.owner===p.id).length){const equipment=equippedGear(p),stats=gearStats(p,equipment),weapon=equipment.find(i=>i.category==='weapon'),c=g.state.clans?.[p.clanId],cartel=c&&!c.archived&&c.members[p.id]?{id:c.id,name:c.name,emblem:c.emblem}:null;return {public:{wishlist:!p.ai&&!p.deleted&&!g.state.accountLifecycle?.[p.id]?activeWishes(p).map(w=>({id:w.id,product:w.product,at:w.at})):[],giftEligible:!p.ai&&!p.deleted&&!g.state.accountLifecycle?.[p.id],nameEffect:premiumNameEffect(p),nameColor:nicknameColor(p),lastOnlineAt:p.lastOnlineAt||null,owned,cartel,gearScore:gearScore(p,equipment),gearCombat:combatStats(p,stats),cash:p.cash,capital:p.cash+p.bank+p.garage.reduce((n,id)=>n+(vehicles.find(v=>v.id===id)?.price||0),0),income:income+p.taxi*160/24,crew:effectiveCrew(p,stats),strength:strength(p),transport:p.garage.filter(x=>x!=='foot').length,weapon:weapon?gearName(weapon):'Без оружия',earned:p.earned,donated:p.donated||0,deliveries:p.deliveryTotal||0,finds:(p.lootLog||[]).length,accessories:Object.values(p.accessories||{}).filter(Boolean).map(id=>items[id]?.name||id),display:(p.display||[]).map(id=>items[id]?.name||id),collections:(p.collections||[]).map(id=>collections.find(c=>c.id===id)?.name||id)}};}
export function socialCommand(g,p,a){if(!['friendPlayer','friendRespond','friendNoticeRead','blockPlayer','giveMoney','reportPlayer'].includes(a.type))return false;if(a.type==='giveMoney'&&characterLevel(p)<transferUnlockLevel)throw Error('Переводы открываются на уровне '+transferUnlockLevel);const q=g.state.players[a.id];if(!q||q.deleted||g.state.accountLifecycle?.[q.id]||q.id===p.id)throw Error('Выберите другого доступного игрока');
if(a.type==='friendNoticeRead'){for(const n of p.friendNotices||[])if(n.id===a.notice)n.read=true;return true;}
if(a.type==='friendPlayer'){
 if(q.ai)throw Error('Запросы в друзья доступны настоящим игрокам');
 if((p.blocked||[]).includes(q.id)||(q.blocked||[]).includes(p.id))throw Error('Запрос недоступен');
 p.friends??=[];q.friends??=[];p.friendOutgoing??=[];q.friendRequests??=[];
 if(p.friends.includes(q.id)){p.friends=p.friends.filter(id=>id!==q.id);q.friends=q.friends.filter(id=>id!==p.id);return true;}
 if(p.friendOutgoing.includes(q.id))return true;if(p.friendOutgoing.length>=100)throw Error('Сначала дождись ответа на отправленные запросы');
 p.friendOutgoing.push(q.id);q.friendRequests.push(p.id);q.friendRequests=[...new Set(q.friendRequests)];
 q.friendNotices=[...(q.friendNotices||[]),{id:randomUUID(),from:p.id,type:'request',at:g.clock,read:false}].slice(-40);return true;
}
if(a.type==='friendRespond'){
 if(typeof a.accept!=='boolean'||!(p.friendRequests||[]).includes(q.id))throw Error('Запрос уже обработан');
 p.friendRequests=p.friendRequests.filter(id=>id!==q.id);q.friendOutgoing=(q.friendOutgoing||[]).filter(id=>id!==p.id);
 for(const n of p.friendNotices||[])if(n.from===q.id&&n.type==='request')n.read=true;
 if(a.accept){p.friends=[...new Set([...(p.friends||[]),q.id])];q.friends=[...new Set([...(q.friends||[]),p.id])];q.friendNotices=[...(q.friendNotices||[]),{id:randomUUID(),from:p.id,type:'accepted',at:g.clock,read:false}].slice(-40);}return true;
}
if(a.type==='blockPlayer'){const list=new Set(p.blocked||[]);list.has(q.id)?list.delete(q.id):list.add(q.id);p.blocked=[...list];for(const [x,y]of [[p,q],[q,p]]){x.friendRequests=(x.friendRequests||[]).filter(id=>id!==y.id);x.friendOutgoing=(x.friendOutgoing||[]).filter(id=>id!==y.id);}return true;}
if(a.type==='reportPlayer'){const reasons=['Оскорбления','Читы / бот','Мошенничество','Спам','Плохой ник','Другое'];if(!reasons.includes(a.reason))throw Error('Выберите причину');g.state.reports||=[];g.state.reports.push({from:p.id,to:q.id,reason:a.reason,text:String(a.comment||'').slice(0,300),at:Date.now()});return true;}
if((p.blocked||[]).includes(q.id)||(q.blocked||[]).includes(p.id))throw Error('Перевод недоступен: игрок заблокирован');const n=Number(a.amount),{fee,total}=transferQuote(n),day=new Date().toISOString().slice(0,10),sent=p.giftDay===day?p.giftTotal||0:0;g.spend(p,total);q.cash+=n;p.lastTransfer={to:q.id,amount:n,fee,total,at:Date.now()};p.donated=(p.donated||0)+n;p.giftDay=day;p.giftTotal=sent+n;q.ledger=[...(q.ledger||[]),{at:Date.now(),type:'giftReceived',delta:n,balance:q.cash,transfer:newTransferReceipt(p.id)}];return true;}
