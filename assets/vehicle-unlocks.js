import {vehicles} from '../catalog.js';
import {vehicleLevels} from '../progression.js';
import {characterLevel} from '../xp-rules.js';
export function availableVehicleUnlocks(p,includeOwned=false){
 const level=characterLevel(p);
 return vehicles.filter(v=>!v.diamondPrice&&(vehicleLevels[v.id]||1)>1&&vehicleLevels[v.id]<=level&&(includeOwned||!p.garage?.includes(v.id))).map(v=>v.id);
}
export function unreadVehicleUnlocks(p){const seen=new Set(p.vehicleUnlockSeen||[]);return availableVehicleUnlocks(p).filter(id=>!seen.has(id));}
export function acknowledgeVehicleUnlocks(p,ids){
 const eligible=new Set(availableVehicleUnlocks(p,true));
 if(!Array.isArray(ids)||ids.length>vehicles.length||ids.some(id=>typeof id!=='string'||!eligible.has(id)))throw Error('Этот транспорт ещё не открыт');
 p.vehicleUnlockSeen=[...new Set([...(p.vehicleUnlockSeen||[]),...ids])];
}
