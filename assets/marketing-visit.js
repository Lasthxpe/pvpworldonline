import {legalReady} from './legal-gate.js';
// No identifiers or visit request before a separate, optional analytics opt-in.
if(location.pathname==='/'){
 const id=crypto.randomUUID(),tags=new URL(location.href).searchParams;let sent=false,task=null,tries=0,activeController=null;
 const consent=()=>window[Symbol.for('pvp.legal.gate')]?.status?.analyticsStorage===true;
 const visit=async()=>{await legalReady;if(sent||task||document.hidden||!consent()||tries>=3)return task;tries++;
  task=(async()=>{const controller=activeController=new AbortController(),timer=setTimeout(()=>controller.abort(),2000);try{const response=await fetch('/api/marketing/visit',{method:'POST',credentials:'same-origin',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id,authReturn:tags.has('auth'),source:tags.get('utm_source'),medium:tags.get('utm_medium'),campaign:tags.get('utm_campaign'),content:tags.get('utm_content'),referrer:document.referrer,device:/iPad|Tablet/i.test(navigator.userAgent)?'tablet':/Mobi|iPhone|Android/i.test(navigator.userAgent)?'phone':'desktop'})});if(response.ok)sent=true;}catch{}finally{clearTimeout(timer);task=null;}if(!sent&&consent())setTimeout(()=>void visit(),3000);})();return task;
 };
 window.pvpMarketingReady=()=>Promise.race([visit(),new Promise(resolve=>setTimeout(resolve,250))]);
 addEventListener('pageshow',()=>void visit());document.addEventListener('visibilitychange',()=>void visit());addEventListener('pvp-privacy-change',()=>{if(!consent()){activeController?.abort();sent=false;tries=0;}else void visit();});void visit();
}
