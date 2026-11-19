import {authState} from './account-service.js';
import {cartelCommand} from '../cartel-core.js';
// Finalize one due account inside the authoritative transaction. Preserve an
// anonymized relational shell for financial references, never cascade shared assets.
export function finalizeDueAccount(g,now=Date.now(),onlyId=null){
 const state=authState(g.state),entry=Object.entries(state.accountLifecycle).find(([id,d])=>(!onlyId||id===onlyId)&&!d.finalizedAt&&d.deleteAfter<=now);if(!entry)return null;
 const [id,d]=entry,p=state.players[id];if(!p||p.activeFight||p.territoryFight)return null;
 const c=state.clans?.[p.clanId];
 if(c?.members?.[id]){
  if(c.members[id].role==='leader'){
   const successor=Object.values(c.members).filter(m=>m.id!==id&&state.players[m.id]&&!state.accountLifecycle[m.id]?.finalizedAt).sort((a,b)=>Number(!!state.accountLifecycle[a.id])-Number(!!state.accountLifecycle[b.id])||(a.joinedAt||0)-(b.joinedAt||0)||a.id.localeCompare(b.id))[0];
   if(successor)cartelCommand(g,p,{type:'clanTransfer',player:successor.id});else if(Object.keys(c.members).length>1){d.needsReview=true;return null;}else cartelCommand(g,p,{type:'clanDisband'});
  }
  if(p.clanId)cartelCommand(g,p,{type:'clanLeave'});
 }
 for(const offer of state.gearOffers||[])if(offer.to===id&&offer.from!==id&&state.players[offer.from])state.players[offer.from].gear.push(offer.item);
 state.gearOffers=(state.gearOffers||[]).filter(o=>o.from!==id&&o.to!==id);state.gearListings=(state.gearListings||[]).filter(l=>l.seller!==id);
 for(const [key,o]of Object.entries(state.owned))if(o.owner===id)delete state.owned[key];
 for(const [key,i]of Object.entries(state.authIdentities))if(i.playerId===id)delete state.authIdentities[key];
 for(const collection of ['emailAccounts','accounts'])for(const [key,a]of Object.entries(state[collection]||{}))if(a.playerId===id)delete state[collection][key];
 for(const s of Object.values(state.authSessions||{}))if(s.playerId===id)s.revokedAt=now;
 for(const [hash,r]of Object.entries(state.accountRecovery||{}))if(r.playerId===id)delete state.accountRecovery[hash];
 for(const [hash,t]of Object.entries(state.telegram?.challenges||{}))if(t.gameAccountId===id)delete state.telegram.challenges[hash];
 if(state.telegram?.links[id]){if(state.telegram.links[id].rewardClaimed)state.telegram.links[id].profile={id:state.telegram.links[id].telegramUserId};else delete state.telegram.links[id];}
 for(const key of ['authAttempts','authTickets','emailChallenges'])for(const [k,a]of Object.entries(state[key]||{}))if(a.playerId===id||a.owner===id||a.current===id||a.binding?.playerId===id)delete state[key][k];
 const blank=g.join('__deleted_template__','Deleted');delete state.players.__deleted_template__;
 for(const key of Object.keys(p))delete p[key];Object.assign(p,blank,{id,name:'Удалённый игрок',deleted:true,accountDeletedAt:now,route:[],jobs:[],motion:null});
 delete p.avatarId;delete p.emoji;d.finalizedAt=now;delete d.needsReview;delete state.accountReminders[id];return id;
}
