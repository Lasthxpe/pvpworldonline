import {safeZones,safetyStatus,safeZoneGeoJSON} from './safe-zones.js';
import {distance} from './navigation.js';

export function installSafeZones(map,{getState,getPosition,toast,action}){
 map.addSource('safe-hubs',{type:'geojson',data:safeZoneGeoJSON()});
 map.addLayer({id:'safe-hubs-fill',type:'fill',source:'safe-hubs',paint:{'fill-color':'#27b6a2','fill-opacity':.16}},'houses');
 map.addLayer({id:'safe-hubs-border',type:'line',source:'safe-hubs',paint:{'line-color':'#54dfc9','line-width':2.5,'line-dasharray':[3,2]}});
 map.addSource('safe-hub-labels',{type:'geojson',data:{type:'FeatureCollection',features:safeZones.map(z=>({type:'Feature',properties:{name:z.name},geometry:{type:'Point',coordinates:z.center}}))}});
 map.addLayer({id:'safe-hubs-label',type:'symbol',source:'safe-hub-labels',minzoom:12,layout:{'text-field':['get','name'],'text-size':13,'text-anchor':'bottom','text-offset':[0,-1]},paint:{'text-color':'#137b70','text-halo-color':'#e7fff8','text-halo-width':2}});
 let previous,at=0;
 const explain=()=>{
  if(document.querySelector('#safe-zone-guide'))return;
  const state=getState(),p=state.me,nearest=safeZones.slice().sort((a,b)=>distance(p.pos,a.center)-distance(p.pos,b.center))[0];
  const dialog=document.createElement('dialog');dialog.id='safe-zone-guide';dialog.className='safe-zone-guide';
  dialog.setAttribute('aria-labelledby','safe-zone-title');dialog.innerHTML=`<header><div><small>ПРАВИЛА ТЕРРИТОРИИ</small><h2 id="safe-zone-title">🛡 Безопасные зоны</h2></div><button aria-label="Закрыть правила">×</button></header><p>Бирюзовая граница обозначает безопасный квартал. За её пределами — PvP-территория.</p><ul><li>Нейтральные здания можно захватывать.</li><li>Чужие здания нельзя захватывать внутри зоны или находясь в ней.</li><li>Доход, кассы, еда и бизнес работают как обычно.</li><li>Зона не защищает твои здания в других районах.</li></ul><p class="safe-combat-rule">После начала боя защита активируется только через 20 секунд после последнего удара. Сам бой будет добавлен вместе с новой PvP-системой.</p><footer><small>Ближайший хаб · ${nearest.name}<br>${Math.round(distance(p.pos,nearest.center))} м · радиус ${nearest.radius} м</small><button data-safe-route>Маршрут к хабу</button></footer>`;
  dialog.querySelector('header button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  dialog.querySelector('[data-safe-route]').onclick=async()=>{if(await action({type:'move',to:nearest.center}))dialog.close();};document.body.append(dialog);dialog.showModal();
 };
 document.addEventListener('empire:safe-zone-rules',explain);
 const frame=now=>{requestAnimationFrame(frame);if(now-at<100)return;at=now;const s=getState();if(!s)return;
  const pos=getPosition()||s.me.pos,status=safetyStatus({...s.me,pos},s.now),key=status.zoneId||'outside';
  if(previous!==undefined&&previous!==key)toast(status.zoneId?'Безопасная зона':'Опасная зона',status.zoneId?'safe':'danger');previous=key;
 };requestAnimationFrame(frame);
}
