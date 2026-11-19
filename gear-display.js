import {gearCategories,gearStatDefinitions,rarityOf,gearSlots,slotCategory} from './gear-rules.js';
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const money=n=>'$'+Math.ceil(Number(n)||0).toLocaleString('ru-RU');
export const fmt=n=>Number(Number(n).toFixed(2)).toLocaleString('ru-RU');
export const category=id=>gearCategories.find(c=>c.id===id);
const names={weapon:'Тактический пистолет',armor:'Бронежилет',gloves:'Тактические перчатки',ring:'Кольцо',helmet:'Защитный шлем',boots:'Полевые ботинки',backpack:'Полевой рюкзак',chain:'Армейский жетон',watch:'Наручные часы',gadget:'Полевой сканер'};
export const itemTitle=i=>i.category==='weapon'?({common:'Тактический пистолет',uncommon:'Пистолет-пулемёт',rare:'Штурмовая винтовка',epic:'Ручной пулемёт'}[i.rarity]||'Оружие'):names[i.category];
export const shortNames={weapon:'Оружие',armor:'Броня',gloves:'Перчатки',helmet:'Шлем',boots:'Ботинки',backpack:'Рюкзак',chain:'Жетон',watch:'Часы',ring1:'Кольцо I',ring2:'Кольцо II',gadget:'Гаджет'};
export const value=(id,n)=>`+${fmt(n)}${gearStatDefinitions[id][1]}`;
export const quality=i=>`<span class="g-rarity" style="--quality:${rarityOf(i).color}"><i></i>${rarityOf(i).name}</span>`;
export const equipped=(p,uid)=>Object.values(p.gearEquipped||{}).includes(uid);
export const button=(label,act,id='',disabled=false,cls='',extra='')=>`<button type="button" class="g-button ${cls}" data-gear="${act}" data-uid="${esc(id)}" ${disabled?'disabled':''} ${extra}>${label}</button>`;

export function equipTarget(p,item,preferred){
 const slots=gearSlots.filter(s=>slotCategory(s)===item.category);
 return slots.includes(preferred)?preferred:slots.find(s=>p.gearEquipped?.[s]===item.uid)||slots.find(s=>!p.gearEquipped?.[s])||slots[0];
}
