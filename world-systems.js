import {autoCaptureEnergy} from './assets/auto-capture-rules.js';
import {awardFirstCollection} from './income-collection.js';
import {syncFirstVehicle} from './first-vehicle-core.js';
import {distributeFood} from './food-distribution.js';
import {ownedRows,setOwnedValue,checkpointOwned} from './ownership-index.js';
import {skinBonus} from './assets/skin-bonuses.js';
import {specializationBonuses} from './specialization-rules.js';
import {recordGoal} from './goals-core.js';
import {buildingCaptureDistance,isCaptureFootprint} from './capture-geometry.js';
import {campaignCapture} from './campaign-core.js';
import {captureXP} from './xp-core.js';
import {capturePermit,contestedCount} from './contested-core.js';
import {pointBaseRate} from './assets/contested-world.js';
import {foodPosition} from './food-core.js';
import {foodBusinessPrice,burgerPurchase} from './assets/food-purchase-rules.js';
import {paidBonuses} from './economy-rules.js';
import {captureGear} from './gear-core.js';
import {gearStats,maxCrewEnergy,burgerEnergy,burgerPrice,foodPurchaseRadius} from './gear-rules.js';
import {hostileCaptureBlocked} from './safe-zones.js';
import {newCityProtectionNotice} from './assets/protection-rules.js';
import {protectedPoint} from './empire-core.js';
import {distance} from './navigation.js';
import {radius,vehicleCashHours} from './catalog.js';
import {migrateSystems,assertUnlocked,captureSeconds,unlocks} from './progression.js';
export function prepareWorld(g){for(const p of Object.values(g.state.players))migrateSystems(p);const preservedFood=new Set();for(const id in g.state.owned)if(g.state.owned[id].foodBusiness)preservedFood.add(id);g.foodPoints=distributeFood(g.points,{preserve:preservedFood});if(!g.foodPoints.length){const fallback=g.points.slice().sort((a,b)=>distance(a.center,[34.776,32.067])-distance(b.center,[34.776,32.067]))[0];if(fallback){fallback.food=true;g.foodPoints=[fallback];}}g.foodPoint=g.foodPoints[0];if(!g.state.pointCashVersion){for(const p of Object.values(g.state.players)){const owned=Object.values(g.state.owned).filter(o=>o.owner===p.id);for(const o of owned)o.cash=(p.box||0)/owned.length;if(owned.length)p.box=0;}g.state.pointCashVersion=1;}syncBoxes(g)}
export function syncBoxes(g){for(const p of Object.values(g.state.players)){p.box=0;p.mineBox=0;}for(const id in g.state.owned){const o=g.state.owned[id],p=g.state.players[o.owner];if(p){p.box+=(o.cash||0)+(o.tradeCash||0);p.mineBox+=o.mine?.cash||0;}}}
export const passiveIncomeFactor=p=>(1+(gearStats(p).income||0)/100)*paidBonuses(p).income*(1+specializationBonuses(p).income/100+(skinBonus(p).income||0)/100);
export const passiveIncomeCap=p=>vehicleCashHours(p.vehicle);
function accrueOwned(g,id,o,p,dt,endAt,factor=passiveIncomeFactor(p)){
 const start=o.incomeAt??(endAt??Date.now())-dt*1000,end=endAt??start+dt*1000,elapsed=Math.max(0,Math.min(172800,(end-start)/1000)),cap=passiveIncomeCap(p),base=pointBaseRate(g.pointById.get(id),o);let cash=o.cash||0;
 const add=(seconds,mult)=>{cash+=Math.max(0,Math.min(base*mult*cap-cash,base*mult*seconds/3600));};
 // A saved baseline may precede Premium expiry; preserve both online and offline
 // production at the factor that actually applied on either side of that expiry.
 const expiry=p.commerce?.premiumUntil||0;if(endAt!==null&&o.incomeFactor>factor&&expiry>start&&expiry<end){add(Math.min(elapsed,(expiry-start)/1000),o.incomeFactor);add(Math.min(elapsed,(end-expiry)/1000),factor);}else add(elapsed,factor);
 setOwnedValue(g,id,o,'cash',cash);if(o.mine){const mineStart=o.mine.incomeAt??start,mineElapsed=Math.max(0,Math.min(172800,(end-mineStart)/1000));setOwnedValue(g,id,o.mine,'cash',Math.min(50*o.mine.level*24,(o.mine.cash||0)+50*o.mine.level*mineElapsed/3600));setOwnedValue(g,id,o.mine,'incomeAt',Math.max(mineStart,end));}setOwnedValue(g,id,o,'incomeAt',Math.max(start,end));setOwnedValue(g,id,o,'incomeFactor',factor);setOwnedValue(g,id,o,'incomeCap',cap);
}
export function settleOwnerIncome(g,p,at=g.clock){let box=0,mines=0;const factor=passiveIncomeFactor(p);for(const [id,o]of ownedRows(g,p.id)){accrueOwned(g,id,o,p,0,at,factor);box+=(o.cash||0)+(o.tradeCash||0);mines+=o.mine?.cash||0;}p.box=box;if(p.mineBox!==undefined||mines>0)p.mineBox=mines;}
export function settlePointIncome(g,id,at=g.clock){const o=(g._transaction?.original||g.state).owned[id],p=o&&g.state.players[o.owner];if(!p)return;const before=o.cash||0,mine=o.mine?.cash||0;accrueOwned(g,id,o,p,0,at);p.box+=(o.cash||0)-before;p.mineBox=(p.mineBox||0)+(o.mine?.cash||0)-mine;}
export function checkpointOwnerIncome(g,p){const factor=passiveIncomeFactor(p),cap=passiveIncomeCap(p);for(const [id,o]of ownedRows(g,p.id)){setOwnedValue(g,id,o,'incomeFactor',factor);setOwnedValue(g,id,o,'incomeCap',cap);checkpointOwned(g,id);}p.passiveIncomeProfile=factor+':'+cap;}
export function accruePoints(g,dt,endAt=null){
 if(g.passiveIncomeBatchSize&&endAt!==null){
  const profiles=new Map(Object.values(g.state.players).map(p=>[p.id,passiveIncomeFactor(p)]));
  // Connected players get exact cashbox totals; offline/bot houses are refreshed
  // in small slices, without changing their production or collection caps.
  g._incomeLiveAt??=new Map();
  for(const id of g.online||[]){const p=g.state.players[id];if(p&&endAt-(g._incomeLiveAt.get(id)||0)>=1000){settleOwnerIncome(g,p,endAt);g._incomeLiveAt.set(id,endAt);}}
  if(!g._incomeRows)g._incomeRows=ownedRows(g);
  for(let i=0;i<g.passiveIncomeBatchSize;i++){
   let next=g._incomeRows.next();if(next.done){g._incomeRows=ownedRows(g);break;}
   const [id,o]=next.value,p=g.state.players[o.owner];if(!p||g.online?.has(p.id))continue;
   const before=o.cash||0,mine=o.mine?.cash||0;
   accrueOwned(g,id,o,p,dt,endAt,profiles.get(p.id));
   p.box+=(o.cash||0)-before;p.mineBox=(p.mineBox||0)+(o.mine?.cash||0)-mine;
  }
  return;
 }
const profiles=new Map(Object.values(g.state.players).map(p=>[p.id,{factor:passiveIncomeFactor(p),profile:passiveIncomeFactor(p)+':'+passiveIncomeCap(p)}])),boxes=new Map(),mines=new Map();for(const [id,o]of ownedRows(g)){const p=g.state.players[o.owner];if(!p)continue;accrueOwned(g,id,o,p,dt,endAt,profiles.get(p.id).factor);boxes.set(o.owner,(boxes.get(o.owner)||0)+(o.cash||0)+(o.tradeCash||0));mines.set(o.owner,(mines.get(o.owner)||0)+(o.mine?.cash||0));}for(const p of Object.values(g.state.players)){p.box=boxes.get(p.id)||0;p.mineBox=mines.get(p.id)||0;const profile=profiles.get(p.id).profile;if(p.passiveIncomeProfile&&p.passiveIncomeProfile!==profile)checkpointOwnerIncome(g,p);p.passiveIncomeProfile=profile;}}
export function capturePoint(g,p,q,slot){if(p.captureIntroPending||!isCaptureFootprint(g,q))return false;if(['US','RU'].includes(q.country)&&buildingCaptureDistance(g,q,p.pos)>radius(p))return false;if(g.state.owned[q.id]?.owner===p.id||protectedPoint(g,q)||hostileCaptureBlocked(g,p,q)||!capturePermit(g,p,q).allowed)return false;settlePointIncome(g,q.id);const old=g.state.owned[q.id],transferred=(old?.cash||0)+(old?.tradeCash||0),miningTransferred=old?.mine?.cash||0;if(old&&old.owner!==p.id){const previous=g.state.players[old.owner];if(previous){previous.box=Math.max(0,previous.box-transferred);previous.mineBox=Math.max(0,(previous.mineBox||0)-miningTransferred);previous.progressPoints=Math.max(previous.progressPoints||0,previous.captured+Math.floor(previous.earned/500));const policy=previous.protectionPolicy?.[q.city||'tel-aviv'];if(policy)delete policy.covered[q.id];previous.captured=Math.max(0,previous.captured-1);}}if(q.contestedZone){g.contestedCounts.set(p.id,contestedCount(g,p)+1);if(old?.owner)g.contestedCounts.set(old.owner,Math.max(0,(g.contestedCounts.get(old.owner)||0)-1));}g.state.owned[q.id]={stars:1,security:false,cash:0,...old,owner:p.id,...(['US','RU'].includes(q.country)?{mapPoint:q,captureOrigin:{pos:[...p.pos],radius:radius(p),slot,at:Date.now()}}:{}),...(q.geometry?{}:{territoryFootprint:g.captureIndex?.geometry(q)||old?.territoryFootprint}),incomeCollectionRevision:p.houseCollectionRevision||0,...(old?.mine?{mine:{...old.mine,incomeAt:g.clock,incomeCollectionRevision:p.mineCollectionRevision||0}}:{}),incomeAt:g.clock,incomeFactor:passiveIncomeFactor(p),incomeCap:passiveIncomeCap(p)};newCityProtectionNotice(p,q,g.clock);p.lifetimeCaptures=Math.max(p.lifetimeCaptures||0,p.captured)+1;p.captured++;if(!autoCaptureEnergy(p,g.clock)&&(p.crew>0||(gearStats(p).crew||0)>0))p.energy=Math.max(0,p.energy-(Math.random()<(gearStats(p).efficiency||0)/100?0:1*(1-specializationBonuses(p).efficiency/100)));const day=new Date().toISOString().slice(0,10);if(p.captureDay!==day){p.captureDay=day;p.dailyCaptures=0}p.dailyCaptures++;if(p.raidTarget===q.id)p.raidTarget=null;p.box+=transferred;p.mineBox=(p.mineBox||0)+miningTransferred;const earnedXP=captureXP(g,p,q);if(earnedXP>0)recordGoal(p,'captures',q.id);captureGear(g,p,q);campaignCapture(g,p,q,earnedXP>0);g.onReferralCapture?.(p,q,earnedXP>0);syncFirstVehicle(g,p);return true;}
export function systemsCommand(g,p,a){migrateSystems(p);assertUnlocked(p,a);const q=(g.pointById?g.pointById.get(a.id):g.points.find(q=>q.id===a.id)),o=g.state.owned[a.id];switch(a.type){
 case 'collectPoint':{if(o?.owner!==p.id)throw Error('Это не твоё здание');const amount=(o.cash||0)+(o.tradeCash||0);if(amount<=0)throw Error('Касса здания пуста');o.cash=0;o.tradeCash=0;p.box=Math.max(0,p.box-amount);g.earn(p,amount,'buildingIncome');awardFirstCollection(g,p,amount);return true;}
 case 'unlockSeen':if(!unlocks.some(u=>String(u.level)===a.id))throw Error('Unknown unlock');if(!p.unlockSeen.includes(a.id))p.unlockSeen.push(a.id);return true;
 case 'raid':if(q&&hostileCaptureBlocked(g,p,q))throw Error('В безопасной зоне нельзя захватывать чужие здания');if(q&&protectedPoint(g,q))throw Error('Дом под защитой');if(!isCaptureFootprint(g,q)||!o||o.owner===p.id)throw Error('Выбери чужой дом');if(buildingCaptureDistance(g,q,p.pos)>radius(p))throw Error('Дом вне зоны захвата');p.raidTarget=q.id;p.route=[];return true;
 case 'burger':if(!q?.food||distance(p.pos,foodPosition(q))>foodPurchaseRadius)throw Error('Подойди к фастфуду на '+foodPurchaseRadius+' м');if(p.energy>=maxCrewEnergy(p))throw Error('Энергия полная');{const purchase=burgerPurchase(p,a.count===undefined?1:a.count);g.spend(p,purchase.cost);p.energy=Math.min(maxCrewEnergy(p),p.energy+purchase.energy);const store=g.state.owned[q.id];if(store?.foodBusiness)store.tradeCash=(store.tradeCash||0)+purchase.cost*.1;}syncBoxes(g);return true;
 case 'foodBusiness':if(!q?.food||o?.owner!==p.id)throw Error('Нужна своя точка фастфуда');if(o.foodBusiness)throw Error('Бизнес уже открыт');g.spend(p,foodBusinessPrice);o.foodBusiness=true;return true;
 case 'miningGuideStart':p.miningGuide.introSeen=true;p.miningGuide.started=!p.miningGuide.completed;if(!(p.progressionSeen??=[]).includes(12))p.progressionSeen.push(12);return true;
 case 'miningGuideLater':p.miningGuide.introSeen=true;p.miningGuide.started=false;if(!(p.progressionSeen??=[]).includes(12))p.progressionSeen.push(12);return true;
 case 'miningGuideFinish':if(!p.miningGuide.freeUsed)throw Error('Сначала установи учебную ферму');p.miningGuide.started=false;p.miningGuide.completed=true;return true;
 case 'mineBuild':if(!q||o?.owner!==p.id)throw Error('Нужно своё здание');if(o.mine)throw Error('Ферма уже есть');if(a.tutorial!==undefined&&typeof a.tutorial!=='boolean')throw Error('Неверный способ установки');if(a.tutorial){if(!p.miningGuide.started||p.miningGuide.freeUsed)throw Error('Бесплатная установка уже использована или обучение не начато');p.miningGuide.freeUsed=true;p.miningGuide.pointId=q.id;}else g.spend(p,5000);o.mine={level:1,cash:0,incomeAt:g.clock,incomeCollectionRevision:p.mineCollectionRevision||0};return true;
 case 'mineUpgrade':if(o?.owner!==p.id||!o.mine||o.mine.level>=5)throw Error('Ферма недоступна');g.spend(p,5000*(o.mine.level+1));o.mine.level++;return true;
 case 'mineCollect':if(o?.owner!==p.id||!o.mine||o.mine.cash<=0)throw Error('Касса пуста');{const amount=o.mine.cash;g.earn(p,amount,'miningIncome');o.mine.cash=0;p.mineBox=Math.max(0,(p.mineBox||0)-amount);}return true;
 case 'buyItem':if(/^energy-/.test(a.id))throw Error('Энергетики сняты с продажи. Посети фастфуд.');return false;
 case 'drink':throw Error('Энергию теперь восстанавливает бургер в фастфуде');
 default:return false;}}
