from pathlib import Path
p=Path('index.html');s=p.read_text(encoding='utf-8');start=s.index('<div class="joinCard">');end=s.index('</div></div></section>',start)
s=s[:start]+'<div class="joinCard"><input id="name" hidden value="Explorer"><button id="enter" hidden type="button">Начать играть</button><div class="auth-card" data-auth-root></div>'+s[end:]
s=s.replace('</head>','<link rel="stylesheet" href="/assets/authentication.css"></head>')
s=s.replace('<script src="/assets/session-bootstrap.js','<script type="module" src="/assets/auth-welcome.js"></script><script src="/assets/session-bootstrap.js')
p.write_text(s,encoding='utf-8')
p=Path('client.js');s=p.read_text(encoding='utf-8');start=s.index('const accountEntry=document.createElement(');end=s.index('\n',start);s=s[:start]+s[end:];p.write_text(s,encoding='utf-8')
p=Path('assets/session-bootstrap.js');s=p.read_text(encoding='utf-8');s=s.replace("if(response.status===401){", "if(response.status===401||response.status===423||['continue','failed'].includes(new URLSearchParams(location.search).get('auth'))){")
p.write_text(s,encoding='utf-8')
p=Path('server.js');s=p.read_text(encoding='utf-8');s="import {finalizeDueAccount} from './backend/account-deletion.js';\n"+s
s=s.replace(" if(req.method==='GET'&&await auth.handle(req,res,url,p,token))return;\n",'')
needle=" if(!cfg.production&&url.pathname.startsWith('/api/control/')"
s=s.replace(needle," if(req.method==='GET'&&await auth.handle(req,res,url,p,token))return;\n"+needle)
s=s.replace('let paymentBusy=false;',"""let authMaintenanceBusy=false;const authMaintenance=setInterval(async()=>{if(stopping||authMaintenanceBusy)return;authMaintenanceBusy=true;try{const now=Date.now();const state=game.state;if(Object.values(state.accountLifecycle||{}).some(d=>!d.finalizedAt&&d.deleteAfter<=now)||Object.values(state.authTickets||{}).some(t=>t.expiresAt<=now)||Object.values(state.authAttempts||{}).some(t=>t.expiresAt<=now)||Object.values(state.emailChallenges||{}).some(t=>t.expiresAt<=now))await runtime.run(g=>{for(const kind of ['authTickets','authAttempts','emailChallenges'])for(const [key,t]of Object.entries(g.state[kind]||{}))if(t.expiresAt<=now)delete g.state[kind][key];const id=finalizeDueAccount(g,now);if(id){avatars.cache.clear();g.state.accountLifecycle[id].cleanupAt=now;}},{reason:'auth.maintenance'});}catch(e){console.error('Account maintenance deferred:',e.code||'review-required');}finally{authMaintenanceBusy=false;}},60000);
let paymentBusy=false;""")
s=s.replace('stopping=true;clearInterval(tickTimer)', 'stopping=true;clearInterval(authMaintenance);clearInterval(tickTimer)')
p.write_text(s,encoding='utf-8')
