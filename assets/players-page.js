import {levelNumber} from './player-level.js';
import {guidanceReady,guidanceOpened} from './guidance-flow.js';
import {playerName} from './player-name.js';
import {fadeNotification} from './notification-lifetime.js';
import {avatarMarkup} from './avatar.js';
import {esc} from '../gear-display.js';
let tab='online',search='';
const playersKey=s=>JSON.stringify([s.me.friends,s.me.friendRequests,s.players.map(p=>[p.id,p.name,p.online,p.level,p.captured,p.public?.nameEffect,p.public?.nameColor])]);
export function updatePlayers(root,state,draw){const el=root.querySelector('.players-directory');if(el&&el.dataset.key!==playersKey(state)&&!document.activeElement?.matches('[data-players-search]'))draw();}
const number=n=>Math.floor(n||0).toLocaleString('ru-RU');
export function playersPage(state){
 const me=state.me,online=state.players.filter(p=>p.online),requests=me.friendRequests||[],friends=me.friends||[],ids=tab==='friends'?friends:requests;
 const rows=(tab==='online'?online:state.players.filter(p=>ids.includes(p.id))).filter(p=>p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a,b)=>Number(b.id===me.id)-Number(a.id===me.id)||Number(b.online)-Number(a.online)||b.level-a.level||a.name.localeCompare(b.name));
 return `<section class="leaderboard players-directory" data-players-view="${tab}"><div class="leaderboard-title"><small>ЛЮДИ ТВОЕГО МИРА</small><h2>Всегда есть с кем играть</h2><p>Знакомься, собирай команду и находи союзников.</p></div><nav class="leaderboard-tabs" aria-label="Игроки">${[['online','Онлайн',online.length],['friends','Друзья',friends.length],['requests','Запросы',requests.length]].map(([id,name,n])=>`<button data-players-tab="${id}" aria-pressed="${tab===id}">${name}<span>${number(n)}</span></button>`).join('')}</nav><label class="players-search"><span class="g-sr-only">Найти игрока</span><input type="search" data-players-search placeholder="Найти по имени" value="${esc(search)}"></label><div class="leaderboard-standing"><span>${tab==='online'?'Сейчас в игре':tab==='friends'?'Твои друзья':'Входящие запросы'}</span><b>${number(rows.length)}</b></div><div class="leaderboard-list">${rows.map(q=>`<article class="leaderboard-row ${q.id===me.id?'is-self':''}"><button class="players-identity" data-player-profile="${esc(q.id)}"><span class="leaderboard-avatar">${avatarMarkup(q)}</span><span class="leaderboard-name"><b>${playerName(q)}${q.id===me.id?' · Ты':''}</b><small class="players-status"><i aria-hidden="true" class="players-presence ${q.online?'is-online':''}"></i><span>${q.online?'В сети':'Не в сети'} · Уровень ${levelNumber(q.level)}${q.ai?' · AI':''}</span></small></span></button>${tab==='requests'?`<div class="players-request-actions"><button data-friend-answer="${esc(q.id)}" data-accept="true">Принять</button><button data-friend-answer="${esc(q.id)}" data-accept="false">Отклонить</button></div>`:`<span class="leaderboard-value"><b>${number(q.captured)}</b><small>домов</small></span>`}</article>`).join('')||`<div class="leaderboard-empty"><b>${search?'Никого не нашли':tab==='friends'?'Здесь будут твои союзники':tab==='requests'?'Новых запросов нет':'Пока тихо'}</b><p>${tab==='friends'?'Открой профиль игрока и отправь запрос в друзья.':'Попробуй заглянуть позже.'}</p></div>`}</div></section>`;
}
export function bindPlayers(root,{action,draw,openProfile,state}){
 const page=root.querySelector('.players-directory');if(!page)return;page.dataset.key=playersKey(state);
 root.querySelectorAll('[data-players-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.playersTab;search='';draw();});
 root.querySelector('[data-players-search]').oninput=e=>{search=e.target.value;const at=e.target.selectionStart;draw();const input=root.querySelector('[data-players-search]');input.focus({preventScroll:true});try{input.setSelectionRange(at,at);}catch{}};
 root.querySelectorAll('[data-player-profile]').forEach(b=>b.onclick=()=>openProfile(b.dataset.playerProfile));
 root.querySelectorAll('[data-friend-answer]').forEach(b=>b.onclick=async()=>{b.disabled=true;await action({type:'friendRespond',id:b.dataset.friendAnswer,accept:b.dataset.accept==='true'});draw();});
}
const seen=new Set();
export function updateFriendNotices(state,{action,openProfile}){
 const pending=state.me.friendNotices?.find(n=>!n.read&&!seen.has(n.id));if(!pending||!guidanceReady(state)||document.querySelector('#friend-alert'))return;
 const q=state.players.find(p=>p.id===pending.from);if(!q)return;seen.add(pending.id);
 const el=document.createElement('aside');el.id='friend-alert';el.setAttribute('role','status');
 el.innerHTML=`<button class="friend-alert-close" aria-label="Закрыть">×</button><small>${pending.type==='request'?'ЗАПРОС В ДРУЗЬЯ':'НОВЫЙ ДРУГ'}</small><b>${playerName(q)}</b><p>${pending.type==='request'?'Хочет добавить тебя в друзья.':'Принял твой запрос в друзья.'}</p><button data-profile>Открыть профиль</button>`;
 const close=()=>{el.remove();action({type:'friendNoticeRead',id:q.id,notice:pending.id});};
 el.querySelector('.friend-alert-close').onclick=close;el.querySelector('[data-profile]').onclick=()=>{close();openProfile(q.id);};document.body.append(el);guidanceOpened();fadeNotification(el,{onDismiss:close});
}
