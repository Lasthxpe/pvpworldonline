import {distance} from './navigation.js';
export const freeTravelCooldown=60*60*1000;
export const paidTravelCost=10000;
export const quickTravelCameraDistance=1000;
export function offerQuickTravel(center,player){return !!center&&!!player&&distance(center,player)>=quickTravelCameraDistance;}
export function travelStatus(p,now=Date.now()){
 const nextFreeAt=p.nextFreeTravelAt||0,remaining=Math.max(0,nextFreeAt-now);
 return {nextFreeAt,remaining,free:remaining===0,price:remaining?paidTravelCost:0};
}
export function travelCountdown(ms){const seconds=Math.max(0,Math.ceil(ms/1000));return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');}
