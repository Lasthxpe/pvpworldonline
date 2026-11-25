import {skinBonus} from './assets/skin-bonuses.js';
import {headquartersAt} from './headquarters-rules.js';
import {publicHeadquarters,headquartersEligibility} from './cartel-development-core.js';
import {protectionUntil as coveredUntil} from './assets/protection-rules.js';
import {specializationBonuses} from './specialization-rules.js';
import {paidBonuses} from './economy-rules.js';
import {buildingCaptureDistance,isCaptureFootprint} from './capture-geometry.js';
import {capturePermit,contestedCount} from './contested-core.js';
import {pointBaseRate,contestedRules} from './assets/contested-world.js';
import {foodPosition} from './food-core.js';
import {gearStats,burgerEnergy,burgerPrice,foodPurchaseRadius} from './gear-rules.js';
import {zoneAt,hostileCaptureBlocked} from './safe-zones.js';
import {radius,crewCap} from './catalog.js';
import {distance} from './navigation.js';
import {captureSeconds} from './progression.js';

// Return only the selected building's public status, never player save records.
export function pointDetails(g,p,id,now=Date.now()){
 const q=g.pointById.get(String(id));if(!q)throw Error('Здание не найдено');
 const o=g.state.owned[q.id],owner=g.state.players[o?.owner],homeOwner=Object.values(g.state.players).find(x=>x.homePoint===q.id);
 const city=q.city||'tel-aviv',protectionUntil=coveredUntil(owner,q),own=o?.owner===p.id;
 const headquarters=publicHeadquarters(g,headquartersAt(g,q.id)),headquartersPlacement=headquartersEligibility(g,p,q.id,now);
 const permit=capturePermit(g,p,q,now);const rate=pointBaseRate(q,o)*(1+(gearStats(owner||p).income||0)/100)*paidBonuses(owner||p).income*(1+specializationBonuses(owner||p).income/100+(skinBonus(owner||p).income||0)/100);
 const food=!!q.food,foodDistance=food?distance(p.pos,foodPosition(q)):Infinity,d=buildingCaptureDistance(g,q,p.pos),inRange=d<=radius(p),safeZone=zoneAt(q.center),safeBlocked=hostileCaptureBlocked(g,p,q),blocked=!!headquarters||!!homeOwner||protectionUntil>now||safeBlocked;
 return {headquarters,headquartersPlacement,contested:q.contestedZone?{zone:q.contestedZone,sector:q.sector+1,owned:contestedCount(g,p),limit:contestedRules.limit,reason:permit.reason||null,challenge:!!permit.challenge,until:permit.until||0}:null,id:q.id,name:q.name||null,city,cityName:q.cityName||'Тель-Авив',center:[...q.center],
  ownerId:o?.owner||null,ownerName:owner?.name||null,ownerColor:owner?.color||'#adb2b5',
  own,safeZone:safeZone?.name||null,safeBlocked,home:!!homeOwner,homeOwnerId:homeOwner?.id||null,protectionUntil,
  capturable:!own&&!blocked&&permit.allowed&&isCaptureFootprint(g,q),distance:d,inRange,captureSeconds:captureSeconds(p,!!o?.owner&&!own),
  captureSlots:1+(p.energy>=1?Math.min(p.crew,crewCap(p)):0),
  rate,cash:(o?.cash||0)+(o?.tradeCash||0),stars:o?.stars||1,security:!!o?.security,
  repairCost:inRange?25:50,mine:o?.mine?{level:o.mine.level,cash:o.mine.cash||0}:null,
  food:food?{name:q.foodName||'Фастфуд',center:foodPosition(q),inRange:foodDistance<=foodPurchaseRadius,energy:burgerEnergy*(1+(gearStats(p).food||0)/100),price:burgerPrice,business:!!o?.foodBusiness}:null,
  homeChangeAt:p.homeMoves>0?(p.homeChangedAt||0)+30*86400000:0,now};
}
