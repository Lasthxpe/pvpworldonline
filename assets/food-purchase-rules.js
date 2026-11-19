import {burgerPrice,burgerEnergy,maxCrewEnergy,gearStats} from '../gear-rules.js';
export const foodBusinessPrice=25000;
export function burgerPurchase(p,requested=1){
 if(!Number.isInteger(requested)||![1,10].includes(requested))throw Error('Выбери 1 или 10 бургеров');
 const perBurger=burgerEnergy*(1+(gearStats(p).food||0)/100),needed=Math.max(0,Math.ceil((maxCrewEnergy(p)-p.energy)/perBurger)),count=Math.min(requested,needed);
 return {count,cost:count*burgerPrice,energy:count*perBurger};
}

