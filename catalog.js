import {defaultSpawn} from './assets/spawn-points.js';
import {skinBonus} from './assets/skin-bonuses.js';
import {specializationBonuses} from './specialization-rules.js';
import {characterLevel} from './xp-rules.js';
import {effectiveCrew,gearStats} from './gear-rules.js';
export const vehicles=[
 ['foot','On foot',0,20,40,2,10,0],['primus','Primus',3000,80,40,5,10,0],['camry','Camry',10000,140,55,5,10,0],['huesla','Huesla',30000,180,55,5,7,0],['drodster','Drodster',1200000,370,55,5,7,1],['kubatura','Kubatura',200000,240,60,7,7,0],['brabus','Brabus',1000000,370,60,7,7,0],['royce','Royce',500000,280,60,7,7,0],['heli','Helicopter',3000000,500,100,23,7,1],['jet','Jet',10000000,800,100,999,6,1],['rocket','Rocket',100000000,10000,120,999,5,1]
].map(([id,name,price,speed,radius,seats,seconds,air])=>({id,name,price,speed,radius,seats,seconds:seconds/2,air}));
vehicles.push({id:'gt9rs',name:'GT9RS',price:0,diamondPrice:50,speed:190,radius:55,seats:5,seconds:3.5,air:0});
export const weapons=['Bat','Pistol','Rifle','Sniper','Minigun','Bazooka'].map((name,i)=>({id:'weapon'+i,name,power:[1,2,4,6,8,10][i],price:[100,250,500,1000,2000,5000][i]}));
export const collections=[{id:'retro',name:'Retro',items:['Player','Cassette','Radio','Console','Phone','VCR','Pager'],bonus:'+10 m capture radius'}, {id:'flea',name:'Flea market',items:['Spoon','Coin','Watch','Ring','Bracelet','Medal'],bonus:'+1 strength'}, {id:'papers',name:'Paperwork',items:['Contract','Certificate','Folder'],bonus:'Capture 2 seconds faster'}, {id:'antiques',name:'Antiques',items:['Matryoshka','Samovar','Statuette','Painting'],bonus:'+1 crew capacity'}, {id:'tuning',name:'Tuning',items:['Wheel','Engine','ECU','Brakes','Spoiler','Shock','Nitro'],bonus:'+10% speed'}];
export const colors=['#f77932','#4285ff','#a45cf0','#24b88a','#ec4f80','#e7bd37'];
export const spawn=[...defaultSpawn];
export const bank=[34.77615,32.0672];
export const level=characterLevel;
export function vehicleSpeed(p){return (vehicles.find(v=>v.id===p.vehicle)?.speed||0)/3.6*(1+[0,.1,.5,1][p.vehicleTuning?.[p.vehicle]||0]+(p.collections?.includes('tuning')?.1:0))*(1+(gearStats(p).movement||0)/100)*(1+specializationBonuses(p).movement/100+(skinBonus(p).movement||0)/100);}
export const vehicleCashHours=id=>id==='heli'?18:['jet','rocket'].includes(id)?24:12;
export function crewCap(p){return Math.min(100,Math.max(2,level(p)*2,p.legacyCrewLimit||0))+(gearStats(p).crew||0)}
export function radius(p){return (vehicles.find(v=>v.id===p.vehicle).radius+Math.min(effectiveCrew(p),50)+(p.collections.includes('retro')?10:0))+(skinBonus(p).radius||0)+(gearStats(p).radius||0)+specializationBonuses(p).radius}

export const avatarEmojis=Object.freeze('👤 😎 🤑 😈 👿 🤠 🥷 🕵️ 🧛 🤡 💀 👽 🤖 👑 💎 💰 💵 🔥 ⚡ 💣 🔫 🗡️ 🎲 🃏 🎰 🚬 🍾 🌅 🚗 🏎️ 🚁 ✈️ 🚀 🏍️ 🛥️ 🐺 🦁 🐯 🦅 🐍 🦈 🐉 🐻 🦊 🐶 🐱 🐵 🦄 🐼 ⭐ 🌙 ☀️ 🌈 🍀 🌹 ❤️ 🖤 💚 💜 💯 ✌️ 🤘 👊 💪 🙏 👀 🤯 😂 😱 🤪 😤'.split(' '));
