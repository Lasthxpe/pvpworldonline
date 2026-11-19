export const notificationLifetimeMs=3000;
export const notificationFadeMs=200;
const timers=new WeakMap();
// Reusing the toast cancels both phases of the previous message's dismissal.
export function fadeNotification(element,{remove=true,onDismiss,lifetime=notificationLifetimeMs}={}){
 const prior=timers.get(element);if(prior){clearTimeout(prior.wait);clearTimeout(prior.fade);}
 element.classList.remove('notification-fading');
 const token={};timers.set(element,token);
 token.wait=setTimeout(()=>{
  if(!element.isConnected||timers.get(element)!==token)return;
  element.classList.add('notification-fading');
  token.fade=setTimeout(()=>{
   if(!element.isConnected||timers.get(element)!==token)return;
   timers.delete(element);
   if(remove)element.remove();else element.style.display='none';
   onDismiss?.();
  },notificationFadeMs);
 },lifetime);
}
