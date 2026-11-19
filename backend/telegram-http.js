import {tokenHash,sessionPlayer} from './security.js';
import {requireLegal} from './legal.js';
import {telegramAvailable,createTelegramChallenge,claimTelegramReward,telegramRewardStatus} from './telegram-rewards.js';
export function telegramHTTP({bot,runtime,send,body,allowedOrigin,limits,peer}){return async(req,res,url,p,sessionToken)=>{
 if(!url.pathname.startsWith('/api/telegram/'))return false;res.setHeader('Cache-Control','no-store');
 if(url.pathname==='/api/telegram/webhook'&&req.method==='POST'){
  const secret=req.headers['x-telegram-bot-api-secret-token'];if(!bot.config.enabled||typeof secret!=='string'||tokenHash(secret)!==tokenHash(bot.config.secret))return send(res,403,{error:'Forbidden'}),true;
  if(!limits.allow('telegram-webhook:'+peer(req),240,60000))return send(res,429,{error:'Retry later'}),true;
  await bot.handle(await body(req,65536));send(res,200,{ok:true});return true;
 }
 if(!p)return send(res,401,{error:'Войди в игру.'}),true;
 if(!telegramAvailable(runtime.game,p))return send(res,403,{error:'Подарок недоступен для этого персонажа.'}),true;
 const id=p.id;if(!limits.allow('telegram:'+id,90,60000))return send(res,429,{error:'Подожди минуту.'}),true;
 if(req.method==='GET'&&url.pathname==='/api/telegram/status'){send(res,200,{enabled:bot.config.enabled,...telegramRewardStatus(runtime.game,p)});return true;}
 if(req.method!=='POST')return send(res,404,{error:'Не найдено'}),true;
 if(!allowedOrigin(req))return send(res,403,{error:'Разрешено только с сайта игры.'}),true;
 const authorize=g=>{const current=sessionPlayer(g.state,sessionToken);if(current?.id!==id||!telegramAvailable(g,current))throw Object.assign(Error('Сессия завершилась. Войди заново.'),{status:401});requireLegal(current);return current;};
 if(url.pathname==='/api/telegram/notice-seen'){await runtime.run(g=>{const current=authorize(g);if(current.telegramRewardNotice)current.telegramRewardNotice.seen=true;},{reason:'telegram.notice.seen',player:id});send(res,200,{ok:true});return true;}
 if(!bot.config.enabled)return send(res,503,{error:'Подарок скоро появится. Бот ещё подключается.'}),true;
 const a=await body(req);
 if(url.pathname==='/api/telegram/start'){
  if(a.consent!==true)return send(res,400,{error:'Подтверди привязку Telegram.'}),true;
  if(!limits.allow('telegram-start:'+id,4,60000))return send(res,429,{error:'Подожди минуту перед новой привязкой.'}),true;
  let result;await runtime.run(g=>{result=createTelegramChallenge(g,authorize(g));},{reason:'telegram.challenge.created'});
  send(res,200,{...result,...(result.token?{url:'https://t.me/'+bot.config.username+'?start='+result.token}:{})});return true;
 }
 if(url.pathname==='/api/telegram/claim'){
  if(a.confirm!==true||typeof a.token!=='string'||!/^g_[A-Za-z0-9_-]{32}$/.test(a.token))return send(res,400,{error:'Подтверди свой Telegram в окне подарка.'}),true;
  const state=runtime.game.state.telegram,existing=state?.claims[id];if(existing)return send(res,200,{ok:true,claimed:true,receiptId:existing.receiptId}),true;
  if(!limits.allow('telegram-check:'+id,6,60000))return send(res,429,{error:'Подожди минуту перед следующей проверкой.'}),true;
  const link=state?.links[id],hash=tokenHash(a.token);if(!link||link.challengeHash!==hash)return send(res,400,{error:'Сначала открой бота по ссылке из этого окна.'}),true;
  const member=await bot.membership(link.telegramUserId),checkedAt=Date.now();let receipt;await runtime.run(g=>{receipt=claimTelegramReward(g,authorize(g),hash,member,checkedAt);},{reason:'telegram.reward.claimed',player:id});
  send(res,200,{ok:true,claimed:true,receiptId:receipt.receiptId});return true;
 }
 send(res,404,{error:'Не найдено'});return true;
};}
