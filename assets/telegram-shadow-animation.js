import * as THREE from './three/three.module.js';
export function attachTelegramShadowAnimation(model,scene,clips){
 const mixer=new THREE.AnimationMixer(scene),idle=mixer.clipAction(clips.find(c=>c.name==='Idle')),walk=mixer.clipAction(clips.find(c=>c.name==='Walk'));idle.play();walk.play();walk.setEffectiveWeight(0);let blend=0,disposed=false;
 model.userData.animation={info:{kind:'character',clips:['Idle','Walk'],source:'original-telegram-shadow'},get phase(){return walk.time%1;},update(dt,{moving=false,speed=5,reduced=false}={}){if(disposed)return false;dt=Math.max(0,Math.min(.08,dt));const target=moving&&!reduced?1:0;blend+=(target-blend)*Math.min(1,dt*10);if(Math.abs(blend-target)<.001)blend=target;walk.setEffectiveWeight(blend);idle.setEffectiveWeight(1-blend);walk.setEffectiveTimeScale(Math.max(.7,Math.min(1.8,speed/5)));mixer.update(dt);return moving||blend>.001;},dispose(){disposed=true;mixer.stopAllAction();mixer.uncacheRoot(scene);}};
}
