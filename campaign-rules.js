import {protectionFraction} from './assets/protection-rules.js';
// Shared presentation and balance only. All completion and grants are server-side.
export const campaignRules={version:3,name:'Путь к империи',protectionCredit:300,homeCredit:50,enhancementCredit:5000};
export const campaignLearningSteps=new Set(['protected','crew','home','homeUpgrade','equipped','enhanced','guard','battle','collected']);
// A finite bridge into ordinary progression, rather than repeatable FTUE rewards.
export const campaignMomentum=[{captures:100,bonus:10},{captures:100,bonus:5}];
export function campaignMomentumStatus(p){
 const used=p.campaign?.momentumCaptures||0,total=campaignMomentum.reduce((n,s)=>n+s.captures,0);let offset=0;
 for(const stage of campaignMomentum){offset+=stage.captures;if(used<offset)return {bonus:stage.bonus,stageRemaining:offset-used,remaining:total-used,total};}
 return {bonus:0,stageRemaining:0,remaining:0,total};
}
const step=(id,text,destination,help)=>({id,text,destination,help});
export const campaignChapters=[
 {name:'Первые владения',captures:5,xp:585,cash:1500,steps:[
  step('firstCapture','Захвати первый дом','Map','Подойди к доступному дому и оставайся в радиусе до конца таймера. Захват идёт и в движении; базовое время — 5 секунд. Обычный дом приносит $2 в час до бонусов.'),
  step('captures','Захвати 5 домов','Map','Окрашенные дома — твои владения. Их доход накапливается в кассах.'),
  step('empire','Посмотри свои владения','Empire','В Империи видны твои города, дома и накопленный доход.')],unlock:'Уровень 2 · защита зданий'},
 {name:'Защити свою территорию',captures:15,xp:665,cash:2000,steps:[
  step('protection','Открой защиту города','Protection',`Защита временно запрещает перехватывать твои обычные дома. Защита стоит ${protectionFraction*100}% дохода защищаемых домов за выбранное время.`),
  step('protected','Защити свои дома','Protection','Выбери город и 6 часов, проверь цену и деньги в кошельке. Защита действует на оплаченные дома; в спорных районах она не работает.'),
  step('captures','Захвати ещё 15 домов','Map','Новые дома защищаются за дополнительную оплату, если включена автозащита города.')],unlock:'Уровень 3 · ежедневные цели'},
 {name:'Работа в команде',captures:25,xp:765,cash:3000,steps:[
  step('daily','Посмотри цель дня','Daily','Ежедневные цели обновляются в 00:00 UTC. Награда за них дополняет кампанию.'),
  step('crew','Найми первого наёмника','Crew','Первый наёмник бесплатный. Теперь одновременно захватываются два дома: один тобой, второй — наёмником. Ему нужна энергия, она восстанавливается на 5 в минуту.'),
  step('captures','Захвати ещё 25 домов','Map','Остановись рядом с несколькими серыми домами и посмотри, как команда захватывает их параллельно.')],unlock:'Уровень 4 · улучшение личного дома'},
 {name:'Твоя база',captures:35,xp:885,cash:3500,steps:[
  step('home','Выбери или осмотри личный дом','Home','В Империи выбери один из своих обычных домов. Личный дом нельзя перехватить; менять его можно раз в 30 дней.'),
  step('homeUpgrade','Улучши личный дом','Home','Ремонт до двух звёзд увеличивает доход этого дома в 1,5 раза. Первый ремонт покрывает вводный купон.'),
  step('captures','Захвати ещё 35 домов','Map','Личный дом — постоянная опора, остальные дома расширяют твой доход.')],unlock:'Уровень 5 · улучшение снаряжения и Мастерская'},
 {name:'Стань сильнее',captures:45,xp:1025,cash:5000,steps:[
  step('item','Посмотри характеристики предмета','Starter','Учебный предмет уже в инвентаре. Его нельзя продать или передать. Характеристики дают реальные бонусы, а редкость и улучшения — Класс снаряжения.'),
  step('equipped','Надень снаряжение','Starter','Нажми на предмет и выбери «Надеть». Бонусы действуют только у надетых вещей.'),
  step('enhanced','Улучши предмет до +1','Starter','Первое улучшение учебного предмета покрывает купон $5 000. Следующие улучшения оплачиваются деньгами, цена каждый раз удваивается.'),
  step('workshop','Посмотри рецепт в Мастерской','Workshop','10 предметов одной категории и редкости превращаются в один следующей редкости. Можно вкладывать постепенно. Создавать предмет сейчас не нужно.'),
  step('captures','Захвати ещё 45 домов','Map','Редкие находки усиливают комплект. Обычные дома остаются основой дохода.')],unlock:'Уровень 6 · учебный бой'},
 {name:'Первый бой',captures:55,xp:1185,cash:2500,steps:[
  step('guard','Примени «Защиту» в учебном бою','Combat','Атаки идут автоматически. Нажми «Защита» перед тяжёлым ударом. Характеристики и Класс снаряжения дают преимущество, но не гарантируют победу в обычном PvP.'),
  step('battle','Победи учебного соперника','Combat','Учебная победа гарантирована, потерь нет. Обычный бой с игроком требует согласия. В спорных районах бой решает, кто удержит территорию.'),
  step('captures','Захвати ещё 55 домов','Map','Сначала укрепи экономику и комплект, потом выбирай настоящего соперника.')],unlock:'Уровень 7 · рынок игроков'},
 {name:'Торговые связи',captures:65,xp:1365,cash:3500,steps:[
  step('market','Открой рынок снаряжения','MarketGear','Здесь игроки продают найденные вещи с уже выпавшими характеристиками. Новые характеристики при покупке не создаются.'),
  step('listing','Осмотри предложение','Listing','Смотри на характеристики и цену, а не только на редкость. Если рынок пуст, доступен учебный пример без покупки.'),
  step('compare','Сравни с твоим комплектом','Compare','Разница характеристик показывает реальную пользу замены. Учебный пример не является товаром.'),
  step('trade','Посмотри прямой обмен','Trade','Вещь можно предложить конкретному игроку. Сделка не требуется: переход в раздел познакомит с обменом.'),
  step('captures','Захвати ещё 65 домов','Map','Доход домов помогает покупать подходящие вещи у игроков.')],unlock:'Уровень 8 · знакомство с картелями'},
 {name:'Союзники',captures:75,xp:1565,cash:3000,steps:[
  step('clans','Посмотри раздел картелей','Clans','Картели объединяют союзников и делят доход плантаций. Для кампании достаточно осмотреть раздел — вступать необязательно.'),
  step('social','Посмотри рейтинг игроков','Ranking','Находи других игроков через рейтинг и их карточки. Вступать в картель не обязательно.'),
  step('captures','Захвати ещё 75 домов','Map','Развиваться можно самостоятельно. Союзники помогут выбирать общие цели.')],unlock:'Уровень 9 · расширение империи'},
 {name:'Начало империи',captures:85,xp:1785,cash:4000,gearRarity:'rare',steps:[
  step('collected','Собери доход домов','Income','Кассы наполняются постепенно. Кнопка снизу собирает накопленное. В кампании можно сделать это раньше — действие зачтётся.'),
  step('improvement','Осмотри доступное улучшение транспорта','Garage','Примус стоит $3 000 и едет 80 км/ч вместо 20 км/ч пешком. Покупать машину для главы не обязательно.'),
  step('captures','Захвати ещё 85 домов','Map','После кампании выбирай свои цели: ежедневные задания, больше наёмников, транспорт, снаряжение или спорные районы.')],unlock:'Уровень 10 · первые 2 очка специализации'}
];
// Existing campaigns keep their accepted objectives and reward schedule.
const expandedTargets=[10,25,40,55,70,85,100,115,130];
export const expandedCampaignChapters=campaignChapters.map((ch,i)=>({...ch,captures:expandedTargets[i],xp:ch.xp-(expandedTargets[i]-ch.captures)*5,steps:ch.steps.map(s=>s.id==='captures'?{...s,text:'Захвати '+(i?'ещё ':'')+expandedTargets[i]+' домов'}:s)}));
export const campaignChaptersFor=p=>p?.campaign?.version>=3?expandedCampaignChapters:campaignChapters;
export const campaignCaptureTarget=(index,p)=>campaignChaptersFor(p).slice(0,index+1).reduce((n,c)=>n+c.captures,0);
export function campaignUpgradeCredit(p,item){return item.campaignStarter&&item.upgrade===0&&p.campaign?.active?Math.min(p.campaign.enhancementCredit||0,5000):0;}
export const campaignTotalCaptures=campaignCaptureTarget(8);
export function campaignStepDone(p,index,id){
 const c=p.campaign;if(!c)return false;
 if(id==='captures')return c.captures>=campaignCaptureTarget(index,p);
 if(id==='firstCapture')return c.captures>=1;
 if(c.learningVersion===2&&campaignLearningSteps.has(id)&&index>=c.chapter)return !!c.facts?.[id]&&!!c.learned?.[id];
 return !!(c.facts?.[id]||c.visits?.[id]);
}
export function campaignReady(p){const c=p.campaign,chapters=campaignChaptersFor(p);return !!c?.active&&!c.completedAt&&!!chapters[c.chapter]&&chapters[c.chapter].steps.every(s=>campaignStepDone(p,c.chapter,s.id));}
export function campaignObjective(p){const c=p.campaign;if(!c?.active||c.completedAt)return null;const chapter=campaignChaptersFor(p)[c.chapter];return chapter?.steps.find(s=>!campaignStepDone(p,c.chapter,s.id))||(chapter?{id:'claim',text:'Забери награду главы',destination:'Campaign'}:null);}
