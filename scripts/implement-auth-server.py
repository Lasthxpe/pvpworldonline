from pathlib import Path
p=Path('server.js');s=p.read_text(encoding='utf-8')
s="import {authenticationHTTP} from './backend/auth-http.js';\nimport {rotateSession,authState,authPolicy,secured,identities} from './backend/account-service.js';\n"+s
s=s.replace("const mail=emailDelivery(),emailLogin=new EmailLogin(runtime,mail);", """const mail=emailDelivery(),emailLogin=new EmailLogin(runtime,mail);
const auth=authenticationHTTP({runtime,cfg,mail,emailLogin,limits,peer,send,setCookie,onCreate:async(g,joined,req,res)=>{
 const evidence=requestReferralEvidence(g,req,res,cfg);if(store.pool){const matches=await store.pool.query('SELECT DISTINCT character_id FROM referral_identity_observations WHERE world_id=$1 AND device_hash=$2 LIMIT 100',[store.world,evidence.device]);evidence.previousDeviceCharacters=matches.rows.map(r=>r.character_id);}
 await restoreReferralClick(g,store,referralCookie(req,'rmr_ref'));attributeReferral(g,joined,referralCookie(req,'rmr_ref'),evidence,Date.now(),true);
}});""")
s=s.replace("Max-Age='+Math.floor(cfg.sessionMs/1000)","Max-Age='+(token?Math.floor(cfg.sessionMs/1000):0)")
s=s.replace(" const redirect=canonicalRedirect(req,cfg);", " if(req.method==='GET'&&await auth.handle(req,res,url,p,token))return;\n const redirect=canonicalRedirect(req,cfg);")
# All legacy routes remain reachable except the unsafe non-verifying link path.
start=s.index("  if(url.pathname==='/api/account/code'){")
end=s.index("  if(url.pathname==='/api/account/login'){",start)
s=s[:start]+"  if(await auth.handle(req,res,url,p,token,a))return;\n"+s[end:]
s=s.replace("fresh=addSession(g.state,account.playerId,cfg.sessionMs);","fresh=rotateSession(g.state,account.playerId,token,req.headers['user-agent'],'legacy');")
s=s.replace("   let id=p?.id||randomUUID(),fresh;", """   if(!p){if(typeof a.name!=='string'||a.name.trim().length<2||a.name.trim().length>24||/[<>\\p{Cc}]/u.test(a.name))throw Error('Имя: от 2 до 24 символов.');if(Object.values(game.state.players).some(q=>q.name.toLocaleLowerCase()===a.name.trim().toLocaleLowerCase()))throw Error('Это имя уже занято.');}
   let id=p?.id||randomUUID(),fresh;""")
s=s.replace("fresh=addSession(g.state,id,cfg.sessionMs)","fresh=rotateSession(g.state,id,token,req.headers['user-agent'],'guest')")
# Repeat the availability check in the authoritative transaction, not just before it.
s=s.replace("const joined=g.join(id,a.name);", "if(!p&&Object.values(g.state.players).some(q=>q.name.toLocaleLowerCase()===a.name.trim().toLocaleLowerCase()))throw Error('Это имя уже занято.');const joined=g.join(id,a.name);")
start=s.index("  if(url.pathname==='/api/account/link'){")
end=s.index("  if(url.pathname==='/api/account/register'){",start)
s=s[:start]+s[end:]
s=s.replace("if(url.pathname==='/api/account/register'){", "if(url.pathname==='/api/account/register'){\n   throw Error('Новые аккаунты используют Google или подтверждённую почту. Прежний вход с паролем сохранён.');")
s=s.replace("  if(!p)return send(res,401,{error:'Join first'});", "  if(!p)return send(res,401,{error:'Войди в игру'});\n  if(game.state.accountLifecycle?.[p.id]&&!url.pathname.startsWith('/api/account/'))return send(res,423,{error:'Запрошено удаление аккаунта. Восстанови его в настройках входа.'});")
s=s.replace("if(url.pathname==='/api/state')return runtime.enqueue", "if(url.pathname==='/api/state'){const session=game.state.authSessions[tokenHash(token)];if(!session.lastSeenAt||Date.now()-session.lastSeenAt>3600000)await runtime.run(g=>{authState(g.state);const saved=g.state.authSessions[tokenHash(token)];saved.createdAt??=Date.now();saved.absoluteAt??=Date.now()+authPolicy.absoluteMs;saved.lastSeenAt=Date.now();},{reason:'auth.session.activity',player:p.id});}\n  if(url.pathname==='/api/state')return runtime.enqueue")
s=s.replace("g.state.authSessions[tokenHash(token)].expiresAt=Date.now()+cfg.sessionMs;", "const s=g.state.authSessions[tokenHash(token)];s.expiresAt=Math.min(Date.now()+cfg.sessionMs,s.absoluteAt||Date.now()+authPolicy.absoluteMs);")
# Remove the obsolete account response (handled by auth.handle).
start=s.index("  if(url.pathname==='/api/account')return send(")
end=s.index('\n',start)
s=s[:start]+s[end:]
s=s.replace("function snapshot(id,viewport,scoped=false,zoom){return scoped?interestSnapshot(game.snapshot(id,{scoped:true}),game,viewport,zoom):game.snapshot(id);}","""function snapshot(id,viewport,scoped=false,zoom){const value=scoped?interestSnapshot(game.snapshot(id,{scoped:true}),game,viewport,zoom):game.snapshot(id);value.me.accountSecured=secured(game.state,id);value.me.accountReminder=game.state.accountReminders?.[id]||null;return value;}""")
s=s.replace("const p=sessionPlayer(game.state,token);if(!p)","const p=sessionPlayer(game.state,token);if(!p||game.state.accountLifecycle?.[p.id])")
s=s.replace("!sessionPlayer(game.state,s.token)","(!sessionPlayer(game.state,s.token)||game.state.accountLifecycle?.[s.id])")
s=s.replace("if(!sessionPlayer(game.state,token))return ws.close", "if(!sessionPlayer(game.state,token)||game.state.accountLifecycle?.[p.id])return ws.close")
p.write_text(s,encoding='utf-8')
