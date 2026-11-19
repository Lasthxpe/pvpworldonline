import {playerName} from './player-name.js';
import {avatarMarkup} from './avatar.js';
import {levelNumber} from './player-level.js';
import {giftProduct} from './gift-rules.js';
import {productArt} from './shop-curation.js';
import {diamondValue} from '../economy-rules.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayKey=at=>{const d=new Date(at);return [d.getFullYear(),d.getMonth(),d.getDate()].join('-');};
const replyIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5-6 6 6 6M3 11h10a7 7 0 0 1 7 7"/></svg>';
const sentIcon='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg>';
export function chatMessageMarkup(m,id,{joined=false,last=true}={}){
 const mine=m.sender===id,gift=m.gift&&giftProduct(m.gift.product),transfer=m.transfer&&Number.isSafeInteger(m.transfer.amount)&&m.transfer.amount>0,attachment=gift||transfer;
 const quote=m.reply?`<button type="button" class="chat-quote" data-user-content data-chat-jump="${esc(m.reply.id)}" aria-label="Перейти к сообщению ${esc(m.reply.name)}"><b>${esc(m.reply.name)}</b><span>${esc(m.reply.text)}</span></button>`:'';
 const body=gift?`<div class="chat-gift-card"><div class="chat-gift-art">${productArt(gift)}</div><div><small>ПОДАРОК</small><strong>${esc(m.gift.name)}</strong><span>${diamondValue(m.gift.price)} алм. · ${mine?'Отправлено':'Получено'}</span></div></div>`:transfer?`<div class="chat-money-card" aria-label="Перевод ${esc(m.text)}"><span class="chat-money-symbol" aria-hidden="true">$</span><small>ДЕНЕЖНЫЙ ПЕРЕВОД</small><strong>$${m.transfer.amount.toLocaleString('ru-RU')}</strong><span>${mine?'Отправлено':'Получено'}</span></div>`:`<p class="chat-text" data-user-content>${esc(m.text)}<span class="chat-meta-space" aria-hidden="true"></span></p>`;
 return `<article class="chat-message${mine?' is-mine':''}${joined?' is-joined':''}${last?' is-group-end':''}${attachment?' has-attachment':''}" data-chat-message="${esc(m.id)}"><div class="chat-message-head"><button type="button" class="chat-sender" data-chat-profile="${esc(m.sender)}">${avatarMarkup(m)}<span>${playerName(m)}</span><span class="chat-player-level">${levelNumber(m.level)}</span></button><button type="button" class="chat-reply-action" data-chat-reply="${esc(m.id)}" aria-label="Ответить ${esc(m.name)}" title="Ответить">${replyIcon}</button></div>${quote}<div class="chat-message-body">${body}<span class="chat-message-meta"><time datetime="${new Date(m.at).toISOString()}">${new Date(m.at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</time>${mine?`<span class="chat-sent" aria-label="Отправлено" title="Отправлено">${sentIcon}</span>`:''}</span></div></article>`;
}
export function chatDateLabel(at,now=Date.now()){
 const yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);
 return dayKey(at)===dayKey(now)?'Сегодня':dayKey(at)===dayKey(yesterday)?'Вчера':new Date(at).toLocaleDateString('ru-RU',{day:'numeric',month:'long',...(new Date(at).getFullYear()!==new Date(now).getFullYear()?{year:'numeric'}:{})});
}
export function chatMessagesMarkup(rows,id,now=Date.now()){
 const consecutive=(a,b)=>!!a&&!!b&&a.sender===b.sender&&dayKey(a.at)===dayKey(b.at)&&b.at-a.at>=0&&b.at-a.at<300000;
 return rows.map((m,i)=>`${!i||dayKey(rows[i-1].at)!==dayKey(m.at)?`<div class="chat-date-divider" role="separator" aria-label="${chatDateLabel(m.at,now)}"><span>${chatDateLabel(m.at,now)}</span></div>`:''}${chatMessageMarkup(m,id,{joined:consecutive(rows[i-1],m),last:!consecutive(m,rows[i+1])})}`).join('');
}
