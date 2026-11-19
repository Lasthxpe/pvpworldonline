export class ApiError extends Error{constructor(message,status=0){super(message);this.status=status;}}
const temporary=new Set([408,425,429,502,503,504]);
export async function apiRequest(url,{body,signal,retries,onPreview,sessionRequired=true,fetcher=globalThis.fetch,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const attempts=retries??(body?(body.requestId?1:0):2);
 for(let n=0;;n++){
  const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();const timer=setTimeout(abort,12000);
  try{
   const r=await fetcher(url,{credentials:'same-origin',signal:controller.signal,priority:body?'high':'auto',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
   if(r.ok&&r.headers.get('content-type')?.includes('application/x-ndjson'))return await navigationStream(r,onPreview);
   let data;try{if(!r.headers.get('content-type')?.includes('application/json'))throw Error();data=await r.json();}catch{throw new ApiError('Сервер временно недоступен. Попробуй ещё раз через несколько секунд.',r.status>=400?r.status:503);}
   if(!r.ok)throw new ApiError(r.status===401&&sessionRequired?'Сессия завершилась. Войди в аккаунт снова.':data.error||'Не удалось выполнить запрос',r.status);
   return data;
  }catch(error){if(signal?.aborted)throw new DOMException('Aborted','AbortError');const failure=error instanceof ApiError?error:new ApiError('Нет связи с сервером. Проверь соединение и попробуй снова.');if(n>=attempts||failure.status&&!temporary.has(failure.status))throw failure;await wait(200*2**n);}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
}

async function navigationStream(response,onPreview){
 const reader=response.body.getReader(),decoder=new TextDecoder();let pending='';
 const line=text=>{if(!text.trim())return;let packet;try{packet=JSON.parse(text);}catch{throw new ApiError('Неполный ответ сервера. Повтори движение.',503);}
  if(packet.error)throw new ApiError(packet.error,packet.status||400);
  if(packet.preview)onPreview?.(packet.preview);
  if(packet.result)return {value:packet.result};
 };
 try{for(;;){const {value,done}=await reader.read();pending+=decoder.decode(value,{stream:!done});let end;while((end=pending.indexOf('\n'))>=0){const result=line(pending.slice(0,end));pending=pending.slice(end+1);if(result)return result.value;}if(done){const result=line(pending);if(result)return result.value;throw new ApiError('Нет подтверждения движения. Повторяем запрос…',503);}}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
