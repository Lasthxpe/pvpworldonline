import {mapAircraftScale} from './map-presentation.js';
// A generous screen-space hit region follows the model, including its height above the road.
export function playerAtPoint(players,project,point,{selfId,zoom=18,mobile=false}={}){
 let best=null,bestScore=Infinity;
 for(const p of players){if(p.id===selfId||p.distant)continue;const ground=project(p.pos),metresPerPixel=156543.03392*Math.cos(p.pos[1]*Math.PI/180)/2**zoom,foot=p.vehicle==='foot',width=Math.max(mobile?34:26,Math.min(mapAircraftScale(p.vehicle)>1?100:52,(foot?6:10.5*mapAircraftScale(p.vehicle))/metresPerPixel+12)),height=Math.max(foot?26:12,Math.min(88,(foot?22:5)/metresPerPixel));
  const cy=ground.y-height/2,ry=height/2+(mobile?24:18),score=((point.x-ground.x)/width)**2+((point.y-cy)/ry)**2;
  if(score<=1&&score<bestScore){best=p;bestScore=score;}
 }return best;
}
