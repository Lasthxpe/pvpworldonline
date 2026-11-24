import {autoCaptureEnergy} from './assets/auto-capture-rules.js';
import {skinBonus} from './assets/skin-bonuses.js';
import {specializationBonuses} from './specialization-rules.js';
// Shared equipment definitions. Money, generation and ownership live on the server.
export const gearRarities=[
 {id:'common',name:'Обычный',color:'#aab4bb',count:2,score:10,step:1,cost:5000,fence:10,chance:.01},
 {id:'uncommon',name:'Необычный',color:'#4acb85',count:2,score:20,step:2,cost:25000,fence:30,chance:.00075},
 {id:'rare',name:'Редкий',color:'#5d9eff',count:3,score:50,step:5,cost:100000,fence:100,chance:.000025},
 {id:'epic',name:'Эпический',color:'#e8bd58',count:4,score:100,step:10,cost:1000000,fence:300,chance:.0000025}
];
export const maxGearUpgrade=5;
// Four rarity ranges, in displayed units: percentage points, metres, HP or flat rating.
export const gearStatDefinitions={
 attack:['Атака','',[[3,6],[7,11],[12,18],[20,28]]],
 defense:['Защита','',[[3,6],[7,11],[12,18],[20,28]]],
 health:['Здоровье','',[[20,40],[45,70],[80,120],[140,200]]],
 crit:['Крит. шанс','%',[[.3,.6],[.7,1.1],[1.2,1.8],[2,3]]],
 critDamage:['Крит. урон','%',[[1,2],[2.5,4],[5,7],[8,12]]],
 critResist:['Сопротивление криту','%',[[.3,.6],[.7,1.1],[1.2,1.8],[2,3]]],
 critDefense:['Защита от крит. урона','%',[[1,2],[2.5,4],[5,7],[8,12]]],
 accuracy:['Точность','%',[[.3,.6],[.7,1.1],[1.2,1.8],[2,3]]],
 evasion:['Уклонение','%',[[.3,.6],[.7,1.1],[1.2,1.8],[2,3]]],
 penetration:['Пробивание защиты','%',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]],
 attackSpeed:['Скорость атаки','%',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]],
 lifesteal:['Вампиризм','%',[[.1,.2],[.25,.4],[.5,.7],[.8,1]]],
 recovery:['Восстановление вне боя','% HP/с',[[.05,.1],[.12,.2],[.25,.35],[.4,.5]]],
 shield:['Щит в начале боя','% HP',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]],
 captureSpeed:['Скорость захвата','%',[[1,3],[4,6],[7,9],[10,15]]],
 radius:['Радиус захвата',' м',[[.5,1],[1.2,2],[2.5,3.5],[4,5]]],
 income:['Доход точек','%',[[.3,.7],[.8,1.3],[1.5,2.5],[3,4]]],
 crew:['Доп. наёмник','',[[1,1],[1,1],[1,1],[1,1]]],
 energy:['Запас энергии','',[[20,50],[60,100],[120,180],[200,300]]],
 efficiency:['Шанс сохранить энергию','%',[[.3,.7],[.8,1.3],[1.5,2.5],[3,4]]],
 food:['Энергия от еды','%',[[1,2],[2.5,4],[5,7],[8,10]]],
 loot:['Шанс находки снаряжения','%',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]],
 rarity:['Шанс высокого качества','%',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]],
 experience:['Опыт за захват','%',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]],
 movement:['Скорость передвижения','%',[[.5,1],[1.2,2],[2.5,4],[4.5,6]]]
};
export const gearCategories=[
 ['weapon','Оружие','⚔','attack',['crit','critDamage','accuracy','penetration','attackSpeed','lifesteal','captureSpeed','radius','crew']],
 ['armor','Броня','♜','defense',['health','critResist','critDefense','accuracy','evasion','attackSpeed','lifesteal','recovery','shield','captureSpeed','radius','energy','experience']],
 ['gloves','Перчатки','✋','captureSpeed',['radius','income','crew','energy','efficiency','loot','rarity','experience']],
 ['ring','Кольцо','◉','health',['attack','defense','crit','critDamage','accuracy','penetration','attackSpeed','lifesteal','evasion','captureSpeed','movement']],
 ['helmet','Шлем / маска','⛑','critResist',['defense','health','critDefense','accuracy','evasion','shield','radius','experience']],
 ['boots','Ботинки','♟','movement',['defense','health','evasion','critResist','recovery','efficiency','captureSpeed']],
 ['backpack','Рюкзак','▣','energy',['health','defense','food','efficiency','loot','experience','income']],
 ['chain','Цепь / жетон','♧','defense',['attack','health','critDamage','critDefense','lifesteal','shield','income','experience']],
 ['watch','Часы','◷','attackSpeed',['accuracy','crit','evasion','captureSpeed','efficiency','loot','rarity','experience']],
 ['gadget','Гаджет','⌘','radius',['accuracy','penetration','shield','captureSpeed','energy','efficiency','loot','rarity','income']]
].map(([id,name,icon,signature,pool])=>({id,name,icon,signature,pool}));
export const gearSlots=['weapon','armor','gloves','ring1','ring2','helmet','boots','backpack','chain','watch','gadget'];
export const slotCategory=slot=>slot==='ring1'||slot==='ring2'?'ring':slot;
export const rarityOf=item=>gearRarities.find(r=>r.id===item.rarity);
export const gearUpgradeCost=item=>rarityOf(item).cost*2**item.upgrade;
export const gearItemScore=item=>(item.category==='weapon'?({common:25,uncommon:50,rare:75,epic:100}[item.rarity]):rarityOf(item).score)+rarityOf(item).step*item.upgrade;
export const fencePrice=item=>Math.round(rarityOf(item).fence*(1+item.upgrade*.1)*100)/100;
export const statValue=(item,stat,upgrade=item.upgrade)=>stat.start+(stat.max-stat.start)*Math.min(maxGearUpgrade,upgrade)/maxGearUpgrade;
export const gearName=item=>`${gearCategories.find(c=>c.id===item.category)?.name||'Снаряжение'}${item.upgrade>0?' +'+item.upgrade:''}`;
export function equippedGear(p){return Object.values(p.gearEquipped||{}).map(id=>(p.gear||[]).find(i=>i.uid===id)).filter(Boolean);}
export function gearScore(p,equipment=equippedGear(p)){return equipment.reduce((n,i)=>n+gearItemScore(i),0);}
export function gearStats(p,equipment=equippedGear(p)){const out={};for(const i of equipment)for(const s of i.stats)out[s.id]=(out[s.id]||0)+statValue(i,s);return out;}
export const captureSlots=(p,cap)=>1+(p.energy>=1||autoCaptureEnergy(p)?Math.min(effectiveCrew(p),cap):0);
export const effectiveCrew=(p,stats=gearStats(p))=>p.crew+(stats.crew||0);
export const maxCrewEnergy=p=>5000+(gearStats(p).energy||0);
export function combatStats(p,stats=gearStats(p)){const s=stats,spec=specializationBonuses(p),skin=skinBonus(p);return {
 attack:(100+(s.attack||0))*(1+spec.attack/100)*(1+(skin.attack||0)/100),defense:(50+(s.defense||0))*(1+spec.defense/100)*(1+(skin.defense||0)/100),health:(1000+(s.health||0))*(1+spec.health/100)*(1+(skin.health||0)/100),
 crit:Math.min(.5,.05+((s.crit||0)+(skin.crit||0))/100),critDamage:Math.max(1,1.5+(s.critDamage||0)/100),
 critResist:Math.min(.4,(s.critResist||0)/100),critDefense:Math.min(.5,(s.critDefense||0)/100),
 accuracy:(s.accuracy||0)/100,evasion:Math.min(.3,(s.evasion||0)/100),penetration:Math.min(.5,(s.penetration||0)/100),
 attackSpeed:(1+Math.min(.6,(s.attackSpeed||0)/100))*(1+(skin.attackSpeed||0)/100),lifesteal:Math.min(.1,(s.lifesteal||0)/100),
 shield:Math.min(.3,(s.shield||0)/100),recovery:Math.min(.05,.01+(s.recovery||0)/100)
};}

// Shared food and passive energy tuning, in energy units and seconds.
export const energyRecoveryPerMinute=5;
export const burgerEnergy=100;
export const burgerPrice=1000;

export const foodPurchaseRadius=250;

export const unreadGearCount=p=>{const seen=new Set(p.gearSeenIds||[]);return (p.gear||[]).reduce((n,i)=>n+Number(!seen.has(i.uid)),0);};
