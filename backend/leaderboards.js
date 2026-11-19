import {characterLevel} from '../xp-rules.js';
import {cartelStandings} from '../cartel-core.js';
import {premiumNameEffect,nicknameColor} from '../assets/player-name.js';
import {rankingKinds,comparePlayers,overtakeGap} from '../assets/leaderboard-rules.js';
const caches=new WeakMap(),TTL=2000;
const number=n=>Math.max(0,Math.floor(Number(n)||0));
export function leaderboardOptions(params){const kind=params.get('kind')||'daily';if(!rankingKinds.includes(kind))throw Object.assign(Error('Неизвестный рейтинг'),{status:400});const offset=Number(params.get('offset')||0),limit=Number(params.get('limit')||50);if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Object.assign(Error('Некорректная страница рейтинга'),{status:400});return {kind,offset,limit};}
export function leaderboardIndex(g,kind,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10);let cache=caches.get(g);if(!cache||cache.state!==g.state||cache.day!==day||now-cache.at>=TTL||now<cache.at){cache={state:g.state,day,at:now,kinds:{}};caches.set(g,cache);}if(cache.kinds[kind])return cache.kinds[kind];
 const rows=kind==='clans'?cartelStandings(g).map(c=>({id:c.id,name:c.name,emblem:c.emblem,memberCount:c.memberCount,plantationCount:c.plantationCount,hourCents:c.hourCents,captures:c.captures})):Object.values(g.state.players).filter(p=>!p.deleted).map(p=>({id:p.id,name:p.name,avatarId:/^[a-f0-9]{64}$/.test(p.avatarId||'')?p.avatarId:null,emoji:p.emoji||'👤',level:characterLevel(p),ai:!!p.ai,nameEffect:premiumNameEffect(p,now),nameColor:nicknameColor(p),daily:p.captureDay===day?number(p.dailyCaptures):0,captured:number(p.captured)})).sort(comparePlayers(kind));
 const ranked=rows.map((q,i)=>({...q,rank:i+1})),index={rows:ranked,positions:new Map(ranked.map((r,i)=>[r.id,i])),at:now};cache.kinds[kind]=index;return index;
}
export function leaderboardResponse(g,p,{kind='daily',offset=0,limit=50}={},now=Date.now()){
 const board=leaderboardIndex(g,kind,now),rows=board.rows,clan=p.clanId&&g.state.clans?.[p.clanId],member=!!clan&&!clan.archived&&!!clan.members?.[p.id],id=kind==='clans'?(member?clan.id:null):p.id,index=board.positions.get(id),self=index===undefined?null:rows[index],next=index>0?rows[index-1]:null,total=rows.length,remaining=Math.max(0,total-3),start=Math.min(offset,Math.max(0,Math.floor((remaining-1)/limit)*limit));
 const date=new Date(now),resetAt=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1);
 return {kind,total,asOf:board.at,now,period:kind==='daily'?{day:date.toISOString().slice(0,10),resetAt}:null,podium:rows.slice(0,3),personal:self?{...self,next:next?{id:next.id,name:next.name,rank:next.rank,daily:next.daily,captured:next.captured,plantationCount:next.plantationCount,hourCents:next.hourCents,captures:next.captures}:null,progress:overtakeGap(self,next,kind)}:null,personalStatus:kind==='clans'&&!member?'no-cartel':self?'ranked':'not-ranked',rows:rows.slice(3+start,3+start+limit),offset:start,limit,hasMore:start+limit<remaining,hasPrevious:start>0};
}
