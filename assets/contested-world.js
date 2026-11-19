import {inStreamedRegion as inUSABox} from './world-stream.js';
// Real building footprints and roads: OpenStreetMap contributors, ODbL-1.0.
import {moscowContestedZone} from './contested/moscow-manifest.js';
import {realContestedZones} from './contested-manifest.js';
export const contestedRules=Object.freeze({limit:1000,houses:1000,rate:10,windowMs:300000,cooldownMs:60000,rewardedCaptures:100});
const order=['hudson','pacific','thames','old-port','spree','bosphorus','oasis','strait','neon','harbour','moscow'];
export const contestedZones=[...realContestedZones,moscowContestedZone].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
export function contestedZoneAt(pos){return pos&&contestedZones.find(z=>pos[0]>=z.bounds[0]&&pos[0]<=z.bounds[2]&&pos[1]>=z.bounds[1]&&pos[1]<=z.bounds[3])||null;}
export function playablePosition(pos){return Array.isArray(pos)&&pos.length===2&&pos.every(Number.isFinite)&&((pos[0]>=34.15&&pos[0]<=35.95&&pos[1]>=29.4&&pos[1]<=33.5)||!!contestedZoneAt(pos)||inUSABox(pos));}
export const sectorKey=q=>q?.contestedZone?`${q.contestedZone}:${q.sector}`:null;
export const pointBaseRate=(q,o)=>q?.contestedZone?contestedRules.rate:2*(o?.stars===2?1.5:1)*(o?.security?.5:1);
export const districtBoundary=z=>z.boundary;
