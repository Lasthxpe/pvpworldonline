let owner='',session='',visit='',queue=[],timer,controller;const seen=new Set();
const consent=()=>typeof window!=='undefined'&&window[Symbol.for('pvp.legal.gate')]?.status?.analyticsStorage===true;
export function trackCommerce(kind,{product=null,placement='shop_catalog',once=false}={}){
 if(!consent()||!owner)return;session||=crypto.randomUUID();const key=[visit,kind,product,placement].join(':');if(once&&seen.has(key))return;if(once)seen.add(key);while(seen.size>500)seen.delete(seen.values().next().value);
 queue.push({id:crypto.randomUUID(),session:visit||session,kind,product,placement});queue=queue.slice(-40);clearTimeout(timer);timer=setTimeout(flush,350);
}
async function flush(){if(!consent()){queue=[];return;}const events=queue.splice(0,20);if(!events.length)return;controller=new AbortController();try{await fetch('/api/commerce/events',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({events}),signal:controller.signal});}catch{}finally{if(queue.length)timer=setTimeout(flush,500);}}
export function commerceOwner(id){if(owner!==id){controller?.abort();owner=id;session=visit='';queue=[];seen.clear();}}
export function commerceVisit(start){if(start&&consent())visit=crypto.randomUUID();else if(!start)visit='';}
export const commercialVisitId=()=>consent()?visit||null:null;
if(typeof window!=='undefined')window.addEventListener('pvp-privacy-change',()=>{if(!consent()){controller?.abort();clearTimeout(timer);queue=[];session=visit='';seen.clear();}});
