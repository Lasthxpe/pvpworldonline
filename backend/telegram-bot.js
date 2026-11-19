import {tokenHash} from './security.js';
import {telegramReward} from '../assets/telegram-reward-rules.js';
import {telegramState,telegramProfile,telegramAvailable,startTelegramLink,verifyTelegramLink} from './telegram-rewards.js';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function telegramConfig(env=process.env){
 const token=env.TELEGRAM_BOT_TOKEN||'',secret=env.TELEGRAM_WEBHOOK_SECRET||'',username=(env.TELEGRAM_BOT_USERNAME||telegramReward.bot).replace(/^@/,''),channel=env.TELEGRAM_CHANNEL||'@'+telegramReward.channel,origin=env.PUBLIC_ORIGIN||'https://pvpworld.online';
 if(!/^[A-Za-z0-9_]{5,32}$/.test(username)||!/^@\w{5,32}$|^-100\d{5,20}$/.test(channel))throw Error('Некорректная конфигурация Telegram.');
 return {enabled:!!token&&!!secret,token,secret,username,channel,origin,webhook:origin+'/api/telegram/webhook'};
}
export class TelegramBot{
 constructor(runtime,{config=telegramConfig(),fetcher=fetch}={}){this.runtime=runtime;this.store=runtime?.store;this.config=config;this.fetcher=fetcher;this.pending=new Map();}
 async api(method,body){
  if(!this.config.enabled)throw fail('Проверка Telegram пока не подключена.',503);
  let response;try{response=await this.fetcher('https://api.telegram.org/bot'+this.config.token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});}catch{throw fail('Telegram сейчас не отвечает. Попробуй ещё раз.',503);}
  let value;try{value=await response.json();}catch{throw fail('Telegram сейчас недоступен.',503);}if(!response.ok||!value.ok)throw fail('Не удалось проверить Telegram. Попробуй чуть позже.',503);return value.result;
 }
 membership(id){return this.api('getChatMember',{chat_id:this.config.channel,user_id:Number(id)});}
 async processed(id){return this.store.pool?(await this.store.pool.query('SELECT 1 FROM telegram_bot_updates WHERE world_id=$1 AND update_id=$2',[this.store.world,id])).rowCount>0:!!this.runtime.game.state.telegramProcessed?.[id];}
 async remember(id){if(this.store.pool)await this.store.pool.query('INSERT INTO telegram_bot_updates(world_id,update_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[this.store.world,id]);else await this.runtime.run(g=>{g.state.telegramProcessed??={};g.state.telegramProcessed[id]=Date.now();});}
 async handle(update){
  if(!Number.isSafeInteger(update?.update_id)||update.update_id<0)throw fail('Некорректное обновление.');const id=update.update_id;
  if(this.pending.has(id))return this.pending.get(id);const work=(async()=>{if(await this.processed(id))return;await this.process(update);await this.remember(id);})();this.pending.set(id,work);try{await work;}finally{this.pending.delete(id);}
 }
 async message(user,text,token){
  const reply_markup=token?{inline_keyboard:[[{text:'Подписаться на канал',url:'https://t.me/'+telegramReward.channel}],[{text:'Проверить подписку',callback_data:'check:'+token}],[{text:'Вернуться в игру',url:this.config.origin+'/?telegram=reward'}]]}:undefined;
  return this.api('sendMessage',{chat_id:Number(user.id),text,...(reply_markup?{reply_markup}:{})});
 }
 async process(update){
  const m=update.message,c=update.callback_query;
  if(m&&m.chat?.type==='private'&&m.chat.id===m.from?.id){
   const match=typeof m.text==='string'&&/^\/start(?:@\w+)?(?: (g_[A-Za-z0-9_-]{32}))?$/.exec(m.text.trim());if(!match)return;
   if(!match[1]){await this.message(m.from,'Открой подарок через баннер в меню PvP World Online. Так мы поймём, какому персонажу его выдать.');return;}
   const token=match[1];try{await this.runtime.run(g=>startTelegramLink(g,tokenHash(token),m.from),{reason:'telegram.link.started'});}catch(e){await this.message(m.from,e.message);return;}
   await this.message(m.from,'Привет! Подпишись на канал и нажми «Проверить подписку». Затем вернись в игру: подтверди свой Telegram и забери «Тень Империи» и 3 дня Премиума.\n\nСохраним твой Telegram ID, имя, ник, язык и результат проверки для привязки и одноразового подарка. Подробнее: '+this.config.origin+'/legal/telegram-rewards.html',token);return;
  }
  if(c&&c.message?.chat?.type==='private'&&c.message.chat.id===c.from?.id&&typeof c.data==='string'&&/^check:g_[A-Za-z0-9_-]{32}$/.test(c.data)){
   const token=c.data.slice(6),hash=tokenHash(token);let text;
   try{
    const s=this.runtime.game.state.telegram,t=s?.challenges[hash],link=t&&s.links[t.gameAccountId];if(!t||t.telegramUserId!==String(c.from.id)||link?.challengeHash!==hash||t.expiresAt<=Date.now()||t.usedAt||!telegramAvailable(this.runtime.game,this.runtime.game.state.players[t.gameAccountId]))throw fail('Ссылка истекла. Открой подарок заново в игре.');
    const member=await this.membership(c.from.id);let verified;await this.runtime.run(g=>{verified=verifyTelegramLink(g,hash,c.from,member);},{reason:'telegram.membership.checked'});text=verified?'Подписка подтверждена! Вернись в игру и нажми «Получить подарок».':'Подписка пока не найдена. Подпишись на канал и попробуй ещё раз.';
   }catch(e){text=e.status===503?'Проверка временно недоступна. Попробуй ещё раз.':e.message;}
   await this.api('answerCallbackQuery',{callback_query_id:c.id,text,show_alert:true});return;
  }
  const event=update.chat_member;if(event){const chat=event.chat,expected=this.config.channel,ours=expected.startsWith('@')?chat?.username?.toLowerCase()===expected.slice(1).toLowerCase():String(chat?.id)===expected;if(!ours)return;const member=event.new_chat_member,user=member?.user;if(!user||!Number.isSafeInteger(user.id))return;
   const link=Object.values(this.runtime.game.state.telegram?.links||{}).find(l=>l.telegramUserId===String(user.id));if(!link||!telegramAvailable(this.runtime.game,this.runtime.game.state.players[link.gameAccountId]))return;
   const {telegramMember}=await import('../assets/telegram-reward-rules.js');await this.runtime.run(g=>{const current=telegramState(g).links[link.gameAccountId];if(!current||current.telegramUserId!==String(user.id))return;current.membershipVerified=telegramMember(member);current.membershipStatus=member.status;current.lastCheckedAt=Date.now();current.profile=telegramProfile(user);if(current.membershipVerified)current.verifiedAt=Date.now();},{reason:'telegram.membership.changed'});
  }
 }
}
