import {randomNickname} from './nickname-generator.js';
import {AccountService,authPolicy,authState,secured,requireFresh,rotateSession,identities,deviceLabel} from './account-service.js';
import {GoogleAuth,randomSecret} from './google-auth.js';
import {tokenHash,newToken,verifyPassword,normalizeUsername} from './security.js';
import {appendCookie} from './referral-http.js';
import {createRecoveryCode,revokeRecoveryCode,consumeRecoveryCode} from './account-recovery.js';
export function authenticationHTTP({runtime,cfg,mail,emailLogin,limits,peer,send,setCookie,onCreate}){
 const accounts=new AccountService(runtime),google=new GoogleAuth(),providers={google:google.enabled,email:mail.enabled};
 const getCookie=(req,name)=>new RegExp('(?:^|;\\s*)'+name+'=([a-zA-Z0-9_-]+)').exec(req.headers.cookie||'')?.[1]||'';
 const privateCookie=(res,name,value,seconds=600)=>appendCookie(res,name+'='+value+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+seconds+(cfg.production?'; Secure':''));
 const binding=(req,res)=>{const value=getCookie(req,'auth_browser')||newToken();privateCookie(res,'auth_browser',value,86400);return tokenHash(value);};
 const checkCurrent=(state,p,token)=>{const s=state.authSessions?.[tokenHash(token||'')];if(!p||!s||s.revokedAt||s.expiresAt<=Date.now())throw Object.assign(Error('Войди в игру заново.'),{status:401});return s;};
 const pending=(req)=>{const t=runtime.game.state.authTickets?.[tokenHash(getCookie(req,'auth_proof'))];if(!t||t.expiresAt<=Date.now()||t.browserHash!==tokenHash(getCookie(req,'auth_browser')))return null;return {needsNickname:!t.owner,conflict:!!t.current&&!!t.owner};};
 const deliver=(res,result,req)=>{if(result.ticket){privateCookie(res,'auth_proof',result.ticket);delete result.ticket;}else privateCookie(res,'auth_proof','',0);if(result.token){setCookie(res,result.token);delete result.token;}return send(res,200,result);};
 const finish=(g,identity,b)=>{const result=accounts.finish(g,identity,b);if(result.linked){result.token=rotateSession(g.state,b.playerId,null,'',identity.provider);if(b.sessionHash)g.state.authSessions[b.sessionHash].revokedAt=Date.now();}if(result.token)g.state.authSessions[tokenHash(result.token)].device=b.device||g.state.authSessions[b.sessionHash]?.device||'Browser';return result;};
 return {accounts,providers,async handle(req,res,url,p,token,a){
  const route=url.pathname,state=runtime.game.state;
  if(route==='/api/auth/nickname'&&req.method==='GET'){
   if(!limits.allow('nickname:'+peer(req),40,60000))throw Object.assign(Error('Подожди минуту перед подбором следующего имени.'),{status:429});
   send(res,200,{name:randomNickname(state.players)});return true;
  }
  if(route==='/api/auth/status'&&req.method==='GET')return send(res,200,{...(p?accounts.status(p.id,token,providers):{authenticated:false,providers}),pending:pending(req)}),true;
  if(route==='/api/auth/cancel'&&req.method==='POST'){
   if(!limits.allow('authentication:'+peer(req),40,60000))throw Object.assign(Error('Подожди минуту.'),{status:429});
   await runtime.run(g=>{const key=tokenHash(getCookie(req,'auth_proof')),t=g.state.authTickets?.[key];if(t&&t.browserHash===tokenHash(getCookie(req,'auth_browser')))delete g.state.authTickets[key];},{reason:'auth.attempt.cancelled',player:p?.id});privateCookie(res,'auth_proof','',0);send(res,200,{ok:true});return true;
  }
  if(route==='/api/auth/google/callback'&&req.method==='GET'){
   if(!limits.allow('oauth-callback:'+peer(req),30,60000))throw Error('Слишком много попыток.');
   const key=tokenHash(url.searchParams.get('state')||''),browserHash=tokenHash(getCookie(req,'auth_browser'));let attempt;
   await runtime.run(g=>{const t=g.state.authAttempts?.[key];if(!t||t.expiresAt<=Date.now()||t.browserHash!==browserHash||t.used)throw Error('Вход истёк. Начни заново.');attempt={...t};delete g.state.authAttempts[key];},{reason:'auth.google.callback'});
   try{
    if(url.searchParams.has('error'))throw Error('Вход с Google отменён.');const identity=await google.exchange(url.searchParams.get('code'),attempt);let result;
    await runtime.run(g=>{result=finish(g,identity,attempt);},{reason:'auth.google.verified',player:attempt.playerId||state.authIdentities?.['google:'+identity.subject]?.playerId});
    if(result.ticket)privateCookie(res,'auth_proof',result.ticket);else privateCookie(res,'auth_proof','',0);if(result.token)setCookie(res,result.token);
    res.writeHead(303,{Location:'/?auth='+ (result.ticket?'continue':'done'),'Cache-Control':'no-store'});res.end();
   }catch{res.writeHead(303,{Location:'/?auth='+(attempt.purpose==='recover'?'recovery-failed':'failed'),'Cache-Control':'no-store'});res.end();}return true;
  }
  if(route==='/api/account'&&req.method==='GET'){if(!p)throw Object.assign(Error('Войди в игру.'),{status:401});send(res,200,{...accounts.status(p.id,token,providers),deliveryReady:mail.enabled});return true;}
  if(route==='/api/account/devices'&&req.method==='GET'){checkCurrent(state,p,token);send(res,200,{sessions:accounts.devices(p.id,token)});return true;}
  if(req.method!=='POST'||!['/api/auth/google/start','/api/account/code','/api/account/verify','/api/auth/complete','/api/account/login','/api/account/link','/api/account/reauth','/api/account/devices/revoke','/api/account/devices/revoke-others','/api/account/delete','/api/account/recover','/api/account/recovery-code/create','/api/account/recovery-code/revoke','/api/account/recovery-code/login','/api/account/reminder'].includes(route))return false;
  if(!limits.allow('authentication:'+peer(req),40,60000))throw Object.assign(Error('Слишком много попыток. Подожди минуту.'),{status:429});
  if(route==='/api/account/link')throw Error('Для привязки почты запроси и подтверди код.');
  if(route==='/api/account/login'){
   if(!limits.allow('legacy-login:'+peer(req),15,60000))throw Error('Подожди минуту.');
   const username=normalizeUsername(a.username),account=state.accounts?.[username];if(!await verifyPassword(a.password,account?.passwordHash))throw Object.assign(Error('Неверный логин или пароль'),{status:401});
   const browserHash=binding(req,res);let result;
   await runtime.run(g=>{if(g.state.accounts[username]?.passwordHash!==account.passwordHash)throw Error('Данные входа изменились.');if(p&&p.id!==account.playerId){authState(g.state);const ticket=newToken();g.state.authTickets[tokenHash(ticket)]={identity:{provider:'legacy',subject:username},legacyHash:tokenHash(account.passwordHash),owner:account.playerId,current:p.id,sessionHash:tokenHash(token),browserHash,expiresAt:Date.now()+authPolicy.proofMs};result={ok:true,ticket,conflict:true};}else result={ok:true,token:rotateSession(g.state,account.playerId,token,req.headers['user-agent'],'legacy')};},{reason:'auth.legacy.login',player:account.playerId});deliver(res,result,req);return true;
  }
  if(route==='/api/account/recovery-code/login'){
   if(!limits.allow('recovery-ip:'+peer(req),5,60000)||!limits.allow('recovery-hour:'+peer(req),30,3600000))throw Object.assign(Error('Слишком много попыток восстановления. Подожди минуту.'),{status:429});
   let next;const context={reason:'auth.recovery.code.used',player:null};
   await runtime.run(g=>{next=consumeRecoveryCode(g.state,a.code,{token,ua:req.headers['user-agent'],confirmSwitch:a.confirmSwitch});context.player=g.state.authSessions[tokenHash(next)].playerId;},context);
   deliver(res,{ok:true,token:next},req);return true;
  }
  if(route==='/api/account/recovery-code/create'||route==='/api/account/recovery-code/revoke'){
   checkCurrent(state,p,token);if(!limits.allow('recovery-management:'+p.id,5,3600000))throw Object.assign(Error('Слишком много изменений резервного кода. Попробуй позже.'),{status:429});
   let code;await runtime.run(g=>{if(route.endsWith('/create'))code=createRecoveryCode(g.state,p.id,token);else revokeRecoveryCode(g.state,p.id,token);},{reason:route.endsWith('/create')?'auth.recovery.code.created':'auth.recovery.code.revoked',player:p.id});
   send(res,200,{ok:true,...(code?{code}:{}),status:accounts.status(p.id,token,providers)});return true;
  }
  if(route==='/api/auth/google/start'||route==='/api/account/code'){
   const purpose=a.purpose||'login';if(!['login','recover','link','reauth','emailChange'].includes(purpose))throw Error('Неизвестный способ подтверждения.');
   if(!['login','recover'].includes(purpose)){checkCurrent(state,p,token);if(purpose==='emailChange'||purpose==='link'&&secured(state,p.id))requireFresh(state,token);}
   const b={purpose,playerId:p?.id||null,sessionHash:p?tokenHash(token):null,browserHash:binding(req,res),device:deviceLabel(req.headers['user-agent'])};
   if(route==='/api/account/code'){
    if(!limits.allow('email:'+tokenHash(String(a.email).trim().toLowerCase()),5,3600000)||!limits.allow('email-ip:'+peer(req),10,3600000))throw Object.assign(Error('Слишком много кодов. Попробуй позже.'),{status:429});
    send(res,200,await emailLogin.request(a.email,Date.now(),b));return true;
   }
   if(!google.enabled)throw Object.assign(Error('Вход с Google ещё не подключён.'),{status:503});const secret=randomSecret(),attempt={...b,nonce:randomSecret(),verifier:randomSecret(),expiresAt:Date.now()+600000};
   await runtime.run(g=>{authState(g.state);for(const [k,t]of Object.entries(g.state.authAttempts))if(t.expiresAt<=Date.now())delete g.state.authAttempts[k];g.state.authAttempts[tokenHash(secret)]=attempt;},{reason:'auth.google.started',player:p?.id});send(res,200,{url:google.authorize(attempt,secret)});return true;
  }
  if(route==='/api/account/verify'){
   const result=await emailLogin.consume(String(a.challenge),String(a.code),(state,id,c,g)=>finish(g,{provider:'email',subject:c.email,label:c.email},c.binding),Date.now(),tokenHash(getCookie(req,'auth_browser')));deliver(res,result,req);return true;
  }
  if(route==='/api/auth/complete'){
   const result=await accounts.complete(getCookie(req,'auth_proof'),tokenHash(getCookie(req,'auth_browser')),a.choice,a.name,token,req.headers['user-agent'],onCreate?(g,joined,method)=>onCreate(g,joined,req,res,method):null);privateCookie(res,'auth_proof','',0);deliver(res,result,req);return true;
  }
  checkCurrent(state,p,token);
  if(route==='/api/account/reauth'){
   if(!limits.allow('reauth:'+p.id,5,60000))throw Error('Подожди минуту.');const account=Object.entries(state.accounts||{}).find(([,x])=>x.playerId===p.id);
   if(!account||!await verifyPassword(a.password,account[1].passwordHash))throw Error('Не удалось подтвердить прежний пароль.');
   await runtime.run(g=>{g.state.authSessions[tokenHash(token)].freshAt=Date.now();},{reason:'auth.legacy.reauthenticated',player:p.id});send(res,200,{ok:true});return true;
  }
  if(route==='/api/account/reminder'){
   await runtime.run(g=>{authState(g.state);const old=g.state.accountReminders[p.id]||{};g.state.accountReminders[p.id]={...old,dismissedAt:Date.now(),count:(old.count||0)+1};g.state.players[p.id].emailGuideSeen=true;},{reason:'auth.reminder.dismissed',player:p.id});send(res,200,{ok:true});return true;
  }
  if(route.includes('/devices/')){
   requireFresh(state,token);await runtime.run(g=>{for(const [hash,s]of Object.entries(g.state.authSessions))if(s.playerId===p.id&&hash!==tokenHash(token)&&(route.endsWith('revoke-others')||hash===a.id))s.revokedAt=Date.now();},{reason:'auth.sessions.revoked',player:p.id});send(res,200,{ok:true});return true;
  }
  if(route==='/api/account/delete'){
   requireFresh(state,token);if(a.confirm!=='DELETE')throw Error('Для подтверждения введи DELETE.');if(p.activeFight||p.territoryFight)throw Error('Сначала заверши бой.');
   await runtime.run(g=>{authState(g.state);g.state.accountLifecycle[p.id]??={requestedAt:Date.now(),deleteAfter:Date.now()+authPolicy.deletionMs};g.state.players[p.id].route=[];g.state.players[p.id].motion=null;g.state.players[p.id].jobs=[];if(g.state.players[p.id].commerce?.autoCapture)g.state.players[p.id].commerce.autoCapture.enabled=false;for(const s of Object.values(g.state.authSessions))if(s.playerId===p.id)s.revokedAt=Date.now();},{reason:'auth.deletion.requested',player:p.id});setCookie(res,'');send(res,200,{ok:true});return true;
  }
  if(route==='/api/account/recover'){
   requireFresh(state,token);await runtime.run(g=>{const d=g.state.accountLifecycle?.[p.id];if(!d||d.finalizedAt||d.deleteAfter<=Date.now())throw Error('Период восстановления завершён.');delete g.state.accountLifecycle[p.id];},{reason:'auth.deletion.cancelled',player:p.id});send(res,200,{ok:true});return true;
  }
  return false;
 }};
}
