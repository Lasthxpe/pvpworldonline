import {shopProductReason,commercialPlacement,presentationVariant,purchaseAttribution,premiumNotice} from './assets/commerce-rules.js';
import {nameEffects} from './assets/player-name.js';
import {firstDepositStatus} from './assets/first-deposit-rules.js';
import {syncAutoCapture,stopAutoCapture} from './auto-capture.js';
import {createHash} from 'node:crypto';
import {shopProducts,paidBonuses} from './economy-rules.js';
import {gearStats} from './gear-rules.js';
import {crewCap,level} from './catalog.js';
export function migrateEconomy(p){p.commerce??={};const e=p.commerce;e.balanceCents??=0;e.bonusCents??=0;e.orders??=[];e.supplies??={};e.crewReserve??=0;if(e.autoCollect!==undefined){e.retiredAutoCollect=!!e.autoCollect;delete e.autoCollect;}if(e.trainingBooks!==undefined){e.retiredTrainingBooks=e.trainingBooks;delete e.trainingBooks;}return e;}
export function deployAvailableCrew(p){const reserve=p.commerce?.crewReserve||0;if(reserve<=0)return 0;const n=Math.max(0,Math.min(reserve,100-p.crew,crewCap(p)-(gearStats(p).crew||0)-p.crew));if(n){p.crew+=n;p.commerce.crewReserve-=n;}return n;}
export function shopStatus(g,p,now=Date.now()){const e=migrateEconomy(p);return {presentation:presentationVariant(p.id,g.commerceExperiment),firstDeposit:firstDepositStatus(p,Object.values(g.state?.paymentOrders||{})),testMode:!!g.economyTestMode,testCreditAvailable:!(e.credits||[]).some(x=>x.id==='test-'+new Date(now).toISOString().slice(0,10)),balanceCents:e.balanceCents,bonusCents:e.bonusCents,purchasedCents:e.balanceCents-e.bonusCents,withdrawableCents:0,withdrawalAllowed:false,premiumUntil:e.premiumUntil||0,boostUntil:e.boostUntil||0,bonuses:paidBonuses(p,now),crewReserve:e.crewReserve,supplies:e.supplies,autoCapture:syncAutoCapture(p,now),orders:e.orders.slice(-50).reverse()};}
// Trusted-server settlement only. Never expose this function as a generic client action.
export function creditDiamonds(p,cents,receiptId,{source='payment',nonWithdrawable=false,retainReceipt=true}={}){const e=migrateEconomy(p);if(!Number.isSafeInteger(cents)||cents<=0||cents>10000000||typeof receiptId!=='string'||!receiptId)throw Error('Неверное пополнение');e.credits??=[];const old=e.credits.find(x=>x.id===receiptId);if(old){if(old.cents!==cents)throw Error('Квитанция уже использована');return;}e.balanceCents+=cents;if(nonWithdrawable)e.bonusCents+=cents;if(retainReceipt)e.credits.push({id:receiptId,cents,source,nonWithdrawable,bonusCredit:nonWithdrawable,withdrawalAllowed:false,at:Date.now()});}
export function spendDiamonds(p,cents){const e=migrateEconomy(p);if(!Number.isSafeInteger(cents)||cents<0||e.balanceCents<cents)throw Error('Недостаточно алмазов');const bonusUsedCents=Math.min(e.bonusCents,cents);e.bonusCents-=bonusUsedCents;e.balanceCents-=cents;return {bonusUsedCents,paidUsedCents:cents-bonusUsedCents};}
export function economyCommand(g,p,a){
 if(!a.type?.startsWith('economy'))return false;const e=migrateEconomy(p),now=Date.now();
 if(a.type==='economyDismissNotice'){const notice=premiumNotice(p,now);if(notice&&notice.stage===a.stage&&notice.until===a.until){e.commercialNotices=[...(e.commercialNotices||[]),a.stage+':'+a.until].slice(-8);}return true;}
 if(a.type==='economyNameEffect'){if(!nameEffects.includes(a.effect))throw Error('Выбери доступный стиль ника');if(a.effect!=='none'&&!paidBonuses(p).premium)throw Error('Стиль ника доступен с Премиумом');e.nameEffect=a.effect;return true;}
 if(a.type==='economyTestCredit'){if(!g.economyTestMode)throw Error('Тестовое пополнение отключено');const day=new Date(now).toISOString().slice(0,10);creditDiamonds(p,20000,'test-'+day);return true;}
 if(['economySweep','economyAutoCollect'].includes(a.type))throw Error('Автосбор заменён автоматическим захватом');
 if(a.type==='economyAutoCapture'){if(typeof a.enabled!=='boolean')throw Error('Неверное значение');if(a.enabled&&!paidBonuses(p).premium)throw Error('Нужен Премиум');const auto=syncAutoCapture(p,now);if(!auto)throw Error('Нужен Премиум');if(a.enabled&&auto.seconds<1)throw Error('Время закончилось. Ещё 1 час — после следующего начисления');if(a.enabled&&(p.activeFight||p.territoryFight))throw Error('Дождись завершения боя');if(!a.enabled)stopAutoCapture(g,p);else{g.beginMotion(p,[]);if(!auto.endsAt){auto.endsAt=now+auto.seconds*1000;auto.creditedAt=now;auto.nextFillAt=now+86400000;}auto.enabled=true;auto.driving=false;auto.target=null;auto.nextPlanAt=0;auto.status='Ищем свободный дом';}return true;}
 if(a.type==='economyDeployCrew'){const n=Math.max(0,Math.min(e.crewReserve,100-p.crew,crewCap(p)-(gearStats(p).crew||0)-p.crew));if(!n)throw Error('Нет свободных мест: повысь уровень');p.crew+=n;e.crewReserve-=n;return true;}
 if(a.type!=='economyBuy')throw Error('Неизвестная операция магазина');
 if(typeof a.requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(a.requestId))throw Error('Нужен идентификатор покупки');
 const signature=createHash('sha256').update(JSON.stringify([a.product,a.category||''])).digest('hex'),old=e.orders.find(o=>o.id===a.requestId);if(old){if(old.signature!==signature)throw Error('Покупка уже использована');return true;}
 const product=shopProducts.find(x=>x.id===a.product);if(!product)throw Error('Товар недоступен');
 validateShopProduct(p,product);
 if(e.balanceCents<product.price)throw Error('Не хватает '+((product.price-e.balanceCents)/100).toLocaleString('ru-RU')+' 💎');
 const premiumBefore=e.premiumUntil||0,payment=spendDiamonds(p,product.price);
 grantShopProduct(g,p,product,now);
 e.orders.push({id:a.requestId,signature,...purchaseAttribution(g,p,a),premiumBefore,premiumAfter:e.premiumUntil||0,product:product.id,name:product.name,price:product.price,payment,category:a.category||null,at:now,balance:e.balanceCents});
 return true;
}

export function validateShopProduct(p,product){migrateEconomy(p);const reason=shopProductReason(p,product);if(reason)throw Error(reason);}

export function grantShopProduct(g,p,product,now=Date.now(),{equipVehicle=true}={}){const e=migrateEconomy(p);
 if(product.kind==='premium'||product.kind==='welcome'){syncAutoCapture(p,now);const expired=(e.premiumUntil||0)<=now;if(expired&&e.autoCapture)e.autoCapture.creditedAt=now;e.premiumUntil=Math.max(now,e.premiumUntil||0)+(product.days||3)*86400000;const auto=syncAutoCapture(p,now);if(expired)auto.creditedAt=now;}
 if(product.kind==='boost')e.boostUntil=Math.max(now,e.boostUntil||0)+product.days*86400000;
 if(product.kind==='crew'||product.kind==='welcome'){e.crewReserve+=product.count||2;deployAvailableCrew(p);}
 if(product.kind==='welcome')e.supplies.common=(e.supplies.common||0)+5;
 if(product.kind==='vehicle'){p.garage.push(product.vehicle);p.commerce.paidVehicles??=[];p.commerce.paidVehicles.push(product.vehicle);if(equipVehicle){p.vehicle=product.vehicle;p.vehicleTuning??={};p.tuning=p.vehicleTuning[product.vehicle]||0;g.beginMotion(p,[]);}}
 if(product.kind==='supplies')e.supplies[product.rarity]=(e.supplies[product.rarity]||0)+product.count;
}
