import {gearStatDefinitions,rarityOf,statValue} from '../gear-rules.js';
import {esc,itemTitle,fmt,equipTarget,equipped} from '../gear-display.js';
import {gearIllustration} from '../gear-art.js';
let dispose=()=>{};
export function disposeGearHover(){dispose();dispose=()=>{};}
export function gearHoverMarkup(p,item){
 const rarity=rarityOf(item),other=p.gear?.find(i=>i.uid===p.gearEquipped?.[equipTarget(p,item)]),compare=other&&other.uid!==item.uid;
 const ids=[...new Set([...item.stats.map(s=>s.id),...(compare?other.stats.map(s=>s.id):[])])];
 return `<div class="gear-hover-heading" style="--quality:${rarity.color}">${gearIllustration(item.category,item.rarity)}<div><small style="color:${rarity.color}">${rarity.name}${equipped(p,item.uid)?' · Надето':''}</small><b>${esc(itemTitle(item))}${item.upgrade?' +'+item.upgrade:''}</b></div></div><div class="gear-hover-stats">${ids.map(id=>{const s=item.stats.find(s=>s.id===id),old=compare&&other.stats.find(s=>s.id===id),v=s?statValue(item,s):0,delta=compare?v-(old?statValue(other,old):0):0;return `<div><span>${esc(gearStatDefinitions[id][0])}</span><b>${fmt(v)}${gearStatDefinitions[id][1]}${compare&&Math.abs(delta)>.001?` <em class="${delta>0?'better':'worse'}">${delta>0?'+':''}${fmt(delta)}</em>`:''}</b></div>`}).join('')}</div><small class="gear-hover-foot">${compare?'Изменения относительно надетого предмета · ':''}Нажми, чтобы открыть предмет</small>`;
}
export function bindGearHover(root,p){
 disposeGearHover();if(!root.querySelector('.g-inventory-heading,.g-equipment-layout')||!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
 const tip=document.createElement('aside');tip.className='gear-hover-preview';tip.id='gear-hover-preview';tip.role='tooltip';tip.hidden=true;document.body.append(tip);let active;
 const hide=()=>{active?.removeAttribute('aria-describedby');active=null;tip.hidden=true;};
 const position=(x,y)=>{const r=tip.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(innerWidth-r.width-8,x+18))+'px';tip.style.top=Math.max(8,Math.min(innerHeight-r.height-8,y+14))+'px';};
 const show=e=>{const b=e.target.closest('[data-gear="select"]');if(!b||!root.contains(b)||document.querySelector('dialog[open]'))return hide();const item=p.gear?.find(i=>i.uid===b.dataset.uid);if(!item)return hide();if(active!==b){hide();active=b;tip.innerHTML=gearHoverMarkup(p,item);tip.hidden=false;b.setAttribute('aria-describedby',tip.id);}const r=b.getBoundingClientRect();position(e.clientX??r.right,e.clientY??r.top);};
 const out=e=>{if(!active?.contains(e.relatedTarget))hide();},key=e=>{if(e.key==='Escape')hide();};
 root.addEventListener('pointermove',show);root.addEventListener('pointerout',out);root.addEventListener('focusin',show);root.addEventListener('focusout',hide);root.addEventListener('pointerdown',hide);document.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);window.addEventListener('blur',hide);document.addEventListener('keydown',key);
 dispose=()=>{hide();tip.remove();root.removeEventListener('pointermove',show);root.removeEventListener('pointerout',out);root.removeEventListener('focusin',show);root.removeEventListener('focusout',hide);root.removeEventListener('pointerdown',hide);document.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide);window.removeEventListener('blur',hide);document.removeEventListener('keydown',key);};
}
