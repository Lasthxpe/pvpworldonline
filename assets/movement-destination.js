import {playablePosition,contestedZoneAt} from './contested-world.js';
import {sameStreamedRegion} from './world-stream.js';
const israel=p=>p[0]>=34.15&&p[0]<=35.95&&p[1]>=29.4&&p[1]<=33.5;
// Never silently turn a click in a newly visited country into an Israel route.
export function movementDestination(from,to,air=false){
 if(!playablePosition(to))throw Error('Выбери дорогу в доступном регионе');
 const same=sameStreamedRegion(from,to)||israel(from)&&israel(to)||contestedZoneAt(from)?.id&&contestedZoneAt(from)?.id===contestedZoneAt(to)?.id;
 if(!same&&!air)throw Error('Между этими местами нет связанной дорожной сети');
 return [...to];
}
