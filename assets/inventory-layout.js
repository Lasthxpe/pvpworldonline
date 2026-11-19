import {gearCategories,gearItemScore,gearSlots,slotCategory} from '../gear-rules.js';
export function inventoryFacts(p){
 const worn=new Set(Object.values(p.gearEquipped||{})),counts=new Map(),weakest=new Map(),capacity=new Map();
 for(const slot of gearSlots){const c=slotCategory(slot);capacity.set(c,(capacity.get(c)||0)+1);}
 for(const i of p.gear||[])if(worn.has(i.uid)){counts.set(i.category,(counts.get(i.category)||0)+1);weakest.set(i.category,Math.min(weakest.get(i.category)??Infinity,gearItemScore(i)));}
 const upgrades=new Set((p.gear||[]).filter(i=>!worn.has(i.uid)&&((counts.get(i.category)||0)<(capacity.get(i.category)||1)||gearItemScore(i)>(weakest.get(i.category)??0))).map(i=>i.uid));return {worn,upgrades};
}
export function isGearUpgrade(item,p){return inventoryFacts(p).upgrades.has(item.uid);}
export function arrangeInventory(p,{category='all',rarity='all',mode='all',sort='daily',freshIds=[]}={},facts=inventoryFacts(p)){
 const {worn,upgrades}=facts,fresh=new Set(freshIds),order=new Map(gearCategories.map((c,i)=>[c.id,i])),scores=new Map((p.gear||[]).map(i=>[i.uid,gearItemScore(i)]));
 const items=(p.gear||[]).filter(i=>(category==='all'||i.category===category)&&(rarity==='all'||i.rarity===rarity)&&(mode==='all'||mode==='upgrades'&&upgrades.has(i.uid)||mode==='spare'&&!worn.has(i.uid)||mode==='new'&&fresh.has(i.uid)));
 return items.sort((a,b)=>(sort==='new'?(b.createdAt||0)-(a.createdAt||0):sort==='score'?scores.get(b.uid)-scores.get(a.uid):(order.get(a.category)??99)-(order.get(b.category)??99)||Number(upgrades.has(b.uid))-Number(upgrades.has(a.uid))||Number(worn.has(b.uid))-Number(worn.has(a.uid))||scores.get(b.uid)-scores.get(a.uid))||(b.createdAt||0)-(a.createdAt||0)||a.uid.localeCompare(b.uid));
}
