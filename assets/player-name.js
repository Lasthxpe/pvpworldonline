const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const nameColors=[{color:'',label:'Обычный'},{color:'#a4e8d1',label:'Мята'},{color:'#a8d5ff',label:'Небо'},{color:'#f3d18a',label:'Золото'},{color:'#f4b3ca',label:'Роза'},{color:'#ccbaff',label:'Лаванда'},{color:'#ffc49c',label:'Персик'}];
export const validNameColor=value=>typeof value==='string'&&(value===''||/^#[0-9a-f]{6}$/i.test(value));
export const nicknameColor=p=>{const color=p.public?.nameColor??p.nameColor;return validNameColor(color)?color:'';};
export const nameEffects=['none','glow','neon'];
export function premiumNameEffect(p,now=Date.now()){
 return (p.commerce?.premiumUntil||0)>now&&nameEffects.includes(p.commerce?.nameEffect)?p.commerce.nameEffect:'none';
}
export function playerName(p){
 const effect=p.public?.nameEffect??p.nameEffect??premiumNameEffect(p),safe=nameEffects.includes(effect)?effect:'none';
 return `<span class="player-name${safe==='none'?'':' name-'+safe}" data-user-content${nicknameColor(p)?` style="color:${nicknameColor(p)}"`:''}>${esc(p.name)}</span>`;
}
export function nameColorSettings(p){return `<div class="nickname-colors" role="group" aria-label="Цвет никнейма"><small>Цвет никнейма</small>${nameColors.map(c=>`<button type="button" data-nickname-color="${c.color}" title="${c.label}" aria-label="${c.label}" aria-pressed="${nicknameColor(p)===c.color}" style="--swatch:${c.color||'#edf5f8'}"><span></span></button>`).join('')}</div><div class="nickname-custom-row"><label class="nickname-custom-color">Свой цвет<input type="color" data-name-color-picker aria-label="Любой цвет никнейма" value="${nicknameColor(p)||'#edf5f8'}"></label><button type="button" data-name-color-save>Применить</button></div>`;}
export function nameEffectSettings(p,premium=(p.commerce?.premiumUntil||0)>Date.now()){
 const selected=premiumNameEffect(p);
 return `<section class="premium-name-settings"><div><h3>Стиль ника</h3><small>${premium?'Виден в чатах, рейтингах и профиле':'Свечение и неон доступны с Премиумом'}</small></div><p class="premium-name-preview">${playerName(p)}</p><div role="group" aria-label="Стиль ника">${[['none','Обычный'],['glow','Свечение'],['neon','Неон']].map(([id,label])=>`<button type="button" data-name-effect="${id}" aria-pressed="${selected===id}" ${!premium&&id!=='none'?'disabled':''}><span class="player-name ${id==='none'?'':'name-'+id}">${label}</span></button>`).join('')}</div>${nameColorSettings(p)}</section>`;
}
export function bindNameEffects(root,{action,draw}){
 const picker=root.querySelector('[data-name-color-picker]'),save=root.querySelector('[data-name-color-save]');
 if(picker)picker.oninput=()=>{const preview=root.querySelector('.premium-name-preview .player-name');if(preview)preview.style.color=picker.value;root.querySelectorAll('[data-nickname-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nicknameColor===picker.value)));};
 if(save)save.onclick=async()=>{if(save.disabled)return;save.disabled=true;try{await action({type:'profile',nameColor:picker.value});}finally{draw();}};
 root.querySelectorAll('[data-nickname-color]').forEach(button=>button.onclick=async()=>{root.querySelectorAll('[data-nickname-color]').forEach(b=>b.disabled=true);try{await action({type:'profile',nameColor:button.dataset.nicknameColor});}finally{draw();}});
 root.querySelectorAll('[data-name-effect]').forEach(button=>button.onclick=async()=>{root.querySelectorAll('[data-name-effect]').forEach(b=>b.disabled=true);await action({type:'economyNameEffect',effect:button.dataset.nameEffect});draw();});
}
