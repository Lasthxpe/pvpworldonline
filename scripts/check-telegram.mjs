import {telegramConfig,TelegramBot} from '../backend/telegram-bot.js';
// Run inside the game container. Never print tokens, secret headers or full URLs from errors.
try{
 const config=telegramConfig();if(!config.enabled)throw Error('Добавь TELEGRAM_BOT_TOKEN и TELEGRAM_WEBHOOK_SECRET в deploy/.env.');
 const bot=new TelegramBot(null,{config});const me=await bot.api('getMe',{});
 if(me.username?.toLowerCase()!==config.username.toLowerCase())throw Error('Токен принадлежит другому боту. Проверь TELEGRAM_BOT_USERNAME.');
 const membership=await bot.membership(me.id);if(!['administrator','creator'].includes(membership.status))throw Error('Добавь бота администратором канала '+config.channel+'.');
 let webhook=await bot.api('getWebhookInfo',{});
 console.log('Бот @'+me.username+': токен работает, доступ администратора подтверждён.');
 if(process.argv.includes('--install-webhook')){
  if(webhook.url&&webhook.url!==config.webhook&&!process.argv.includes('--replace-webhook'))throw Error('У бота уже другой webhook. Для осознанной замены добавь --replace-webhook.');
  await bot.api('setWebhook',{url:config.webhook,secret_token:config.secret,allowed_updates:['message','callback_query','chat_member','my_chat_member'],drop_pending_updates:false});
  webhook=await bot.api('getWebhookInfo',{});console.log('Webhook установлен: '+config.webhook);
 }
 console.log('Webhook игры: '+(webhook.url===config.webhook?'подключён':'ещё не установлен')+'. Ожидает обновлений: '+(webhook.pending_update_count||0)+'.');
 if(webhook.last_error_date)console.log('Telegram сообщил об ошибке доставки. Проверь webhook в панели бота и повтори проверку.');
 console.log('Подарки не выдавались, игроки не изменялись.');
}catch(e){console.error(e.message);process.exitCode=1;}
