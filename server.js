import {BroadcastScheduler} from './backend/broadcast.js';
import {recordPlayerPresence,restorePlayerPresence} from './backend/player-presence.js';
import {leaderboardOptions,leaderboardResponse} from './backend/leaderboards.js';
import {Marketing,marketingConsent} from './backend/marketing.js';
import {recordCommerceEvents} from './backend/commerce-analytics.js';
import {TelegramBot} from './backend/telegram-bot.js';
import {telegramHTTP} from './backend/telegram-http.js';
import {marketingHTTP} from './backend/marketing-http.js';
import {chatNotificationKey,mutedChatKeys} from './assets/chat-notification-rules.js';
import {legalHTTP,requireLegal,legalAccepted,guestLegal,acceptLegal,recoverableLegal,recoverLegal} from './backend/legal.js';
import {runRetention} from './backend/privacy-retention.js';
import {finalizeDueAccount} from './backend/account-deletion.js';
import {authenticationHTTP} from './backend/auth-http.js';
import {rotateSession,authState,authPolicy,secured,identities} from './backend/account-service.js';
import {cities as protectionCities,quote as protectionQuote} from './empire-core.js';
import {ownershipIndex} from './ownership-index.js';
import {outlineRequest} from './backend/territory-outline-http.js';
import {settlePointIncome} from './world-systems.js';
import {repairUSBuildingOwnership} from './backend/us-building-repair.js';
import {needsUSRepairEvidence,loadUSRepairEvidence} from './backend/us-repair-evidence.js';
import {WorldStream} from './backend/world-stream.js';
import {stopDisconnectedCartelCaptures} from './cartel-core.js';
import {streamNavigation} from './backend/navigation-response.js';
import {Payments} from './backend/payments.js';
import {PaymentCheckoutRouter} from './backend/payment-checkout-router.js';
import {startCoinremitter} from './backend/coinremitter/production-bootstrap.js';
import {checkoutError} from './backend/coinremitter/purchase-public.js';
import {callbackFields} from './backend/coinremitter/http.js';
import {paymentOperatorAllowed,paymentOperation} from './backend/payment-operations.js';
import {referralVisit,attributeReferral,referralStatus,needsReferralObservation,observeReferralIdentity,reviewReferral} from './backend/referrals.js';
import {referralCookie,appendCookie,privateCookie,requestReferralEvidence,referralAdminAllowed,referralAdminReport,restoreReferralClick} from './backend/referral-http.js';
import {miningOverview} from './mining-core.js';
import {AvatarStore,normalizeAvatar} from './backend/avatar-store.js';
import {EmailLogin,emailDelivery,linkedEmail,linkEmail,normalizeEmail} from './backend/email-login.js';
import {ChatStore,chatTarget,chatText,publicMessage} from './backend/chat-store.js';
import {CaptureIndex} from './backend/capture-index.js';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {gzip} from 'node:zlib';
import {WebSocketServer} from 'ws';
import {Engine} from './engine.js';
import {AIPlayers} from './ai-players.js';
import {StateEncoder} from './sync-protocol.js';
import {migrateRealDistricts} from './contested-migration.js';
import {config} from './backend/config.js';
import {canonicalRedirect,allowedRequestOrigin} from './backend/request-origin.js';
import {createStore} from './backend/store.js';
import {Runtime} from './backend/runtime.js';
import {loadWorld} from './backend/world-loader.js';
import {serveAsset,publicFile} from './backend/assets.js';
import {addSession,migrateSessions,sessionPlayer,tokenHash,newToken,normalizeUsername,hashPassword,verifyPassword,RateLimiter} from './backend/security.js';
import {interestSnapshot,validateViewport,validateMapZoom} from './backend/interest.js';
import {processOutbox} from './backend/outbox.js';
import {metrics} from './backend/metrics.js';
const root=path.dirname(fileURLToPath(import.meta.url)),cfg=config(),save=path.resolve(process.env.SAVE_FILE||path.join(root,'data/world.json'));
const store=await createStore(cfg,save);
let state=await store.load();migrateSessions(state);authState(state);
const repairPlan=await loadUSRepairEvidence({required:needsUSRepairEvidence(state),baseDir:root});
const repairClock=Date.now(),repairGame={state,clock:repairClock,pointById:new Map()};if(state.usBuildingGeometryVersion!==2){for(const id in state.owned)if(id.startsWith('us-omt-'))repairGame.pointById.set(id,state.owned[id].mapPoint);for(const id of repairGame.pointById.keys()){const p=state.players?.[state.owned[id].owner];if(p){p.box??=0;p.mineBox??=0;settlePointIncome(repairGame,id,repairClock);}}}
const usRepair=repairUSBuildingOwnership(state,repairPlan,{now:repairClock});if(usRepair.archive.length){const backupDir=process.env.WORLD_CACHE_DIR||path.join(root,'data/world-tiles-v1');await fs.mkdir(backupDir,{recursive:true});await fs.writeFile(path.join(backupDir,'ownership-repair-v2-'+Date.now()+'.json'),JSON.stringify(usRepair),{flag:'wx',mode:0o600});usRepair.archive.length=0;}repairGame.pointById.clear();
const {points,districts,districtRouters,captureFeatures,router}=loadWorld(root);
for(const id in state.owned){const o=state.owned[id];if(['US','RU'].includes(o.mapPoint?.country)&&!o.mapPoint.contestedZone&&o.mapPoint?.id===id)points.push(o.mapPoint);}
migrateRealDistricts(state,districts,districtRouters);
const game=new Engine(points,router,state);game.districtRouters=districtRouters;game.captureIndex=new CaptureIndex(root,captureFeatures,game.pointById);game.economyTestMode=cfg.testCredits;game.accrualInterval=.1;game.passiveIncomeBatchSize=800;
const world=new WorldStream(root,game);game.world=world;void world.warmSpawnPoints().catch(()=>{});
// Staging can turn off bots; development retains existing behavior.
const ai=new AIPlayers(game,{count:cfg.aiCount}),runtime=new Runtime(game,store),stats=metrics(),limits=new RateLimiter();
ownershipIndex(game).territory.prepareOutlines();
try{await store.commit(game.state,{reason:'startup-migration'});}catch(error){console.error('Startup persistence summary:',JSON.stringify(store.commitPlan||{}),'failed collection:',error.persistenceCollection||'preparation');throw error;}
if(store.commitPlan)console.info('Startup persistence summary:',JSON.stringify(store.commitPlan));
const chat=new ChatStore(store);await chat.ready;
const avatars=new AvatarStore(store);
game.commerceExperiment=process.env.COMMERCE_PRESENTATION_EXPERIMENT==='1';
const payments=new Payments(runtime,undefined,undefined,{observe:event=>console.warn('Payment reconciliation:',JSON.stringify(event))});
const coinremitter=await startCoinremitter(runtime,cfg,{observe:event=>console.warn('Payment operations:',JSON.stringify(event))});
coinremitter.publishAlerts(); // Disabled by default; failures are visible without loading providers.
const paymentCheckout = new PaymentCheckoutRouter(payments,coinremitter,'coinremitter',true);
const telegramBot=new TelegramBot(runtime),telegram=telegramHTTP({bot:telegramBot,runtime,send,body,allowedOrigin,limits,peer});
const mail=emailDelivery(),emailLogin=new EmailLogin(runtime,mail);
const legal=legalHTTP({runtime,cfg,send,limits,peer});
const marketing=new Marketing(store,cfg);await marketing.initialize();
const admin=marketingHTTP({marketing,store,cfg,limits,peer,send,body,allowedOrigin});
const auth=authenticationHTTP({runtime,cfg,mail,emailLogin,limits,peer,send,setCookie,onCreate:async(g,joined,req,res,method)=>{
 joined.captureIntroPending=true;
 await marketing.registration(joined,req,method);
 acceptLegal(g.state,joined,guestLegal(g.state,req),'registration');
 const evidence=requestReferralEvidence(g,req,res,cfg);if(store.pool){const matches=await store.pool.query('SELECT DISTINCT character_id FROM referral_identity_observations WHERE world_id=$1 AND device_hash=$2 LIMIT 100',[store.world,evidence.device]);evidence.previousDeviceCharacters=matches.rows.map(r=>r.character_id);}
 await restoreReferralClick(g,store,referralCookie(req,'rmr_ref'));attributeReferral(g,joined,referralCookie(req,'rmr_ref'),evidence,Date.now(),true);
}});
await runtime.run(g=>restorePlayerPresence(g),{reason:'presence.restore'});
const marketingActivity=setInterval(()=>{const ids=[...(game.online||[])];void marketing.active(ids.map(id=>game.state.players[id])).catch(()=>{});if(ids.length)void runtime.run(g=>recordPlayerPresence(g,ids),{reason:'presence.heartbeat'}).catch(()=>{});},60000);marketingActivity.unref();
const marketingCleanup=setInterval(()=>{void marketing.cleanup().catch(()=>{});},86400000);marketingCleanup.unref();void marketing.cleanup().catch(()=>{});
const streams=new Map(),sockets=new Map();let stopping=false,pendingTick=false,lastTick=performance.now(),lastBroadcast=0;
const control=cfg.production?null:newToken();if(control){await fs.mkdir(path.dirname(save),{recursive:true});await fs.writeFile(save+'.control',control,{mode:0o600});}
function cookie(req){return /(?:^|;\s*)empire=([a-f0-9-]+)/.exec(req.headers.cookie||'')?.[1];}
function peer(req){return process.env.TRUST_PROXY==='1'?String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim():req.socket.remoteAddress;}
function online(){const previous=game.online||new Set();game.online=new Set([...streams.values(),...sockets.values()].map(x=>x.id));game.activePlayers=game.online;game._sharedSnapshot=null;void marketing.active([...game.online].map(id=>game.state.players[id])).catch(()=>{});const left=[...previous].filter(id=>!game.online.has(id)),joined=[...game.online].filter(id=>!previous.has(id));if(left.length||joined.length)void runtime.run(g=>recordPlayerPresence(g,[...left,...joined]),{reason:'presence.changed'}).catch(()=>{});if(left.length&&Object.values(game.state.plantations||{}).some(s=>left.includes(s.attempt?.attacker)))runtime.run(g=>stopDisconnectedCartelCaptures(g,left),{reason:'cartel.disconnected'}).catch(()=>{});}
function setCookie(res,token){appendCookie(res,'empire='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(token?Math.floor(cfg.sessionMs/1000):0)+(cfg.production?'; Secure':''));}
function send(res,status,data){if(res.destroyed)return;const body=JSON.stringify(data),headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};if(res.compress&&body.length>1024)gzip(body,(e,b)=>{if(!res.destroyed){res.writeHead(status,e?headers:{...headers,'Content-Encoding':'gzip'});res.end(e?body:b);}});else{res.writeHead(status,headers);res.end(body);}}
function snapshot(id,viewport,scoped=false,zoom){const value=scoped?interestSnapshot(game.snapshot(id,{scoped:true}),game,viewport,zoom):game.snapshot(id);value.me.accountSecured=secured(game.state,id);value.me.accountReminder=game.state.accountReminders?.[id]||null;return value;}
async function body(req,maxBytes=8192){let text='';for await(const c of req){text+=c;if(Buffer.byteLength(text)>maxBytes)throw Object.assign(Error('Request too large'),{status:413});}let data;try{data=JSON.parse(text||'{}');}catch{throw Error('Invalid JSON');}if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid request');return data;}
function allowedOrigin(req,options){return allowedRequestOrigin(req,cfg,options);}
async function command(id,a,authToken){
 requireLegal(game.state.players[id]);
 if(cfg.production&&!a.requestId)throw Error('Требуется номер запроса. Обнови игру.');
 if(a.type==='economyTestCredit'&&!cfg.testCredits)throw Error('Тестовое пополнение отключено');
 await world.prepare(game.state.players[id],a);stats.command();return runtime.command(id,a,{authorize:()=>sessionPlayer(game.state,authToken)?.id===id&&!game.state.accountLifecycle?.[id]});
}
const server=http.createServer(async(req,res)=>{try{
 res.compress=/\bgzip\b/.test(req.headers['accept-encoding']||'');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
 const url=new URL(req.url,'http://localhost'),token=cookie(req),p=sessionPlayer(game.state,token);
 if(url.pathname==='/api/metrics'&&cfg.metricsToken&&tokenHash(req.headers.authorization||'')===tokenHash('Bearer '+cfg.metricsToken))return send(res,200,{...stats.read(runtime,streams.size+sockets.size),payments:payments.diagnostics(),coinremitter:coinremitter.diagnostics()});
 if(url.pathname==='/api/health')return send(res,runtime.failed||store.failed?503:200,{ok:!runtime.failed&&!store.failed,storage:store.kind,revision:store.revision,players:Object.keys(game.state.players).length,points:points.length,coverage:['Israel','USA','Moscow'],mapMode:'bounded-streaming'});
 if(url.pathname==='/api/territory/outlines'&&req.method==='GET'){if(!p)return send(res,401,{error:'Войди в игру'});if(!limits.allow('territory:'+p.id,240,60000))return send(res,429,{error:'Подожди обновления карты'});const {range,since,view}=outlineRequest(url);return runtime.enqueue(()=>send(res,200,ownershipIndex(game).territory.outlineData(range,p.id,since,view)));}
 const buildingTilePath=/^\/assets\/world\/buildings-v[23456]\/tiles\/(1[234])\/(\d+)\/(\d+)\.pbf$/.exec(url.pathname);if(buildingTilePath&&req.method==='GET'){if(!limits.allow('building-tiles:'+peer(req),180,60000))return send(res,429,{error:'Подожди загрузки карты'});const [,z,x,y]=buildingTilePath,data=await world.buildingTile(Number(z),Number(x),Number(y),res.compress);res.writeHead(200,{'Content-Type':'application/x-protobuf','Cache-Control':'public,max-age=31536000,immutable','Vary':'Accept-Encoding',...(res.compress?{'Content-Encoding':'gzip'}:{})});return res.end(data);}
 if(url.pathname==='/api/world/coverage'&&p)return send(res,200,{playable:await world.call('coverage',{pos:[Number(url.searchParams.get('lng')),Number(url.searchParams.get('lat'))]})});
 if(url.pathname==='/api/world/tile'&&req.method==='GET'){if(!p)return send(res,401,{error:'Войди в игру'});if(!limits.allow('world:'+p.id,90,60000))return send(res,429,{error:'Подожди загрузки карты'});const data=await world.tile(Number(url.searchParams.get('x')),Number(url.searchParams.get('y')));return send(res,200,{buildings:data.buildings,roads:data.roads,land:data.land});}
 if(url.pathname==='/api/ready'){try{const healthy=await store.health();const ok=healthy&&!runtime.failed;return send(res,ok?200:503,{ok});}catch{return send(res,503,{ok:false});}}
 if(url.pathname.startsWith('/api/avatars/')&&req.method==='GET'){const id=/^\/api\/avatars\/([a-f0-9]{64})\.jpg$/.exec(url.pathname)?.[1],image=id&&await avatars.get(id);if(!image)return send(res,404,{error:'Аватар не найден'});res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':image.length,'Cache-Control':'public,max-age=86400,immutable','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(image);}
 const redirect=canonicalRedirect(req,cfg);if(redirect){res.writeHead(308,{'Location':redirect,'Cache-Control':'no-store'});return res.end();}
 if(await admin(req,res,url))return;
 if(url.pathname.startsWith('/api/telegram/')&&(stopping||runtime.failed||store.failed))return send(res,503,{error:'Сервер временно недоступен'});
 if(await telegram(req,res,url,p,token))return;
 if(req.method==='GET'&&await legal(req,res,url,p))return;
 if(req.method==='GET'&&await auth.handle(req,res,url,p,token))return;
 if(!cfg.production&&url.pathname.startsWith('/api/control/')&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&req.headers['x-control-token']===control){
  if(url.pathname==='/api/control/checkpoint'){await runtime.run(()=>{}, {reason:'checkpoint'});return send(res,200,{ok:true});}
  if(url.pathname==='/api/control/metrics')return send(res,200,stats.read(runtime,streams.size+sockets.size));
  if(url.pathname==='/api/control/stop'&&req.method==='POST'){send(res,200,{ok:true});setImmediate(shutdown);return;}
 }
 if(stopping||runtime.failed||store.failed)return send(res,503,{error:'Сервер временно недоступен'});
 if(url.pathname==='/api/payments/operations'){
  if(req.method!=='POST'||!paymentOperatorAllowed(req,process.env.PAYMENT_OPERATIONS_TOKEN))return send(res,404,{error:'Not found'});
  if(!limits.allow('payment-operations',10,60000))return send(res,429,{error:'Try later'});
  const action=await body(req,4096);
  if(action.provider==='coinremitter')return send(res,200,await coinremitter.operation(action));
  if(action.provider&&action.provider!=='nowpayments')return send(res,400,{error:'Unknown provider'});
  const {provider,...legacyAction}=action;return send(res,200,await paymentOperation(payments,legacyAction));
 }
 if(url.pathname==='/api/payments/nowpayments/ipn'&&req.method==='POST'){
  if(!limits.allow('payment-ipn:'+peer(req),120,60000))return send(res,429,{error:'Too many notifications'});
  await payments.webhook(await body(req,32768),req.headers['x-nowpayments-sig']);return send(res,200,{ok:true});
 }
 if(url.pathname==='/api/payments/coinremitter/ipn'&&req.method==='POST'){
  if(!coinremitter.settlementEnabled)return send(res,503,{error:'Приём платежей отключён'});
  if(!limits.allow('coinremitter-ipn:'+peer(req),60,60000))return send(res,429,{error:'Too many notifications'});
  await coinremitter.receiveCallback(await callbackFields(req,{allowValidation:coinremitter.validationActive}));return send(res,200,{ok:true});
 }
 if(req.method==='POST'){
  if(!allowedOrigin(req))return send(res,403,{error:'Cross-origin requests denied'});
  if(!limits.allow('post:'+peer(req),600,60000))return send(res,429,{error:'Слишком много запросов'});
  const a=await body(req,url.pathname==='/api/account/avatar'?65536:8192);
  if(await legal(req,res,url,p,a))return;
  if(url.pathname==='/api/admin/referrals/review'){
   if(!referralAdminAllowed(req,cfg))return send(res,403,{error:'Administrator authentication required'});
   await runtime.run(g=>reviewReferral(g,String(a.id),a.status,a.reason),{reason:'referral.admin.review'});return send(res,200,{ok:true});
  }
  if(url.pathname==='/api/referrals/visit'){
   if(!/(?:^|;\s*)pvp_privacy=allow(?:;|$)/.test(req.headers.cookie||''))return send(res,200,{ok:true,existingPlayer:!!p,storageDeclined:true});
   if(!limits.allow('referral-visit:'+peer(req),30,60000))return send(res,429,{error:'Подожди минуту перед повторным открытием ссылки'});
   const evidence=requestReferralEvidence(game,req,res,cfg);let click;
   await runtime.run(async g=>{await restoreReferralClick(g,store,referralCookie(req,'rmr_ref'));const prior=g.state.referrals.clicks[referralCookie(req,'rmr_ref')];click=prior&&prior.expiresAt>Date.now()&&!prior.claimedBy?prior:referralVisit(g,a.code,evidence);},{reason:'referral.visit'});
   appendCookie(res,privateCookie('rmr_ref',click.id,(click.expiresAt-Date.now())/1000,cfg.production));return send(res,200,{ok:true,referrerName:game.state.players[click.referrerId].name,existingPlayer:!!p});
  }
  if(await auth.handle(req,res,url,p,token,a))return;
  if(p&&game.state.accountLifecycle?.[p.id]&&!url.pathname.startsWith('/api/account/'))return send(res,423,{error:'Восстанови аккаунт перед продолжением игры.'});
  if(url.pathname==='/api/join'){
   if(!limits.allow('join:'+peer(req),20,60000))return send(res,429,{error:'Слишком много новых входов'});
   if(!p){if(typeof a.name!=='string'||a.name.trim().length<2||a.name.trim().length>24||/[<>\p{Cc}]/u.test(a.name))throw Error('Имя: от 2 до 24 символов.');if(Object.values(game.state.players).some(q=>q.name.toLocaleLowerCase()===a.name.trim().toLocaleLowerCase()))throw Error('Это имя уже занято.');}
   if(!p&&!guestLegal(game.state,req))throw Object.assign(Error('Подтверди возраст и принятие правил.'),{status:428});
   if(p){if(recoverableLegal(game.state,p,req))await runtime.run(g=>recoverLegal(g.state,g.state.players[p.id],req),{reason:'legal.acceptance.recovered',player:p.id});requireLegal(p);}
   let id=p?.id||randomUUID(),fresh;
   const evidence=requestReferralEvidence(game,req,res,cfg);if(!p&&store.pool){const matches=await store.pool.query('SELECT DISTINCT character_id FROM referral_identity_observations WHERE world_id=$1 AND device_hash=$2 LIMIT 100',[store.world,evidence.device]);evidence.previousDeviceCharacters=matches.rows.map(r=>r.character_id);}await runtime.run(async g=>{if(!p)await restoreReferralClick(g,store,referralCookie(req,'rmr_ref'));if(!p&&Object.values(g.state.players).some(q=>q.name.toLocaleLowerCase()===a.name.trim().toLocaleLowerCase()))throw Error('Это имя уже занято.');const joined=g.join(id,a.name);if(!p){joined.captureIntroPending=true;await marketing.registration(joined,req,'guest');acceptLegal(g.state,joined,guestLegal(g.state,req),'guest-registration');attributeReferral(g,joined,referralCookie(req,'rmr_ref'),evidence,Date.now(),true);fresh=rotateSession(g.state,id,token,req.headers['user-agent'],'guest');}else observeReferralIdentity(g,joined,evidence);},{reason:p?'session.resume':'character.created'});
   if(fresh)setCookie(res,fresh);return runtime.enqueue(()=>send(res,200,snapshot(id,null,cfg.production||url.searchParams.get('scope')==='local')));
  }
  if(!p)return send(res,401,{error:'Войди в игру'});
  if(game.state.accountLifecycle?.[p.id]&&!url.pathname.startsWith('/api/account/'))return send(res,423,{error:'Запрошено удаление аккаунта. Восстанови его в настройках входа.'});
  if(!url.pathname.startsWith('/api/account/')){if(recoverableLegal(game.state,p,req))await runtime.run(g=>recoverLegal(g.state,g.state.players[p.id],req),{reason:'legal.acceptance.recovered',player:p.id});requireLegal(p);}
  if(url.pathname==='/api/commerce/events'){if(!limits.allow('commerce:'+p.id,120,60000))return send(res,429,{error:'Подожди минуту'});return send(res,200,await recordCommerceEvents(store,p,a,marketingConsent(req),game.commerceExperiment));}
  if(url.pathname==='/api/payments/checkout'){if(!limits.allow('payment-create:'+p.id,10,60000))return send(res,429,{error:'Подожди минуту'});return send(res,200,await paymentCheckout.create(p.id,a.cents,a.requestId,a.coin,a.provider));}
  if(url.pathname==='/api/account/avatar'){if(!limits.allow('avatar:'+p.id,10,3600000))return send(res,429,{error:'Слишком много загрузок. Попробуй позже.'});const image=await normalizeAvatar(a.image);const avatarId=await avatars.put(p.id,image,id=>runtime.run(g=>{g.state.players[p.id].avatarId=id;},{reason:'avatar.uploaded'}));return send(res,200,{ok:true,avatarId});}
  if(url.pathname==='/api/chat/mute'){
   if(typeof a.muted!=='boolean')throw Error('Выбери режим уведомлений');if(!limits.allow('chat-mute:'+p.id,30,60000))throw Object.assign(Error('Подожди минуту перед следующим изменением'),{status:429});let key;
   await runtime.run(g=>{const player=g.state.players[p.id],target=chatTarget(g.state,player,a);key=chatNotificationKey(target);player.chatMuted??={};if(a.muted)player.chatMuted[key]=true;else delete player.chatMuted[key];},{reason:'chat.notifications.changed',player:p.id});
   const player=game.state.players[p.id],cartelId=game.state.clans?.[player.clanId]?.members?.[p.id]&&!game.state.clans[player.clanId].archived?player.clanId:null;
   return send(res,200,{key,muted:a.muted,...await chat.unreadSummary(p.id,cartelId,mutedChatKeys(player),player.chatPublicSince||0)});
  }
  if(url.pathname==='/api/chat'||url.pathname==='/api/chat/read'){
   const run=async()=>{const target=chatTarget(game.state,p,a);
   if(url.pathname.endsWith('/read')){await chat.read(p.id,target,a.lastId);const player=game.state.players[p.id],cartelId=game.state.clans?.[player.clanId]?.members?.[p.id]&&!game.state.clans[player.clanId].archived?player.clanId:null;return send(res,200,{ok:true,...await chat.unreadSummary(p.id,cartelId,mutedChatKeys(player),player.chatPublicSince||0)});}
   const other=game.state.players[target.peer];if(target.channel==='direct'&&((p.blocked||[]).includes(other.id)||(other.blocked||[]).includes(p.id)))return send(res,403,{error:'Личные сообщения недоступны: игрок заблокирован'});
   const message=await chat.send(p.id,target,chatText(a.text),a.requestId,Date.now(),a.replyTo??null);return send(res,200,{message:publicMessage(message,game.state.players)});};
   return await (a.channel==='cartel'?runtime.enqueue(run):run());
  }
  if(url.pathname==='/api/account/register'){
   throw Error('Новые аккаунты используют Google или подтверждённую почту. Прежний вход с паролем сохранён.');
   if(!limits.allow('register:'+peer(req),5,60000))return send(res,429,{error:'Подожди перед следующей попыткой'});
   const username=normalizeUsername(a.username),passwordHash=await hashPassword(a.password);
   await runtime.run(g=>{g.state.accounts??={};if(g.state.accounts[username])throw Error('Логин уже занят');if(Object.values(g.state.accounts).some(x=>x.playerId===p.id))throw Error('Персонаж уже связан с аккаунтом');g.state.accounts[username]={playerId:p.id,passwordHash};},{reason:'account.register'});
   return send(res,200,{ok:true,username});
  }
  if(url.pathname==='/api/account/logout'){
   await runtime.run(g=>{g.state.authSessions[tokenHash(token)].revokedAt=Date.now();},{reason:'session.logout'});setCookie(res,'');return send(res,200,{ok:true});
  }
  if(url.pathname==='/api/protection/quote'){if(!limits.allow('protection-quote:'+p.id,60,60000))return send(res,429,{error:'Подожди перед следующим расчётом'});return runtime.enqueue(()=>{const quotedAt=Date.now(),offer=protectionQuote(protectionCities(game,p),p,a,quotedAt);return send(res,200,{quotedAt,cash:p.cash,offer:{...offer,rows:offer.rows.map(({houses,billing,...row})=>row)}});});}
  if(url.pathname==='/api/action'){
   if(!limits.allow('action:'+p.id,40,1000))return send(res,429,{error:'Слишком много действий'});
   if(a.type==='economyTestCredit'&&!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return send(res,403,{error:'Host-only development action'});
   if(url.searchParams.get('response')==='movement-live'&&a.type==='move'){await world.prepare(p,a);const preview=game.navigationPreview(p,a.to);return streamNavigation(res,preview,async()=>(await command(p.id,a,token)).navigation);}
   const result=await command(p.id,a,token);if(url.searchParams.get('response')==='bank'&&a.type==='bank')return send(res,200,result.bank);if(url.searchParams.get('response')==='vehicle'&&a.type==='vehicle')return send(res,200,result.vehicle);if(url.searchParams.get('response')==='food'&&a.type==='burger')return send(res,200,result.food);if(url.searchParams.get('response')==='trading'&&['gearList','gearReprice','gearCancelListing','gearBuy','gearOffer','gearAcceptOffer','gearCancelOffer','gearRefresh'].includes(a.type))return send(res,200,result.trading);if(url.searchParams.get('response')==='combat'&&['combatGuard','combatLesson','combatSurrender'].includes(a.type))return send(res,200,result.combat);if(url.searchParams.get('response')==='equipment'&&['gearEquip','gearUnequip'].includes(a.type))return send(res,200,result.equipment);if(url.searchParams.get('response')==='movement'&&['move','stop'].includes(a.type))return send(res,200,result.navigation);return runtime.enqueue(()=>send(res,200,snapshot(p.id,null,cfg.production||url.searchParams.get('scope')==='local')));
  }
  return send(res,404,{error:'Not found'});
 }
 if(url.pathname==='/api/admin/referrals'&&req.method==='GET'){if(!referralAdminAllowed(req,cfg))return send(res,403,{error:'Administrator authentication required'});return send(res,200,await runtime.enqueue(()=>referralAdminReport(game,store,url.searchParams)));}
 if(url.pathname.startsWith('/api/')){
  if(p&&url.pathname==='/api/state'&&game.state.authSessions[tokenHash(token)]?.expiresAt<Date.now()+7*86400000){await runtime.run(g=>{const s=g.state.authSessions[tokenHash(token)];s.expiresAt=Math.min(Date.now()+cfg.sessionMs,s.absoluteAt||Date.now()+authPolicy.absoluteMs);},{reason:'session.renew'});setCookie(res,token);}
  if(!p)return send(res,401,{error:'Войди в игру'});
  if(game.state.accountLifecycle?.[p.id]&&!url.pathname.startsWith('/api/account/'))return send(res,423,{error:'Запрошено удаление аккаунта. Восстанови его в настройках входа.'});
  if(!url.pathname.startsWith('/api/account/')){if(recoverableLegal(game.state,p,req))await runtime.run(g=>recoverLegal(g.state,g.state.players[p.id],req),{reason:'legal.acceptance.recovered',player:p.id});requireLegal(p);}
  if(!limits.allow('read:'+p.id,100,1000))return send(res,429,{error:'Слишком много запросов'});
  if(url.pathname==='/api/leaderboard'&&req.method==='GET'){if(!limits.allow('leaderboard:'+p.id,45,60000))return send(res,429,{error:'Подожди немного перед обновлением рейтинга.'});const options=leaderboardOptions(url.searchParams);return await runtime.enqueue(()=>{const current=sessionPlayer(game.state,token);if(current?.id!==p.id||game.state.accountLifecycle?.[p.id])return send(res,401,{error:'Войди в игру заново.'});return send(res,200,leaderboardResponse(game,current,options));});}
  if(url.pathname==='/api/payments/quote'){if(!limits.allow('payment-quote:'+p.id,40,60000))return send(res,429,{error:'Слишком много запросов. Подожди минуту.'});return send(res,200,await paymentCheckout.quote(url.searchParams.get('coin'),Number(url.searchParams.get('cents')),url.searchParams.get('provider')??undefined));}
  if(url.pathname==='/api/payments/history'){if(!limits.allow('payment-history:'+p.id,40,60000))return send(res,429,{error:'Подожди минуту'});return send(res,200,await paymentCheckout.history(runtime,p.id,url.searchParams.get('after')));}
  if(url.pathname==='/api/payments')return send(res,200,await paymentCheckout.statusPage(runtime,p.id));
  if(url.pathname==='/api/chat/unread')return send(res,200,await chat.unreadSummary(p.id,game.state.clans?.[p.clanId]?.members?.[p.id]&&!game.state.clans[p.clanId].archived?p.clanId:null,mutedChatKeys(p),p.chatPublicSince||0));
  if(url.pathname==='/api/chat/threads'){const threads=await chat.threads(p.id,mutedChatKeys(p));return send(res,200,{threads:threads.map(t=>({...t,muted:!!p.chatMuted?.['direct:'+t.peer],unread:p.chatMuted?.['direct:'+t.peer]?0:t.unread,name:game.state.players[t.peer]?.name||'Игрок',avatarId:game.state.players[t.peer]?.avatarId||null,emoji:game.state.players[t.peer]?.emoji||'👤',online:!!game.online?.has(t.peer),last:publicMessage(t.last,game.state.players)}))});}
  if(url.pathname==='/api/chat'){const run=async()=>{const target=chatTarget(game.state,p,{channel:url.searchParams.get('channel'),peer:url.searchParams.get('peer'),cartelId:url.searchParams.get('cartelId')});const data=await chat.history(p.id,target,url.searchParams.get('before'));if(target.channel==='cartel')chatTarget(game.state,p,{channel:'cartel',cartelId:target.cartelId});return send(res,200,{...data,muted:!!game.state.players[p.id].chatMuted?.[chatNotificationKey(target)],messages:data.messages.map(m=>publicMessage(m,game.state.players))});};return await run();}
  if(['/api/state','/api/referrals'].includes(url.pathname)){const evidence=requestReferralEvidence(game,req,res,cfg);if(needsReferralObservation(game,p,evidence))await runtime.run(g=>observeReferralIdentity(g,g.state.players[p.id],evidence),{reason:'referral.identity.observed'});}
  if(url.pathname==='/api/referrals')return runtime.enqueue(()=>send(res,200,referralStatus(game,p,{offset:url.searchParams.get('offset'),limit:url.searchParams.get('limit')})));

  if(url.pathname==='/api/player-location')return runtime.enqueue(()=>{const target=game.state.players[url.searchParams.get('id')];if(!target)return send(res,404,{error:'Игрок не найден'});send(res,200,{id:target.id,pos:[...target.pos]});});
  if(url.pathname==='/api/accounting-history')return runtime.enqueue(async()=>{const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER),id=String(url.searchParams.get('id')||'~');if(!Number.isSafeInteger(before)||before<0||id.length>200)return send(res,400,{error:'Неверная страница истории'});const since=Date.now()-14*86400000;let entries,summary;if(store.pool){const rows=await store.pool.query('SELECT id,data FROM player_ledger WHERE world_id=$1 AND character_id=$2 AND at>=$3 AND (at,id)<($4,$5) ORDER BY at DESC,id DESC LIMIT 51',[store.world,p.id,since,before,id]);entries=rows.rows.map(r=>({...r.data,at:Math.floor(r.data.at||0),archiveId:r.id}));const totals=await store.pool.query("SELECT COALESCE(sum(GREATEST((data->>'delta')::numeric,0)),0) AS income,COALESCE(sum(GREATEST(-(data->>'delta')::numeric,0)),0) AS expense FROM player_ledger WHERE world_id=$1 AND character_id=$2 AND at>=$3",[store.world,p.id,Date.now()-86400000]);summary={income:Number(totals.rows[0].income),expense:Number(totals.rows[0].expense)};}else{const all=(game.state.players[p.id].ledger||[]);entries=all.map((r,i)=>({...r,archiveId:String(i)})).filter(r=>r.at>=since&&(r.at<before||r.at===before&&r.archiveId<id)).sort((a,b)=>b.at-a.at||b.archiveId.localeCompare(a.archiveId)).slice(0,51);const day=all.filter(r=>r.at>=Date.now()-86400000);summary={income:day.reduce((n,r)=>n+Math.max(0,r.delta),0),expense:day.reduce((n,r)=>n-Math.min(0,r.delta),0)};}return send(res,200,{entries:entries.slice(0,50),more:entries.length>50,summary});});
  if(url.pathname==='/api/cartel-history')return runtime.enqueue(async()=>{const player=game.state.players[p.id],clan=game.state.clans?.[player.clanId];if(!clan?.members[player.id])return send(res,403,{error:'История доступна участникам картеля'});const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER),id=String(url.searchParams.get('id')||'~');if(!Number.isSafeInteger(before)||before<0||id.length>200)return send(res,400,{error:'Неверная страница истории'});let events;if(store.pool){const result=await store.pool.query('SELECT data FROM cartel_finance WHERE world_id=$1 AND clan_id=$2 AND (at,id)<($3,$4) ORDER BY at DESC,id DESC LIMIT 31',[store.world,clan.id,before,id]);events=result.rows.map(r=>r.data);}else events=(game.state.cartelFinance||[]).filter(e=>e.clanId===clan.id&&(e.at<before||e.at===before&&e.id<id)).sort((a,b)=>b.at-a.at||(a.id<b.id?1:-1)).slice(0,31);return send(res,200,{events:events.slice(0,30),more:events.length>30});});
  if(url.pathname==='/api/state'){const session=game.state.authSessions[tokenHash(token)];if(!session.lastSeenAt||Date.now()-session.lastSeenAt>3600000)await runtime.run(g=>{authState(g.state);const saved=g.state.authSessions[tokenHash(token)];saved.createdAt??=Date.now();saved.absoluteAt??=Date.now()+authPolicy.absoluteMs;saved.lastSeenAt=Date.now();},{reason:'auth.session.activity',player:p.id});}
  if(url.pathname==='/api/state')return runtime.enqueue(()=>send(res,200,snapshot(p.id,null,cfg.production||url.searchParams.get('scope')==='local')));
  if(url.pathname==='/api/travel'){const to=[Number(url.searchParams.get('lng')),Number(url.searchParams.get('lat'))];if(world.isUS(to))await world.prepare(game.state.players[p.id],{type:'quickTravel',to});return await runtime.enqueue(()=>send(res,200,game.travelQuote(game.state.players[p.id],[Number(url.searchParams.get('lng')),Number(url.searchParams.get('lat'))])));}
  if(url.pathname==='/api/mining')return runtime.enqueue(()=>send(res,200,miningOverview(game,p,{view:url.searchParams.get('view')||'farms',offset:Number(url.searchParams.get('offset')||0),limit:Number(url.searchParams.get('limit')||12)})));
  if(url.pathname==='/api/point'){try{const to=[Number(url.searchParams.get('lng')),Number(url.searchParams.get('lat'))];if(url.searchParams.has('lng')&&world.isUS(to))await world.ensure(to);return await runtime.enqueue(()=>send(res,200,game.pointDetails(game.state.players[p.id],url.searchParams.get('id'))));}catch(e){return send(res,404,{error:e.message});}}
  if(url.pathname==='/api/events'){
   const rawBounds=url.searchParams.get('bounds'),viewport=rawBounds?validateViewport(JSON.parse(rawBounds)):null,zoom=validateMapZoom(url.searchParams.has('zoom')?Number(url.searchParams.get('zoom')):undefined);
   if(streams.size+sockets.size>=cfg.maxConnections)return send(res,503,{error:'Server full'});
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(': connected\n\n');streams.set(res,{id:p.id,token,encoder:new StateEncoder(),scoped:cfg.production||!!viewport,viewport,zoom});online();res.on('close',()=>{streams.delete(res);online();});runtime.enqueue(()=>{if(!res.destroyed)res.write('data: '+streams.get(res).encoder.encodeText(snapshot(p.id,viewport,cfg.production||!!viewport,zoom),game.state.owned)+'\n\n');}).catch(()=>res.destroy());return;
  }
  return send(res,404,{error:'Not found'});
 }
 if(url.pathname==='/style.json'){const style=(await fs.readFile(path.join(root,'style.json'),'utf8')).replaceAll('http://127.0.0.1:8765',cfg.production?cfg.origin:'http://'+req.headers.host);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'});return res.end(style);}
 const file=publicFile(root,url.pathname);if(!file){if(url.pathname.startsWith('/assets/country/tiles/')&&url.pathname.endsWith('.pbf')){res.writeHead(200,{'Content-Type':'application/x-protobuf'});return res.end(Buffer.alloc(0));}return send(res,404,{error:'Not found'});}serveAsset(req,res,file);
 }catch(e){stats.error();send(res,e.status||400,{error:String(e.code).startsWith('coinremitter_')?checkoutError(e.code):cfg.production&&e.code?'Не удалось сохранить действие. Попробуй ещё раз.':e.message});}});
const wsServer=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:false});
server.on('upgrade',(req,socket,head)=>{
 if(req.url!=='/api/socket'||!allowedOrigin(req,{websocket:true})||stopping||runtime.failed||sockets.size+streams.size>=cfg.maxConnections||!limits.allow('socket:'+peer(req),600,60000)){socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');socket.destroy();return;}
 const token=cookie(req),p=sessionPlayer(game.state,token);if(!p||!legalAccepted(p)){socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');socket.destroy();return;}
 wsServer.handleUpgrade(req,socket,head,ws=>{
  const stream={id:p.id,token,encoder:new StateEncoder(),viewport:null,alive:true};sockets.set(ws,stream);online();
  ws.on('pong',()=>stream.alive=true);ws.on('close',()=>{sockets.delete(ws);online();});ws.on('error',()=>ws.terminate());
  ws.on('message',async data=>{try{
   if(!limits.allow('ws:'+p.id,40,1000))throw Error('Too many messages');if(!sessionPlayer(game.state,token)||game.state.accountLifecycle?.[p.id])return ws.close(4001,'Session expired');
   const msg=JSON.parse(data);
   if(msg.type==='view'){const viewport=validateViewport(msg.bounds),zoom=validateMapZoom(msg.zoom);stream.viewport=viewport;stream.zoom=zoom;return;}
   if(msg.type==='ping'){ws.send(JSON.stringify({type:'pong',clientTime:msg.clientTime,serverTime:Date.now()}));return;}
   if(msg.type==='command'){await command(p.id,msg.action,token);ws.send(JSON.stringify({type:'ack',id:msg.id,ok:true,revision:store.revision}));return;}
   throw Error('Unknown message');
  }catch(e){if(ws.readyState===1)ws.send(JSON.stringify({type:'error',error:e.code?'Action could not be committed':e.message}));}});
  runtime.enqueue(()=>{if(ws.readyState===1)ws.send(stream.encoder.encodeText(snapshot(p.id,null,true),game.state.owned,{type:'state'}));}).catch(()=>ws.close(1011));
 });
});
function sendBroadcast({connection,s,type}){
 if(type==='sse'){
  const res=connection;if(streams.get(res)!==s)return;
  if(res.destroyed||res.writableLength>1e6||(!sessionPlayer(game.state,s.token)||game.state.accountLifecycle?.[s.id])){res.destroy();streams.delete(res);return;}
  if(res.writableNeedDrain)return;
  const text='data: '+s.encoder.encodeText(snapshot(s.id,s.viewport,s.scoped,s.zoom),game.state.owned)+'\n\n';stats.frame(Buffer.byteLength(text));res.write(text);
 }else{
  const ws=connection;if(sockets.get(ws)!==s||ws.readyState!==1)return;
  if(!sessionPlayer(game.state,s.token)||game.state.accountLifecycle?.[s.id]){ws.close(4001,'Session expired');return;}
  if(ws.bufferedAmount>1e6){ws.close(4008,'Slow connection; reconnect');return;}if(ws.bufferedAmount>128000)return;
  const text=s.encoder.encodeText(snapshot(s.id,s.viewport,true,s.zoom),game.state.owned,{type:'state',revision:store.revision});stats.frame(Buffer.byteLength(text));ws.send(text);
 }
}
const broadcaster=new BroadcastScheduler({runtime,recipients:()=>[...streams].map(([connection,s])=>({connection,s,type:'sse'})).concat([...sockets].map(([connection,s])=>({connection,s,type:'ws'}))),send:sendBroadcast,enabled:()=>!stopping&&!runtime.failed,phase:(name,ms)=>stats.phase(name,ms),onError:error=>{stats.error();console.error('State broadcast deferred:',error.code||error.message);}});
function broadcast(){return broadcaster.request();}
const worldTimer=setInterval(()=>world.refresh(),1000);
// No listener has accepted clients yet. Keep ordinary offline characters inactive.
game.online=new Set();game.activePlayers=game.online;
const tickTimer=setInterval(()=>{
 if(pendingTick||stopping||runtime.failed)return;pendingTick=true;
 const now=performance.now(),dt=Math.min(5,(now-lastTick)/1000);lastTick=now;const start=performance.now();
 runtime.run(()=>{const simulationStart=performance.now();game.tick(dt);ai.tick(dt);stats.phase('simulationMs',performance.now()-simulationStart);},{reason:'simulation'}).then(async()=>{stats.tick(performance.now()-start);if(now-lastBroadcast>=cfg.broadcastMs){lastBroadcast=now;await broadcast();}}).catch(e=>{runtime.failed=true;console.error('Simulation paused after persistence failure:',e.code||e.message);}).finally(()=>pendingTick=false);
},cfg.tickMs);
let authMaintenanceBusy=false;const authMaintenance=setInterval(async()=>{if(stopping||authMaintenanceBusy)return;authMaintenanceBusy=true;try{const now=Date.now();const state=game.state;if(Object.values(state.accountLifecycle||{}).some(d=>!d.finalizedAt&&d.deleteAfter<=now)||Object.values(state.authTickets||{}).some(t=>t.expiresAt<=now)||Object.values(state.authAttempts||{}).some(t=>t.expiresAt<=now)||Object.values(state.emailChallenges||{}).some(t=>t.expiresAt<=now))await runtime.run(g=>{for(const kind of ['authTickets','authAttempts','emailChallenges'])for(const [key,t]of Object.entries(g.state[kind]||{}))if(t.expiresAt<=now)delete g.state[kind][key];const id=finalizeDueAccount(g,now);if(id){avatars.cache.clear();g.state.accountLifecycle[id].cleanupAt=now;}},{reason:'auth.maintenance'});}catch(e){console.error('Account maintenance deferred:',e.code||'review-required');}finally{authMaintenanceBusy=false;}},60000);
let retentionBusy=false;async function maintainPrivacy(){if(stopping||retentionBusy)return;retentionBusy=true;try{await runRetention({runtime,store,chat,avatars});}catch(e){console.error('Privacy maintenance deferred:',e.code||'retry-required');}finally{retentionBusy=false;}}
await maintainPrivacy();
const retentionTimer=setInterval(maintainPrivacy,3600000);
let paymentBusy=false;const paymentTimer=setInterval(async()=>{if(paymentBusy||stopping)return;paymentBusy=true;try{await Promise.allSettled([Promise.resolve().then(async()=>{await payments.reconcile();payments.publishAlerts();}).catch(()=>console.warn('Legacy payment reconciliation deferred')),coinremitter.maintenance().catch(()=>console.warn('Coinremitter reconciliation deferred'))]);}finally{paymentBusy=false;}},15000);
const heartbeat=setInterval(()=>{for(const [ws,s]of sockets){if(!s.alive){ws.terminate();continue;}s.alive=false;ws.ping();}for(const res of streams.keys())if(!res.destroyed)res.write(': heartbeat\n\n');},15000);
let outboxBusy=false;
const outboxTimer=store.pool?setInterval(async()=>{if(outboxBusy||stopping)return;outboxBusy=true;try{await processOutbox(store.pool,cfg.world);}catch(e){console.error('Outbox retry pending:',e.code||e.message);}finally{outboxBusy=false;}},2000):null;
async function shutdown(){if(stopping)return;stopping=true;await broadcaster.close();clearInterval(marketingActivity);clearInterval(marketingCleanup);clearInterval(retentionTimer);clearInterval(authMaintenance);clearInterval(tickTimer);clearInterval(worldTimer);await world.close();clearInterval(paymentTimer);clearInterval(heartbeat);if(outboxTimer)clearInterval(outboxTimer);for(const ws of sockets.keys())ws.close(1012,'Server restarting');for(const res of streams.keys())res.end();await runtime.drain();await marketing.close();await store.close();stats.close();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref();}
for(const signal of ['SIGINT','SIGTERM','SIGHUP','SIGBREAK'])process.on(signal,shutdown);
server.listen(cfg.port,cfg.host,()=>{console.log('MapWars: http://localhost:'+cfg.port+' · '+store.kind+' · world '+cfg.world);});



