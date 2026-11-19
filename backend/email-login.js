import {randomInt,randomUUID} from 'node:crypto';
import {hashPassword,verifyPassword,tokenHash} from './security.js';
import {mutationJournal} from './runtime.js';
export function normalizeEmail(value){const email=String(value||'').trim().toLowerCase();if(email.length>254||! /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email))throw Error('Введи корректный адрес электронной почты');return email;}
export function linkedEmail(state,id){return Object.entries(state.emailAccounts||{}).find(([,a])=>a.playerId===id&&a.verifiedAt)?.[0]||null;}
export function linkEmail(state,id,value,now=Date.now()){
 const email=normalizeEmail(value);state.emailAccounts??={};const prior=Object.entries(state.emailAccounts).find(([,a])=>a.playerId===id)?.[0];
 if(state.emailAccounts[email]&&state.emailAccounts[email].playerId!==id)throw Error('Этот адрес уже связан с другим персонажем');
 if(prior&&prior!==email)throw Error('Почта уже привязана. Для смены адреса нужна помощь поддержки.');
 state.emailAccounts[email]??={playerId:id,linkedAt:now};return email;
}
export function emailDelivery(env=process.env,fetcher=fetch){const enabled=!!(env.RESEND_API_KEY&&env.EMAIL_FROM);return {enabled,async send(email,code,id){if(!enabled)throw Object.assign(Error('Отправка писем ещё не подключена. Персонаж сохранён на этом устройстве.'),{status:503});const r=await fetcher('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'login-'+id},body:JSON.stringify({from:env.EMAIL_FROM,to:[email],subject:'Код входа в PvP World',text:`Твой код входа: ${code}\n\nКод действует 10 минут. Если ты не запрашивал вход, просто проигнорируй письмо. Никому не сообщай этот код.`})});if(!r.ok)throw Object.assign(Error('Не удалось отправить код. Попробуй позже.'),{status:503});}};}
export class EmailLogin {
 constructor(runtime,delivery){this.runtime=runtime;this.delivery=delivery;}
 async request(value,now=Date.now(),binding={}){
  const email=normalizeEmail(value);if(!this.delivery.enabled)throw Object.assign(Error('Отправка кодов пока не подключена. Попробуй позже; текущий персонаж сохранён на этом устройстве.'),{status:503});
  const id=randomUUID(),code=String(randomInt(100000,1000000)),hash=await hashPassword('email-code:'+code);let known=false;
  await this.runtime.run(g=>{g.state.emailChallenges??={};for(const [k,v]of Object.entries(g.state.emailChallenges))if(v.expiresAt<=now)delete g.state.emailChallenges[k];const account=g.state.emailAccounts?.[email];
   // Durable resend limit survives a process restart; a new code invalidates older ones.
   if(Object.values(g.state.emailChallenges).some(c=>c.emailHash===tokenHash(email)&&now-c.createdAt<60000))throw Object.assign(Error('Повторный код можно запросить через минуту'),{status:429});
   for(const [k,c]of Object.entries(g.state.emailChallenges))if(c.emailHash===tokenHash(email))delete g.state.emailChallenges[k];
   known=!!account;g.state.emailChallenges[id]={playerId:account?.verifiedAt?account.playerId:null,email,emailHash:tokenHash(email),binding,hash,attempts:0,createdAt:now,expiresAt:now+600000,delivered:false};
  },{reason:'auth.email.requested',player:binding.playerId||null});
  try{await this.delivery.send(email,code,id);await this.runtime.run(g=>{const c=g.state.emailChallenges[id];if(c)c.delivered=true;},{reason:'auth.email.delivered'});}catch(e){await this.runtime.run(g=>{delete g.state.emailChallenges[id];},{reason:'auth.email.failed'});throw e;}
  return {ok:true,challenge:id,expiresIn:600,resendAfter:60};
 }
 async consume(id,code,createSession,now=Date.now(),binding){
  let result;const context={reason:'auth.email.verified',player:this.runtime.game.state.emailChallenges?.[id]?.binding?.playerId||null};await this.runtime.run(async g=>{const c=g.state.emailChallenges?.[id];if(!c||!c.delivered||c.expiresAt<=now||c.attempts>=5){result={error:'Код недействителен или истёк. Запроси новый.'};return;}
   if(binding&&c.binding?.browserHash!==binding){result={error:'Начни вход в том же браузере, где запрашивал код.'};return;}
   c.attempts++;if(!/^\d{6}$/.test(String(code))||!await verifyPassword('email-code:'+code,c.hash)){result={error:'Неверный код. Проверь письмо или запроси новый.'};return;}
   // A valid code is consumed even if linking later reports a conflict.
   delete g.state.emailChallenges[id];const original=g.state,journal=mutationJournal(original);g.state=journal.state;
   try{result=await createSession(g.state,c.playerId,c,g);context.player??=result?.token?g.state.authSessions[tokenHash(result.token)]?.playerId:null;}catch(error){journal.rollback();result={error:error.message};}finally{g.state=original;}
  },context);if(result.error)throw Object.assign(Error(result.error),{status:401});return result;
 }
}
