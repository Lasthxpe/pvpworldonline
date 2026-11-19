import {contestedZoneAt} from './contested-world.js';
export function districtRoute(g,from,to,air=false,mode=0){
 const z=contestedZoneAt(to);if(!z||contestedZoneAt(from)?.id!==z.id)return null;
 return air?{points:[[...from],[...to]]}:g.districtRouters?.get(z.id)?.route(from,to,mode)||null;
}
export function districtLanding(g,to,mode=0){const z=contestedZoneAt(to);return z?g.districtRouters?.get(z.id)?.nearest(to,mode)?.point:null;}
