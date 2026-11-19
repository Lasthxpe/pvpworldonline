import {nameColors,nicknameColor,playerName} from './player-name.js';
export function openNicknameEditor(player,{action,draw}){
 if(document.querySelector('#nickname-editor'))return;
 const previous=document.activeElement,dialog=document.createElement('dialog');dialog.id='nickname-editor';dialog.className='profile-popup nickname-editor';
 dialog.setAttribute('aria-labelledby','nickname-title');
 let color=nicknameColor(player);
 dialog.innerHTML='<form><div class="nickname-head"><h2 id="nickname-title">Изменить никнейм</h2><button type="button" data-nickname-close aria-label="Закрыть">×</button></div><div class="nickname-fields"><input name="nickname" aria-label="Новый никнейм" autocomplete="nickname" minlength="2" maxlength="24" required><button class="nickname-save ui-button-primary" type="submit">Сохранить</button></div><div class="nickname-preview"></div><div class="nickname-colors" role="group" aria-label="Цвет никнейма"><small>Цвет никнейма</small>'+nameColors.map(c=>'<button type="button" data-nickname-choice="'+c.color+'" title="'+c.label+'" aria-label="'+c.label+'" aria-pressed="'+(c.color===color)+'" style="--swatch:'+(c.color||'#edf5f8')+'"><span></span></button>').join('')+'</div><label class="nickname-custom-color">Свой цвет<input type="color" data-nickname-custom aria-label="Любой цвет никнейма" value="'+(color||'#edf5f8')+'"></label><p class="nickname-error" role="status" aria-live="polite"></p></form>';
 const form=dialog.querySelector('form'),input=form.elements.nickname,error=dialog.querySelector('.nickname-error'),submit=form.querySelector('[type=submit]');input.value=player.name;const preview=()=>dialog.querySelector('.nickname-preview').innerHTML=playerName({...player,public:undefined,name:input.value||player.name,nameColor:color});preview();
 dialog.querySelectorAll('[data-nickname-choice]').forEach(button=>button.onclick=()=>{color=button.dataset.nicknameChoice;dialog.querySelector('[data-nickname-custom]').value=color||'#edf5f8';dialog.querySelectorAll('[data-nickname-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));preview();});
 dialog.querySelector('[data-nickname-custom]').oninput=e=>{color=e.target.value;dialog.querySelectorAll('[data-nickname-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.nicknameChoice===color)));preview();};
 const dismiss=()=>{dialog.close();dialog.remove();previous?.isConnected&&previous.focus();};
 dialog.querySelectorAll('[data-nickname-close]').forEach(b=>b.onclick=dismiss);
 dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
 dialog.addEventListener('click',e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dismiss();});
 input.addEventListener('input',()=>{input.setCustomValidity('');error.textContent='';preview();});
 form.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;const name=input.value.trim();
  if(name.length<2||name.length>24||/[<>\p{Cc}]/u.test(name)){input.setCustomValidity('Введи от 2 до 24 символов без служебных знаков.');input.reportValidity();return;}
  if(name===player.name&&color===nicknameColor(player)){dismiss();return;}
  submit.disabled=true;submit.textContent='Сохраняем…';error.textContent='';
  try{if(await action({type:'profile',name,nameColor:color})){dismiss();draw();}else error.textContent=action.lastError||'Не удалось изменить никнейм. Проверь имя и попробуй снова.';}
  catch(e){error.textContent=e.message||'Не удалось сохранить. Попробуй снова.';}
  finally{submit.disabled=false;submit.textContent='Сохранить';}
 };
 document.body.append(dialog);dialog.showModal();input.focus();input.select();
}
