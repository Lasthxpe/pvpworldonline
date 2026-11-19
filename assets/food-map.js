import {interfaceIcon} from './interface-icons.js';

export const foodMarkerMinZoom=12.75;

// Screen-space clustering keeps pins readable at every latitude and zoom.
// Every visible restaurant belongs to a group; no gameplay locations are removed.
export function foodMarkerGroups(points,{project,width,height,zoom,mobile=false,unproject}){
 if(zoom<foodMarkerMinZoom)return [];
 const spacing=mobile?82:72,limit=zoom<15.5?4:mobile?6:10,buckets=new Map(),seen=new Set(),cell=Math.max(spacing,Math.sqrt(width*height/64));
 for(const q of points||[]){if(!q?.id||!Array.isArray(q.center)||seen.has(q.id))continue;seen.add(q.id);const p=project(q.center);if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<20||p.x>width-20||p.y<100||p.y>height-100)continue;const key=Math.floor(p.x/cell)+','+Math.floor(p.y/cell);let group=buckets.get(key);if(!group)buckets.set(key,group={members:[],x:0,y:0});group.members.push(q);group.x+=p.x;group.y+=p.y;}
 const groups=[...buckets.values()];for(const g of groups){g.x/=g.members.length;g.y/=g.members.length;}
 // Merge neighbouring screen cells too, so adjacent grid edges cannot overlap.
 while(groups.length>1){let best=Infinity,a=-1,b=-1;for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){const d=(groups[i].x-groups[j].x)**2+(groups[i].y-groups[j].y)**2;if(d<best){best=d;a=i;b=j;}}if(groups.length<=limit&&best>=spacing*spacing)break;const x=groups[a],y=groups[b],n=x.members.length+y.members.length;x.x=(x.x*x.members.length+y.x*y.members.length)/n;x.y=(x.y*x.members.length+y.y*y.members.length)/n;x.members.push(...y.members);groups.splice(b,1);}
 return groups.map(g=>{g.members.sort((a,b)=>String(a.id).localeCompare(String(b.id)));const center=unproject?unproject([g.x,g.y]):g.members.reduce((p,q)=>[p[0]+q.center[0]/g.members.length,p[1]+q.center[1]/g.members.length],[0,0]);return {...g,key:g.members.map(q=>q.id).join('|'),center};});
}

export function installFoodMap(map,{getState,onOpen}){
 const pins=new Map();let last=0,popup,removed=false,timer;
 const close=()=>{popup?.remove();popup=null;};
 function zoomTo(group){close();const xs=group.members.map(q=>q.center[0]),ys=group.members.map(q=>q.center[1]);map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{padding:{top:140,bottom:150,left:55,right:65},maxZoom:Math.min(20,map.getZoom()+2),duration:450});}
 function openGroup(group){if(group.members.length===1){close();onOpen(group.members[0].id);return;}
  const xs=group.members.map(q=>q.center[0]),ys=group.members.map(q=>q.center[1]);if(map.getZoom()<18.5&&(Math.max(...xs)-Math.min(...xs)+Math.max(...ys)-Math.min(...ys)>.00003)){zoomTo(group);return;}
  close();const box=document.createElement('section');box.className='food-map-choices';const heading=document.createElement('strong');heading.textContent='Фастфуд рядом · '+group.members.length;box.append(heading);const list=document.createElement('div');list.className='food-map-choice-list';for(const q of group.members){const button=document.createElement('button');button.type='button';button.textContent=q.name||'Фастфуд';button.onclick=()=>{close();onOpen(q.id);};list.append(button);}box.append(list);popup=new maplibregl.Popup({className:'food-map-popup',maxWidth:'280px',closeOnClick:true}).setLngLat(group.center).setDOMContent(box).addTo(map);
 }
 function update(force=false){if(removed)return;const now=performance.now();if(!force&&now-last<400)return;last=now;const state=getState(),canvas=map.getCanvas(),mobile=canvas.clientWidth<=800;
  const groups=foodMarkerGroups(state?.foodPoints||[state?.foodPoint].filter(Boolean),{project:p=>map.project(p),unproject:p=>{const q=map.unproject(p);return [q.lng,q.lat];},width:canvas.clientWidth,height:canvas.clientHeight,zoom:map.getZoom(),mobile}),visible=new Set(groups.map(g=>g.key));
  for(const [key,pin]of pins)if(!visible.has(key)){pin.marker.remove();pins.delete(key);}
  for(const group of groups){let pin=pins.get(group.key);if(!pin){const el=document.createElement('button');el.type='button';el.className='food-marker food-map-pin';el.innerHTML=interfaceIcon('food')+(group.members.length>1?'<span class="food-map-count">'+group.members.length+'</span>':'');el.onclick=e=>{e.stopPropagation();openGroup(pin.group);};pin={el,group,marker:new maplibregl.Marker({element:el}).setLngLat(group.center).addTo(map)};pins.set(group.key,pin);}pin.group=group;pin.marker.setLngLat(group.center);const label=group.members.length>1?'Фастфуд · '+group.members.length+' мест · приблизить':(group.members[0].name||'Фастфуд')+' · восстановить энергию';pin.el.title=label;pin.el.setAttribute('aria-label',label);}
 }
 const moved=()=>{clearTimeout(timer);timer=setTimeout(()=>update(true),100);};map.on('moveend',moved);map.on('zoomend',moved);map.on('remove',()=>{removed=true;clearTimeout(timer);close();for(const pin of pins.values())pin.marker.remove();pins.clear();});
 return {update,close};
}
