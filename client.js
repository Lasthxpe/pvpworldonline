import {installTelegramRewardUI} from './assets/telegram-reward-ui.js';
import {confirmDiamondVehicle} from './assets/vehicle-purchase-dialog.js';
import {installMapTileCache,installMapLookahead,tileCacheRequest} from './assets/map-tile-cache.js';
import {installTiledBuildingOwnership} from './assets/tiled-building-state.js';
import {equipVehicleFeedback} from './assets/vehicle-equip-feedback.js';
import {openNicknameEditor} from './assets/nickname-editor.js';
import {createHireInteraction,bindHireControls} from './assets/hire-interaction.js';
import {updateFirstVehicle,resumeFirstVehicle,finishFirstVehicleExit} from './assets/first-vehicle-guide.js';
import {firstVehiclePending} from './assets/first-vehicle-rules.js';
import {crewRecruitGuidePending} from './crew-recruitment.js';
import {PointViewCache} from './assets/point-view-cache.js';
const pointViewCache=new PointViewCache();
import {currentCartelTab} from './assets/cartel-ui.js';
import {guidePage,bindGuide,contextualArticle,selectGuideArticle} from './assets/guide-ui.js';
import {updateTutorials,requestTutorial,helpAvailable,campaignHelpLesson} from './assets/tutorial-coordinator.js';
import {currentGearTab} from './gear-ui.js';
import {legalReady} from './assets/legal-gate.js';
import {guidanceReady} from './assets/guidance-flow.js';
import {installAutoCaptureControl,updateAutoCaptureControl} from './assets/auto-capture-control.js';
import {bindNameEffects} from './assets/player-name.js';
import {unreadVehicleUnlocks} from './assets/vehicle-unlocks.js';
import {updateFoodPurchase} from './assets/food-purchase-ui.js';
import {movementDestination} from './assets/movement-destination.js';
import {installPlayerMarkers} from './assets/player-markers.js';
import {installFoodMap} from './assets/food-map.js';
import {metreScale} from './navigation.js';
import {updateMenuNotifications} from './assets/menu-notifications.js';
import {updateUtilityMenus,bindUtilityMenus} from './assets/utility-menus.js';
import {pointWindowTitle} from './point-ui.js';
import {fadeNotification} from './assets/notification-lifetime.js';
import {bindHeadquarters} from './assets/headquarters-ui.js';
import {installHeadquartersMap} from './assets/headquarters-map.js';
import {bindAccountingHistory} from './assets/accounting-history.js';
import {installHudLayout} from './assets/hud-layout.js';
import {bindPlayers,updatePlayers,updateFriendNotices} from './assets/players-page.js';
import {cartelPage,plantationPage,bindCartels,updateCartelUI,selectCartelTab} from './assets/cartel-ui.js';
import {installCartelMap} from './assets/cartel-map.js';
import {resumePaymentCheckout,openPaymentCheckout} from './assets/payment-checkout.js';
import {captureReferralLink} from './assets/referral-entry.js';
import {bindReferrals,disposeReferrals} from './assets/referral-ui.js';
import {installButtonDesign,enhanceButtons} from './assets/button-design.js';
import {disposeGearHover} from './assets/gear-hover.js';
import {installDiamondEffects,showProtectionNotice} from './assets/diamond-effects.js';
import {bindMining,updateMiningLive,disposeMining,invalidateMining} from './assets/mining-ui.js';
import {updateMiningGuide} from './assets/mining-guide.js';
import {updateShopLive} from './economy-ui.js';
import {bindLeaderboard} from './assets/leaderboard.js';
import {bindSpecializations} from './specialization-ui.js';
import {startChatUnread,refreshChatUnread} from './assets/chat-unread.js';
import {avatarMarkup,avatarFromFile} from './assets/avatar.js';
import {playerAtPoint} from './assets/player-hit.js';
import {bindGoals,selectGoalsPeriod} from './goals-ui.js';
import {updateIntroGuide} from './assets/intro-guide.js';
import {createIncomeCollectionInteraction} from './assets/income-collection-ui.js';
import {installPlayerPin} from './assets/player-pin.js';
import {bindChat,closeChat,selectChatPeer,updateChatUnreadBadges} from './chat-ui.js';
import {apiRequest} from './assets/http-client.js';
import {ftue} from './assets/ftue-context.js';
import {installWelcomeViewport} from './assets/welcome-viewport.js?v=20261115-ftue-2';
import {connectWorld} from './assets/network-client.js?v=20261115-ftue-2';
import {showAccount,confirmLogout} from './assets/account-ui.js';
import {resetCampaignView,revealCampaignObjective,updateCampaignUI,bindCampaign} from './campaign-ui.js';
import {updateProgressionUI} from './progression-ui.js';
import {contestedZoneAt,playablePosition} from './assets/contested-world.js';
import {installContestedMap,confirmTerritory} from './assets/contested-ui.js';
import {panelAvailable} from './assets/feature-flags.js';
import {burgerEnergy,burgerPrice} from './gear-rules.js';
import {recentDropNotices} from './content.js';
import {installCombatUI,confirmBattle} from './combat-ui.js';
import {plantationCombatSite} from './assets/combat-availability.js';
import {hireCost} from './economy-rules.js';
import {openGiftConfirmation,bindGiftControls,updateGiftNotifications,updateGiftUI,giftIcon} from './assets/gift-ui.js';
import {installCommercialUI} from './assets/commerce-ui.js';
import {shopPage,bindShop,selectPremium,selectShopBalance,selectShopProduct,shopTitle,shopBack,shopCanBack} from './economy-ui.js';
import {gearPage,bindGear,gearActionPending,updateGearMarket,gearViewTitle,selectGearTab,gearBack,resetGearNavigation,openCampaignItem} from './gear-ui.js';
import {installTravel} from './travel-ui.js';
import {installSafeZones} from './safe-zone-ui.js';
import {bindPointMenu} from './point-ui.js';
import {mergeState} from './sync-protocol.js';
import {installTerritory,updateTerritory,updateTerritoryOverview,OwnershipPaint} from './territory.js';
import {openPublicProfile} from './public-profile.js';
import {installCountryMap} from './country-map.js';
import {installMapTools} from './map-tools.js';
import {bindEmpire} from './empire-ui.js';
import {showGearGuide} from './assets/gear-guide.js';
import {systemsHud,enhanceSystems,bindSystemLists} from './systems-ui.js';
import {unlocks,dailyResetCountdown} from './progression.js';
import {MotionBuffer,installWorldView} from './world-view.js';
await legalReady;
const motion=new MotionBuffer(),ownershipPaint=new OwnershipPaint();let cartelMap,headquartersMap;
import {page as royalePage,bindRoyale,shell,titleFor,icon,ui,applyPrefs,translate,labels} from './royale-ui.js';
import {mountOriginalPreview as mountPreview,mountOriginalIcons} from './original-models.js';
import {expansionUI,bindExpansion} from './inventory-ui.js';
import {avatarEmojis,vehicles,weapons,collections,bank,spawn} from './catalog.js';
import {EXTRUSION_ZOOM,EXTRUSION_OPACITY,FOOTPRINT_OPACITY,BASE_BUILDING_OPACITY,installBuildingFallback,buildingHeight,buildingBase} from './assets/building-lod.js';
import {createPlayers} from './visuals.js';
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=n=>'$'+Math.ceil(Number(n)||0).toLocaleString('en-US');
let pointDetail=null,pointError='',pointRequest=0,pointLoading=null,pointPromise=null,pointRefreshAt=0;
let foodMap,playerMarkers;let hudAt=0;let selectedMapPoint=null;let state,loaded=false,panel='',selected=null,follow=false,refresh=0;
const referralVisitReady=window.rmrReferralReady??=captureReferralLink();installButtonDesign();const welcomeViewport=installWelcomeViewport();
function setWelcomeVisible(visible){if(!visible)window.rmrStartupComplete?.();if(visible){$('#join').dataset.mode='welcome';$('#join .join-viewport').style.visibility='';}document.body.classList.toggle('joining',visible);$('#join').style.display=visible?'':'none';if(visible)welcomeViewport.sync();}
const mobileLayout=()=>matchMedia('(max-width: 800px), (max-height: 500px) and (pointer: coarse)').matches;
const icons={foot:'♟',primus:'🚗',camry:'🚘',huesla:'🏎',drodster:'🛸',kubatura:'🚙',brabus:'🚙',royce:'🚘',heli:'🚁',jet:'✈',rocket:'🚀'};
const mapTileCache=installMapTileCache(maplibregl);const map=new maplibregl.Map({transformRequest:tileCacheRequest,container:'map',maxTileCacheSize:32,maxTileCacheZoomLevels:3,refreshExpiredTiles:false,canvasContextAttributes:{antialias:true},style:'/style.json',center:spawn,zoom:17.7,pitch:48,bearing:-18,minZoom:1,maxZoom:20,attributionControl:{customAttribution:'© OpenStreetMap contributors'}});map.getCanvas().addEventListener('webglcontextlost',event=>{event.preventDefault();window.rmrStartupLoading?.('Восстанавливаем карту…');});map.getCanvas().addEventListener('webglcontextrestored',()=>window.rmrStartupLoading?.('Открываем карту…'));installMapLookahead(map,mapTileCache);map.addControl(new maplibregl.NavigationControl(),'bottom-right');const renderScale=()=>map.setPixelRatio(Math.min(devicePixelRatio,mobileLayout()?1.5:2));renderScale();matchMedia('(max-width: 800px)').addEventListener('change',renderScale);applyPrefs();if(ui.prefs.pitch!==undefined)map.setPitch(ui.prefs.pitch);
const travelControl=installTravel({map,getState:()=>state,request,action,closePanel,toast,onArrive:()=>{follow=true;map.jumpTo({center:state.me.pos,zoom:17.5});}});
const empty={type:'FeatureCollection',features:[]},feature=(geometry,properties={})=>({type:'Feature',geometry,properties});
map.on('style.load',()=>{if(loaded)return;const background=map.getStyle().layers.find(l=>l.type==='background');if(background)map.setPaintProperty(background.id,'background-color','#eceee7');map.addSource('real-roads',{type:'geojson',data:'/roads.json'});map.addLayer({id:'roads-border',type:'line',source:'real-roads',minzoom:14,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#c4c9c1','line-width':['interpolate',['linear'],['zoom'],14,['*',['match',['get','class'],['motorway','trunk','primary','secondary'],1.35,['footway','path','steps','cycleway','track'],.28,.8],1],18,['*',['match',['get','class'],['motorway','trunk','primary','secondary'],1.35,['footway','path','steps','cycleway','track'],.28,.8],13],20,['*',['match',['get','class'],['motorway','trunk','primary','secondary'],1.35,['footway','path','steps','cycleway','track'],.28,.8],40]]}});map.addLayer({id:'roads-surface',type:'line',source:'real-roads',minzoom:14,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],14,['*',['match',['get','class'],['motorway','trunk','primary','secondary'],1.35,['footway','path','steps','cycleway','track'],.28,.8],.5],18,['*',['match',['get','class'],['motorway','trunk','primary','secondary'],1.35,['footway','path','steps','cycleway','track'],.28,.8],10],20,['*',['match',['get','class'],['motorway','trunk','primary','secondary'],1.35,['footway','path','steps','cycleway','track'],.28,.8],34]]}});// Keep actual vector footprints legible before/after bounded 3D detail arrives.
 if(map.getLayer('building')){map.setLayerZoomRange('building',11.5,24);map.setPaintProperty('building','fill-opacity',BASE_BUILDING_OPACITY);map.setPaintProperty('building','fill-outline-color',['interpolate',['linear'],['zoom'],13,'rgba(70,85,103,0)',16,'rgba(70,85,103,.5)']);}
 installBuildingFallback(map);installTiledBuildingOwnership(map,()=>state);map.addSource('buildings',{type:'geojson',data:window.RMR_BUILDINGS,promoteId:'id'});map.addLayer({id:'house-footprints',type:'fill',source:'buildings',minzoom:12.5,paint:{'fill-color':['coalesce',['feature-state','captureColor'],['feature-state','color'],'#68768a'],'fill-opacity':FOOTPRINT_OPACITY,'fill-antialias':true}});map.addLayer({id:'houses',type:'fill-extrusion',source:'buildings',minzoom:EXTRUSION_ZOOM,paint:{'fill-extrusion-color':['coalesce',['feature-state','captureColor'],['feature-state','color'],'#adb2b5'],'fill-extrusion-height':buildingHeight(),'fill-extrusion-base':buildingBase(),'fill-extrusion-opacity':EXTRUSION_OPACITY,'fill-extrusion-opacity-transition':{duration:0,delay:0}}});map.on('sourcedata',e=>{if(e.sourceId==='buildings'&&e.sourceDataType==='content'){ownershipPaint.buildings=null;if(state)render();}});installTerritory(map);installContestedMap(map,{getState:()=>state,onCamera:()=>{follow=false;closePanel();}});installSafeZones(map,{getState:()=>state,getPosition:()=>motion.sample((state?.players||[]).filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),performance.now(),state?.simulationTime).find(p=>p.id===state?.me.id)?.pos,toast,action});
 for(const id of ['zones','route','destination'])map.addSource(id,{type:'geojson',data:empty});map.addLayer({id:'zones-fill',type:'fill',source:'zones',paint:{'fill-color':['get','color'],'fill-opacity':.13}});map.addLayer({id:'zones-line',type:'line',source:'zones',paint:{'line-color':['get','color'],'line-width':2,'line-dasharray':[3,2]}});map.addLayer({id:'route-line',type:'line',source:'route',paint:{'line-color':'#1876db','line-width':5,'line-dasharray':[2,1]}});map.addLayer({id:'destination-dot',type:'circle',source:'destination',paint:{'circle-color':'#b9f56b','circle-radius':9,'circle-stroke-width':3,'circle-stroke-color':'#17261c'}});createPlayers(map,now=>motion.sample((state?.players||[]).filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),now,state?.simulationTime),()=>state?{id:state.me.id,radius:state.stats.radius}:null);installWorldView(map,()=>state,()=>ui.prefs,()=>motion.sample((state?.players||[]).filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),performance.now(),state?.simulationTime));const bankMarker=new maplibregl.Marker({color:'#286be2'}).setLngLat(state?.bankPoint||bank).setPopup(new maplibregl.Popup().setText('Банк · операции в радиусе 40 м')).addTo(map);const bankTimer=setInterval(()=>bankMarker.setLngLat(state?.bankPoint||bank),2000);map.on('remove',()=>clearInterval(bankTimer));installPlayerPin({map,getPlayer:()=>state?.me,getMotion:()=>motion.sample((state?.players||[]).filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),performance.now(),state?.simulationTime).find(p=>p.id===state?.me.id),onLocate:pos=>{follow=true;map.flyTo({center:pos,zoom:17.7});}});cartelMap=installCartelMap(map,{getState:()=>state,closePanel,action,travel:travelControl,openPlantation:id=>{selectCartelTab('plantations',id);open('Plantation');}});headquartersMap=installHeadquartersMap(map,{getState:()=>state,openBuilding:id=>{selected=id;open('Point');}});playerMarkers=installPlayerMarkers(map,{getState:()=>state,getMotion:()=>motion.sample((state?.players||[]).filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),performance.now(),state?.simulationTime),onOpen:id=>{closePanel();showPlayerProfile(id);}});loaded=true;if(state)setWelcomeVisible(false);installCountryMap(map,()=>state,()=>render());foodMap=installFoodMap(map,{getState:()=>state,onOpen:id=>{selected=id;open('Point');}});render()});
map.on('click',e=>{
 if(!state||e.defaultPrevented||(mobileLayout()&&panel&&panel!=='Point'))return;
 // Marker and popup clicks belong to their controls, never to movement.
 const target=e.originalEvent?.target;if(target instanceof Element&&target.closest('.maplibregl-marker,.maplibregl-popup,button,a,input,select,textarea,[role="button"]'))return;
 if(travelControl.isPicking()){travelControl.pick([e.lngLat.lng,e.lngLat.lat]);return;}
 if(playerMarkers?.pick(e.point))return;
 const visiblePlayers=motion.sample(state.players.filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),performance.now(),state.simulationTime),nearby=playerAtPoint(visiblePlayers,pos=>map.project(pos),e.point,{selfId:state.me.id,zoom:map.getZoom(),mobile:mobileLayout()});
 if(nearby){closePanel();showPlayerProfile(nearby.id);return;}
 const hit=map.queryRenderedFeatures(e.point,{layers:['houses','house-footprints',...(['country-houses','country-house-footprints','us-houses','us-house-footprints'].filter(id=>map.getLayer(id)))]})[0];if(hit){selected=String(hit.properties.id);selectedMapPoint={id:selected,position:[e.lngLat.lng,e.lngLat.lat]};open('Point');return;}
 try{const to=movementDestination(state.me.pos,[e.lngLat.lng,e.lngLat.lat],!!vehicles.find(v=>v.id===state.me.vehicle)?.air);if(panel==='Point')closePanel();action({type:'move',to});}catch(error){toast(error.message);}
});
async function request(url,data,options={}){return apiRequest(url,{body:data,...options});}
function toast(s,tone=''){
 const el=$('#toast'),zone=tone==='safe'||tone==='danger';el.replaceChildren();el.dataset.tone=tone;
 if(tone==='gift'){const icon=document.createElement('span');icon.className='toast-gift-icon';icon.innerHTML=giftIcon;el.append(icon);}
 if(zone){const icon=document.createElement('span');icon.className='toast-zone-icon';icon.innerHTML=tone==='safe'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6l-8-3Z"/><path d="m8.5 12 2.3 2.3 4.7-4.7"/></svg>':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18v5h-8l-3 9H5l3-9H3V6Z"/><path d="M14 11v3h-3M18 6V4M5 8h12"/></svg>';el.append(icon);}
 if(tone==='error'){const icon=document.createElement('span');icon.className='toast-error-icon';icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v1"/></svg>';el.append(icon);}const text=document.createElement('span');text.textContent=s;el.append(text);el.style.display=zone||tone==='error'||tone==='gift'?'flex':'block';fadeNotification(el,{remove:false});
}
function loadPoint(redraw=true,force=false){
 const id=selected;if(!id)return Promise.resolve(null);if(!force&&pointLoading===id)return pointPromise;
 const serial=++pointRequest;pointLoading=id;pointRefreshAt=performance.now();
 const footprint=window.RMR_BUILDINGS?.features.find(f=>String(f.properties.id)===String(id));const ring=footprint&&(footprint.geometry.type==='Polygon'?footprint.geometry.coordinates[0]:footprint.geometry.coordinates[0][0]);const position=ring?.[0]||(selectedMapPoint?.id===id?selectedMapPoint.position:null);
 pointPromise=request('/api/point?id='+encodeURIComponent(id)+(position?'&lng='+position[0]+'&lat='+position[1]:'')).then(detail=>{
  if(serial!==pointRequest||selected!==id)return;pointDetail=detail;pointError='';if(redraw&&panel==='Point')draw();return detail;
 }).catch(e=>{if(serial===pointRequest&&selected===id){pointError=e.message;if(redraw&&panel==='Point')draw();}}).finally(()=>{if(serial===pointRequest)pointLoading=null;});
 return pointPromise;
}
const telegramRewardUI=installTelegramRewardUI({getState:()=>state,request,action,toast,refresh:async()=>{state=mergeState(state,await request('/api/state?scope=local'));render();if(panel)draw();}});
const combatUI=installCombatUI({getState:()=>state,action:a=>action(a)});
const hireInteraction=createHireInteraction({getPlayer:()=>state?.me,send:performAction,notify:message=>{action.lastError=message;toast(message,'error');},refresh:()=>{ui.hiringPlayer=hireInteraction.pendingFor(state?.me?.id)?state.me.id:null;if(panel==='Crew')draw();}});
const incomeCollection=createIncomeCollectionInteraction(async command=>{
 try{
  const ok=await performAction(command);
  if(ok)toast('Доход собран. Деньги в кошельке.','income');
  return ok;
 }finally{nav();}
});
async function action(a){action.lastError='';if(['collect','collectPoint','courier'].includes(a.type))return incomeCollection.run(a);if(a.type==='hire')return hireInteraction.run(a);if(a.type==='vehicle')return equipVehicleFeedback(a.id,()=>performAction(a));if(a.type==='buyVehicle'){const v=vehicles.find(v=>v.id===a.id);if(v&&!await confirmDiamondVehicle(v,{balanceCents:state.me.commerce?.balanceCents||0,cash:state.me.cash,level:state.stats.level,owned:state.me.garage.includes(v.id)}))return false;}if(a.type==='contestedChallenge'&&!await confirmTerritory(state,a.id))return false;if(a.type==='gearFight'){if(plantationCombatSite(state.players.find(p=>p.id===a.id),state.plantations||[]))return performAction(a);const started=await confirmBattle(state,a.id,{getState:()=>state,start:async()=>{const ok=await performAction(a);return {ok,error:action.lastError};}});if(!started&&!action.lastError)action.lastError='Вызов отменён';return started;}return performAction(a);}
let navigationSeq=0;const navigationSession=crypto.randomUUID();
async function performAction(a){if(a.type==='hire'&&state?.me){const cost=state.me.crew===0?0:hireCost(state.me);if(state.me.cash<cost){const text='Не хватает $'+Math.ceil(cost-state.me.cash).toLocaleString('ru-RU')+' для найма наёмника. Собери доход домов или выполни цели.';action.lastError=text;toast(text,'error');return false;}}if(['move','stop'].includes(a.type))a={...a,inputSession:navigationSession,inputSeq:++navigationSeq};a={...a,requestId:a.requestId||crypto.randomUUID()};const moving=a.type==='move'&&!!state?.me,stopping=a.type==='stop'&&!!state?.me;if(moving)motion.beginMove(state.me.id,a.requestId);if(['quickTravel','vehicle'].includes(a.type)&&state?.me)motion.cancelMove(state.me.id);if(stopping){const pending=motion.interruptMove(state.me.id);a={...a,...motion.beginStop(state.me.id,state.players,performance.now(),state.simulationTime,a.requestId)};if(pending){delete a.motionRevision;delete a.progress;}render();}else if(['move','quickTravel','vehicle'].includes(a.type)&&state?.me)motion.cancelStop(state.me.id);try{state=mergeState(state,await request('/api/action?scope=local'+(a.type==='vehicle'?'&response=vehicle':a.type==='burger'?'&response=food':a.type==='bank'?'&response=bank':['gearEquip','gearUnequip'].includes(a.type)?'&response=equipment':['gearList','gearReprice','gearCancelListing','gearBuy','gearOffer','gearAcceptOffer','gearCancelOffer','gearRefresh'].includes(a.type)?'&response=trading':['combatGuard','combatLesson','combatSurrender'].includes(a.type)?'&response=combat':a.type==='move'?'&response=movement-live':a.type==='stop'?'&response=movement':''),a,{onPreview:preview=>{if(state?.me&&motion.previewMove(state.me.id,a.requestId,preview,state.players,performance.now(),state.simulationTime))map.triggerRepaint();}}));if(moving)motion.finishMove(state.me.id,a.requestId);if(stopping)motion.finishStop(state.me.id,a.requestId,state.me,performance.now());if(a.type.startsWith('referralClaim')&&state.me.referralLastReward){const r=state.me.referralLastReward;toast('Награда получена · '+(r.diamonds?'+'+(r.diamonds/100).toLocaleString('ru-RU')+' 💎':'+$'+r.cash.toLocaleString('ru-RU')));}if(a.type==='claimRecurringGoal'&&state.me.lastGoalReward){const r=state.me.lastGoalReward;toast('Награда получена · +$'+Math.ceil(r.cash).toLocaleString('ru-RU')+' · +'+r.xp+' XP'+(r.gear?' · +1 предмет снаряжения':''));}if(['mineBuild','mineUpgrade','miningGuideStart'].includes(a.type))invalidateMining();if(a.type==='combatTutorial')ftue.combat=false;if(panel==='Point'&&!['move','stop','burger'].includes(a.type))loadPoint(false,true);render();if(panel&&!['gearEquip','gearUnequip'].includes(a.type))draw();return true;}catch(e){if(moving&&state?.me)motion.cancelMove(state.me.id,a.requestId);if(stopping){motion.cancelStop(state.me.id);render();}action.lastError=e.message;toast(e.message,a.type==='hire'?'error':'');return false;}}
let uiInteractionUntil=0;
for(const event of ['pointerdown','pointerup','keydown'])document.addEventListener(event,()=>{uiInteractionUntil=performance.now()+300;},{capture:true,passive:true});
let worldConnection;
async function connect(existing){try{await referralVisitReady;worldConnection?.close();state=existing?.me?existing:await request('/api/join?scope=local',{name:$('#name').value});nav();refreshChatUnread();hudAt=performance.now();$('#join').dataset.mode='loading';if(loaded)setWelcomeVisible(false);map.jumpTo({center:state.me.pos});worldConnection=connectWorld({getZoom:()=>map.getZoom(),getBounds:()=>{const b=map.getBounds();return [Math.max(-180,b.getWest()),Math.max(-85,b.getSouth()),Math.min(180,b.getEast()),Math.min(85,b.getNorth())];},onStatus:status=>{if(status==='reconnecting')toast('Переподключение к серверу…');if(status==='expired'){toast('Войди в аккаунт снова');setWelcomeVisible(true);}},onFrame:frame=>{state=mergeState(state,frame);render();if(panel&&++refresh%16===0&&performance.now()>uiInteractionUntil&&!document.querySelector('dialog[open]')&&!$('#content input:focus')&&!$('#content select:focus')&&!$('#content details[open]')&&!['Gear','Character','Skin','Business','Market','Settings','Garage','Connect','Mining','Shop','Referrals','Clans','Plantations'].includes(panel))draw();}});render();resumePaymentCheckout()}catch(e){toast(e.message)}}
map.on('moveend',()=>worldConnection?.view());
$('#enter').onclick=()=>connect();(window.rmrSession||request('/api/state?scope=local')).then(s=>connect(s)).catch(e=>{if(e.status===401)setWelcomeVisible(true);});
$('#stop').onclick=()=>action({type:'stop'});$('#center').onclick=()=>{if(state){map.flyTo({center:state.me.pos,zoom:18});follow=!follow;$('#center').innerHTML=icon('К игроку');$('#center').classList.toggle('active',follow)}};$('#close').onclick=closePanel;

installCommercialUI({getState:()=>state,action,draw,openProduct:(id,placement)=>{selectShopProduct(id,placement);open('Shop');},openGift:gift=>openGiftConfirmation(gift,{getState:()=>state,action,refresh:draw,toast})});
document.addEventListener('click',e=>{if(e.target.closest('[data-settings-logout]'))confirmLogout();if(e.target.closest('[data-account-entry]'))showAccount().catch(err=>toast(err.message));});
const history=[];
$('#nav').addEventListener('click',e=>{
 const button=e.target.closest('[data-collect-income]');
 if(button&&!button.disabled)action({type:'collect'});
});
function bindMenus(root=document){root.querySelectorAll('[data-menu]').forEach(b=>b.onclick=()=>{
 if(b.dataset.menu==='Crew'&&b.closest('#nav')&&state&&crewRecruitGuidePending(state.me)&&ui.crewInviteOpening!==state.me.id){
  const player=state.me.id;ui.crewInviteOpening=player;
  if(panel!=='Crew')history.length=0;
  requestTutorial('crew',state,{...tutorialControls(),navigate:()=>{ui.crewRecruitGuide=true;open('Crew',true);}});
  void action({type:'crewRecruitGuide'}).finally(()=>{if(ui.crewInviteOpening===player)ui.crewInviteOpening=null;nav();});
  return;
 }
 if(b.dataset.menu==='Shop')selectShopBalance();if(b.dataset.menu==='Clans')selectCartelTab('overview');if(b.closest('#nav')&&b.dataset.menu==='Clans')selectCartelTab('overview');if(b.closest('#nav')&&panel&&panel!==b.dataset.menu){history.length=0;open(b.dataset.menu,true);}else open(b.dataset.menu)})}
document.addEventListener('click',e=>{if(state?.me.introGuideStage===1&&e.target.closest('#campaign-tracker button'))action({type:'introGuide',step:2});});
function cartelControls(){return {getState:()=>state,action,draw,open,toast,selectTab:selectCartelTab,locateHeadquarters:id=>{const h=state.headquarters?.find(h=>h.pointId===id);if(h){follow=false;closePanel();map.flyTo({center:h.center,zoom:18});}},locate:id=>{follow=false;cartelMap?.locate(id);},route:id=>cartelMap?.route(id),travel:id=>cartelMap?.travel(id)};}
function nav(){if(state){shell(state,panel==='Gear'&&gearViewTitle()==='Рынок'?'Market':panel);systemsHud(state)}incomeCollection.syncControls($('#nav'));bindMenus();bindProfileInteractions(document.querySelector('#hud'));document.querySelectorAll('[data-learn]').forEach(b=>b.onclick=()=>{const u=unlocks.find(u=>String(u.level)===b.dataset.learn);action({type:'unlockSeen',id:b.dataset.learn}).then(()=>open(u.panel))})}
async function locatePlayer(id){try{const target=await request('/api/player-location?id='+encodeURIComponent(id));follow=false;closePanel();map.flyTo({center:target.pos,zoom:17.7});return true;}catch(e){toast(e.message);return false;}}
function showPlayerProfile(id){if(id===state.me.id){open('Profile');return;}openPublicProfile(id,{openShop:()=>open('Shop'),locate:locatePlayer,openChat,getState:()=>state,action,map,toast,openGear:(tab='equipment')=>{selectGearTab(tab);open('Gear')},onCamera:()=>{follow=false;closePanel();}});}
function openChat(id){selectChatPeer(id);open('Connect');}
function campaignPanelVisit(s){if(s==='Campaign'&&state.me.introGuideStage===1)action({type:'introGuide',step:2});
 const id=({Empire:'empire',Goals:state.stats.level>=3?'daily':null,Ranking:'social',Players:'social',Connect:'social',Clans:'clans',Garage:'improvement'})[s];
 const c=state.me.campaign;if(id&&c?.active&&!c.completedAt&&!c.visits[id])action({type:'campaignVisit',id});
}
async function campaignGo(destination){
 if(destination==='Map'){closePanel();return;}
 if(destination==='Home'){ftue.home=true;open('Home');return;}
 if(destination==='Protection'){ftue.protection=true;open('Empire');return;}
 if(['Starter','Workshop','MarketGear','Trade'].includes(destination)){
  if(destination==='Starter'){openCampaignItem(state.me);open('Gear');if(!state.me.campaign?.visits.item)action({type:'campaignVisit',id:'item'});}
  else{const tab={Workshop:'craft',MarketGear:'market',Trade:'trade'}[destination],visit={Workshop:'workshop',MarketGear:'market',Trade:'trade'}[destination];selectGearTab(tab);open('Gear');if(!state.me.campaign?.visits[visit])await action({type:'campaignVisit',id:visit});}return;
 }
 if(['Listing','Compare'].includes(destination)){selectGearTab('market');open('Gear');requestAnimationFrame(()=>document.querySelector('.campaign-market-lesson')?.scrollIntoView({block:'start'}));return;}
 if(destination==='Daily'){selectGoalsPeriod('daily');open('Goals');requestAnimationFrame(()=>document.querySelector('[data-campaign-daily]')?.scrollIntoView({block:'start'}));return;}
 if(destination==='Combat')ftue.combat=true;
 open(destination);
}
function tutorialNavigate(l){if(l.id==='protection')ftue.protection=true;if(['headquarters','treasury'].includes(l.id)){selectCartelTab(l.id==='treasury'?'treasury':'headquarters');open('Clans');return;}if(l.id==='crew')ui.crewRecruitGuide=true;if(['equipment','enhancement'].includes(l.id)){openCampaignItem(state.me);open('Gear');return;}campaignGo(l.panel);}
function campaignHelp(destination){const id=campaignHelpLesson(destination,state.me);if(!id||!requestTutorial(id,state,tutorialControls()))campaignGo(destination);}
const tutorialControls=()=>({getState:()=>state,action,open,close:closePanel,toast,navigate:tutorialNavigate,panel,gearTab:currentGearTab(),cartelTab:currentCartelTab()});
function closePanel(){finishFirstVehicleExit();disposeReferrals();disposeGearHover();disposeMining();closeChat();ftue.protection=false;ftue.combat=false;ftue.home=false;ui.crewRecruitGuide=false;resetGearNavigation();document.body.classList.remove('panel-open','point-sheet');panel='';$('#drawer').hidden=true;history.length=0;nav();$('#hud button')?.focus()}
function open(s,back=false){if(!panelAvailable(s))return;if(s==='Campaign'&&panel!=='Campaign')resetCampaignView();if(s==='Garage'&&panel!=='Garage')ui.garage=null;if(panel==='Mining'&&s!=='Mining')disposeMining();if(s==='Plantations')selectCartelTab('plantations');if(s==='Market'){selectGearTab('market');s='Gear';}if(s==='Weapons'){selectGearTab('equipment');s='Gear';}if(s==='Combat'){selectGearTab('combat');s='Gear';}if(panel==='Gear'&&s!=='Gear')resetGearNavigation();travelControl.cancel();if(panel==='Crew'&&s!=='Crew'){ui.crewRecruitGuide=false;}document.body.classList.add('panel-open');document.body.classList.toggle('point-sheet',s==='Point');if(panel&&panel!==s&&!back){const siblings=['Profile','Empire','Accounting','Character','Earn','Settings'];if(!(siblings.includes(panel)&&siblings.includes(s)))history.push({panel,scroll:$('#content').scrollTop});}panel=s;if(s==='Point'&&pointDetail?.id!==selected){pointDetail=null;pointError='';loadPoint();}$('#drawer').dataset.canBack=String(history.length>0);$('#back').setAttribute('aria-label',history.length?'Назад':'Вернуться на карту');$('#back').title=history.length?'Назад':'На карту';$('#drawer').hidden=false;$('#drawer').dataset.panel=s;$('#drawer').dataset.profile=String(['Profile','Empire','Accounting','Character','Earn','Settings','EmpirePoints','Guide'].includes(s));draw();$('#content').scrollTop=0;nav();$('#close').focus();campaignPanelVisit(s);if(s==='Campaign')requestAnimationFrame(()=>{if(panel==='Campaign')revealCampaignObjective($('#content'));});}
$('#close').onclick=closePanel;$('#back').onclick=()=>{if(panel==='Shop'){const previous=shopBack();if(previous){draw();$('#content').scrollTop=previous.scroll;return;}}if(panel==='Garage'&&ui.garage){ui.garage=null;draw();$('#content').scrollTop=0;return;}if(['Gear','Character'].includes(panel)&&gearBack()){draw();$('#content').scrollTop=0;return;}if(history.length){const previous=history.pop();open(previous.panel,true);$('#content').scrollTop=previous.scroll;}else closePanel();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel&&!e.defaultPrevented&&!document.querySelector('dialog[open]'))closePanel()});
installMapTools({map,getState:()=>state,open,stopFollow:()=>{follow=false},locate:()=>{if(state){follow=true;map.flyTo({center:state.me.pos,zoom:18})}}});installAutoCaptureControl({getState:()=>state,action});
$('#quick-tools').innerHTML=['Goals','Deliveries','Bank','Home','Settings'].map((id,i)=>'<button data-menu="'+id+'" aria-label="'+labels[id]+'">＋<small>'+(i+2)+'</small></button>').join('');
bindMenus();
function circle(pos,r){const [sx,sy]=metreScale(pos);const ring=Array.from({length:65},(_,i)=>[pos[0]+Math.cos(i*Math.PI/32)*r/sx,pos[1]+Math.sin(i*Math.PI/32)*r/sy]);return {type:'Polygon',coordinates:[ring]}}
function render(){telegramRewardUI.update(state);updateAutoCaptureControl(state);if(!state)return;updateGiftNotifications(state,{action,toast});updateGiftUI($('#content'),state,draw);guidanceReady(state);updateTutorials(state,tutorialControls());updateFirstVehicle(state,tutorialControls());updateFoodPurchase($('#content'),state);updateUtilityMenus($('#content'),state);updateMenuNotifications($('#content'),state);if(panel==='Gear')updateGearMarket($('#content'),state,draw);updatePlayers($('#content'),state,draw);updateFriendNotices(state,{action,openProfile:showPlayerProfile});updateCartelUI(state,cartelControls());showProtectionNotice(state,{toast,action,open});updateMiningLive($('#content'),state);if(!document.querySelector('#tutorial-coach'))updateMiningGuide(state,{action,open,panel});updateShopLive($('#content'),state,draw);updateCampaignUI(state,{open,toast,hints:ui.prefs.hints!==false});if(!document.querySelector('#tutorial-coach'))updateIntroGuide(state,{action,onMap:()=>document.querySelector('.campaign-tracker-open')?.focus()});updateProgressionUI(state,{action,open,toast});if(combatUI.update(state)&&panel==='Gear')draw();if(panel==='Point'&&performance.now()-pointRefreshAt>1000)loadPoint();const resetClock=document.querySelector("[data-daily-reset]");if(resetClock){const remaining=dailyResetCountdown(state.now);if(resetClock.textContent!==remaining)resetClock.textContent=remaining;}const p=state.me,s=state.stats;$('#finds').innerHTML=recentDropNotices(p,state.now).map(x=>`<div style="color:${x.color};--notice-age:-${Math.max(0,state.now-x.at)}ms">✦ ${esc(x.name)}</div>`).join(''); if(performance.now()-hudAt>400){nav();hudAt=performance.now()}$('#guide').hidden=ui.prefs.hints===false;$('#finds').hidden=ui.prefs.notices===false;
 if(motion.hasStop(p.id))$('#stop').hidden=true;if(!loaded)return;cartelMap?.update();headquartersMap?.update();foodMap?.update();map.getSource('destination').setData({type:'FeatureCollection',features:p.delivery?[feature({type:'Point',coordinates:p.delivery.to})]:[]});map.__tiledBuildingPaint?.update();updateTerritoryOverview(map,state.territoryOverview,state.players,p.id);const paint=ownershipPaint.update(window.RMR_BUILDINGS,state.owned,state.players);if(paint.dirty){updateTerritory(map,paint.buildings,state.owned,state.players);for(const {id,color}of paint.changes)map.setFeatureState({source:'buildings',id},{color});}map.triggerRepaint();}
const btn=(label,type,id='',disabled=false,extra='')=>`<button data-action="${type}" data-id="${esc(id)}" ${disabled?'disabled':''} ${extra}>${label}</button>`;
function draw(){if(!state||panel==='Gear'&&gearActionPending())return;const p=state.me,s=state.stats,c=$('#content'),own=id=>p.garage.includes(id);const keep=c.scrollTop,pointSections=panel==='Point'?[...c.querySelectorAll('[data-point-section][open]')].map(el=>el.dataset.pointSection):[];let html='';
 if(panel==='Crew')html=`<div class="card"><h3>${p.crew} / ${s.crewCap} crew</h3><p>You + ${Math.min(p.crew,s.crewCap)} crew can capture ${1+Math.min(p.crew,s.crewCap)} points independently in your shared zone. Each hire adds 1 m of range, up to 50 m.</p>${btn(p.crew===0?'Hire first crew member · FREE':'Hire · '+money(hireCost(p)),'hire','',p.crew>=s.crewCap)}</div><div class="card"><h3>Energy · ${p.energy.toFixed(1)}%</h3><div class="progress"><i style="width:${p.energy}%"></i></div><p>Each crew capture uses 1/3000 of the energy reserve. Restores 12.5% per hour. Below 30%, crew capture at half speed. At zero, your character keeps capturing alone.</p><p>Level gates: 1 → 2, 6 → 3, 11 → 4, 18 → 8, 25 → 15, 35 → 30, 49 → 50, 70 → 100. Vehicle seating also limits active crew.</p><small>Recurring salaries are not charged.</small></div>`;
 if(panel==='Weapons')html=gearPage(state);
 if(panel==='Storage'){html=`<div class="row"><h3>${s.used}/${s.capacity} storage</h3>${btn('Collections','panel','Collections')}</div>`;html+=`<p>${btn('Expand +100 · '+money(5000*(1+(p.storageUpgrades||0))),'storageUpgrade','',(p.storageUpgrades||0)>=12)}</p>`;html+=Object.entries(p.parts).filter(([,n])=>n).map(([id,n])=>`<div class="card row"><b>${esc(vehicles.find(v=>v.id===id)?.name||weapons.find(w=>w.id===id)?.name||id)} parts</b><span>×${n}</span></div>`).join('');html+=Object.entries(p.items).filter(([,n])=>n).map(([id,n])=>`<div class="card"><div class="row"><b>${esc(id)}</b><span>×${n}</span></div>${btn('Display +$0.30/h','display',id)}${btn('Sell to NPC · $75','sell',id)}</div>`).join('');if(!s.used)html+='<div class="empty">Your storage is empty.<br>Находки снаряжения доступны в отдельном инвентаре.</div>';html+=`<h3>Home display · ${p.display.length}/6</h3>`+p.display.map(id=>`<div class="card row">${esc(id)} ${btn('Return to storage','retrieve',id)}</div>`).join('')}
 if(panel==='Collections')html=collections.map(k=>`<div class="card ${p.collections.includes(k.id)?'selected':''}"><div class="row"><h3>${k.name}</h3><span>${k.items.filter(i=>p.items[i]>0).length}/${k.items.length}</span></div><p>${k.bonus}</p><p>${k.items.map(i=>`<span style="color:${p.items[i]?'#b9f56b':'#738178'}">${esc(i)}</span>`).join(' · ')}</p>${btn(p.collections.includes(k.id)?'Completed permanently':'Turn in collection','collection',k.id,p.collections.includes(k.id)||!k.items.every(i=>p.items[i]>0))}</div>`).join('');
 if(panel==='Market')html='<div class="card"><h3>Neighborhood supplier</h3><p>Торгуй снаряжением с другими игроками на общем рынке.</p></div>'+weapons.map(w=>`<div class="card row"><div><b>${w.name} part</b><p>${money(w.price)} each · ${p.parts[w.id]||0} owned</p></div>${btn('Buy 1','buyPart',w.id,p.cash<w.price||s.used>=s.capacity)}</div>`).join('')+'<h3>Vehicle parts</h3>'+vehicles.filter(v=>v.price>0).map(v=>`<div class="card row"><div><b>${v.name} part</b><p>${money(Math.ceil(v.price/10))} each · ${p.parts[v.id]||0} owned</p></div>${btn('Buy 1','buyPart',v.id,p.cash<Math.ceil(v.price/10)||s.used>=s.capacity)}</div>`).join('');
 if(panel==='Income')html=`<div class="card selected"><h3>${money(p.box+p.bankBox+p.taxiBox)} ready</h3><p>Points: ${money(p.box)} · Bank interest: ${money(p.bankBox)} · Taxis: ${money(p.taxiBox)}</p>${btn('Collect income','collect','',p.box+p.bankBox+p.taxiBox<=0)}</div><div class="card"><h3>${money(s.rate)} / hour</h3><p>Each captured point earns $1/hour before upgrades. Two-star repair gives ×1.5; security gives ×0.5. Displays and worn jewellery earn 0.1% of their appraisal per hour.</p><p>Point income accumulates up to 12 hours (helicopter 18; jet and rocket 24). First collection grants a one-time $500 starter reward.</p><small>No tax or crew salary deductions in this prototype.</small></div>`;
 if(panel==='Business')html=`<div class="card"><span class="icon">🚕</span><h3>Taxi fleet · ${p.taxi} cars</h3><p>Each car earns $160/day. Accumulates for 48 hours. Collect through Income.</p>${btn('Add taxi · $3,000','taxi','',p.cash<3000)}</div><div class="card"><h3>Future businesses</h3><p>Fuel stations, factories, mining, cafés, hotels, and barbershops were observed in research. Their unverified operational rules are not simulated in this build.</p></div>`;
 if(panel==='Bank')html=`<div class="card"><h3>Neighborhood bank</h3><div class="stats"><div><b>${money(p.bank)}</b><small>on deposit</small></div><div><b>${money(p.bankBox)}</b><small>interest ready</small></div></div><p>Transfers require being within 40 m of the blue bank marker.</p>${btn('Navigate to bank','bankRoute')}<input id="amount" type="number" min="1" step="1" placeholder="Amount in game dollars">${btn('Deposit','deposit')}${btn('Withdraw','withdraw')}<p>Daily interest: 1% on the first $100m, 0.5% on the next $900m, and 0.1% above $1bn. Interest accumulates for 48 hours.</p></div>`;
 if(panel==='Deliveries')html=`<div class="card"><span class="icon">↗</span><h3>Neighborhood courier</h3><p>System jobs, no player trading. Deliver within 40 m of the green destination. Up to 20 per UTC day; ten minutes per job.</p>${p.delivery?`<h3>${money(p.delivery.reward)}</h3><p>${Math.max(0,Math.ceil((p.delivery.expires-state.now)/1000))} seconds remaining</p>${btn('Navigate','deliveryRoute')}${btn('Deliver package','deliver')}`:btn('Accept a delivery','delivery')}</div>`;
 if(panel==='Guide')html='<section class="card"><h3>Общий мир</h3><p>Захватывай дома, развивай команду, собирай доход и торгуй снаряжением с другими игроками. Персонаж сохраняется на сервере. Привяжи почту в настройках для входа с другого устройства.</p></section>';
 html=royalePage(panel,{...state,selectedPoint:selected,pointDetail,pointError},btn)??expansionUI(panel,state,btn)??html;if(panel==='Plantations')html=cartelPage(state,true);if(panel==='Plantation')html=plantationPage(state);if(panel==='Guide')html=guidePage(state);if(!pointViewCache.shouldRender(panel,selected,html))return;c.innerHTML=html;enhanceButtons(c);bindGuide(c,{state,draw,navigate:tutorialNavigate,replay:id=>requestTutorial(id,state,tutorialControls())});bindUtilityMenus(c,state,{getState:()=>state,action,draw,open});bindAccountingHistory(c);bindPlayers(c,{action,draw,openProfile:showPlayerProfile,state});$('#drawer').dataset.premium=String(panel==='Shop'&&!!c.querySelector('.premium-sheet'));bindMining(c,{getState:()=>state,action,draw,open,close:closePanel,onMap:center=>{follow=false;closePanel();map.flyTo({center,zoom:17.7});}});bindLeaderboard(c,draw,state);bindCartels(c,cartelControls());bindHeadquarters(c,cartelControls());bindSpecializations(c,{state,action,draw});bindCampaign(c,{go:campaignHelp,action,draw});bindGoals(c,{draw,open,close:closePanel});bindShop(c,{state,action,draw,open});bindGiftControls(c,{getState:()=>state,action,refresh:draw,openShop:()=>open('Shop'),toast});bindNameEffects(c,{action,draw});bindGear(c,{state,action,draw});if(panel==='Garage'){const ids=unreadVehicleUnlocks(state.me);if(ids.length)queueMicrotask(()=>action({type:'vehicleUnlocksSeen',ids}));}bindReferrals(c,{getState:()=>state,action});bindChat(c,{getState:()=>state,openProfile:showPlayerProfile});for(const key of pointSections)c.querySelector('[data-point-section="'+key+'"]')?.setAttribute('open','');bindPointMenu(c,{action});document.querySelector('#guide-context-help')?.remove();const guideTopic=contextualArticle(panel,currentGearTab(),currentCartelTab());if(guideTopic){const help=document.createElement('button');help.id='guide-context-help';help.textContent='?';help.title='Как это работает';help.setAttribute('aria-label','Справка об этом разделе');help.classList.toggle('has-guide',guideTopic!=='crew'&&helpAvailable(state.me,guideTopic));help.onclick=()=>{if(guideTopic==='garage'&&firstVehiclePending(state.me)){resumeFirstVehicle(state,tutorialControls());return;}if(guideTopic==='crew'||!requestTutorial(guideTopic,state,tutorialControls())){selectGuideArticle(guideTopic);open('Guide');}};$('#close').before(help);}if(panel==='Shop'){$('#drawer').dataset.canBack=String(history.length>0||shopCanBack());const label=shopCanBack()?'Назад в Магазин':history.length?'Назад':'Вернуться на карту';$('#back').setAttribute('aria-label',label);$('#back').title=label;}$('#title').innerHTML=panel==='Point'?pointWindowTitle(state,selected,pointDetail):panel==='Gear'?gearViewTitle():panel==='Shop'?shopTitle():titleFor(panel,state);c.scrollTop=keep;bindExpansion(c,draw);bindRoyale(c,{draw,open,action,map,state,toast});bindMenus(c);bindProfileInteractions(c);bindEmpire(c,{state,action,draw,camera:(center,id)=>{if(!center){const f=window.RMR_BUILDINGS.features.find(f=>String(f.properties.id)===id);if(f)center=f.geometry.type==='MultiPolygon'?f.geometry.coordinates[0][0][0]:f.geometry.coordinates[0][0];}if(center){follow=false;map.flyTo({center,zoom:17.5});closePanel();}}});translate(c);enhanceSystems(c,state);bindSystemLists(c,draw);mountPreview(c,p);mountOriginalIcons(c);c.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{const type=b.dataset.action,id=b.dataset.id;if(type==='panel')return open(id);if(type==='burger'){if(b.dataset.pending)return;b.dataset.pending='true';b.disabled=true;b.textContent='Покупаем…';const label=b.textContent;return action({type,id,count:Number(b.dataset.foodCount||1)}).finally(()=>{if(b.isConnected){delete b.dataset.pending;b.textContent=label;updateFoodPurchase(c,state);}});}
if(type==='foodMap'){const q=state.foodPoints?.find(q=>q.id===id)||state.foodPoint;if(!q)return;follow=false;closePanel();map.flyTo({center:q.center,zoom:18});return;}
if(type==='foodRoute'){const q=state.foodPoints?.find(q=>q.id===id)||state.foodPoint;if(!q)return;map.flyTo({center:q.center,zoom:18});return action({type:'move',to:q.center})}
if(type==='saveProfile')return action({type:'profile',name:$('#profile-name').value,color:$('#profile-color').value,emoji:$('#profile-emoji').value});
if(type==='retryPoint')return loadPoint();
if(type==='publicPlayer'){if(id===state.me.id)return open('Profile');return openPublicProfile(id,{openShop:()=>open('Shop'),locate:locatePlayer,openChat,getState:()=>state,action,map,toast,openGear:(tab='equipment')=>{selectGearTab(tab);open('Gear')},onCamera:()=>{follow=false;closePanel()}})}
if(type==='showPlayer')return locatePlayer(id);
if(type==='followPlayer'){map.flyTo({center:p.pos,zoom:18});closePanel();return}
if(type==='showPoint'){selected=id;open('Point');loadPoint().then(d=>{const detail=d||pointDetail;if(selected===id&&detail?.id===id){follow=false;map.flyTo({center:detail.center,zoom:18})}});return}

if(type==='bankRoute')return action({type:'move',to:state.bankPoint||bank});if(type==='deliveryRoute')return action({type:'move',to:p.delivery.to});if(type==='pointRoute'){const button=c.querySelector('[data-action=pointRoute]');if(button){button.disabled=true;button.textContent='Строим маршрут…';}const go=async()=>{await new Promise(requestAnimationFrame);const detail=pointDetail?.id===id?pointDetail:await request('/api/point?id='+encodeURIComponent(id));if(!detail?.center)return;const ok=await action({type:'move',to:detail.center});if(ok)closePanel();};return go().catch(e=>toast(e.message)).finally(()=>{if(button?.isConnected){button.disabled=false;button.textContent='Проложить маршрут';}});}if(['deposit','withdraw'].includes(type))return action({type:'bank',amount:Number($('#amount').value),withdraw:type==='withdraw'});action({type,id})});bindHireControls(c,{action});incomeCollection.syncControls(c);
}
function bindProfileInteractions(root){
 root.querySelectorAll('[data-profile-popup]').forEach(b=>b.onclick=()=>b.dataset.profilePopup==='nickname'?openNicknameEditor(state.me,{action,draw}):showProfilePopup(b.dataset.profilePopup));
 root.querySelectorAll('[data-card-menu]').forEach(card=>{card.onclick=e=>{if(!e.target.closest('button,a,input'))open(card.dataset.cardMenu)};card.onkeydown=e=>{if(e.target===card&&['Enter',' '].includes(e.key)){e.preventDefault();open(card.dataset.cardMenu)}}});
 root.querySelectorAll('[data-menu][role=button]').forEach(card=>card.onkeydown=e=>{if(e.target===card&&['Enter',' '].includes(e.key)){e.preventDefault();open(card.dataset.menu)}});
}
function showProfilePopup(kind,required=0){
 if(kind==='premium'){selectPremium();open('Shop');return;}if(kind==='balance'){selectShopBalance();open('Shop');return;}
 document.querySelector('#profile-popup')?.remove();
 const fromProfile=kind==='avatar';if(!fromProfile)closePanel();
 const dialog=document.createElement('dialog');dialog.id='profile-popup';dialog.className='profile-popup '+kind;dialog.setAttribute('aria-labelledby','popup-title');
 let avatarChoice='keep',avatarImage=null,selected=state.me.emoji||'👤',amount=Math.max(10,required),method='',tab='topup';
 const dismiss=()=>{dialog.close();dialog.remove();(document.querySelector('.avatar')||document.querySelector('#hud button'))?.focus()};
 dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});dialog.addEventListener('click',e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dismiss()});
 const renderPopup=()=>{
 const head=(title,sub)=>`<div class="popup-head"><div><h2 id="popup-title">${title}</h2><small>${sub}</small></div><button data-dismiss aria-label="Закрыть окно">×</button></div>`;
 if(kind==='avatar'){
 const emojis=Array.from(new Set([selected,...avatarEmojis]));
 dialog.innerHTML=head('Выбрать аватар','Выбери эмодзи или загрузи свою картинку. Видно в профиле и чате.')+`<div class="avatar-preview"><span id="chosen-avatar">${avatarMarkup(state.me)}</span><small>Предпросмотр аватара</small></div><label class="avatar-upload-label">Загрузить фото<input type="file" id="avatar-file" accept="image/jpeg,image/png,image/webp"></label><p class="avatar-upload-note">Квадратный аватар · JPG, PNG или WebP до 8 МБ</p><p id="avatar-error" role="status"></p><div class="avatar-grid">${emojis.map(e=>`<button data-avatar="${esc(e)}" aria-label="Аватар ${esc(e)}" aria-pressed="${e===selected}">${esc(e)}</button>`).join('')}</div><footer><button data-dismiss>Отмена</button><button id="save-avatar" class="primary">Сохранить</button></footer>`;
 dialog.querySelectorAll('[data-avatar]').forEach(b=>b.onclick=()=>{avatarChoice='emoji';avatarImage=null;selected=b.dataset.avatar;dialog.querySelector('#chosen-avatar').textContent=selected;dialog.querySelectorAll('[data-avatar]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
 dialog.querySelector('#avatar-file').onchange=async e=>{const save=dialog.querySelector('#save-avatar'),error=dialog.querySelector('#avatar-error');save.disabled=true;error.textContent='';try{avatarImage=await avatarFromFile(e.target.files[0]);avatarChoice='photo';dialog.querySelector('#chosen-avatar').innerHTML='<img class="player-avatar-image" src="'+avatarImage+'" alt="Предпросмотр">';dialog.querySelectorAll('[data-avatar]').forEach(x=>x.setAttribute('aria-pressed','false'));}catch(e){error.textContent=e.message;}finally{save.disabled=false;}};
 dialog.querySelector('#save-avatar').onclick=async e=>{e.target.disabled=true;if(avatarChoice==='keep'){dismiss();return;}if(avatarChoice==='emoji'){if(await action({type:'profile',emoji:selected,avatarMode:'emoji'}))dismiss();else e.target.disabled=false;return;}try{await request('/api/account/avatar',{image:avatarImage});state=mergeState(state,await request('/api/state?scope=local'));render();if(panel)draw();dismiss();}catch(error){dialog.querySelector('#avatar-error').textContent=error.message;e.target.disabled=false;}};
 }else if(kind==='premium'){
 const benefits=['Быстрый режим: казино, настолки, клуб, качалка, заправка и крепковалюта — без поездки','Эффект для ника: цвета, перелив, мерцание','14 рамок для аватарки — в чате, «Онлайн» и карточке игрока','250 плантаций вместо 200','10 мест на рынке вместо 5','+5 м к радиусу и +1 наёмник','+1 к силе удара','Сразу открыто всё, что закрыто на ранних уровнях','Каждый день предмет — от обычного до легендарного'];
 dialog.innerHTML=head('♛ Премиум','Всё ниже — пока подписка активна')+'<div class="popup-body"><ul class="premium-benefits">'+benefits.map((b,i)=>`<li><span>${['⚡','✧','▣','♧','▤','♟','✊','🔓','🎁'][i]}</span>${b}</li>`).join('')+'</ul><div class="premium-plans">'+[['1 месяц',10],['3 месяца',20],['1 год',60]].map(([label,cost])=>`<button data-premium-price="${cost}"><small>${label}</small><strong>$${cost}<small> USD</small></strong><span>Купить</span></button>`).join('')+'</div><p class="preview-note">Предпросмотр меню по референсу. Подписка, её бонусы и реальные платежи ещё не подключены.</p></div>';
 dialog.querySelectorAll('[data-premium-price]').forEach(b=>b.onclick=()=>showProfilePopup('balance',Number(b.dataset.premiumPrice)));
 }else{
 const methods=[['Telegram Stars','★','77 звёзд / $1',1],['USDC','◉','Base',1],['USDT','₮','TRC-20',13],['USDC','◉','BEP-20',1],['USDC','◉','ERC-20',20],['USDT','₮','BEP-20',1],['LTC','Ł','Litecoin',1],['BNB','◆','BNB Chain',1],['TON','◇','Toncoin',1],['TRX','◈','TRC-20',1],['ETH','♦','Ethereum',20],['BTC','₿','Bitcoin',22]];
 dialog.innerHTML=head('💎 Реальный баланс · $0','1 💎 = 1 USD · отдельно от игровых денег')+`<div class="popup-tabs"><button data-balance-tab="topup" class="${tab==='topup'?'active':''}">Пополнить</button><button data-balance-tab="history" class="${tab==='history'?'active':''}">История</button></div><div class="popup-body">`+(tab==='history'?'<div class="empty">Операций пока нет. Реальные платежи не подключены.</div>':`${required?'<p class="balance-shortfall">Для выбранного премиума нужно $'+required+'. Баланс: $0.</p>':''}<section class="amount-card"><div class="row"><small>Сумма пополнения</small><strong>$${amount}</strong></div><div class="amount-controls"><button data-amount-step="-1" aria-label="Уменьшить сумму">−</button><input id="topup-amount" aria-label="Сумма пополнения" type="range" min="1" max="1000" value="${amount}"><button data-amount-step="1" aria-label="Увеличить сумму">+</button></div><div class="row amount-limits"><small>$1</small><small>$1000</small></div><div class="amount-presets">${[1,10,50,100].map(n=>'<button data-amount="'+n+'">$'+n+'</button>').join('')}</div></section><h4>СПОСОБ ПОПОЛНЕНИЯ</h4><div class="payment-methods">${methods.map(([name,icon,network,min],i)=>`<button data-method="${i}" ${amount<min?'disabled':''} aria-pressed="${method===String(i)}"><span>${icon}</span><div><b>${name}</b><small>${i===0?amount*77+' ★':network}${min>1?' · от $'+min:''}</small></div></button>`).join('')}</div><p class="preview-note">Предпросмотр оплаты. Способы оплаты показаны по референсу; переводы и списания недоступны.</p><button class="payment-disabled" disabled>Платежи не подключены</button>` )+'</div>';
 const updateAmount=n=>{amount=Math.max(1,Math.min(1000,Math.round(n)));method='';renderPopup()};
 dialog.querySelectorAll('[data-balance-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.balanceTab;renderPopup()});dialog.querySelectorAll('[data-amount]').forEach(b=>b.onclick=()=>updateAmount(Number(b.dataset.amount)));dialog.querySelectorAll('[data-amount-step]').forEach(b=>b.onclick=()=>updateAmount(amount+Number(b.dataset.amountStep)));const range=dialog.querySelector('#topup-amount');if(range)range.onchange=()=>updateAmount(Number(range.value));dialog.querySelectorAll('[data-method]').forEach(b=>b.onclick=()=>{method=b.dataset.method;dialog.querySelectorAll('[data-method]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
 }
 dialog.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=dismiss);
 };renderPopup();document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-dismiss]').focus();
}

// Reflow controls after rotation; use the visual viewport when the keyboard is open.
function syncMobileViewport(){document.documentElement.style.setProperty('--mobile-height',(window.visualViewport?.height||innerHeight)+'px');map.resize();if(state)nav();}
window.addEventListener('resize',syncMobileViewport);
window.visualViewport?.addEventListener('resize',syncMobileViewport);
syncMobileViewport();

new MutationObserver(()=>{if(panel==='Settings'&&!$('#content [data-account-entry]')){const b=document.createElement('button');b.dataset.accountEntry='1';b.textContent='Аккаунт и вход с другого устройства';$('#content').append(b);}}).observe($('#content'),{childList:true});

startChatUnread(()=>state);document.addEventListener('chat-unread-change',()=>{if(state){nav();updateMenuNotifications($('#content'),state);updateChatUnreadBadges($('#content'));}});

installDiamondEffects();




// Route geometry follows the exact playback clock used by the visible character.
let routePaintAt=0,routeWasVisible=false;
function paintPlaybackRoute(now){requestAnimationFrame(paintPlaybackRoute);if(!loaded||!state||now-routePaintAt<33)return;routePaintAt=now;const p=motion.sample(state.players.filter(p=>!p.distant&&(p.online||p.id===state?.me?.id)),now,state.simulationTime).find(p=>p.id===state.me.id),visible=!!(p?.moving&&p.route?.length&&!motion.hasStop(p.id));if(!visible&&!routeWasVisible)return;routeWasVisible=visible;map.getSource('route')?.setData({type:'FeatureCollection',features:visible?[feature({type:'LineString',coordinates:[p.pos,...p.route]})]:[]});}requestAnimationFrame(paintPlaybackRoute);

installHudLayout();
