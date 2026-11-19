import {assertUnlocked} from './progression.js';
import {gearRarities} from './gear-rules.js';
import {originalItems} from './rmr-catalog.js';
import {itemSources,sourceToLocal,weaponModels,vehicleModels} from './rmr-adapter.js';
import {collections,vehicles,weapons,level} from './catalog.js';
export const rarityColors=['#89939b','#50b96b','#4f93ed','#e8bd58','#edb94a'];
export const rarityNames=['Common','Uncommon','Rare','Epic','Legendary'];
export const trunks={primus:20,camry:30,huesla:40,drodster:40,kubatura:60,brabus:60,royce:80,heli:150,jet:250,rocket:400};
export const skins=[{id:'hawaiian',name:'Hawaiian',price:0,power:1,color:'#41c4bc'},{id:'suit',name:'Suit',price:10000,power:2,color:'#3e4558'},{id:'block',name:'Block',price:100000,power:4,color:'#b4bac4'},{id:'giant',name:'Giant',price:1000000,power:8,color:'#94aa74',bonus:'+10% capture radius while owned'},{id:'robot',name:'Robot',price:10000000,power:16,color:'#b4baca',bonus:'+10% relative loot chance while owned'},{id:'cap',name:'Cap',price:1000000000,power:32,color:'#edf0e8'},{id:'boss',name:'Final Boss',price:1e12,power:64,color:'#28293a'}];
const values=[[120,80,180,250,200,160,100],[40,120,800,1200,600,900],[200,250,350],[250,300,700,1500],[100,1500,1200,600,900,500,2500]];
export const items={};
collections.forEach((c,k)=>c.items.forEach((id,i)=>items[id]={id,name:id,category:['Retro','Jewellery','Documents','Art','Tuning'][k],rarity:k===3?2:k===1?1:0,value:values[k][i],collection:c.id,display:k===1||k===3,slot:id==='Watch'?'watch':id==='Ring'?'ring':id==='Bracelet'?'chain':null}));
for(const [id,name,rarity,value,slot]of [['luxury-watch','Luxury watch',3,5000,'watch'],['gold-chain','Gold chain',2,8000,'chain'],['diamond-ring','Diamond ring',3,12000,'ring'],['gold-bar','Gold bar',3,20000,null],['moon-atom','Lunar atom',4,150000,null]])items[id]={id,name,rarity,value,category:slot?'Jewellery':'Treasures',slot,display:true};
for(const [id,name,rarity,value,restore]of [['energy-red','Red energy drink',0,2000,25],['energy-blue','Blue energy drink',2,12000,60],['energy-black','Black energy drink',3,60000,100]])items[id]={id,name,rarity,value,restore,category:'Energy',shop:true};
for(const target of [...weapons,...vehicles.filter(v=>v.id!=='foot'&&v.id!=='gt9rs')])for(const blessed of [false,true]){const id=`scroll-${target.id}${blessed?'-blessed':''}`;items[id]={id,name:`${blessed?'Blessed ':''}${target.name} ${target.power?'weapon':'armour'} scroll`,category:'Scrolls',rarity:blessed?3:1,value:blessed?10000:2000,target:target.id,blessed}}

// Use original saved-client metadata; preserve local inventory keys during migration.
const sourceCategory={retro:'Retro',jewel:'Jewellery',gold:'Treasures',docs:'Documents',art:'Art',car:'Tuning',goods:'Goods',energy:'Energy',relic:'Relics'};
for(const [id,sourceId]of Object.entries(itemSources)){const r=originalItems.find(x=>x.id===sourceId);if(r&&items[id])Object.assign(items[id],{sourceId,name:r.name,originalName:r.originalName,category:sourceCategory[r.category]||items[id].category,rarity:rarityNames.map(x=>x.toLowerCase()).indexOf(r.rarity),value:r.value,display:['art','gold','jewel'].includes(r.category)})}
for(const r of originalItems){if(r.id.startsWith('part_')||r.id.startsWith('wpart_')||sourceToLocal[r.id])continue;items[r.id]={id:r.id,sourceId:r.id,name:r.name,originalName:r.originalName,category:r.id.startsWith('mat_')?'Materials':sourceCategory[r.category]||'Goods',rarity:rarityNames.map(x=>x.toLowerCase()).indexOf(r.rarity),value:r.value,display:['art','gold','jewel'].includes(r.category),noDrop:r.category==='goods'||r.id.startsWith('mj_')};}
const scrollValues={weapon0:[0,60],weapon1:[1,250],weapon2:[2,900],weapon3:[2,2000],weapon4:[3,3500],weapon5:[3,8000],primus:[0,400],camry:[0,900],huesla:[1,2500],drodster:[1,2500],kubatura:[2,8000],brabus:[2,8000],royce:[2,15000],heli:[3,40000],jet:[3,100000],rocket:[4,1000000]};
for(const i of Object.values(items))if(i.target){const [rarity,value]=scrollValues[i.target];i.rarity=Math.min(4,rarity+(i.blessed?1:0));i.value=value*(i.blessed?5:1)}
skins.push({id:'mary',name:'Mary',price:1e9,power:32,color:'#f8fafc'},{id:'doll',name:'Doll',price:1e9,power:32,color:'#dc2626'});
for(const s of skins){s.power=1;delete s.bonus;}
const skinPrices={hawaiian:0,suit:0,block:0,giant:2000000,robot:10000000,cap:25000000,boss:100000000,mary:5000000,doll:5000000};for(const skin of skins)skin.price=skinPrices[skin.id];
skins.push({id:'telegram-shadow',name:'Тень Империи',price:null,power:1,color:'#203342',rewardOnly:true});
// Retain metadata for save compatibility; retired collectibles never enter active play.
const retiredCategories=new Set(['Retro','Jewellery','Treasures','Documents','Art','Tuning','Energy','Goods','Materials','Relics','Scrolls']);
for(const item of Object.values(items))if((retiredCategories.has(item.category)||weapons.some(w=>w.id===item.target))){item.retiredDrop=!item.noDrop;item.retired=true;item.noDrop=true;}
export const isRetiredCollectible=id=>!!items[id]?.retired;
export const isRetiredPart=id=>weapons.some(w=>w.id===id)||vehicles.some(v=>v.id===id);
export function archiveCollectibles(p){
 const archive=()=>p.retiredCollectibles??={items:{},display:[],accessories:{}};
 for(const [id,count]of Object.entries(p.items||{}))if(isRetiredCollectible(id)){if(count>0){const a=archive();a.items[id]=(a.items[id]||0)+count;}delete p.items[id];}
 if(p.display?.some(isRetiredCollectible)){archive().display.push(...p.display.filter(isRetiredCollectible));p.display=p.display.filter(id=>!isRetiredCollectible(id));}
 for(const [slot,id]of Object.entries(p.accessories||{}))if(isRetiredCollectible(id)){archive().accessories[slot]=id;delete p.accessories[slot];}
 for(const [id,count] of Object.entries(p.parts||{}))if(isRetiredPart(id)){const a=archive();a.parts??={};if(count>0)a.parts[id]=(a.parts[id]||0)+count;delete p.parts[id];}
 if(p.weaponInstances?.length){const a=archive();a.weapons??=[];a.weapons.push(...p.weaponInstances);}
 p.weapons=[];p.weaponInstances=[];p.equipped=null;p.equippedUid=null;p.energyShieldUntil=0;
 if(p.lootLog)p.lootLog=p.lootLog.filter(entry=>!isRetiredCollectible(entry.id)&&!isRetiredPart(entry.id));
}
const legacyLootPool=Object.values(items).filter((i,n,a)=>!i.sourceId||!a.slice(0,n).some(x=>x.sourceId===i.sourceId));
export const itemList=legacyLootPool.filter(i=>!i.retired);
export const goals=[{id:'claim10',name:'First street',kind:'captured',target:10,reward:250},{id:'claim50',name:'Neighborhood owner',kind:'captured',target:50,reward:1500},{id:'courier5',name:'Trusted courier',kind:'deliveryTotal',target:5,reward:2500},{id:'crew2',name:'Your first crew',kind:'crew',target:2,reward:300}];
export function migrate(p){p.skins??=['hawaiian'];for(const id of ['hawaiian','suit','block'])if(!p.skins.includes(id))p.skins.push(id);p.skin??='hawaiian';p.accessories??={};p.vehicleTuning??={...(p.vehicle!=='foot'&&p.tuning?{[p.vehicle]:p.tuning}:{})};p.armour??={};p.weapons??=[];p.weaponInstances??=p.weapons.map((id,i)=>({uid:'w'+i,id,level:0}));p.nextWeapon??=p.weaponInstances.length;p.equippedUid??=p.weaponInstances.find(w=>w.id===p.equipped)?.uid||null;p.displayBox??=0;p.energyShieldUntil??=0;p.lootLog??=[];p.claimedGoals??=[];p.deliveryTotal??=p.deliveries||0;p.rng??=Array.from(p.id).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7)||1;archiveCollectibles(p);if(Object.keys(p.armour).length){p.retiredVehicleArmour={...p.armour};p.armour={};}p.schema=2;return p}
export function equippedWeapon(p){return undefined}
export function displayIncome(p){return [...p.display,...Object.values(p.accessories||{})].reduce((n,id)=>n+(items[id]?.value||300)*.001,0)}
export function strength(p){const w=equippedWeapon(p),vehicle=({kubatura:2,brabus:2,royce:2,heli:2,jet:3,rocket:5}[p.vehicle]||0);return 1+Math.floor(p.crew*(p.energy<=0?0:1))+(weapons.find(x=>x.id===w?.id)?.power||0)+(w?.level||0)+vehicle+(p.armour?.[p.vehicle]||0)+(p.collections.includes('flea')?1:0)}
export function random(p){let n=p.rng>>>0;n^=n<<13;n^=n>>>17;n^=n<<5;p.rng=n>>>0;return p.rng/4294967296}
export function enchantChance(next,blessed){if(next<=3)return 1;return Math.min(.95,([0,1,1,1,.7,.7,.5,.5,.32,.22,.12][next]||0)+(blessed?.05:0))}
export function loot(){return false;}
export function expansionCommand(g,p,a){migrate(p);assertUnlocked(p,a);const i=items[a.id];if(i?.retired)throw Error('Этот предмет временно убран из игры');switch(a.type){
case 'buyItem':if(!i?.shop)throw Error('This item is found through captures');if(g.used(p)>=g.capacity(p))throw Error('Storage full');{const day=new Date().toISOString().slice(0,10);if(p.energyShopDay!==day){p.energyShopDay=day;p.energyBought=0}if(p.energyBought>=100)throw Error('Daily limit: 100 energy drinks');g.spend(p,i.value);p.items[i.id]=(p.items[i.id]||0)+1;p.energyBought++}return true;
case 'drink':if(!i?.restore)throw Error('Not an energy drink');if(p.energy>=100&&a.id!=='energy-black')throw Error('Energy is already full');g.item(p,i.id,1);p.energy=Math.min(100,p.energy+i.restore);if(i.id==='energy-black')p.energyShieldUntil=Date.now()+1800000;return true;
case 'wear':if(!i?.slot)throw Error('This item cannot be worn');g.item(p,i.id,1);if(p.accessories[i.slot])p.items[p.accessories[i.slot]]=(p.items[p.accessories[i.slot]]||0)+1;p.accessories[i.slot]=i.id;return true;
case 'unwear':{const id=p.accessories[a.id];if(!id)throw Error('Empty slot');if(g.used(p)>=g.capacity(p))throw Error('Storage full');p.items[id]=(p.items[id]||0)+1;delete p.accessories[a.id];return true}
case 'sell':if(!i)throw Error('Unknown collectible');g.item(p,i.id,1);g.earn(p,i.value*(i.id==='scroll-camry-blessed'?.05:i.category==='Scrolls'?.1:.25));return true;
case 'display':if(!i?.display)throw Error('Only art, jewellery and treasures can be displayed');if(p.display.length>=6||p.display.includes(i.id))throw Error('Home holds six different items');g.item(p,i.id,1);p.display.push(i.id);return true;
case 'craftWeapon':case 'equip':throw Error('Используйте новую систему снаряжения');
case 'enchant':throw Error('Свитки транспорта убраны из игры');
case 'buySkin':{const s=skins.find(s=>s.id===a.id);if(s?.rewardOnly)throw Error('Этот образ можно получить только за подписку на Telegram.');if(!s||p.skins.includes(s.id))throw Error('Already owned or unavailable');g.spend(p,s.price);p.skins.push(s.id);return true}
case 'skin':if(!p.skins.includes(a.id))throw Error('Skin not owned');p.skin=a.id;return true;
case 'tune':{const old=p.vehicleTuning[p.vehicle]||0;if(p.vehicle==='foot'||old>=3)throw Error('Select a vehicle; maximum stage 3');g.spend(p,[2500,10000,250000][old]);p.vehicleTuning[p.vehicle]=old+1;p.tuning=old+1;return true}
case 'claimGoal':throw Error('Открой обновлённые цели');
default:return false}}

// Only actual uncommon-or-better drops belong in the map notification feed.
export function recentDropNotices(p,now=Date.now()){
 return (p.lootLog||[]).filter(e=>Number.isFinite(e.at)&&now-e.at>=0&&now-e.at<3200).map(e=>{
  const gear=e.gearUid?(p.gear||[]).find(i=>i.uid===e.gearUid):null;
  const item=items[e.id];if(item?.retired)return null;
  const rarity=e.rarity??gear?.rarity??item?.rarity;
  const tier=typeof rarity==='string'?gearRarities.find(r=>r.id===rarity):null;
  const index=tier?gearRarities.indexOf(tier):typeof rarity==='number'?rarity:0;
  return index>=1?{...e,color:tier?.color||rarityColors[index]}:null;
 }).filter(e=>e?.color).slice(0,3);
}
