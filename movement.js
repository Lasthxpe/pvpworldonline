import {distance,metreScale} from './navigation.js';

// The server and renderer evaluate the same immutable route against a clock.
// Packet frequency never changes the distance traveled per second.
export function makeMotion(origin,route,speed,revision,startedAt){
 const points=[[...origin]],lengths=[0];
 for(const point of route){const length=distance(points.at(-1),point);if(length<.000001)continue;points.push([...point]);lengths.push(lengths.at(-1)+length);}
 return {revision,startedAt,speed,points,lengths,total:lengths.at(-1)};
}
export function sampleMotion(motion,time){
 const traveled=Math.max(0,Math.min(motion.total,(time-motion.startedAt)*motion.speed/1000)),done=traveled>=motion.total;
 if(!motion.total)return {pos:[...motion.points[0]],heading:null,done:true,nextIndex:motion.points.length};
 let low=1,high=motion.lengths.length-1;
 while(low<high){const mid=(low+high)>>1;if(motion.lengths[mid]<=traveled)low=mid+1;else high=mid;}
 const [sx,sy]=metreScale(motion.points[low-1]),a=motion.points[low-1],b=motion.points[low],length=motion.lengths[low]-motion.lengths[low-1],t=(traveled-motion.lengths[low-1])/length;
 return {pos:done?[...motion.points.at(-1)]:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],heading:Math.atan2((b[0]-a[0])*sx,(b[1]-a[1])*sy),done,nextIndex:done?motion.points.length:low};
}

// Stop intent contains only a distance on the server's own route, never coordinates.
export function motionProgressAtPosition(motion,pos,near=0){
 let best=null;for(let i=1;i<motion.points.length;i++){const [sx,sy]=metreScale(motion.points[i-1]),a=motion.points[i-1],b=motion.points[i],dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*sy,length2=dx*dx+dy*dy;if(!length2)continue;const t=Math.max(0,Math.min(1,((pos[0]-a[0])*sx*dx+(pos[1]-a[1])*sy*dy)/length2)),point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],error=distance(point,pos),progress=motion.lengths[i-1]+(motion.lengths[i]-motion.lengths[i-1])*t;if(!best||error<best.error-.01||Math.abs(error-best.error)<.01&&Math.abs(progress-near)<Math.abs(best.progress-near))best={point,error,progress};}return best;
}
export function validatedStopPosition(motion,progress,clock){
 if(!motion?.total||!Number.isFinite(progress)||progress<0||progress>motion.total)return null;
 const current=Math.max(0,Math.min(motion.total,(clock-motion.startedAt)*motion.speed/1000)),window=Math.max(2,Math.min(30,motion.speed*1.5));
 if(progress<current-window||progress>current+Math.max(.5,motion.speed*.25))return null;
 // Lag compensation can stop at a recently displayed point, but never move ahead.
 return sampleMotion({...motion,startedAt:0},Math.min(current,progress)/motion.speed*1000).pos;
}
