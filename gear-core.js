import {saleQuote} from './assets/trade-fees.js';
import {skinBonus} from './assets/skin-bonuses.js';
import {campaignUpgradeCredit} from './campaign-rules.js';
import {assertUnlocked} from './progression.js';
import {contestedRules} from './assets/contested-world.js';
import {paidBonuses} from './economy-rules.js';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {gearRarities,gearCategories,gearSlots,slotCategory,rarityOf,maxGearUpgrade,gearUpgradeCost,gearName,gearStats,gearScore,combatStats,maxCrewEnergy} from './gear-rules.js';
import {startBattle} from './combat-core.js';
export {resolveGearFight} from './combat-core.js';
import {distance} from './navigation.js';
const random=()=>randomInt(0,2**32)/2**32;
export function migrateGear(p){p.gear??=[];p.gearSeenIds??=p.gear.map(i=>i.uid);if(p.gearGuideVersion!==1){if(!p.firstGearDrop&&(p.gear.length||(p.lootLog||[]).some(x=>x.gearUid)||Object.keys(p.gearDropHistory||{}).length))p.gearGuideSeen=true;p.gearGuideVersion=1;}p.gear.forEach(migrateWeapon);p.gearCraftProgress??={};p.gearEquipped??={};p.gearExperience??=0;p.gearDropHistory??={};p.gearWins??=0;p.gearLosses??=0;}
export function generateGear(category,rarity,rng=random){
 const c=gearCategories.find(c=>c.id===category),r=gearRarities.find(r=>r.id===rarity);if(!c||!r)throw Error('Неизвестное снаряжение');
 const pool=[...c.pool],ids=[c.signature];while(ids.length<r.count)ids.push(pool.splice(Math.min(pool.length-1,Math.floor(rng()*pool.length)),1)[0]);
 const index=gearRarities.indexOf(r);return {uid:randomUUID(),category,rarity,weaponBalanceVersion:1,upgrade:0,createdAt:Date.now(),stats:ids.map(id=>{const [min,max]=gearStatRange(id,index).map(n=>n*(category==='weapon'&&['attack','crit'].includes(id)?1.3:1));return {id,start:Math.round((min+rng()*(max-min))*10000)/10000,max};})};
}
import {gearStatDefinitions,fencePrice} from './gear-rules.js';
const gearStatRange=(id,index)=>gearStatDefinitions[id][2][index];
export function rollGearRarity(roll,bonuses={}){
 // One mutually exclusive roll. Bonuses multiply chances; never add percentage points.
 let cumulative=0;for(const r of [...gearRarities].reverse()){cumulative+=r.chance*(1+Math.min(300,bonuses.loot||0)/100)*(r.id==='common'?1:1+Math.min(100,bonuses.rarity||0)/100);if(roll<cumulative)return r.id;}return null;
}
export function captureGear(g,p,q,now=Date.now(),rng=random){
 migrateGear(p);const o=g.state.owned[q.id];if(o?.gearRewardAt&&o.gearRewardAt>now-86400000)return null;
 // The WORLD point cooldown prevents reward swapping between multiple accounts.
 o.gearRewardAt=now;const stats={...gearStats(p)};stats.loot=(stats.loot||0)+(skinBonus(p).loot||0);if(q.contestedZone){const day=new Date(now).toISOString().slice(0,10);if(p.contestedLootDay!==day){p.contestedLootDay=day;p.contestedLootCount=0;}if((p.contestedLootCount||0)>=contestedRules.rewardedCaptures)return null;p.contestedLootCount=(p.contestedLootCount||0)+1;}
 const factor=paidBonuses(p,now).loot;const rarity=rollGearRarity(rng()/(q.contestedZone?5:1),{...stats,loot:((1+(stats.loot||0)/100)*factor-1)*100});if(!rarity)return null;
 const category=gearCategories[Math.min(gearCategories.length-1,Math.floor(rng()*gearCategories.length))].id,item=generateGear(category,rarity,rng);p.gear.push(item);
 p.firstGearDrop??={uid:item.uid,at:now};
 p.lootLog=[{name:`${rarityOf(item).name}: ${gearName(item)}`,at:now,gearUid:item.uid,rarity:item.rarity},...(p.lootLog||[])].slice(0,100);return item;
}
function owned(p,id){const item=p.gear.find(i=>i.uid===id);if(!item)throw Error('Предмет больше недоступен');return item;}
function movable(p,item,allowBound=false){if(item.campaignStarter&&p.campaign?.active&&!p.campaign.facts.enhanced&&item.upgrade===0)throw Error('Сначала улучши учебный предмет: первое улучшение бесплатно');if(item.accountBound&&!allowBound)throw Error('Личный предмет нельзя продать или передать');if(Object.values(p.gearEquipped).includes(item.uid))throw Error('Сначала сними предмет');if(item.locked)throw Error('Сначала разблокируй предмет');}
function remove(p,id){p.gearSeenIds=(p.gearSeenIds||[]).filter(uid=>uid!==id);p.gear.splice(p.gear.findIndex(i=>i.uid===id),1);}
function transactLedger(p,type,delta){p.ledger=[...(p.ledger||[]),{at:Date.now(),type,delta,balance:p.cash}].slice(-2000);}
function marketRecord(p,kind,entry,other){p.marketHistory=[{id:entry.id,kind,at:Date.now(),item:JSON.parse(JSON.stringify(entry.item)),price:entry.price,...(kind==='sell'||kind==='send'?saleQuote(entry.price):{}),other:other?.name||'Игрок'},...(p.marketHistory||[])].slice(0,60);}
function expectedPrice(a,l){if(a.expectedPrice!==undefined&&a.expectedPrice!==l.price)throw Error('Цена изменилась. Открой объявление заново.');}
export function gearCommand(g,p,a){
 if(!a.type?.startsWith('gear'))return false;assertUnlocked(p,a);migrateGear(p);g.state.gearListings??=[];g.state.gearOffers??=[];
 let signature;
 if(a.requestId!==undefined){
  if(typeof a.requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(a.requestId))throw Error('Некорректный идентификатор операции');
  signature=createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(a).sort(([a],[b])=>a.localeCompare(b))))).digest('hex');
  const receipt=(p.gearReceipts||[]).find(r=>r.id===a.requestId);if(receipt){if(receipt.signature!==signature)throw Error('Эта операция уже использована');return true;}
 }
 if(['gearEquip','gearUnequip','gearUpgrade'].includes(a.type)&&(p.combatUntil||0)>Date.now())throw Error('Нельзя менять снаряжение в бою');
 switch(a.type){
 case 'gearMarketSeen':{if(!Number.isSafeInteger(a.through)||a.through<0||a.through>(p.marketSaleSequence||0))throw Error('Некорректное уведомление');p.marketSaleSeen=Math.max(p.marketSaleSeen||0,a.through);break;}
 case 'gearRefresh':break;
 case 'gearEquip':{const item=owned(p,a.id),slot=a.slot||gearSlots.find(s=>slotCategory(s)===item.category&&!p.gearEquipped[s])||gearSlots.find(s=>slotCategory(s)===item.category);if(!gearSlots.includes(slot)||slotCategory(slot)!==item.category)throw Error('Неверная ячейка');for(const s of gearSlots)if(p.gearEquipped[s]===item.uid)delete p.gearEquipped[s];p.gearEquipped[slot]=item.uid;break;}
 case 'gearUnequip':if(!gearSlots.includes(a.id))throw Error('Неверная ячейка');delete p.gearEquipped[a.id];break;
 case 'gearSeen':{if(!Array.isArray(a.ids)||a.ids.length>1000||a.ids.some(id=>typeof id!=='string'))throw Error('Некорректный список предметов');const ownedIds=new Set(p.gear.map(i=>i.uid));p.gearSeenIds=[...new Set([...(p.gearSeenIds||[]),...a.ids])].filter(id=>ownedIds.has(id));break;}
 case 'gearLock':{const item=owned(p,a.id);item.locked=!item.locked;break;}
 case 'gearUpgrade':{const item=owned(p,a.id);if(item.upgrade>=maxGearUpgrade)throw Error('Максимальное улучшение');if(a.useSupply!==undefined&&typeof a.useSupply!=='boolean')throw Error('Неверный способ улучшения');if(a.useSupply){const supplies=p.commerce?.supplies;if(!(supplies?.[item.rarity]>0))throw Error('Нет комплектов нужной редкости');supplies[item.rarity]--;item.accountBound=true;}else{const cost=gearUpgradeCost(item),credit=Math.min(cost,campaignUpgradeCredit(p,item));g.spend(p,cost-credit);if(credit)p.campaign.enhancementCredit-=credit;}item.upgrade++;break;}
 case 'gearFence':{const item=owned(p,a.id);movable(p,item);const value=fencePrice(item);remove(p,item.uid);g.earn(p,value);break;}
 case 'gearCraft':{if(!Array.isArray(a.ids)||!a.ids.length||a.ids.length>10||new Set(a.ids).size!==a.ids.length)throw Error('Выбери от 1 до 10 разных предметов');const ingredients=a.ids.map(id=>owned(p,id)),first=ingredients[0],index=gearRarities.findIndex(r=>r.id===first.rarity);if(index<0||index===3||ingredients.some(i=>i.rarity!==first.rarity||i.category!==first.category))throw Error('Нужны предметы одной категории и редкости');ingredients.forEach(i=>movable(p,i,true));const key=first.category+':'+first.rarity,progress=p.gearCraftProgress[key]||0,total=progress+ingredients.length;if(total>10)throw Error('Для этого рецепта осталось '+(10-progress)+' предметов');const bound=ingredients.some(i=>i.accountBound)||p.gearCraftBound?.[key];const item=total===10?generateGear(first.category,gearRarities[index+1].id):null;p.gearCraftBound??={};if(item&&bound)item.accountBound=true;if(total===10)delete p.gearCraftBound[key];else if(bound)p.gearCraftBound[key]=true;for(const i of ingredients)remove(p,i.uid);if(item){delete p.gearCraftProgress[key];p.gear.push(item);}else p.gearCraftProgress[key]=total;break;}
 case 'gearList':{const item=owned(p,a.id);movable(p,item);const price=Number(a.price);if(!Number.isSafeInteger(price)||price<1||price>1e12)throw Error('Цена: целое число от $1 до $1 трлн');if(g.state.gearListings.filter(l=>l.seller===p.id).length>=paidBonuses(p).listings)throw Error('Лимит объявлений: '+paidBonuses(p).listings);remove(p,item.uid);g.state.gearListings.push({id:randomUUID(),seller:p.id,item,price,at:Date.now()});break;}
 case 'gearReprice':{const l=g.state.gearListings.find(l=>l.id===a.id&&l.seller===p.id);if(!l)throw Error('Объявление недоступно');expectedPrice(a,l);const price=Number(a.price);if(!Number.isSafeInteger(price)||price<1||price>1e12)throw Error('Цена: целое число от $1 до $1 трлн');l.price=price;l.updatedAt=Date.now();break;}
 case 'gearCancelListing':{const index=g.state.gearListings.findIndex(l=>l.id===a.id&&l.seller===p.id);if(index<0)throw Error('Объявление недоступно');marketRecord(p,'withdraw',g.state.gearListings[index]);p.gear.push(g.state.gearListings[index].item);g.state.gearListings.splice(index,1);break;}
 case 'gearBuy':{const index=g.state.gearListings.findIndex(l=>l.id===a.id),l=g.state.gearListings[index];if(!l||l.seller===p.id)throw Error('Объявление недоступно');expectedPrice(a,l);const seller=g.state.players[l.seller];if(!seller)throw Error('Продавец недоступен');g.spend(p,l.price);const sale=saleQuote(l.price);g.earn(seller,sale.net);transactLedger(seller,'gearSale',sale.net);seller.marketSaleSequence=(seller.marketSaleSequence||0)+1;p.gear.push(l.item);marketRecord(p,'buy',l,seller);marketRecord(seller,'sell',l,p);g.state.gearListings.splice(index,1);break;}
 case 'gearOffer':{const item=owned(p,a.id),to=g.state.players[a.to];movable(p,item);if(!to||to.id===p.id||to.ai||(to.blocked||[]).includes(p.id)||(p.blocked||[]).includes(to.id))throw Error('Получатель недоступен');assertUnlocked(to,{type:'gearAcceptOffer'});const price=Number(a.price||0);if(!Number.isSafeInteger(price)||price<0||price>1e12)throw Error('Неверная цена');if(g.state.gearOffers.filter(o=>o.from===p.id).length>=20)throw Error('Слишком много предложений');remove(p,item.uid);g.state.gearOffers.push({id:randomUUID(),from:p.id,to:to.id,item,price,at:Date.now()});break;}
 case 'gearAcceptOffer':case 'gearCancelOffer':{const index=g.state.gearOffers.findIndex(o=>o.id===a.id),o=g.state.gearOffers[index];if(!o||(a.type==='gearAcceptOffer'?o.to!==p.id:o.from!==p.id&&o.to!==p.id))throw Error('Предложение недоступно');const sender=g.state.players[o.from];if(!sender)throw Error('Отправитель недоступен');if(a.type==='gearAcceptOffer'){expectedPrice(a,o);if((p.blocked||[]).includes(o.from)||(sender.blocked||[]).includes(p.id))throw Error('Обмен заблокирован');g.spend(p,o.price);const sale=saleQuote(o.price);g.earn(sender,sale.net);if(o.price){transactLedger(sender,'gearTrade',sale.net);sender.marketSaleSequence=(sender.marketSaleSequence||0)+1;}p.gear.push(o.item);marketRecord(p,'receive',o,sender);marketRecord(sender,'send',o,p);}else{sender.gear.push(o.item);marketRecord(sender,o.to===p.id?'rejected':'cancelled',o,p);}g.state.gearOffers.splice(index,1);break;}
 case 'gearFight':startBattle(g,p,a.id);break;
 default:throw Error('Неизвестное действие снаряжения');
 }p.energy=Math.min(p.energy,maxCrewEnergy(p));if(signature&&a.type!=='gearRefresh')p.gearReceipts=[...(p.gearReceipts||[]),{id:a.requestId,signature}].slice(-128);return true;
}

export function migrateWeapon(item){if(item?.category!=="weapon"||item.weaponBalanceVersion>=1)return;for(const stat of item.stats||[])if(["attack","crit"].includes(stat.id)){stat.start=Math.round(stat.start*1.3*10000)/10000;stat.max=Math.round(stat.max*1.3*10000)/10000;}item.weaponBalanceVersion=1;}
