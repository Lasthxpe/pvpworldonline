import {distance} from './navigation.js';

// Fixed, shared world geometry. Never follow a player or reset on restart.
export const safeZones=[{id:'quiet-quarter',name:'Тихий квартал',city:'Тель-Авив',center:[34.7707,32.0682],radius:90},{id:'moscow-arrival',name:'Тихий двор',city:'Москва',center:[37.6176,55.7558],radius:90}];
export const combatLockMs=20000;
export const zoneAt=(pos,zones=safeZones)=>zones.find(z=>distance(pos,z.center)<=z.radius)||null;
export function safetyStatus(p,now=Date.now(),zones=safeZones){
 const zone=zoneAt(p.pos,zones),remaining=Math.max(0,(p.combatUntil||0)-now);
 const nearest=zones.reduce((best,z)=>{const edge=distance(p.pos,z.center)-z.radius;return !best||edge<best.edge?{zone:z,edge}:best;},null);
 return {zoneId:zone?.id||null,name:zone?.name||null,safe:!!zone&&!remaining,combatRemaining:remaining,
  leaving:!!zone&&distance(p.pos,zone.center)>zone.radius-25,
  nearby:!zone&&nearest?.edge<=40?nearest.zone.name:null};
}
export function hostileCaptureBlocked(g,p,q){
 const owner=g.state.owned[q.id]?.owner;
 return !!owner&&owner!==p.id&&!!(zoneAt(q.center)||zoneAt(p.pos));
}
// Shared entry point for the upcoming combat system: check before damage,
// then mark BOTH participants on every successful hit, never on a rejected hit.
export function canFight(a,b,now=Date.now()){
 return a.id!==b.id&&!safetyStatus(a,now).safe&&!safetyStatus(b,now).safe;
}
export function markCombat(a,b,now=Date.now()){
 if(!canFight(a,b,now))return false;
 a.combatUntil=b.combatUntil=now+combatLockMs;return true;
}
export function safeZoneGeoJSON(){return {type:'FeatureCollection',features:safeZones.map(z=>({type:'Feature',properties:{id:z.id,name:'🛡 '+z.name},geometry:{type:'Polygon',coordinates:[Array.from({length:65},(_,i)=>{const a=i/64*Math.PI*2;return [z.center[0]+Math.cos(a)*z.radius/(111320*Math.cos(z.center[1]*Math.PI/180)),z.center[1]+Math.sin(a)*z.radius/111320];})]}}))};}
