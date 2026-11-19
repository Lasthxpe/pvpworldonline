import {headquartersArt} from './headquarters-art.js';
export function installHeadquartersMap(map,{getState,openBuilding}){
 const markers=new Map();let signature='',highlighted=new Set();
 map.addLayer({id:'headquarters-outline',type:'line',source:'buildings',minzoom:14,paint:{'line-color':'#e9c97c','line-width':['interpolate',['linear'],['zoom'],14,1.5,18,2.5,20,3],'line-opacity':['case',['boolean',['feature-state','headquarters'],false],.9,0]}});
 function update(){const list=getState()?.headquarters||[],key=JSON.stringify(list.map(h=>[h.pointId,h.clanName,h.emblem,h.level]));
  if(key!==signature){signature=key;const ids=new Set(list.map(h=>h.pointId));for(const id of highlighted)if(!ids.has(id))map.setFeatureState({source:'buildings',id},{headquarters:false});for(const id of ids)if(!highlighted.has(id))map.setFeatureState({source:'buildings',id},{headquarters:true});highlighted=ids;}
  const visible=new Set();if(map.getZoom()>=14)for(const h of list){if(!map.getBounds().contains(h.center))continue;visible.add(h.clanId);let row=markers.get(h.clanId);if(!row){const el=document.createElement('button');el.type='button';el.className='headquarters-map-marker';el.onclick=e=>{e.stopPropagation();const current=getState()?.headquarters?.find(q=>q.clanId===h.clanId);if(current)openBuilding(current.pointId);};row={el,marker:new maplibregl.Marker({element:el,anchor:'bottom-left',offset:[0,0]}).setLngLat(h.center).addTo(map)};markers.set(h.clanId,row);}row.el.dataset.headquarters=h.clanId;row.el.dataset.pointId=h.pointId;row.el.title='Штаб «'+h.clanName+'» · уровень '+h.level;row.el.setAttribute('aria-label',row.el.title);const content=h.level+'|'+h.clanName;if(row.content!==content){row.el.innerHTML=headquartersArt()+'<small>'+h.level+'</small>';row.content=content;}row.marker.setLngLat(h.center);}
  for(const [id,row]of markers)if(!visible.has(id)){row.marker.remove();markers.delete(id);}
 }
 map.on('moveend',update);map.on('zoomend',update);update();return {update};
}
