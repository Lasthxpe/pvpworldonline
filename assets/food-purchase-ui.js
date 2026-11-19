import {maxCrewEnergy} from '../gear-rules.js';
import {burgerPurchase} from './food-purchase-rules.js';
export function updateFoodPurchase(root,state){
 const section=root.querySelector('[data-food-service]');if(!section)return;
 const p=state.me,cap=maxCrewEnergy(p),counter=section.querySelector('[data-food-energy]');
 if(counter)counter.textContent=`${Math.floor(p.energy)}/${Math.ceil(cap)}`;
 for(const buy of section.querySelectorAll('[data-action="burger"]'))if(!buy.dataset.pending){const purchase=burgerPurchase(p,Number(buy.dataset.foodCount||1));buy.disabled=section.dataset.foodInRange!=='true'||p.cash<purchase.cost||p.energy>=cap;if(buy.dataset.foodCount)buy.textContent=purchase.count?'Купить ×'+purchase.count+' · $'+purchase.cost.toLocaleString('ru-RU'):'Энергия полная';}
}
