import {commercialPlacement,presentationVariant,purchaseAttribution} from './assets/commerce-rules.js';
import {createHash,randomUUID} from 'node:crypto';
import {migrateEconomy,validateShopProduct,grantShopProduct,spendDiamonds} from './economy-core.js';
import {giftProduct,wishlistLimit} from './assets/gift-rules.js';
import {settleOwnerIncome,checkpointOwnerIncome} from './world-systems.js';
export const giftAccountAvailable=(g,p)=>!!p&&!p.deleted&&!p.ai&&!g.state.accountLifecycle?.[p.id];
export function giftCommand(g,p,a){
 if(!['economyWishAdd','economyWishRemove','economyGift','economyGiftSeen'].includes(a.type))return false;
 if(!giftAccountAvailable(g,p))throw Error('Подарки недоступны для этого персонажа');
 const e=migrateEconomy(p),now=Date.now();
 if(a.type==='economyGiftSeen'){if(!Array.isArray(a.ids)||a.ids.length>20||a.ids.some(id=>typeof id!=='string'||id.length>180))throw Error('Некорректные уведомления');const ids=new Set(a.ids);for(const gift of e.gifts||[])if(ids.has(gift.id))gift.readAt ||= now;return true;}
 if(a.type==='economyWishRemove'){e.wishes=(e.wishes||[]).filter(w=>w.id!==a.wishId);return true;}
 if(a.type==='economyWishAdd'){const product=giftProduct(a.product);if(!product)throw Error('Этот товар нельзя добавить в желания');validateShopProduct(p,product);e.wishes??=[];if(e.wishes.some(w=>w.product===product.id))throw Error('Товар уже в списке желаний');if(e.wishes.length>=wishlistLimit)throw Error('В списке уже 3 желания. Сначала убери одно.');e.wishes.push({id:randomUUID(),product:product.id,at:now});return true;}
 if(typeof a.requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(a.requestId))throw Error('Нужен идентификатор покупки');
 const signature=createHash('sha256').update(JSON.stringify(['gift',a.recipient,a.wishId,a.product,a.expectedPrice])).digest('hex'),old=e.orders.find(o=>o.id===a.requestId);if(old){if(old.signature!==signature)throw Error('Этот номер покупки уже использован');return true;}
 if(typeof a.recipient!=='string'||!Object.hasOwn(g.state.players,a.recipient))throw Error('Получатель сейчас недоступен');
 const recipient=g.state.players[a.recipient];if(a.recipient===p.id)throw Error('Нельзя подарить товар себе');if(!giftAccountAvailable(g,recipient)||recipient.blocked?.includes(p.id))throw Error('Получатель сейчас недоступен');
 const target=migrateEconomy(recipient),wish=(target.wishes||[]).find(w=>w.id===a.wishId);if(!wish||wish.product!==a.product)throw Error('Желание уже выполнено или удалено');
 const product=giftProduct(wish.product);if(!product)throw Error('Этот товар сейчас нельзя подарить');validateShopProduct(recipient,product);
 if(a.expectedPrice!==product.price)throw Error('Цена изменилась. Обнови игру и открой подарок снова.');
 if(e.balanceCents<product.price)throw Error('Недостаточно алмазов. Пополни баланс.');
 // The existing Runtime journal and PostgreSQL commit cover both characters,
 // their wallets, entitlements, wish, acknowledgement and durable receipt.
 settleOwnerIncome(g,recipient);const premiumBefore=target.premiumUntil||0,payment=spendDiamonds(p,product.price);grantShopProduct(g,recipient,product,now,{equipVehicle:false});checkpointOwnerIncome(g,recipient);g._citySummaries?.delete(recipient.id);
 const id=p.id+':'+a.requestId;
 e.orders.push({id:a.requestId,signature,kind:'giftSent',...purchaseAttribution(g,p,a,'profile_gift'),premiumBefore,premiumAfter:target.premiumUntil||0,buyer:p.id,product:product.id,name:product.name,price:product.price,payment,recipient:recipient.id,recipientName:recipient.name,wishId:wish.id,at:now,balance:e.balanceCents});
 target.wishes=target.wishes.filter(w=>w.id!==wish.id);target.gifts??=[];target.gifts.push({id,chatId:randomUUID(),buyer:p.id,fromName:p.name,recipient:recipient.id,product:product.id,name:product.name,price:product.price,at:now,readAt:0});
 if(target.gifts.length>100)target.gifts=target.gifts.slice(-100);
 return true;
}
