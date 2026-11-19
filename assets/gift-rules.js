import {shopProducts} from '../economy-rules.js';
export const wishlistLimit=3;
export const giftProduct=id=>shopProducts.find(p=>p.id===id&&(['premium','boost','supplies'].includes(p.kind)||['vehicle-jet','vehicle-gt9rs'].includes(p.id))&&!p.once&&!p.disabled&&p.available!==false)||null;
export const giftDescription=p=>p.kind==='premium'?'Все преимущества Премиума · '+p.days+' дней':p.kind==='vehicle'?'Навсегда в гараже · доступен сразу, без ограничения уровня':p.kind==='vehicle'?'Навсегда в гараже · доступен сразу, без ограничения уровня':p.kind==='boost'?'Ускорение захвата и больше находок · 24 часа':p.count+' улучшений '+({common:'обычного',uncommon:'необычного',rare:'редкого',epic:'эпического'}[p.rarity]||'подходящего')+' снаряжения';
export const activeWishes=p=>(p?.commerce?.wishes||[]).slice(0,wishlistLimit);
export const giftUnread=p=>(p?.commerce?.gifts||[]).filter(g=>!g.readAt);
