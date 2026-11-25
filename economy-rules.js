// Prices and balances use integer cents: 100 cents = 1 diamond = $1 purchase value.
export const shopProducts=Object.freeze([
 {id:'welcome',name:'Первый квартал',group:'growth',price:499,once:true,kind:'welcome',description:'3 дня Премиума, 2 наёмника в резерв, 5 обычных комплектов улучшения.'},
 {id:'premium30',name:'Премиум · 30 дней',group:'premium',price:999,kind:'premium',days:30,description:'Захват ×1,5, шанс снаряжения ×1,5, доход домов ×1,5, 60 объявлений, 1 час автозахвата за 24 часа, без накопления; безлимитная энергия на время сеанса.'},
 {id:'premium90',name:'Премиум · 90 дней',group:'premium',price:1999,kind:'premium',days:90,description:'Те же бонусы Премиума на 90 дней. Продление добавляется к оставшемуся сроку.'},
 {id:'boost24',name:'Рывок · 24 часа',group:'growth',price:799,kind:'boost',days:1,description:'+100% скорости захвата и +75% к базовому шансу снаряжения. С Премиумом: ×2,5 и ×2,25. Повторная покупка продлевает срок.'},
 {id:'crew5',name:'Отряд · 5 наёмников',group:'growth',price:1499,kind:'crew',count:5,description:'5 наёмников. Сразу заполняют свободные места; остальные автоматически вступают в отряд с ростом уровня. Максимум 100 постоянных наёмников.'},
 {id:'crew25',name:'Бригада · 25 наёмников',group:'growth',price:4999,kind:'crew',count:25,description:'25 наёмников. Свободные места заполняются сразу, остальные автоматически вступают в отряд с ростом уровня.'},
 {id:'vehicle-gt9rs',name:'GT9RS',group:'vehicles',price:5000,kind:'vehicle',vehicle:'gt9rs',level:1,description:'Постоянный GT9RS за 50 алмазов. Сразу в гараж; характеристики и цена совпадают с предложением в Гараже.'},
 {id:'vehicle-heli',name:'Вертолёт',group:'vehicles',price:2499,kind:'vehicle',vehicle:'heli',level:1,description:'Прямой полёт и большой радиус. Можно использовать сразу, независимо от уровня.'},
 {id:'vehicle-jet',name:'Джет',group:'vehicles',price:4999,kind:'vehicle',vehicle:'jet',level:1,description:'Постоянный джет. Доступен сразу; параметры совпадают с игровым транспортом.'},
 ...[['common','Обычные',299],['uncommon','Необычные',599],['rare','Редкие',1499],['epic','Эпические',4999]].map(([rarity,name,price])=>({id:'supplies-'+rarity,name:name+' комплекты · 5',group:'gear',price,kind:'supplies',rarity,count:5,description:'5 гарантированных улучшений подходящей редкости без оплаты наличными. Использование привязывает предмет к аккаунту. Максимум +5.'}))
]);
export function commerce(p){return p.commerce||{};}
export function paidBonuses(p,now=Date.now()){
 const e=commerce(p),premium=(e.premiumUntil||0)>now,boost=(e.boostUntil||0)>now;
 return {premium,boost,capture:1+(premium?.5:0)+(boost?1:0),loot:1+(premium?.5:0)+(boost?.75:0),income:premium?1.5:1,storage:premium?100:0,listings:premium?60:30};
}
export const diamondValue=cents=>(Math.max(0,cents||0)/100).toLocaleString('ru-RU',{maximumFractionDigits:2});

export const hireCost=p=>p.crew===0?0:Math.round(500*2**Math.min(p.crew,5)*1.065**Math.max(0,p.crew-5)/10)*10;

export const firstCollectionBonus=500;
export const totalCashbox=p=>['box','mineBox','bankBox','taxiBox','displayBox'].reduce((n,key)=>n+(Number(p[key])||0),0);
