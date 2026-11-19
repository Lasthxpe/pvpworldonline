export function installPlayerPin({map,getPlayer,getMotion,onLocate}){
 const button=document.createElement('button');button.type='button';button.className='my-player-pin';button.setAttribute('aria-label','Мой персонаж — приблизить');button.innerHTML='<span aria-hidden="true">●</span><b>Ты</b>';button.hidden=true;const marker=new maplibregl.Marker({element:button,anchor:'bottom-left'}).setLngLat([0,0]).addTo(map);let last='',at=0;
 button.onclick=()=>{const p=getPlayer();if(p)onLocate(p.pos);};
 function update(){const now=performance.now();if(now-at<50)return;at=now;const p=getPlayer(),visible=!!p&&map.getZoom()<16.2;button.hidden=!visible;if(!visible)return;const pos=getMotion?.()?.pos||p.pos,key=pos.join(',');if(key!==last){last=key;marker.setLngLat(pos);}button.style.setProperty('--player-color',p.color);}
 map.on('render',update);map.on('zoomend',()=>{at=0;update();});map.on('remove',()=>marker.remove());return marker;
}
