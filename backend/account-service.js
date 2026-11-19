import {randomUUID} from 'node:crypto';
import {addSession,newToken,tokenHash} from './security.js';
export const authPolicy={sessionMs:180*86400000,absoluteMs:400*86400000,freshMs:10*60000,proofMs:10*60000,deletionMs:7*86400000};
export function deviceLabel(ua=''){const os=/iPhone|iPad/.test(ua)?'iOS':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':'Browser';const browser=/Edg\//.test(ua)?'Edge':/Chrome|CriOS/.test(ua)?'Chrome':/Firefox|FxiOS/.test(ua)?'Firefox':/Safari/.test(ua)?'Safari':'Browser';return os+' · '+browser;}
export function authState(state){state.authIdentities??={};state.authAttempts??={};state.authTickets??={};state.accountLifecycle??={};state.accountReminders??={};return state;}
export function identities(state,id){return Object.values(state.authIdentities||{}).filter(i=>i.playerId===id);}
export function secured(state,id){return identities(state,id).length>0||Object.values(state.accounts||{}).some(a=>a.playerId===id);}
export function rotateSession(state,id,oldToken,device,method='guest',now=Date.now()){
 const lifecycle=state.accountLifecycle?.[id];if(lifecycle?.finalizedAt)throw Error('Этот аккаунт удалён.');
 const token=addSession(state,id,authPolicy.sessionMs);const s=state.authSessions[tokenHash(token)];Object.assign(s,{createdAt:now,lastSeenAt:now,absoluteAt:now+authPolicy.absoluteMs,device:deviceLabel(device),method,freshAt:method==='guest'?0:now});
 if(oldToken&&state.authSessions[tokenHash(oldToken)])state.authSessions[tokenHash(oldToken)].revokedAt=now;
 return token;
}
export function requireFresh(state,token,now=Date.now()){const s=state.authSessions?.[tokenHash(token||'')];if(!s||s.revokedAt||s.expiresAt<=now||!s.freshAt||now-s.freshAt>authPolicy.freshMs)throw Object.assign(Error('Сначала подтверди вход заново: Google, код из письма или прежний пароль.'),{status:403});return s;}
export function recoveryStatus(state,id){const entry=Object.values(state.accountRecovery||{}).find(r=>r.playerId===id);return {available:!!entry,createdAt:entry?.createdAt||null};}
// Verified recovery invalidates old device access without changing game assets.
export function recoverySession(state,id,oldToken,ua,method,now=Date.now()){
 const lifecycle=state.accountLifecycle?.[id];
 if(!state.players[id]||state.players[id].deleted||lifecycle&&(lifecycle.finalizedAt||lifecycle.deleteAfter<=now))throw Object.assign(Error('Восстановление недоступно. Обратись в поддержку: support@pvpworld.online.'),{status:401});
 for(const s of Object.values(state.authSessions||{}))if(s.playerId===id)s.revokedAt=now;
 for(const [hash,t]of Object.entries(state.authTickets||{}))if(t.owner===id||t.current===id)delete state.authTickets[hash];
 for(const [hash,t]of Object.entries(state.authAttempts||{}))if(t.playerId===id)delete state.authAttempts[hash];
 for(const [key,c]of Object.entries(state.emailChallenges||{}))if(c.binding?.playerId===id)delete state.emailChallenges[key];
 for(const [hash,r]of Object.entries(state.accountRecovery||{}))if(r.playerId===id)delete state.accountRecovery[hash];
 return rotateSession(state,id,oldToken,ua,method,now);
}
function attach(state,id,identity,now){
 authState(state);const key=identity.provider+':'+identity.subject,old=state.authIdentities[key];if(old&&old.playerId!==id)throw Error('Этот способ входа связан с другим персонажем.');
 const other=identities(state,id).find(i=>i.provider===identity.provider&&i.subject!==identity.subject);if(other)throw Error('Этот способ входа уже подключён. Сначала используй смену почты.');
 if(identity.provider==='email'){
  const prior=state.emailAccounts?.[identity.subject];if(prior&&prior.playerId!==id)throw Error('Этот адрес связан с другим персонажем. Обратись в поддержку.');
  state.emailAccounts??={};for(const [email,a]of Object.entries(state.emailAccounts))if(a.playerId===id&&email!==identity.subject)delete state.emailAccounts[email];
  state.emailAccounts[identity.subject]={playerId:id,linkedAt:prior?.linkedAt||now,verifiedAt:now};
 }
 state.authIdentities[key]={...identity,playerId:id,verifiedAt:now};state.players[id].emailLinked=!!identities(state,id).find(i=>i.provider==='email');
 state.players[id].emailGuideSeen=true;return id;
}
export class AccountService{
 constructor(runtime,{now=()=>Date.now()}={}){this.runtime=runtime;this.now=now;}
 status(id,token,providers){const state=this.runtime.game.state,linked=identities(state,id),old=Object.entries(state.emailAccounts||{}).find(([,a])=>a.playerId===id),s=state.authSessions?.[tokenHash(token||'')];return {authenticated:true,recovery:recoveryStatus(state,id),secured:secured(state,id),identities:linked.map(({provider,label,subject})=>({provider,label:label||subject})),email:linked.find(i=>i.provider==='email')?.subject||null,unverifiedEmail:old&&!old[1].verifiedAt?old[0]:null,legacy:!!Object.values(state.accounts||{}).find(a=>a.playerId===id),providers,deletion:state.accountLifecycle?.[id]||null,fresh:!!s?.freshAt&&this.now()-s.freshAt<authPolicy.freshMs};}
 finish(g,identity,{purpose='login',playerId=null,sessionHash=null,browserHash},now=this.now()){
  const state=authState(g.state),key=identity.provider+':'+identity.subject,owner=state.authIdentities[key]?.playerId;
  if(playerId&&(!state.authSessions?.[sessionHash]||state.authSessions[sessionHash].playerId!==playerId||state.authSessions[sessionHash].revokedAt||state.authSessions[sessionHash].expiresAt<=now))throw Error('Сессия изменилась. Начни подтверждение заново.');
  if(purpose==='recover'){
   if(!owner)throw Error('Этот способ входа не привязан к персонажу. Попробуй другой Google / Email, резервный код или напиши support@pvpworld.online.');
   if(!playerId||owner===playerId)return {ok:true,token:recoverySession(state,owner,null,'',identity.provider,now)};
  }
  if(purpose==='reauth'){
   if(!playerId||owner!==playerId)throw Error('Подтверди способ входа именно текущего персонажа.');
   state.authSessions[sessionHash].freshAt=now;return {ok:true,reauthenticated:true};
  }
  if(purpose==='emailChange'){
   const s=state.authSessions[sessionHash];if(!s?.freshAt||now-s.freshAt>authPolicy.freshMs)throw Error('Подтверди прежний способ входа ещё раз.');
   if(identity.provider!=='email'||owner&&owner!==playerId||state.emailAccounts?.[identity.subject]&&state.emailAccounts[identity.subject].playerId!==playerId)throw Error('Этот адрес уже занят.');
   const old=identities(state,playerId).find(i=>i.provider==='email');if(old)delete state.authIdentities['email:'+old.subject];attach(state,playerId,identity,now);return {ok:true,linked:true};
  }
  if(playerId&&!owner){attach(state,playerId,identity,now);return {ok:true,linked:true,playerId};}
  if(playerId&&owner===playerId)return {ok:true,linked:true,playerId};
  if(!playerId&&owner)return {ok:true,token:rotateSession(state,owner,null,'',identity.provider,now)};
  const ticket=newToken();state.authTickets[tokenHash(ticket)]={identity,purpose,owner:owner||null,current:playerId,sessionHash,browserHash,createdAt:now,expiresAt:now+authPolicy.proofMs};
  // Legacy unverified email cannot recover an existing character from a new browser.
  const legacy=identity.provider==='email'&&!owner&&state.emailAccounts?.[identity.subject];
  if(legacy&&!playerId){delete state.authTickets[tokenHash(ticket)];throw Error('Этот адрес раньше не подтверждался. Открой игру на прежнем устройстве и подтверди почту в настройках. Если доступа нет — обратись в поддержку.');}
  return {ok:true,ticket,needsNickname:!owner,conflict:!!playerId&&!!owner};
 }
 async complete(ticket,browserHash,choice,name,token,ua,onCreate){let result;await this.runtime.run(async g=>{
  const state=authState(g.state),key=tokenHash(ticket||''),t=state.authTickets[key],now=this.now();if(!t||t.expiresAt<=now||t.browserHash!==browserHash)throw Error('Подтверждение истекло. Начни вход заново.');
  const session=state.authSessions?.[tokenHash(token||'')];if(t.current&&(!session||session.playerId!==t.current||session.revokedAt||t.sessionHash!==tokenHash(token)))throw Error('Текущий персонаж изменился.');
  if(choice==='stay'){delete state.authTickets[key];result={ok:true,stayed:true};return;}
  let id=t.owner;
  if(!id){
   if(session&&!session.revokedAt&&session.expiresAt>now)throw Error('Сначала выйди из текущего персонажа.');
   if(typeof name!=='string'||name.trim().length<2||name.trim().length>24||/[<>\p{Cc}]/u.test(name))throw Error('Имя: от 2 до 24 символов.');
   if(Object.values(state.players).some(p=>p.name.toLocaleLowerCase()===name.trim().toLocaleLowerCase()))throw Error('Это имя уже занято.');
   id=randomUUID();const p=g.join(id,name.trim());await onCreate?.(g,p,t.identity.provider);attach(state,id,t.identity,now);
  }else if(choice!=='switch'&&t.current)throw Error('Подтверди переход к другому персонажу.');
  const confirmed=t.identity.provider==='legacy'?state.accounts?.[t.identity.subject]?.playerId===id&&tokenHash(state.accounts[t.identity.subject].passwordHash)===t.legacyHash:state.authIdentities[t.identity.provider+':'+t.identity.subject]?.playerId===id;
  if(!confirmed)throw Error('Способ входа изменился. Начни заново.');
  delete state.authTickets[key];result={ok:true,token:t.purpose==='recover'?recoverySession(state,id,token,ua,t.identity.provider,now):rotateSession(state,id,token,ua,t.identity.provider,now)};
 },{reason:'auth.login.completed'});return result;}
 devices(id,token){return Object.entries(this.runtime.game.state.authSessions||{}).filter(([,s])=>s.playerId===id&&!s.revokedAt&&s.expiresAt>this.now()).map(([hash,s])=>({id:hash,current:hash===tokenHash(token),device:s.device||'Сохранённое устройство',lastSeenAt:s.lastSeenAt||s.createdAt||null,expiresAt:s.expiresAt}));}
}
