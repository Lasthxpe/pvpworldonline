import {gearCategories,gearItemScore,gearSlots,slotCategory,statValue} from '../gear-rules.js';
import {itemTitle,equipTarget} from '../gear-display.js';
export const marketMoney=n=>'$'+Number(Number(n)||0).toLocaleString('ru-RU',{maximumFractionDigits:2});
export const validMarketPrice=value=>Number.isSafeInteger(Number(value))&&Number(value)>=1&&Number(value)<=1e12;
export function marketScoreDelta(item,p){const slot=equipTarget(p,item,''),worn=(p.gear||[]).find(i=>i.uid===p.gearEquipped?.[slot]);return gearItemScore(item)-(worn?gearItemScore(worn):0);}
export function marketItemBlock(item,p){if(item.accountBound)return 'Личный предмет';if(Object.values(p.gearEquipped||{}).includes(item.uid))return 'Надето';if(item.locked)return 'Защищён';return '';}
const amount=value=>value!==''&&value!==undefined&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
export function filteredListings(all,p,filters={}){
 const {query='',category='all',quality='all',order='new',mode='browse',affordable=false,hideOwn=false,minPrice='',maxPrice='',minScore='',upgrade='all',stat='all',higherScore=false}=filters,term=query.trim().toLocaleLowerCase('ru'),min=amount(minPrice),max=amount(maxPrice),score=amount(minScore);
 return all.filter(l=>(mode!=='own'||l.seller===p.id)&&(!hideOwn||l.seller!==p.id)&&(category==='all'||l.item.category===category)&&(quality==='all'||l.item.rarity===quality)&&(!affordable||l.price<=p.cash)&&(min===null||l.price>=min)&&(max===null||l.price<=max)&&(score===null||gearItemScore(l.item)>=score)&&(upgrade==='all'||l.item.upgrade>=Number(upgrade))&&(stat==='all'||l.item.stats.some(s=>s.id===stat))&&(!higherScore||marketScoreDelta(l.item,p)>0)&&(!term||(itemTitle(l.item)+' '+gearCategories.find(c=>c.id===l.item.category)?.name+' '+(l.sellerName||'')).toLocaleLowerCase('ru').includes(term)))
 .sort((a,b)=>(order==='cheap'?a.price-b.price:order==='expensive'?b.price-a.price:order==='score'?gearItemScore(b.item)-gearItemScore(a.item):order==='value'?a.price/Math.max(1,gearItemScore(a.item))-b.price/Math.max(1,gearItemScore(b.item)):(b.at||0)-(a.at||0))||a.id.localeCompare(b.id));
}
export function comparablePrices(listings,item,{excludeId='',seller=''}={}){
 const prices=listings.filter(l=>l.id!==excludeId&&(!seller||l.seller!==seller)&&l.item.category===item.category&&l.item.rarity===item.rarity).map(l=>l.price).sort((a,b)=>a-b);
 return prices.length?{count:prices.length,low:prices[0],high:prices.at(-1),median:prices[Math.floor(prices.length/2)]}:null;
}
export function marketSuggestions(listings,item,p){return comparablePrices(listings,item,{seller:p.id});}
export function marketStatSummary(item,preferred='all'){
 const stats=[...item.stats];if(preferred!=='all')stats.sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred));return stats.slice(0,2).map(s=>({...s,value:statValue(item,s)}));
}
