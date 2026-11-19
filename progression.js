import {retireCrewPassives} from './crew-recruitment.js';
import {skinBonus} from './assets/skin-bonuses.js';
import {specializationBonuses,specializationRankLevels} from './specialization-rules.js';
import {paidBonuses} from './economy-rules.js';
import {gearStats} from './gear-rules.js';
import {level,vehicles} from './catalog.js';
export const unlocks=[
 {level:1,panel:'Guide',name:'Освой свой район',text:'Остановись рядом с домом для захвата. Собирай кассу, нанимай банду и надевай находки. Личный дом не могут захватить.'},
 {level:2,panel:'Empire',name:'Защита зданий',text:'В Империи выбери «Защитить все» или защиту одного города. Защищённые дома нельзя перехватить.'},
 {level:3,panel:'Goals',name:'Цели и ежедневные задания',text:'Следи за целями и забирай награды. Ежедневная цель обновляется в 00:00 UTC.'},
 {level:4,panel:'Home',name:'Улучшение личного дома',text:'Выбери личный дом в Империи. Доступен существующий ремонт до двух звёзд; личный дом остаётся незахватываемым.'},
 {level:5,panel:'Gear',name:'Улучшение и Мастерская',text:'Улучшай отдельную вещь до +5 или вложи 10 вещей одной категории и редкости для создания следующей редкости в Мастерской.'},
 {level:6,panel:'Bank',name:'Банк · сбережения',text:'Вноси и снимай деньги из любой точки карты. Вклад до $100 млн приносит 1% в день; проценты собираются общей кассой.'},
 {level:6,panel:'Combat',name:'Знакомство с PvP',text:'Потренируйся в учебном бою: атаки автоматические, а «Защита» ослабляет тяжёлый удар. Учебный бой безопасен и без наград.'},
 {level:7,panel:'Gear',name:'Рынок и обмен снаряжением',text:'Продавай снаряжение другим игрокам или передавай напрямую. Характеристики и улучшения сохраняются.'},
 {level:8,panel:'Clans',name:'Картели',text:'Создай картель или вступи к союзникам. Захватывайте и защищайте плантации ради общего дохода.'},
 {level:12,panel:'Mining',name:'Майнинг-фермы',text:'Установи ферму в своём доме. Учебная установка бесплатная; доход поступает в общую кассу.'},
 {level:10,panel:'Specializations',name:'Специализации · 2 очка',text:`За 50 уровней ты получишь 20 очков специализации. Первые 2 доступны сейчас, остальные — постепенно. Выбирай навыки экспансии, экономики и боя. У каждого 5 рангов; уровни рангов: ${specializationRankLevels.join(', ')}.`}
];
unlocks.sort((a,b)=>a.level-b.level);
export const vehicleLevels={foot:1,primus:1,gt9rs:6,camry:6,huesla:10,kubatura:15,royce:20,heli:25,jet:35,drodster:40,brabus:40,rocket:50};
export function requirement(a){if(a.type==='buyVehicle'&&vehicles.find(v=>v.id===a.id)?.diamondPrice)return 1;if(['buyVehicle','craftVehicle','vehicle'].includes(a.type))return vehicleLevels[a.id]||1;return ({giveMoney:20,specializationUpgrade:10,specializationReset:10,protection:2,claimRecurringGoal:3,claimGoal:3,claimDailyGoal:3,homeUpgrade:4,gearUpgrade:5,gearCraft:5,combatTutorial:6,gearFight:6,combatAccept:6,gearList:7,gearReprice:7,gearBuy:7,gearOffer:7,gearAcceptOffer:7,clanJoin:8,clanCreate:8,delivery:4,bank:6,foodBusiness:10,taxi:10,miningGuideStart:12,miningGuideLater:12,miningGuideFinish:12,mineBuild:12,mineUpgrade:12,tune:15,enchant:15})[a.type]||1}
export function captureSeconds(p,enemy=false){const base=vehicles.find(v=>v.id===p.vehicle).seconds;return Math.max(.5,(base-(p.collections.includes('papers')?2:0))/paidBonuses(p).capture/(1+(gearStats(p).captureSpeed||0)/100+specializationBonuses(p).captureSpeed/100+(skinBonus(p).captureSpeed||0)/100))}
export function nightAt(now){const hour=new Date(now).getUTCHours();return hour>=20||hour<6}
export function migrateSystems(p){retireCrewPassives(p);if(p.energyVersion!==2){p.energy=Math.max(0,Math.min(5000,(p.energy??100)*50));p.energyVersion=2}if(p.captureTraining!==undefined){p.retiredCaptureTraining=p.captureTraining;delete p.captureTraining;}p.unlockSeen??=[];p.dailyCaptures??=0;p.captureDay??='';p.raidTarget??=null;p.miningGuide??={version:1,introSeen:false,started:false,freeUsed:false,completed:false};}
export function assertUnlocked(p,a){const required=requirement(a);if(level(p)<required&&!p.legacyAccess?.[a.type]&&!(a.type==='vehicle'&&p.garage.includes(a.id)))throw Error(`Откроется на уровне ${required}`)}

export function dailyRanking(players){return players.slice().sort((a,b)=>(b.daily||0)-(a.daily||0)||a.name.localeCompare(b.name))}

// Daily standings reset at midnight UTC, matching captureDay in the server.
export function dailyResetCountdown(now){const d=new Date(now);const end=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+1);const seconds=Math.max(0,Math.ceil((end-d.getTime())/1000));return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')}
