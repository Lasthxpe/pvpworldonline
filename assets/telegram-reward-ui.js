import {esc} from '../gear-display.js';
const portrait='/assets/skins/telegram-shadow-card-v1.webp';
export function installTelegramRewardUI({getState,request,refresh,action,toast}){
 let dialog=null,timer=null,busy=false,disposed=false,lastNotice='',noticePending=false,returnRequested=new URL(location.href).searchParams.get('telegram')==='reward';
 const storageKey=()=>`pvp-telegram-reward:${getState()?.me?.id||''}`;
 const read=()=>{try{return JSON.parse(localStorage.getItem(storageKey())||'null');}catch{return null;}};
 const save=value=>{try{value?localStorage.setItem(storageKey(),JSON.stringify(value)):localStorage.removeItem(storageKey());}catch{}};
 async function open(){
  if(dialog||!getState()?.me)return;
  const previous=document.activeElement;dialog=document.createElement('dialog');dialog.className='telegram-reward-dialog';dialog.setAttribute('aria-labelledby','tg-reward-title');
  dialog.innerHTML=`<button class="tg-close" type="button" aria-label="Закрыть"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 6 12 12M18 6 6 18"/></svg></button><div class="tg-reward-art"><img src="${portrait}" width="384" height="540" alt="Тень Империи — чёрный тактический костюм с голубыми деталями"><span>Только для подписчиков</span></div><div class="tg-reward-body"><p class="tg-eyebrow">Подарок сообщества</p><h2 id="tg-reward-title">Тень Империи</h2><p class="tg-reward-subtitle">Эксклюзивный скин + <strong>3 дня Премиума</strong></p><p class="tg-status" role="status" aria-live="polite">Проверяем подарок…</p><div class="tg-actions"></div><p class="tg-error" role="alert"></p></div>`;
  document.body.append(dialog);const close=()=>dialog?.close();dialog.querySelector('.tg-close').onclick=close;
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
  dialog.onclose=()=>{clearTimeout(timer);dialog.remove();dialog=null;busy=false;previous?.isConnected&&previous.focus();};dialog.showModal();await update();
 }
 const error=message=>{if(dialog)dialog.querySelector('.tg-error').textContent=message||'';};
 async function work(fn){if(busy)return;busy=true;error('');dialog?.querySelectorAll('button:not(.tg-close)').forEach(b=>b.disabled=true);try{await fn();}catch(e){error(e.message||'Не удалось проверить подписку. Попробуй ещё раз.');}finally{busy=false;if(dialog){delete dialog.dataset.state;await update(false);}}}
 async function update(poll=true){
  if(!dialog)return;clearTimeout(timer);
  let s;try{s=await request('/api/telegram/status');}catch(e){error(e.message);if(poll)timer=setTimeout(()=>update(),6000);return;}
  if(!dialog||busy)return;
  const status=dialog.querySelector('.tg-status'),actions=dialog.querySelector('.tg-actions'),saved=read(),valid=saved?.expiresAt>Date.now()&&s.pending;
  const signature=JSON.stringify([s.enabled,s.claimed,s.profile,s.membershipVerified,valid,saved?.token]);
  if(s.enabled&&!s.claimed)timer=setTimeout(()=>{if(!document.hidden)update();else timer=setTimeout(()=>update(),6000);},4000);
  if(dialog.dataset.state===signature)return;dialog.dataset.state=signature;
  if(s.claimed){save(null);status.textContent='Подарок получен. Скин навсегда твой, Премиум уже активирован.';actions.innerHTML=`<button class="tg-primary" data-equip>${getState().me.skin==='telegram-shadow'?'Уже надето':'Надеть скин'}</button><a class="tg-secondary" href="https://t.me/pvpworldonline" target="_blank" rel="noopener noreferrer">Наш Telegram</a>`;actions.querySelector('[data-equip]').onclick=()=>work(async()=>{if(await action({type:'skin',id:'telegram-shadow'})){dialog?.close();toast('Тень Империи надета');}else throw Error(action.lastError||'Не удалось надеть скин');});return;}
  if(!s.enabled){status.textContent='Проверка подписки скоро появится. Пока загляни в наш канал.';actions.innerHTML='<a class="tg-primary" href="https://t.me/pvpworldonline" target="_blank" rel="noopener noreferrer">Открыть Telegram</a>';return;}
  if(valid){
   status.textContent=s.profile?(s.membershipVerified?'Подписка подтверждена. Можно забрать подарок.':'Аккаунт связан. Подпишись на канал и проверь подписку в боте.'):'Открой бота по ссылке ниже. Он проверит подписку и свяжет Telegram с этим персонажем.';
   actions.innerHTML=`<a class="tg-primary" href="${esc(saved.url)}" target="_blank" rel="noopener noreferrer">${s.profile?'Открыть бота':'Продолжить в Telegram'}</a>${s.profile?'<button class="tg-primary" data-claim>Получить подарок</button>':''}<button class="tg-text" data-restart>Связать другой аккаунт</button>`;
   actions.querySelector('[data-claim]')?.addEventListener('click',()=>work(async()=>{await request('/api/telegram/claim',{token:saved.token,confirm:true});await refresh();toast('Подарок получен: Тень Империи и 3 дня Премиума');save(null);await request('/api/telegram/notice-seen',{});}));
   actions.querySelector('[data-restart]').onclick=()=>{save(null);update();};
  }else{
   status.textContent='Подпишись на наш канал и забери подарок один раз для своего персонажа.';
   actions.innerHTML='<label class="tg-consent"><input type="checkbox"><span>Привязать мой Telegram к персонажу для проверки подписки и выдачи подарка. <a href="/legal/telegram-rewards.html" target="_blank" rel="noopener">Какие данные сохраним</a></span></label><button class="tg-primary" data-start disabled>Связать Telegram</button><small class="tg-fine">Нельзя купить или получить повторно. Текущий Премиум продлится ещё на 3 дня.</small>';
   const consent=actions.querySelector('input'),start=actions.querySelector('[data-start]');consent.onchange=()=>start.disabled=!consent.checked;
   start.onclick=()=>work(async()=>{const value=await request('/api/telegram/start',{consent:true});if(value.url)save(value);});
  }
 }
 document.addEventListener('click',event=>{const banner=event.target.closest('.ux-telegram-banner');if(!banner)return;event.preventDefault();open();});
 window.addEventListener('pvp-telegram-reward',open);
 window.addEventListener('focus',()=>{if(dialog&&!busy)update();});
 return {open,update(state){if(disposed||!state?.me)return;if(returnRequested){returnRequested=false;const u=new URL(location.href);u.searchParams.delete('telegram');history.replaceState(history.state,'',u);open();}const notice=state.me.telegramRewardNotice;if(!notice?.seen&&notice?.id&&notice.id!==lastNotice&&!noticePending&&!document.querySelector('dialog[open],#tutorial-coach')&&!document.hidden){noticePending=true;setTimeout(async()=>{noticePending=false;if(document.hidden||document.querySelector('dialog[open],#tutorial-coach'))return;lastNotice=notice.id;toast('Подарок Telegram: Тень Империи и 3 дня Премиума');try{await request('/api/telegram/notice-seen',{});}catch{lastNotice='';}},3000);}},dispose(){disposed=true;clearTimeout(timer);dialog?.close();}};
}
