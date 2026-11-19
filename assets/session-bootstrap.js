// Start authentication before the map scripts. Optional image/tile/font failures
// must not replace normal loading with a fatal error.
const join=document.querySelector('#join'),loadingLabel=join.querySelector('[data-loading-label]'),loadingRetry=join.querySelector('[data-loading-retry]');
let startupFinished=false,criticalFailure;
// Size loading before the heavy map modules arrive, including Safari's toolbar.
const loadingViewport=window.visualViewport;
function centerLoading(){if(startupFinished||!document.documentElement)return;const style=document.documentElement.style;for(const [key,value]of Object.entries({height:loadingViewport?.height||window.innerHeight,width:loadingViewport?.width||window.innerWidth,'offset-top':loadingViewport?.offsetTop||0,'offset-left':loadingViewport?.offsetLeft||0}))style.setProperty('--join-'+key,Math.round(value)+'px');}
centerLoading();loadingViewport?.addEventListener('resize',centerLoading);loadingViewport?.addEventListener('scroll',centerLoading);window.addEventListener('resize',centerLoading);

function startupLoading(message='Загружаем мир…'){if(startupFinished||join.dataset.mode!=='loading'||join.dataset.status==='error')return;join.dataset.status='loading';loadingLabel.textContent=message;loadingRetry.hidden=true;}
function startupError(message){if(startupFinished||join.dataset.mode!=='loading')return;join.dataset.status='error';loadingLabel.textContent=message;loadingRetry.hidden=false;}
window.rmrStartupError=startupError;window.rmrStartupLoading=startupLoading;
const startupWatchdog=setTimeout(()=>{if(startupFinished||join.dataset.mode!=='loading'||join.dataset.status==='error')return;join.dataset.status='slow';loadingLabel.textContent='Загружаем мир… Это занимает чуть больше времени.';loadingRetry.hidden=false;},20000);
window.rmrStartupComplete=()=>{startupFinished=true;clearTimeout(startupWatchdog);clearTimeout(criticalFailure);loadingRetry.hidden=true;};
window.addEventListener('error',event=>{const target=event.target;if(target?.tagName!=='SCRIPT'||!target.src)return;let path;try{path=new URL(target.src,location.href).pathname;}catch{return;}if(!['/client.js','/assets/maplibre.js','/buildings.js'].includes(path))return;clearTimeout(criticalFailure);criticalFailure=setTimeout(()=>startupError('Не удалось загрузить файлы игры. Попробуй снова.'),750);},true);
window.rmrSession=(async()=>{
 await (await import('/assets/legal-gate.js')).legalReady;
 for(let attempt=0;attempt<3;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);let retry=true;
  try{const response=await fetch('/api/state?scope=local',{credentials:'same-origin',cache:'no-store',priority:'high',signal:controller.signal});
   if(response.status===401||response.status===423||['continue','failed'].includes(new URL(location.href).searchParams.get('auth'))){join.dataset.mode='welcome';join.querySelector('.join-viewport').style.visibility='';clearTimeout(startupWatchdog);const error=Error('No session');error.status=401;throw error;}
   retry=response.status>=500||[408,425,429].includes(response.status);if(!response.ok)throw Error('Server unavailable');
   retry=true;const state=await response.json();startupLoading('Открываем карту…');return state;
  }catch(error){if(error.status===401)throw error;if(attempt===2||!retry){startupError('Не удалось связаться с сервером. Проверь соединение и попробуй снова.');throw error;}}
  finally{clearTimeout(timer);}
  await new Promise(resolve=>setTimeout(resolve,250*2**attempt));
 }
})();
window.rmrSession.catch(()=>{});loadingRetry.onclick=()=>location.reload();

