import {bindGiftControls} from './assets/gift-ui.js';
import {plantationCombatSite} from './assets/combat-availability.js';
import {characterLevel} from './xp-rules.js';
import {transferQuote,maxTransfer,transferMoney,transferUnlockLevel} from './assets/money-transfer.js';
import {playerProfileView} from './assets/player-profile-view.js';
export function openPublicProfile(id,ctx){
 const previous=document.querySelector('.public-profile');if(previous?.open)previous.close();previous?.remove();
 const modal=document.createElement('dialog');modal.className='public-profile player-profile';document.body.append(modal);document.body.classList.add('player-profile-open');
 let section='',reason='',transferId='';
 function draw(){
 const state=ctx.getState(),q=state.players.find(p=>p.id===id);if(!q){modal.close();return;}
 const me=state.me,self=id===me.id;modal.style.setProperty('--profile-accent',q.color);modal.setAttribute('aria-label','Профиль игрока '+q.name);modal.innerHTML=playerProfileView(state,q,section,reason);bindGiftControls(modal,{getState:ctx.getState,action:ctx.action,refresh:draw,toast:ctx.toast,openShop:()=>{modal.close();ctx.openShop?.();}});
 modal.querySelectorAll('[data-reason]').forEach(b=>b.onclick=()=>{reason=b.dataset.reason;modal.querySelectorAll('[data-reason]').forEach(x=>x.classList.toggle('selected',x===b));});
 const amount=modal.querySelector('#publicAmount'),slider=modal.querySelector('#publicSlider');
 const refreshQuote=()=>{if(!amount)return;transferId='';let quote;try{quote=transferQuote(Number(amount.value));}catch{}const available=quote&&quote.total<=me.cash&&characterLevel(me)>=transferUnlockLevel;modal.querySelector('[data-public="send"]').disabled=!available;modal.querySelector('.transfer-quote').innerHTML=quote?`<div><span>Получателю</span><b>${transferMoney(quote.amount)}</b></div><div><span>Комиссия ${quote.fee?'7%':'0%'}</span><b>${transferMoney(quote.fee)}</b></div><div><span>Всего спишется</span><b>${transferMoney(quote.total)}</b></div><small>${available?'В кармане '+transferMoney(me.cash):'Недостаточно денег с учётом комиссии'}</small>`:'<small>Введите целую сумму от $1</small>';slider.value=amount.value;};
 const setAmount=n=>{if(!amount)return;amount.value=Math.max(1,Math.min(maxTransfer(me.cash),Math.floor(n)||1));refreshQuote();};
 if(amount){amount.oninput=refreshQuote;slider.oninput=()=>setAmount(slider.value);refreshQuote();}
 modal.querySelectorAll('[data-public]').forEach(b=>b.onclick=async()=>{
 switch(b.dataset.public){
 case 'close':modal.close();break;
 case 'locate':b.disabled=true;if(ctx.locate){if(await ctx.locate(id))modal.close();else b.disabled=false;}else{ctx.onCamera();ctx.map.flyTo({center:q.pos,zoom:17.7});modal.close();}break;
 case 'chat':modal.close();ctx.openChat?.(id);break;
 case 'trade':modal.close();ctx.openGear?.('trade');break;
 case 'fight':b.disabled=true;if(await ctx.action({type:'gearFight',id})){ctx.toast(q.ai||plantationCombatSite(q)?'Бой начнётся через 3 секунды.':'Вызов отправлен. Ждём согласия соперника.');modal.close();ctx.openGear?.('combat');}else b.disabled=false;break;
 case 'money':if(characterLevel(me)<transferUnlockLevel)return ctx.toast('Переводы открываются на уровне 20');if(self)return ctx.toast('Нельзя передать деньги себе');section=section==='money'?'':'money';draw();requestAnimationFrame(()=>modal.querySelector('.transfer-form')?.scrollIntoView({block:'start',behavior:'smooth'}));break;
 case 'report':section=section==='report'?'':'report';draw();requestAnimationFrame(()=>modal.querySelector('.player-report')?.scrollIntoView({block:'start',behavior:'smooth'}));break;
 case 'half':setAmount(+amount.value/2);break;
 case 'double':setAmount(+amount.value*2);break;
 case 'max':setAmount(maxTransfer(me.cash));break;
 case 'send':b.disabled=true;transferId ||= crypto.randomUUID();if(await ctx.action({type:'giveMoney',id,amount:+amount.value,requestId:transferId})){section='';ctx.toast('Деньги переданы');draw();}else b.disabled=false;break;
 case 'acceptFriend':case 'rejectFriend':await ctx.action({type:'friendRespond',id,accept:b.dataset.public==='acceptFriend'});draw();break;
 case 'friend':case 'block':await ctx.action({type:b.dataset.public==='friend'?'friendPlayer':'blockPlayer',id});draw();break;
 case 'submitReport':if(!reason)return ctx.toast('Выберите причину');if(await ctx.action({type:'reportPlayer',id,reason,comment:modal.querySelector('#publicReport').value})){section='';ctx.toast('Жалоба отправлена администрации');draw();}break;
 }
 });
 }
 modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();}});
 let signature='';const refresh=setInterval(()=>{if(!modal.open)return;const current=ctx.getState(),target=current.players.find(p=>p.id===id),me=current.me,key=JSON.stringify([me.friends,me.friendOutgoing,me.friendRequests,target?.public?.wishlist,target?.name,target?.online,target?.public?.nameColor,target?.public?.lastOnlineAt]);if(signature&&key!==signature&&!section&&!document.querySelector('.gift-confirm[open]'))draw();signature=key;},500);modal.addEventListener('close',()=>{clearInterval(refresh);modal.remove();if(!document.querySelector('dialog.player-profile[open]'))document.body.classList.remove('player-profile-open');});draw();modal.showModal();
}

