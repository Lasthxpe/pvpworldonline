// Reserve space from measured UI bounds, rather than a second set of pixel guesses.
export function installHudLayout(){
 const root=document.documentElement;let frame=0;
 const visibleRect=id=>{const e=document.getElementById(id);if(!e||e.hidden||!e.getClientRects().length)return null;return e.getBoundingClientRect();};
 const set=(name,value)=>{const v=Math.round(value)+'px';if(root.style.getPropertyValue(name)!==v)root.style.setProperty(name,v);};
 function layout(){frame=0;const hud=visibleRect('hud'),pills=visibleRect('top-pills'),nav=visibleRect('nav'),tracker=visibleRect('campaign-tracker'),mobile=matchMedia('(max-width:800px)').matches,top=Math.max(hud?.bottom||0,pills?.bottom||0)+10;
  set('--map-hud-bottom',top);set('--map-nav-space',nav?innerHeight-nav.top+10:104);
  set('--map-tracker-bottom',tracker?top+tracker.height+8:top);
  const height=Math.max(90,(nav?.top||innerHeight-94)-(tracker?top+tracker.height:top)-20),tools=document.getElementById('side-tools');
  const visibleButtons=[...(tools?.querySelectorAll('button')||[])].filter(b=>!b.hidden&&b.getClientRects().length).length;tools?.classList.toggle('is-compact-grid',mobile&&height<Math.max(245,(visibleButtons||6)*43+20));set('--map-tools-room',height);
 }
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(layout);},observer=new ResizeObserver(schedule);
 for(const id of ['hud','top-pills','nav']){const e=document.getElementById(id);if(e)observer.observe(e);}
 let tracker;new MutationObserver(()=>{const next=document.getElementById('campaign-tracker');if(next!==tracker){if(tracker)observer.unobserve(tracker);tracker=next;if(tracker)observer.observe(tracker);}schedule();}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class']});
 addEventListener('resize',schedule);visualViewport?.addEventListener('resize',schedule);schedule();
}
