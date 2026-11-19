// Keep the backdrop on the layout viewport and the form inside the visible
// viewport. iOS can both shrink AND pan the latter when its keyboard opens.
export function installWelcomeViewport(){
 const overlay=document.querySelector('#join'),scroll=overlay?.querySelector('.join-viewport');
 if(!overlay||!scroll)return {sync(){},destroy(){}};
 // This class belongs to the same script that removes it. Never put it in HTML:
 // an older cached client must still be able to reveal an authorized session.
 document.body.classList.toggle('joining',overlay.style.display!=='none');
 const viewport=window.visualViewport,root=document.documentElement;let frame=0;
 const values=new Map();
 function set(name,value){const text=Math.round(value)+'px';if(values.get(name)!==text){root.style.setProperty(name,text);values.set(name,text);}}
 function sync(){
  frame=0;if(overlay.style.display==='none')return;
  set('--join-height',viewport?.height||window.innerHeight);
  set('--join-width',viewport?.width||window.innerWidth);
  set('--join-offset-top',viewport?.offsetTop||0);
  set('--join-offset-left',viewport?.offsetLeft||0);
  const field=document.activeElement;
  if(!field?.matches('input,select,textarea')||!scroll.contains(field))return;
  // Scroll only our form container. scrollIntoView can pan the entire iOS page.
  const visible=scroll.getBoundingClientRect(),box=field.getBoundingClientRect(),gap=16;
  if(box.bottom>visible.bottom-gap)scroll.scrollTop+=box.bottom-visible.bottom+gap;
  else if(box.top<visible.top+gap)scroll.scrollTop-=visible.top+gap-box.top;
 }
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync);};
 const listeners=[[window,'resize'],[window,'orientationchange'],[document,'focusin'],[document,'focusout'],...(viewport?[[viewport,'resize'],[viewport,'scroll']]:[])];
 for(const [target,event]of listeners)target.addEventListener(event,schedule);
 sync();
 return {sync:schedule,destroy(){if(frame)cancelAnimationFrame(frame);for(const [target,event]of listeners)target.removeEventListener(event,schedule);}};
}
