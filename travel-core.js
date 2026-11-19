import {defensiveTravelQuote,payDefensiveTravel} from './cartel-development-core.js';
import {plantationLanding} from './cartel-core.js';
import {playablePosition,contestedZoneAt} from './assets/contested-world.js';
import {districtLanding} from './assets/contested-routing.js';
import {distance} from './navigation.js';
import {vehicles} from './catalog.js';
import {travelStatus,freeTravelCooldown} from './travel-rules.js';

export function travelQuote(g,p,to,now=Date.now()){
 if(!playablePosition(to))throw Error('Выбери место в Израиле, США, Москве или спорном районе');
 if(p.combatUntil>now)throw Error('Перемещение недоступно в бою · ещё '+Math.ceil((p.combatUntil-now)/1000)+' с');
 const vehicle=vehicles.find(v=>v.id===p.vehicle);
 const approach=plantationLanding(g,p,to);
 const landing=approach|| (g.world?.isUS(to)?g.world.nearest(to,vehicle?.air?3:p.vehicle==='foot'?0:1)?.point:contestedZoneAt(to)?(vehicle?.air?[...to]:districtLanding(g,to,p.vehicle==='foot'?0:1)):vehicle?.air?[...to]:g.router.nearest?.(to,p.vehicle==='foot'?0:1)?.point);
 if(!landing||distance(landing,to)>1000)throw Error('Рядом нет доступной дороги. Выбери другое место');
 if(distance(p.pos,landing)<20)throw Error('Ты уже рядом с выбранным местом');
 const status=travelStatus(p,now);return {...status,subsidy:defensiveTravelQuote(g,p,to,status.price,now),to:[...landing],requested:[...to],distance:distance(p.pos,landing),snapped:distance(landing,to)>5};
}
export function quickTravel(g,p,a,now=Date.now()){
 if(typeof a.requestId!=='string'||!/^[a-zA-Z0-9-]{8,64}$/.test(a.requestId))throw Error('Не удалось подтвердить перемещение. Попробуй ещё раз');
 const receipt=p.quickTravelReceipts?.find(r=>r.id===a.requestId);
 if(receipt){if(JSON.stringify(receipt.requested)!==JSON.stringify(a.to))throw Error('Этот запрос уже использован');return receipt;}
 const quote=travelQuote(g,p,a.to,now);
 const subsidized=a.useCartelSubsidy===true&&!quote.free;if(subsidized&&(!quote.subsidy.eligible||a.subsidyCents!==quote.subsidy.cents))throw Error('Субсидия изменилась. Проверь условия перемещения заново');const price=subsidized?quote.subsidy.playerPrice:quote.price;
 if(a.price!==price)throw Error('Стоимость перемещения изменилась. Подтверди новую цену');
 // All validation precedes mutations; a paid trip never postpones the free trip.
 g.spend(p,price);if(subsidized)payDefensiveTravel(g,p,quote.subsidy,now);if(quote.free)p.nextFreeTravelAt=now+freeTravelCooldown;
 p.pos=[...quote.to];p.route=[];p.jobs=[];p.raidTarget=null;p.delivery=null;
 g.beginMotion(p,[]);p.motion.teleport=true;
 const result={id:a.requestId,requested:[...a.to],to:[...quote.to],price,subsidyCents:subsidized?quote.subsidy.cents:0,at:now};
 p.quickTravelReceipts=[...(p.quickTravelReceipts||[]),result].slice(-64);return result;
}
