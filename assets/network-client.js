// Prefer WebSocket, with one authenticated HTTPS stream when an upgrade is
// blocked or stalls. Both transports deliver the same sequence/baseline format.
export function eventStreamParser(deliver){
 const decoder=new TextDecoder();let pending='';
 return bytes=>{
  pending=(pending+decoder.decode(bytes,{stream:true})).replace(/\r\n/g,'\n');
  if(pending.length>2*1024*1024)throw Error('Event stream frame too large');
  let end;while((end=pending.indexOf('\n\n'))>=0){
   const block=pending.slice(0,end);pending=pending.slice(end+2);
   const lines=block.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).replace(/^ /,''));
   if(lines.length)deliver(lines.join('\n'));
  }
 };
}
export function connectWorld({onFrame,onStatus,getBounds,getZoom}){
 let socket,events,timer,watchdog,viewTimer,attempt=0,failures=0,closed=false,expired=false,generation=0,lastSequence=0,status='',checking=false;
 let transport='websocket',lastFrameAt=0,streamBounds='';
 const controller=new AbortController();
 const report=value=>{if(status!==value){status=value;onStatus?.(value);}};
 const zoom=()=>{try{const z=getZoom?.();return Number.isFinite(z)?z:undefined;}catch{return undefined;}};
 const bounds=()=>{try{return getBounds?.();}catch{return null;}};
 function stopTransport(){
  generation++;clearTimeout(watchdog);clearTimeout(timer);clearTimeout(viewTimer);
  if(socket){socket.onopen=socket.onclose=socket.onerror=socket.onmessage=null;socket.close();socket=null;}
  if(events){events.close();events=null;}
 }
 function expire(){if(closed||expired)return;expired=true;stopTransport();report('expired');}
 async function checkSession(){
  if(checking||closed||expired)return;checking=true;
  try{const r=await fetch('/api/state?scope=local',{credentials:'same-origin',signal:controller.signal});if(!closed&&!expired&&r.status===401)expire();}
  catch{}finally{checking=false;}
 }
 function accept(text,token,wrapped){
  if(closed||expired||token!==generation)return;
  let message,frame;try{message=JSON.parse(text);frame=wrapped?message.type==='state'?message.frame:null:message;}catch{return;}
  if(!frame||!Number.isFinite(frame.sequence)||frame.sequence<=lastSequence)return;
  lastSequence=frame.sequence;lastFrameAt=Date.now();attempt=0;clearTimeout(watchdog);report('connected');
  watchdog=setTimeout(()=>failed(token),15000);
  onFrame(frame);
 }
 function failed(token){
  if(closed||expired||token!==generation)return;
  if(transport==='websocket'){failures++;if(failures>=2)transport='events';}
  stopTransport();report('reconnecting');checkSession();
  timer=setTimeout(connect,Math.min(10000,250*2**Math.min(attempt++,5))+Math.random()*150);
 }
 function sendView(){
  if(closed||expired)return;const value=bounds(),z=zoom();
  if(socket&&socket.readyState===1&&value)socket.send(JSON.stringify({type:'view',bounds:value,zoom:z}));
  if(events&&JSON.stringify([value,z])!==streamBounds){clearTimeout(viewTimer);viewTimer=setTimeout(connect,250);}
 }
 async function startEvents(url,token,signal){
  let reader;
  try{
   // A high-priority fetch avoids EventSource waiting behind map/model downloads
   // on mobile HTTP/1 connections. Its body is still the same server SSE feed.
   const response=await fetch(url,{credentials:'same-origin',signal,priority:'high',cache:'no-store'});
   if(closed||expired||token!==generation){try{await response.body?.cancel();}catch{}return;}
   if(response.status===401){expire();return;}
   if(!response.ok||!response.body)throw Error('Event stream unavailable');
   reader=response.body.getReader();const parse=eventStreamParser(text=>accept(text,token,false));
   while(!closed&&!expired&&token===generation){const {done,value}=await reader.read();if(done)break;parse(value);}
   if(!closed&&!expired&&token===generation)failed(token);
  }catch{if(!closed&&!expired&&token===generation)failed(token);}
  finally{try{await reader?.cancel();}catch{}}
 }
 function connect(){
  if(closed||expired||navigator.onLine===false)return;
  stopTransport();const token=generation;lastSequence=0;
  if(transport==='events'){
   const value=bounds(),z=zoom();streamBounds=JSON.stringify([value,z]);
   const query=value?'?bounds='+encodeURIComponent(JSON.stringify(value))+(z!==undefined?'&zoom='+z:''):'';
   const streamController=new AbortController();events={close:()=>streamController.abort()};
   watchdog=setTimeout(()=>failed(token),10000);
   startEvents('/api/events'+query,token,streamController.signal);return;
  }
  try{
   socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/api/socket');
   socket.onopen=()=>{if(token===generation)sendView();};
   socket.onmessage=e=>accept(e.data,token,true);
   socket.onerror=()=>failed(token);
   socket.onclose=e=>{if(token!==generation)return;if(e.code===4001)expire();else failed(token);};
   watchdog=setTimeout(()=>{failures=2;failed(token);},5000);
  }catch{failures=2;failed(token);}
 }
 const resume=()=>{
  if(closed||expired)return;
  if(!socket&&!events||socket&&socket.readyState>=2||lastFrameAt&&Date.now()-lastFrameAt>15000)connect();else sendView();
 };
 window.addEventListener('online',resume,{signal:controller.signal});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resume();},{signal:controller.signal});
 window.addEventListener('pagehide',()=>stopTransport(),{signal:controller.signal});
 window.addEventListener('pageshow',resume,{signal:controller.signal});
 connect();return {view:sendView,close(){closed=true;controller.abort();stopTransport();}};
}
